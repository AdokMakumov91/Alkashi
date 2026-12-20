// Тест миграций и RPC на настоящем Postgres (PGlite, работает в Node без Docker).
// Supabase Auth эмулируется заглушками auth.uid() / auth.jwt().
// Запуск: npm run test:sql
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();

let passed = 0;
let failed = 0;
function check(cond, name) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`);
  }
}
function section(title) {
  console.log(`\n${title}`);
}

const U = {
  host: '00000000-0000-0000-0000-0000000000a1',
  host2: '00000000-0000-0000-0000-0000000000a2',
  g1: '00000000-0000-0000-0000-0000000000b1',
  g2: '00000000-0000-0000-0000-0000000000b2',
  g3: '00000000-0000-0000-0000-0000000000b3',
  anonHost: '00000000-0000-0000-0000-0000000000c1',
};

async function as(userId, anonymous = false) {
  await db.exec('reset role');
  if (!userId) {
    await db.query("select set_config('request.jwt.claims', '', false)");
    await db.exec('set role anon');
    return;
  }
  const claims = JSON.stringify({ sub: userId, role: 'authenticated', is_anonymous: anonymous });
  await db.query("select set_config('request.jwt.claims', $1, false)", [claims]);
  await db.exec('set role authenticated');
}
async function sudo(sql) {
  await db.exec('reset role');
  return db.exec(sql);
}
async function rpc(fn, ...args) {
  const ph = args.map((_, i) => `$${i + 1}`).join(',');
  const res = await db.query(`select public.${fn}(${ph}) as r`, args);
  return res.rows[0].r;
}
async function fails(expected, fn, ...args) {
  try {
    await rpc(fn, ...args);
    return false;
  } catch (e) {
    return String(e.message).includes(expected);
  }
}
async function failsSql(expected, sql, params = []) {
  try {
    await db.query(sql, params);
    return false;
  } catch (e) {
    return String(e.message).includes(expected);
  }
}

// ---------------------------------------------------------------- подготовка
await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'sub', '')::uuid
  $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
  $$;
  create role anon nologin;
  create role authenticated nologin;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
  create publication supabase_realtime;
`);
for (const id of Object.values(U)) {
  await db.query('insert into auth.users (id) values ($1)', [id]);
}

const dir = join(root, 'supabase', 'migrations');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
section('Применение миграций');
for (const f of files) {
  await db.exec(readFileSync(join(dir, f), 'utf8'));
  check(true, `применена ${f}`);
}

// ---------------------------------------------------------------- комната
section('Создание комнаты');
await as(U.anonHost, true);
const anonRoom = await rpc('create_room', 150);
check(anonRoom.is_host === true && anonRoom.status === 'lobby', 'ведущий без регистрации (анонимный вход) создаёт комнату');
for (let i = 0; i < 29; i++) await rpc('create_room', 150);
check(await fails('too_many_rooms', 'create_room', 150), 'лимит: не больше 30 открытых комнат на одного человека');
await as(U.g1, true);
check((await db.query('select count(*)::int c from public.rooms')).rows[0].c === 0, 'чужие комнаты ведущего-аноним гость не видит');
await as(null);
check(await fails('permission denied', 'create_room', 150), 'без сессии (роль anon) RPC недоступны');

await as(U.host);
const created = await rpc('create_room', 150);
const code = created.code;
check(/^[A-Z2-9]{6}$/.test(code), `код комнаты из 6 символов (${code})`);
check(created.status === 'lobby' && created.is_host === true, 'комната в лобби, вызывающий — ведущий');

// ---------------------------------------------------------------- вступление
section('Вступление гостей');
await as(U.g1, true);
const peekOk = await rpc('peek_room', code);
check(peekOk.exists === true && peekOk.joined === false, 'peek_room: комната есть, гость ещё не в ней');
const peekBad = await rpc('peek_room', 'ZZZZZZ');
check(peekBad.exists === false, 'peek_room: неверный код → exists = false');
check(await fails('room_not_found', 'join_room', 'ZZZZZZ', 'Вася'), 'join_room: неверный код → room_not_found');

