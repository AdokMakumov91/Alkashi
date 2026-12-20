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
