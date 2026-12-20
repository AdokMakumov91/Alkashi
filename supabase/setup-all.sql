-- Кто первый выпьет с боссом: полная настройка базы одним файлом (миграции 1-4).
-- Для новой базы: вставьте целиком в SQL Editor и нажмите Run один раз.
-- Если миграции 1-3 уже выполнены раньше, выполните только 20261220000004_anonymous_hosts.sql.

-- ===== 20261220000001_tables.sql =====
-- Игра «Кто первый выпьет с боссом»
-- Миграция 1 из 3: таблицы, ограничения, индексы, включение RLS.

-- Комнаты. Одна комната = один ведущий и одна игровая сессия (её можно сбросить и сыграть ещё раз).
create table public.rooms (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code ~ '^[A-Z0-9]{4,10}$'),
  host_id      uuid not null references auth.users (id) on delete cascade,
  status       text not null default 'lobby'
                 check (status in ('lobby', 'playing', 'finished', 'closed')),
  target_taps  int  not null default 150 check (target_taps between 10 and 1000),
  max_players  int  not null default 200,
  guest_seq    int  not null default 0,          -- счётчик для имён «Гость 1», «Гость 2»...
  go_at        timestamptz,                       -- момент, когда разрешено тапать (серверное время)
  winner_id    uuid references auth.users (id) on delete set null,
  winner_name  text,
  finished_at  timestamptz,
  created_at   timestamptz not null default now()
);

create index rooms_host_idx on public.rooms (host_id, created_at desc);

-- Участники. Один пользователь может быть в комнате только один раз.
create table public.players (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.rooms (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 24),
  late       boolean not null default false,      -- true: зашёл после старта, ждёт следующего раунда
  joined_at  timestamptz not null default now(),
  constraint players_room_user_key unique (room_id, user_id)
);

create index players_room_idx on public.players (room_id, joined_at);

-- Результаты тапов. Намеренно отдельная таблица, не входящая в Realtime:
-- обновления идут очень часто, а таблицу лидеров ведущий получает через RPC.
create table public.player_scores (
  room_id     uuid not null,
  user_id     uuid not null,
  taps        int  not null default 0 check (taps >= 0),
  updated_at  timestamptz not null default clock_timestamp(),
  primary key (room_id, user_id),
  foreign key (room_id, user_id)
    references public.players (room_id, user_id) on delete cascade
);

create index scores_rank_idx on public.player_scores (room_id, taps desc, updated_at);

alter table public.rooms         enable row level security;
alter table public.players       enable row level security;
alter table public.player_scores enable row level security;

-- ===== 20261220000002_functions.sql =====
-- Миграция 2 из 3: вспомогательные функции и RPC.
-- Вся игровая логика и проверка прав выполняется здесь, на стороне базы.

-- ---------------------------------------------------------------------------
-- Вспомогательные функции для политик RLS (security definer, чтобы не было рекурсии)
-- ---------------------------------------------------------------------------

create or replace function public.is_room_host(p_room uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.rooms where id = p_room and host_id = auth.uid()
  );
$$;

create or replace function public.is_room_member(p_room uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.players where room_id = p_room and user_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------------------
-- Внутренние функции (клиенту недоступны)
-- ---------------------------------------------------------------------------

-- Собирает состояние комнаты для текущего пользователя.
create or replace function public._room_state(p_room uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  r       public.rooms;
  v_me    public.players;
  v_taps  int;
  v_upd   timestamptz;
  v_rank  int;
  v_count int;
  v_my    jsonb := null;
begin
  select * into r from public.rooms where id = p_room;
  if not found then
    raise exception 'room_not_found';
  end if;

  select count(*) into v_count from public.players where room_id = r.id;

  select * into v_me from public.players
   where room_id = r.id and user_id = auth.uid();

  if found then
    select s.taps, s.updated_at into v_taps, v_upd
      from public.player_scores s
     where s.room_id = r.id and s.user_id = auth.uid();
    v_taps := coalesce(v_taps, 0);

    if v_taps > 0 then
      select 1 + count(*) into v_rank
        from public.player_scores s
       where s.room_id = r.id
         and (s.taps > v_taps or (s.taps = v_taps and s.updated_at < v_upd));
    else
      v_rank := null;
    end if;

    v_my := jsonb_build_object(
      'name', v_me.name,
      'late', v_me.late,
      'taps', v_taps,
      'rank', v_rank
    );
  end if;

  return jsonb_build_object(
    'id',            r.id,
    'code',          r.code,
    'status',        r.status,
    'target_taps',   r.target_taps,
    'go_at',         r.go_at,
    'winner_id',     r.winner_id,
    'winner_name',   r.winner_name,
    'finished_at',   r.finished_at,
    'server_now',    clock_timestamp(),
    'players_count', v_count,
    'is_host',       (r.host_id = auth.uid()),
    'me',            v_my
  );
end;
$$;

-- Находит комнату по коду, блокирует строку и проверяет, что вызывающий — её ведущий.
create or replace function public._lock_host_room(p_code text)
returns public.rooms
language plpgsql security definer
set search_path = public
as $$
declare
  r public.rooms;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select * into r from public.rooms
   where code = upper(trim(p_code))
   for update;

  if not found then
    raise exception 'room_not_found';
  end if;
  if r.host_id <> auth.uid() then
    raise exception 'not_host';
  end if;
  return r;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC для ведущего
-- ---------------------------------------------------------------------------

-- Создание комнаты. Только для вошедших по почте (не для анонимных гостей).
create or replace function public.create_room(p_target int default 150)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code     text;
  v_room     uuid;
  v_try      int := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'host_only';
  end if;

  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * 32)::int, 1);
    end loop;

    begin
      insert into public.rooms (code, host_id, target_taps)
      values (v_code, v_uid, coalesce(p_target, 150))
      returning id into v_room;
      exit;
    exception when unique_violation then
      v_try := v_try + 1;
      if v_try > 20 then
        raise;
      end if;
    end;
  end loop;

  return public._room_state(v_room);
