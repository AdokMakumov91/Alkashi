// Проверка настоящего проекта Supabase после настройки.
// Запуск: npm run check:supabase
// Базовая проверка использует только публичные значения из .env.local.
// Полная проверка (вход ведущего, два гостя, победа, Realtime) включается, если задать
// почту и пароль ведущего в переменных окружения:
//   CHECK_HOST_EMAIL=you@mail.com CHECK_HOST_PASSWORD=пароль npm run check:supabase
import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'node:fs';

function loadEnv() {
  const env = { ...process.env };
  for (const f of ['.env.local', '.env']) {
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return env;
}

const env = loadEnv();
const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
if (!url || !key || url.includes('xxxxxxxx') || key.includes('ваш-публичный')) {
  console.error('В .env.local не заполнены VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY.');
  process.exit(2);
}

let passed = 0;
let failed = 0;
const ok = (cond, name, hint) => {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${hint ? `\n      → ${hint}` : ''}`);
  }
};
const section = (t) => console.log(`\n${t}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newClient = () =>
  createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const rpc = async (c, fn, args) => {
  const { data, error } = await c.rpc(fn, args);
  return { data, error, msg: error?.message ?? '' };
};

// ------------------------------------------------------------------ базовая проверка
section('Подключение и анонимный вход');
const guest = newClient();
const anon = await guest.auth.signInAnonymously();
ok(
  !anon.error && anon.data.session,
  'анонимный вход гостя работает',
  'Включите Authentication → Sign In / Providers → Anonymous Sign-Ins. Ошибка: ' + (anon.error?.message ?? ''),
);
if (anon.error) {
  console.log('\nДальше проверять нечего: без анонимного входа игра не заработает.');
  process.exit(1);
}

section('Миграции');
const peek = await rpc(guest, 'peek_room', { p_code: 'ZZZZZZ' });
ok(
  !peek.error && peek.data?.exists === false,
  'функции базы на месте (peek_room отвечает)',
  'Выполните supabase/setup-all.sql в SQL Editor. Ошибка: ' + peek.msg,
);
if (peek.error) process.exit(1);

const cr = await rpc(guest, 'create_room', { p_target: 150 });
ok(cr.msg.includes('host_only'), 'анонимный гость не может создать комнату', 'Ответ: ' + (cr.msg || 'без ошибки!'));

const sel = await guest.from('rooms').select('id');
ok(!sel.error && (sel.data ?? []).length === 0, 'гость не видит чужих комнат (RLS)');
const ins = await guest.from('rooms').insert({ code: 'HACK12', host_id: anon.data.user.id });
ok(!!ins.error, 'прямая запись в таблицу rooms запрещена', 'Права на таблицы выданы слишком широко.');

// ------------------------------------------------------------------ полная проверка
const hostEmail = env.CHECK_HOST_EMAIL;
const hostPass = env.CHECK_HOST_PASSWORD;
if (!hostEmail || !hostPass) {
  console.log(`\nБазовая проверка: ${passed} пройдено, ${failed} не пройдено.`);
  console.log('Для полной проверки (ведущий, два гостя, победа, Realtime) задайте CHECK_HOST_EMAIL и CHECK_HOST_PASSWORD.');
  process.exit(failed ? 1 : 0);
}

section('Ведущий и комната');
const host = newClient();
const li = await host.auth.signInWithPassword({ email: hostEmail, password: hostPass });
ok(!li.error, 'вход ведущего по почте и паролю', 'Создайте аккаунт на /host и подтвердите почту. Ошибка: ' + (li.error?.message ?? ''));
if (li.error) process.exit(1);

const room = await rpc(host, 'create_room', { p_target: 20 });
ok(!room.error && /^[A-Z2-9]{6}$/.test(room.data?.code ?? ''), `комната создана (код ${room.data?.code})`, room.msg);
if (room.error) process.exit(1);
const code = room.data.code;
const roomId = room.data.id;

section('Realtime');
let gotEvent = false;
const channel = host
  .channel(`check-${roomId}`)
  .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, () => {
    gotEvent = true;
  });
const subscribed = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(false), 8000);
  channel.subscribe((s) => {
    if (s === 'SUBSCRIBED') {
      clearTimeout(t);
      resolve(true);
    }
  });
});
ok(subscribed, 'подписка Realtime установлена', 'Проверьте, что включён Realtime для проекта.');

section('Гости');
const g2 = newClient();
const a2 = await g2.auth.signInAnonymously();
ok(!a2.error, 'второй гость вошёл анонимно');
const j1 = await rpc(guest, 'join_room', { p_code: code, p_name: '' });
const j2 = await rpc(g2, 'join_room', { p_code: code, p_name: 'Проверка' });
ok(j1.data?.me?.name === 'Гость 1', 'первый гость стал «Гость 1»', j1.msg);
ok(j2.data?.me?.name === 'Проверка', 'второй гость вошёл со своим именем', j2.msg);
const j1b = await rpc(guest, 'join_room', { p_code: code, p_name: 'Другое' });
ok(j1b.data?.players_count === 2 && j1b.data?.me?.name === 'Гость 1', 'повторный вход не создаёт дубликат', j1b.msg);
const hostSees = await host.from('players').select('name');
ok((hostSees.data ?? []).length === 2, 'ведущий видит обоих участников');
const guestSees = await guest.from('players').select('name');
ok((guestSees.data ?? []).length === 1, 'гость видит только себя');
const guestStart = await rpc(guest, 'start_game', { p_code: code });
ok(guestStart.msg.includes('not_host'), 'гость не может запустить игру');

section('Игра');
const st = await rpc(host, 'start_game', { p_code: code });
ok(st.data?.status === 'playing' && !!st.data?.go_at, 'игра запущена, время старта задал сервер', st.msg);
const early = await rpc(guest, 'submit_taps', { p_code: code, p_total: 5 });
ok(early.data?.accepted === false, 'во время отсчёта тапы не принимаются');
await sleep(4600);
const t1 = await rpc(guest, 'submit_taps', { p_code: code, p_total: 10 });
ok(t1.data?.accepted === true && t1.data.taps >= 1, `тапы принимаются (принято ${t1.data?.taps})`, t1.msg);
const t1b = await rpc(guest, 'submit_taps', { p_code: code, p_total: 10 });
ok(t1b.data?.taps === t1.data?.taps, 'повторная отправка не удваивает результат');
const board = await rpc(host, 'get_leaderboard', { p_code: code, p_limit: 10 });
ok(Array.isArray(board.data?.top) && board.data.top.length === 2, 'таблица лидеров работает', board.msg);
await sleep(1500);
const win = await rpc(g2, 'submit_taps', { p_code: code, p_total: 20 });
ok(win.data?.status === 'finished', 'набрав цель, игрок завершает игру', win.msg);
const fin = await rpc(host, 'get_room_state', { p_code: code });
ok(fin.data?.winner_name === 'Проверка', 'победитель записан');
await sleep(1000);
ok(gotEvent, 'Realtime доставил изменение комнаты ведущему', 'Realtime не прислал событие: проверьте публикацию supabase_realtime.');

section('Закрытие');
const cl = await rpc(host, 'close_room', { p_code: code });
ok(cl.data?.status === 'closed', 'комната закрыта', cl.msg);
const g3 = newClient();
await g3.auth.signInAnonymously();
const late = await rpc(g3, 'join_room', { p_code: code, p_name: 'Поздно' });
ok(late.msg.includes('room_closed'), 'в закрытую комнату войти нельзя');

await host.removeChannel(channel);
console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено. Тестовая комната ${code} закрыта.`);
process.exit(failed ? 1 : 0);
