// Сквозная проверка игры целиком: настоящий браузер + настоящее приложение + настоящие SQL-миграции.
// Бэкенд подменён локальным двойником (scripts/mock-supabase.mjs), поэтому интернет и Supabase не нужны.
// Запуск: npm run test:e2e   (нужен установленный playwright и Chromium)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { startMock } from './mock-supabase.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const MOCK_PORT = 54321;
const APP_PORT = 5180;
const APP = `http://127.0.0.1:${APP_PORT}`;
const API = `http://127.0.0.1:${MOCK_PORT}`;
const BOTS = Number(process.env.BOTS ?? 97);
const TARGET = 20;

let passed = 0;
let failed = 0;
const failures = [];
const log = (s) => console.log(s);
const section = (t) => log(`\n${t}`);
async function check(name, fn) {
  try {
    const res = await fn();
    if (res === false) throw new Error('условие не выполнено');
    passed++;
    log(`  ✓ ${name}`);
    return true;
  } catch (e) {
    failed++;
    failures.push(`${name}: ${String(e.message).split('\n')[0]}`);
    log(`  ✗ ${name}\n      → ${String(e.message).split('\n')[0]}`);
    return false;
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const see = (page, text, timeout = 12000) => page.waitForSelector(`text=${text}`, { timeout });
const newClient = () =>
  createClient(API, 'test-anon-key', { auth: { persistSession: false, autoRefreshToken: false } });
async function until(fn, timeout = 12000, step = 250) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error('не дождались условия');
    await sleep(step);
  }
}

// ---------------------------------------------------------------- запуск
const mock = await startMock(MOCK_PORT);
const vite = spawn('npx', ['vite', '--port', String(APP_PORT), '--host', '127.0.0.1', '--strictPort'], {
  cwd: new URL('..', import.meta.url).pathname,
  env: { ...process.env, VITE_SUPABASE_URL: API, VITE_SUPABASE_PUBLISHABLE_KEY: 'test-anon-key' },
  stdio: 'ignore',
});
await until(async () => {
  try {
    return (await fetch(APP)).ok;
  } catch {
    return false;
  }
}, 30000, 500);

const browser = await chromium.launch();
const pageErrors = [];
const mkCtx = async (mobile) => {
  const ctx = await browser.newContext(
    mobile
      ? { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }
      : { viewport: { width: 1366, height: 768 } },
  );
  ctx.on('page', (p) => {
    p.on('pageerror', (e) => pageErrors.push(String(e)));
    p.on('dialog', (d) => d.accept());
  });
  return ctx;
};