end;
$$;

-- Старт игры: сервер фиксирует время, когда можно начинать тапать (через 4 секунды).
create or replace function public.start_game(p_code text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  r public.rooms;
begin
  r := public._lock_host_room(p_code);

  if r.status <> 'lobby' then
    raise exception 'bad_status';
  end if;
  if not exists (select 1 from public.players where room_id = r.id and not late) then
    raise exception 'no_players';
  end if;

  delete from public.player_scores where room_id = r.id;

  update public.rooms
     set status      = 'playing',
         go_at       = clock_timestamp() + interval '4 seconds',
         winner_id   = null,
         winner_name = null,
         finished_at = null
   where id = r.id;

  return public._room_state(r.id);
end;
$$;

-- Досрочная остановка игры ведущим (победителя нет).
create or replace function public.stop_game(p_code text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  r public.rooms;
begin
  r := public._lock_host_room(p_code);

  if r.status = 'playing' then
    update public.rooms
       set status = 'finished', finished_at = clock_timestamp()
     where id = r.id;
  elsif r.status <> 'finished' then
    raise exception 'bad_status';
  end if;

  return public._room_state(r.id);
end;
$$;

-- Новый раунд: возврат в лобби, очистка результатов, снятие пометки «опоздал».
create or replace function public.reset_game(p_code text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  r public.rooms;
begin
  r := public._lock_host_room(p_code);

  if r.status = 'closed' then
    raise exception 'room_closed';
  end if;

  delete from public.player_scores where room_id = r.id;
  update public.players set late = false where room_id = r.id;
  update public.rooms
     set status = 'lobby', go_at = null, winner_id = null,
         winner_name = null, finished_at = null
   where id = r.id;

  return public._room_state(r.id);
end;
$$;

-- Закрытие комнаты: новые гости не смогут войти.
create or replace function public.close_room(p_code text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  r public.rooms;
begin
  r := public._lock_host_room(p_code);

  update public.rooms
     set status = 'closed',
         finished_at = coalesce(finished_at, clock_timestamp())
   where id = r.id;

  return public._room_state(r.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC для гостей и ведущего
-- ---------------------------------------------------------------------------

-- Проверка кода перед вступлением: есть ли комната, не закрыта ли, не в ней ли уже гость.
create or replace function public.peek_room(p_code text)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  r      public.rooms;
  v_name text;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then
    return jsonb_build_object('exists', false, 'joined', false);
  end if;

  select name into v_name from public.players
   where room_id = r.id and user_id = auth.uid();

  return jsonb_build_object(
    'exists',  true,
    'status',  r.status,
    'joined',  (v_name is not null),
    'name',    v_name,
    'is_host', (r.host_id = auth.uid())
  );
end;
$$;

-- Вступление в комнату. Повторный вызов с той же сессией возвращает того же участника.
create or replace function public.join_room(p_code text, p_name text default null)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  r       public.rooms;
  v_name  text;
  v_n     int;
  v_count int;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  -- Блокировка строки комнаты: входы идут по очереди и не конфликтуют со стартом игры.
  select * into r from public.rooms
   where code = upper(trim(p_code))
   for update;

  if not found then
    raise exception 'room_not_found';
  end if;

  -- Уже в комнате (обновление страницы, повторный вход) — дубликата не создаём.
  if exists (select 1 from public.players where room_id = r.id and user_id = v_uid) then
    return public._room_state(r.id);
  end if;

  if r.status = 'closed' then
    raise exception 'room_closed';
  end if;

  select count(*) into v_count from public.players where room_id = r.id;
  if v_count >= r.max_players then
    raise exception 'room_full';
  end if;

  v_name := regexp_replace(left(trim(coalesce(p_name, '')), 24), '\s+', ' ', 'g');
  if v_name = '' then
    update public.rooms set guest_seq = guest_seq + 1
     where id = r.id
    returning guest_seq into v_n;
    v_name := 'Гость ' || v_n;
  end if;

  insert into public.players (room_id, user_id, name, late)
  values (r.id, v_uid, v_name, r.status <> 'lobby')
  on conflict (room_id, user_id) do nothing;

  return public._room_state(r.id);
end;
$$;

-- Текущее состояние комнаты (для ведущего и участников).
create or replace function public.get_room_state(p_code text)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  r public.rooms;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then
    raise exception 'room_not_found';
  end if;

  if r.host_id <> auth.uid()
     and not exists (select 1 from public.players where room_id = r.id and user_id = auth.uid()) then
    raise exception 'not_member';
  end if;

  return public._room_state(r.id);
end;
$$;

-- Таблица лидеров для проектора.
create or replace function public.get_leaderboard(p_code text, p_limit int default 10)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  r        public.rooms;
  v_top    jsonb;
  v_total  int;
  v_active int;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then
    raise exception 'room_not_found';
  end if;

  if r.host_id <> auth.uid()
     and not exists (select 1 from public.players where room_id = r.id and user_id = auth.uid()) then
    raise exception 'not_member';
  end if;

  select count(*) into v_total  from public.players where room_id = r.id;
  select count(*) into v_active from public.player_scores where room_id = r.id and taps > 0;

  with ranked as (
    select p.user_id,
           p.name,
           coalesce(s.taps, 0) as taps,
           row_number() over (
             order by coalesce(s.taps, 0) desc, s.updated_at asc nulls last, p.joined_at asc
           ) as rank
      from public.players p
      left join public.player_scores s
        on s.room_id = p.room_id and s.user_id = p.user_id
     where p.room_id = r.id and not p.late
     order by rank
     limit least(greatest(coalesce(p_limit, 10), 1), 50)
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object('user_id', user_id, 'name', name, 'taps', taps, 'rank', rank)
             order by rank
           ),
           '[]'::jsonb)
    into v_top
    from ranked;

  return jsonb_build_object(
    'players_count', v_total,
    'active_count',  v_active,
    'server_now',    clock_timestamp(),
    'top',           v_top
  );
end;
$$;

-- Приём тапов. Клиент присылает ИТОГОВОЕ число тапов, а не приращение:
-- повторная отправка того же числа ничего не меняет (защита от двойного учёта).
create or replace function public.submit_taps(p_code text, p_total int)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  r         public.rooms;
  v_player  public.players;
  v_elapsed numeric;
  v_max     int;
  v_taps    int;
  v_status  text;
  v_winner  uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then
    raise exception 'room_not_found';
  end if;

  select * into v_player from public.players
   where room_id = r.id and user_id = v_uid;
  if not found then
    raise exception 'not_player';
  end if;

  if r.status = 'closed' then
    raise exception 'room_closed';
  end if;

  -- Не время тапать: игра не идёт, ещё идёт отсчёт или игрок опоздал.
  if r.status <> 'playing'
     or v_player.late
     or r.go_at is null
     or clock_timestamp() < r.go_at then
    return jsonb_build_object(
      'accepted',   false,
      'taps',       coalesce((select taps from public.player_scores
                               where room_id = r.id and user_id = v_uid), 0),
      'status',     r.status,
      'winner_id',  r.winner_id,
      'server_now', clock_timestamp()
    );
  end if;

  -- Ограничение скорости: не больше 10 тапов «про запас» и 20 тапов в секунду с момента старта.
  v_elapsed := extract(epoch from (clock_timestamp() - r.go_at));
  v_max     := least(r.target_taps, 10 + floor(v_elapsed * 20)::int);
  p_total   := least(greatest(coalesce(p_total, 0), 0), v_max);

  -- Результат только растёт; запись идёт, только пока игра ещё не завершена.
  insert into public.player_scores (room_id, user_id, taps, updated_at)
  select r.id, v_uid, p_total, clock_timestamp()
   where exists (select 1 from public.rooms where id = r.id and status = 'playing')
  on conflict (room_id, user_id) do update
     set taps = greatest(public.player_scores.taps, excluded.taps),
         updated_at = case
           when excluded.taps > public.player_scores.taps then excluded.updated_at
           else public.player_scores.updated_at
         end
  returning taps into v_taps;

  if v_taps is null then
    select taps into v_taps from public.player_scores
     where room_id = r.id and user_id = v_uid;
    v_taps := coalesce(v_taps, 0);
  end if;

  -- Победитель определяется атомарно: UPDATE берёт блокировку строки комнаты,
  -- второй игрок, достигший цели одновременно, увидит status = 'finished' и ничего не изменит.
  if v_taps >= r.target_taps then
    update public.rooms
       set status      = 'finished',
           winner_id   = v_uid,
           winner_name = v_player.name,
           finished_at = clock_timestamp()
     where id = r.id and status = 'playing' and winner_id is null;
  end if;

  select status, winner_id into v_status, v_winner
    from public.rooms where id = r.id;

  return jsonb_build_object(
    'accepted',   true,
    'taps',       v_taps,
    'status',     v_status,
    'winner_id',  v_winner,
    'server_now', clock_timestamp()
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Права на выполнение: только вошедшие пользователи (включая анонимных гостей)
-- ---------------------------------------------------------------------------

revoke all on function public._room_state(uuid)            from public, anon, authenticated;
revoke all on function public._lock_host_room(text)        from public, anon, authenticated;

revoke all on function public.is_room_host(uuid)           from public, anon;
revoke all on function public.is_room_member(uuid)         from public, anon;
revoke all on function public.create_room(int)             from public, anon;
revoke all on function public.start_game(text)             from public, anon;
revoke all on function public.stop_game(text)              from public, anon;
revoke all on function public.reset_game(text)             from public, anon;
revoke all on function public.close_room(text)             from public, anon;
revoke all on function public.peek_room(text)              from public, anon;
revoke all on function public.join_room(text, text)        from public, anon;
revoke all on function public.get_room_state(text)         from public, anon;
revoke all on function public.get_leaderboard(text, int)   from public, anon;
revoke all on function public.submit_taps(text, int)       from public, anon;

grant execute on function public.is_room_host(uuid)           to authenticated;
grant execute on function public.is_room_member(uuid)         to authenticated;
grant execute on function public.create_room(int)             to authenticated;
grant execute on function public.start_game(text)             to authenticated;
grant execute on function public.stop_game(text)              to authenticated;
grant execute on function public.reset_game(text)             to authenticated;
grant execute on function public.close_room(text)             to authenticated;
grant execute on function public.peek_room(text)              to authenticated;
grant execute on function public.join_room(text, text)        to authenticated;
grant execute on function public.get_room_state(text)         to authenticated;
grant execute on function public.get_leaderboard(text, int)   to authenticated;
grant execute on function public.submit_taps(text, int)       to authenticated;

-- ===== 20261220000003_policies_realtime.sql =====
-- Миграция 3 из 3: политики RLS, права на таблицы, Realtime.

-- Прямая запись в таблицы запрещена: всё меняется только через RPC из предыдущей миграции.
revoke all on public.rooms, public.players, public.player_scores from anon, authenticated;
grant select on public.rooms, public.players, public.player_scores to authenticated;

-- Комнату видит её ведущий и участники комнаты.
create policy rooms_select on public.rooms
  for select to authenticated
  using (host_id = (select auth.uid()) or public.is_room_member(id));

-- Участников видит ведущий комнаты, а каждый гость — только себя.
create policy players_select on public.players
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_room_host(room_id));

-- Результаты видит ведущий комнаты, а каждый гость — только свой.
create policy scores_select on public.player_scores
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_room_host(room_id));

-- Realtime: меняющиеся статусы комнат и появление участников.
-- player_scores в публикацию не входит: ведущий получает таблицу лидеров через RPC get_leaderboard.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.rooms;
    alter publication supabase_realtime add table public.players;
  end if;
end;
$$;

-- ===== 20261220000004_anonymous_hosts.sql =====
-- Миграция 4: ведущий без регистрации.
-- Комнату теперь может создать любой, кто открыл сайт и нажал «Я ведущий»
-- (вход анонимный, как у гостей: без почты и пароля).
-- Чужие комнаты по-прежнему закрыты: управлять можно только своей (RLS и проверки в RPC).
-- Защита от злоупотреблений: не больше 30 незакрытых комнат на одного человека.

create or replace function public.create_room(p_target int default 150)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code     text;
  v_room     uuid;
  v_try      int := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  if (select count(*) from public.rooms where host_id = v_uid and status <> 'closed') >= 30 then
    raise exception 'too_many_rooms';
  end if;

  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * 32)::int, 1);
    end loop;

    begin
      insert into public.rooms (code, host_id, target_taps)
      values (v_code, v_uid, coalesce(p_target, 150))
      returning id into v_room;
      exit;
    exception when unique_violation then
      v_try := v_try + 1;
      if v_try > 20 then
        raise;
      end if;
    end;
  end loop;

  return public._room_state(v_room);
end;
$$;