const j1 = await rpc('join_room', code, '');
check(j1.me.name === 'Гость 1', 'пустое имя → «Гость 1»');
await as(U.g2, true);
const j2 = await rpc('join_room', code, '  Маша   Иванова  ');
check(j2.me.name === 'Маша Иванова', 'имя очищается от лишних пробелов');
await as(U.g3, true);
const j3 = await rpc('join_room', code, 'Это очень длинное имя которое точно не влезет');
check(j3.me.name.length <= 24, 'имя обрезается до 24 символов');
await as(U.g1, true);
const j1again = await rpc('join_room', code, 'Другое имя');
check(j1again.me.name === 'Гость 1' && j1again.players_count === 3, 'повторный вход той же сессии не создаёт дубликат');
check((await rpc('peek_room', code)).joined === true, 'peek_room после входа: joined = true');

await sudo('select 1');
await failsSql('x', 'select 1');
check(
  await (async () => {
    try {
      await db.query(
        'insert into public.players (room_id, user_id, name) select room_id, user_id, name from public.players where user_id = $1',
        [U.g1],
      );
      return false;
    } catch (e) {
      return String(e.message).includes('players_room_user_key');
    }
  })(),
  'на уровне базы: уникальность (комната, пользователь)',
);

// ---------------------------------------------------------------- права
section('Права доступа (RLS)');
await as(U.g1, true);
const own = await db.query('select user_id from public.players');
check(own.rows.length === 1 && own.rows[0].user_id === U.g1, 'гость видит в players только себя');
check((await db.query('select id from public.rooms')).rows.length === 1, 'гость видит свою комнату');
check(await failsSql('permission denied', "update public.rooms set status = 'finished'"), 'гость не может менять rooms напрямую');
check(await failsSql('permission denied', 'delete from public.players'), 'гость не может удалять участников');
check(
  await failsSql('permission denied', 'insert into public.player_scores (room_id, user_id, taps) select id, $1, 999 from public.rooms', [U.g1]),
  'гость не может писать в player_scores напрямую',
);
check(await fails('not_host', 'start_game', code), 'гость не может запустить игру');
check(await fails('not_host', 'close_room', code), 'гость не может закрыть комнату');

await as(U.host2);
check((await db.query('select id from public.rooms')).rows.length === 0, 'чужой ведущий не видит комнату');
check((await db.query('select id from public.players')).rows.length === 0, 'чужой ведущий не видит участников');
check(await fails('not_host', 'start_game', code), 'чужой ведущий не может запустить игру');
check(await fails('not_member', 'get_room_state', code), 'посторонний не получает состояние комнаты');
check(await fails('not_member', 'get_leaderboard', code, 10), 'посторонний не получает таблицу лидеров');

await as(U.host);
check((await db.query('select id from public.players')).rows.length === 3, 'ведущий видит всех участников');

// ---------------------------------------------------------------- старт
section('Запуск игры');
await as(U.host2);
const empty = await rpc('create_room', 150);
await as(U.host2);
check(await fails('no_players', 'start_game', empty.code), 'нельзя стартовать без игроков');

await as(U.host);
const started = await rpc('start_game', code);
check(started.status === 'playing' && started.go_at !== null, 'после старта статус playing, go_at задан сервером');
const goInFuture = new Date(started.go_at).getTime() > new Date(started.server_now).getTime();
check(goInFuture, 'go_at находится в будущем (идёт отсчёт 3-2-1)');
check(await fails('bad_status', 'start_game', code), 'повторный старт запрещён');

// Гость, зашедший после старта
await sudo(`insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000b4')`);
await as('00000000-0000-0000-0000-0000000000b4', true);
const lateJoin = await rpc('join_room', code, 'Опоздавший');
check(lateJoin.me.late === true, 'вошедший после старта помечен как late');
const lateTap = await rpc('submit_taps', code, 20);
check(lateTap.accepted === false, 'опоздавший не может тапать');

// ---------------------------------------------------------------- тапы
section('Приём тапов');
await as(U.g1, true);
const early = await rpc('submit_taps', code, 5);
check(early.accepted === false, 'во время отсчёта тапы не принимаются');

