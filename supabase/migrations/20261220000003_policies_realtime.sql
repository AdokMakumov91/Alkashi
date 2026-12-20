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