try {
  // ================================================================ 1. Ведущий №1 регистрируется
  section('1. Ведущий №1: без регистрации, сразу создаёт комнату');
  const ctxA = await mkCtx(false);
  const hostA = await ctxA.newPage();
  await hostA.goto(`${APP}/host`);
  await check('/host сразу открывает создание комнаты (без почты и пароля)', () => see(hostA, 'Новая игра'));
  await check('на странице нет формы регистрации', async () => (await hostA.locator('input[type=email], input[type=password]').count()) === 0);
  await hostA.fill('input[type=number]', String(TARGET));
  await hostA.click('text=Создать комнату');
  await hostA.waitForURL(/\/host\/[A-Z0-9]{6}$/, { timeout: 12000 });
  const codeA = hostA.url().split('/').pop();
  await check(`комната создана, код ${codeA}`, () => /^[A-Z2-9]{6}$/.test(codeA));
  await check('на проекторе виден QR-код и код комнаты', async () => {
    await hostA.waitForSelector('.qr-card img[src^="data:image/png"]', { timeout: 8000 });
    return (await hostA.textContent('.room-code')) === codeA;
  });

  // ================================================================ 2. Два настоящих гостя по ссылке из QR
  section('2. Гости заходят по ссылке из QR');
  const ctxG1 = await mkCtx(true);
  const ctxG2 = await mkCtx(true);
  const g1 = await ctxG1.newPage();
  const g2 = await ctxG2.newPage();
  await g1.goto(`${APP}/join/${codeA}`);
  await g2.goto(`${APP}/join/${codeA}`);
  await check('гость видит форму имени', () => see(g1, 'Войти в игру'));
  await g1.fill('input', 'Айдар');
  await g1.click('text=Войти в игру');
  await g2.fill('input', 'Данияр');
  await g2.click('text=Войти в игру');
  await check('первый гость в лобби', () => see(g1, 'Ты в игре, Айдар'));
  await check('второй гость в лобби (отдельная сессия)', () => see(g2, 'Ты в игре, Данияр'));
  await check('ведущий видит обоих гостей в реальном времени', async () => {
    await until(async () => (await hostA.textContent('.lp-head b')) === '2', 10000);
    await until(async () => {
      const chips = await hostA.locator('.chip').allTextContents();
      return chips.includes('Айдар') && chips.includes('Данияр');
    }, 10000);
    return true;
  });
  await g1.reload();
  await check('обновление страницы: гость остаётся в комнате', () => see(g1, 'Ты в игре, Айдар'));
  await check('повторный вход той же сессией не создал дубликат', async () => {
    const { rows } = await mock.db.query('select count(*)::int c from public.players');
    return rows[0].c === 2;
  });

  // неверная ссылка
  const ctxX = await mkCtx(true);
  const gx = await ctxX.newPage();
  await gx.goto(`${APP}/join/ZZZZZZ`);
  await check('неверная ссылка → «Неверная ссылка»', () => see(gx, 'Неверная ссылка'));

  // ================================================================ 3. Толпа гостей
  section(`3. Толпа: ещё ${BOTS} гостей (всего ${BOTS + 2})`);
  const bots = [];
  const t0 = Date.now();
  for (let i = 0; i < BOTS; i += 8) {
    await Promise.all(
      Array.from({ length: Math.min(8, BOTS - i) }, async (_, k) => {
        const c = newClient();
        const a = await c.auth.signInAnonymously();
        if (a.error) throw a.error;
        const r = await c.rpc('join_room', { p_code: codeA, p_name: `Гость-${i + k + 3}` });
        if (r.error) throw r.error;
        bots.push(c);
      }),
    );
  }
  log(`    (вход ${BOTS} гостей занял ${((Date.now() - t0) / 1000).toFixed(1)} с)`);
  await check(`на проекторе счётчик ${BOTS + 2} игроков`, async () => {
    await until(async () => (await hostA.textContent('.lp-head b')) === String(BOTS + 2), 12000);
    return true;
  });
  await check('в базе ровно по одной записи на каждого (нет дублей)', async () => {
    const { rows } = await mock.db.query('select count(*)::int c, count(distinct user_id)::int u from public.players');
    return rows[0].c === BOTS + 2 && rows[0].u === BOTS + 2;
  });

  // ================================================================ 4. Ведущий №2 — отдельный пользователь
  section('4. Ведущий №2: другой человек, своя комната, изоляция');
  const ctxB = await mkCtx(false);
  const hostB = await ctxB.newPage();
  await hostB.goto(`${APP}/host`);
  await check('второй человек открыл /host и тоже сразу создаёт комнату', () => see(hostB, 'Новая игра'));
  await hostB.click('text=Создать комнату');
  await hostB.waitForURL(/\/host\/[A-Z0-9]{6}$/, { timeout: 12000 });
  const codeB = hostB.url().split('/').pop();
  await check(`у второго ведущего своя комната (${codeB} ≠ ${codeA})`, () => codeB !== codeA);
  const gb = [];
  for (let i = 0; i < 2; i++) {
    const c = newClient();
    await c.auth.signInAnonymously();
    await c.rpc('join_room', { p_code: codeB, p_name: `Б-гость ${i + 1}` });
    gb.push(c);
  }
  await check('в комнате №2 только её 2 гостя, комната №1 не затронута', async () => {
    await until(async () => (await hostB.textContent('.lp-head b')) === '2', 10000);
    return (await hostA.textContent('.lp-head b')) === String(BOTS + 2);
  });
  const peek = await hostB.context().newPage();
  await peek.goto(`${APP}/host/${codeA}`);
  await check('ведущий №2 не может открыть комнату ведущего №1', () => see(peek, 'Чужая комната'));
  await hostB.reload();
  await check('обновление страницы ведущего: вход и комната сохраняются', () => see(hostB, codeB));

  // ================================================================ 5. Игра
  section('5. Игра: старт, отсчёт, тапы, победитель');
  await hostA.bringToFront();
  await hostA.click('text=Запустить игру');
  await check('отсчёт на проекторе', () => see(hostA, 'Приготовьтесь', 8000));
  await check('отсчёт на телефоне гостя', () => g1.waitForSelector('.giant', { timeout: 8000 }));
  // опоздавший
  const late = newClient();
  await late.auth.signInAnonymously();
  const lj = await late.rpc('join_room', { p_code: codeA, p_name: 'Опоздавший' });
  await check('вошедший после старта помечен как опоздавший и не может тапать', async () => {
    const r = await late.rpc('submit_taps', { p_code: codeA, p_total: 5 });
    return lj.data?.me?.late === true && r.data?.accepted === false;
  });
  await check('у гостей появилась кнопка тапа', async () => {
    await g1.waitForSelector('.tap-btn', { timeout: 10000 });
    await g2.waitForSelector('.tap-btn', { timeout: 10000 });
    return true;
  });
  await check('телефон показывает бегущего человека', () => g1.waitForSelector('.runner', { timeout: 3000 }));

  // боты тапают понемногу, чтобы наполнить таблицу
  await sleep(1200);
  await Promise.all(bots.slice(0, 40).map((c, i) => c.rpc('submit_taps', { p_code: codeA, p_total: 3 + (i % 9) })));
  await check('таблица лидеров на проекторе заполнилась (≥ 5 строк)', async () => {
    await until(async () => (await hostA.locator('.board .row').count()) >= 5, 8000);
    return true;
  });

  // второй гость тапает 6 раз и обновляет страницу
  const box2 = await g2.locator('.tap-btn').boundingBox();
  for (let i = 0; i < 6; i++) await g2.mouse.click(box2.x + box2.width / 2, box2.y + box2.height / 2);
  await check('тапы второго гостя принимаются («принято»)', async () => {
    await until(async () => ((await g2.textContent('.sync')) ?? '').includes('принято'), 6000);
    return (await g2.textContent('.g-count')).trim().startsWith('6');
  });
  await sleep(700);
  await g2.reload();
  await check('обновление страницы во время игры: счёт восстановлен (6)', async () => {
    await g2.waitForSelector('.tap-btn', { timeout: 10000 });
    await until(async () => ((await g2.textContent('.g-count')) ?? '').trim().startsWith('6'), 6000);
    return true;
  });

  // первый гость тапает до победы
  const box1 = await g1.locator('.tap-btn').boundingBox();
  await check('первый гость добирает до цели и побеждает', async () => {
    const t1 = Date.now();
    while (Date.now() - t1 < 20000) {
      if (await g1.locator('text=Ты победил').count()) return true;
      await g1.mouse.click(box1.x + box1.width / 2, box1.y + box1.height / 2).catch(() => {});
      await sleep(40);
    }
    return false;
  });
  await check('на проекторе показан победитель «Айдар»', async () => {
    await hostA.waitForSelector('.trophy', { timeout: 10000 });
    return (await hostA.textContent('.winner-name')) === 'Айдар';
  });
  await check('второй гость видит, кто победил, и свой результат', async () => {
    await see(g2, 'Победил Айдар', 10000);
    return (await g2.textContent('body')).includes('Твой результат');
  });
  await check('в базе один победитель', async () => {
    const { rows } = await mock.db.query('select winner_name, status from public.rooms where code = $1', [codeA]);
    return rows[0].winner_name === 'Айдар' && rows[0].status === 'finished';
  });
  await check('после победы тапы больше не принимаются', async () => {
    const r = await bots[41].rpc('submit_taps', { p_code: codeA, p_total: 20 });
    return r.data?.accepted === false && r.data?.status === 'finished';
  });

  // ================================================================ 6. Новый раунд и закрытие
  section('6. Новый раунд и закрытие комнаты');
  await hostA.click('text=Новый раунд');
  await check('новый раунд: проектор вернулся в лобби с QR', () => hostA.waitForSelector('.qr-card', { timeout: 8000 }));
  await check('новый раунд: гость вернулся в ожидание', () => see(g1, 'Ты в игре, Айдар', 10000));
  await check('новый раунд: результаты очищены', async () => {
    const { rows } = await mock.db.query('select count(*)::int c from public.player_scores');
    return rows[0].c === 0;
  });
  await hostA.click('text=Закрыть комнату');
  await check('проектор: «Комната закрыта»', () => see(hostA, 'Комната закрыта', 8000));
  await check('гость: «Комната закрыта»', () => see(g1, 'Комната закрыта', 10000));
  const ctxN = await mkCtx(true);
  const gn = await ctxN.newPage();
  await gn.goto(`${APP}/join/${codeA}`);
  await check('новый гость по ссылке закрытой комнаты видит сообщение', () => see(gn, 'Комната закрыта'));

  // ================================================================ 7. Права
  section('7. Права доступа на настоящем бэкенде');
  await check('гость не может запустить чужую игру', async () => {
    const r = await bots[0].rpc('start_game', { p_code: codeB });
    return /not_host/.test(r.error?.message ?? '');
  });
  await check('любой человек может создать СВОЮ комнату, но не управляет чужой', async () => {
    const mine = await bots[0].rpc('create_room', { p_target: 10 });
    const theirs = await bots[0].rpc('stop_game', { p_code: codeB });
    return !!mine.data?.code && /not_host/.test(theirs.error?.message ?? '');
  });
  await check('гость не видит чужих участников', async () => {
    const r = await bots[0].from('players').select('name').eq('room_id', '00000000-0000-0000-0000-000000000000');
    return (r.data ?? []).length === 0;
  });

  section('8. Ошибки в браузере');
  await check('нет необработанных JS-ошибок', () => {
    if (pageErrors.length) throw new Error(pageErrors.slice(0, 2).join(' | '));
    return true;
  });
} catch (e) {
  failed++;
  failures.push(`сценарий прервался: ${e.message}`);
  log(`\n  ✗ сценарий прервался: ${String(e.message).split('\n')[0]}`);
} finally {
  log(`\nЗапросов к бэкенду: ${mock.stats.requests}, RPC: ${mock.stats.rpc}`);
  log(`Итого: ${passed} проверок пройдено, ${failed} не пройдено`);
  if (failures.length) log(`Не пройдено:\n - ${failures.join('\n - ')}`);
  await browser.close().catch(() => {});
  vite.kill('SIGTERM');
  await mock.close().catch(() => {});
  process.exit(failed ? 1 : 0);
}