// «Перематываем» время: игра идёт уже 10 секунд
await sudo(`update public.rooms set go_at = clock_timestamp() - interval '10 seconds' where code = '${code}'`);

await as(U.g1, true);
let s = await rpc('submit_taps', code, 50);
check(s.accepted && s.taps === 50, 'принято 50 тапов');
s = await rpc('submit_taps', code, 50);
check(s.taps === 50, 'повторная отправка того же итога не удваивает результат');
s = await rpc('submit_taps', code, 30);
check(s.taps === 50, 'меньший итог (запоздавший пакет) не уменьшает результат');
s = await rpc('submit_taps', code, 80);
check(s.taps === 80, 'итог растёт при новой отправке');

await as(U.g2, true);
s = await rpc('submit_taps', code, 40);
check(s.taps === 40, 'второй гость тапает независимо');

await as(U.host);
const board = await rpc('get_leaderboard', code, 10);
check(board.top[0].taps === 80 && board.top[1].taps === 40, 'таблица лидеров отсортирована по тапам');
check(board.top.every((p) => p.name !== 'Опоздавший'), 'опоздавшие не попадают в таблицу');
check(board.players_count === 4 && board.active_count === 2, 'в таблице верные счётчики участников');

await as(U.g1, true);
const me = await rpc('get_room_state', code);
check(me.me.taps === 80 && me.me.rank === 1, 'гость видит свои тапы и место');

// Ограничение скорости
await sudo(`update public.rooms set go_at = clock_timestamp() - interval '1 second' where code = '${code}'`);
await as(U.g3, true);
s = await rpc('submit_taps', code, 150);
check(s.accepted && s.taps >= 29 && s.taps <= 32, `накрутка ограничена скоростью (принято ${s.taps} из 150)`);

// ---------------------------------------------------------------- победитель
section('Победитель и завершение');
await sudo(`update public.rooms set go_at = clock_timestamp() - interval '20 seconds' where code = '${code}'`);
await as(U.g2, true);
s = await rpc('submit_taps', code, 150);
check(s.status === 'finished', 'набрав 150, игрок завершает игру');
const st = await rpc('get_room_state', code);
check(st.winner_id === U.g2 && st.winner_name === 'Маша Иванова', 'победитель — первый набравший 150');

await as(U.g1, true);
s = await rpc('submit_taps', code, 150);
check(s.accepted === false && s.status === 'finished', 'после победы тапы больше не принимаются');
const st2 = await rpc('get_room_state', code);
check(st2.winner_id === U.g2, 'победитель не меняется (нет двух победителей)');
check(st2.me.taps === 80, 'результат второго игрока после финиша не меняется');

// ---------------------------------------------------------------- новый раунд
section('Новый раунд и закрытие');
await as(U.host);
const reset = await rpc('reset_game', code);
check(reset.status === 'lobby' && reset.winner_id === null && reset.go_at === null, 'reset_game возвращает комнату в лобби');
check((await db.query('select count(*)::int as c from public.player_scores')).rows[0].c === 0, 'результаты очищены');
check((await db.query('select count(*)::int as c from public.players where late')).rows[0].c === 0, 'пометки late сняты');

await rpc('start_game', code);
const stopped = await rpc('stop_game', code);
check(stopped.status === 'finished' && stopped.winner_id === null, 'ведущий может остановить игру досрочно (без победителя)');

const closed = await rpc('close_room', code);
check(closed.status === 'closed', 'комната закрыта');
await sudo(`insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000b5')`);
await as('00000000-0000-0000-0000-0000000000b5', true);
check(await fails('room_closed', 'join_room', code, 'Новый'), 'в закрытую комнату войти нельзя');
check((await rpc('peek_room', code)).status === 'closed', 'peek_room показывает статус closed');
await as(U.g1, true);
check((await rpc('join_room', code, 'x')).status === 'closed', 'участник после закрытия видит статус closed');

console.log(`\nИтого: ${passed} проверок пройдено, ${failed} не пройдено`);
process.exit(failed === 0 ? 0 : 1);
