// Локальный двойник Supabase для проверки без интернета.
// Auth (анонимный вход, регистрация и вход по почте) и REST (RPC и чтение players) работают
// поверх настоящего Postgres (PGlite) с вашими настоящими миграциями из supabase/migrations.
// Realtime не поддерживается: приложение в этом случае опрашивает базу (как при потере связи).
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

export async function startMock(port = 54321) {
  const db = new PGlite();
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
  const dir = join(root, 'supabase', 'migrations');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'));
  }

  // Один запрос к базе за раз: у PGlite одно соединение.
  let queue = Promise.resolve();
  const exclusive = (fn) => {
    const r = queue.then(fn, fn);
    queue = r.catch(() => {});
    return r;
  };

  const users = new Map(); // email -> { id, password }
  const byId = new Map(); // id -> { id, email, anon }
  const stats = { requests: 0, rpc: 0, errors: 0 };

  const makeSession = (u) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
      sub: u.id, role: 'authenticated', is_anonymous: u.anon, email: u.email ?? null, exp,
    })}.sig`;
    return {
      access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: `r-${u.id}`,
      user: {
        id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email ?? '', is_anonymous: u.anon,
        app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString(),
      },
    };
  };

  const claimsFrom = (req) => {
    const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    const parts = auth.split('.');
    if (parts.length !== 3) return null; // публичный ключ без входа: роль anon
    try {
      const p = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      return p.sub ? { sub: p.sub, role: 'authenticated', is_anonymous: !!p.is_anonymous } : null;
    } catch {
      return null;
    }
  };

  const runAs = (claims, fn) =>
    exclusive(async () => {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claims', $1, false)", [claims ? JSON.stringify(claims) : '']);
      await db.exec(claims ? 'set role authenticated' : 'set role anon');
      try {
        return await fn();
      } finally {
        await db.exec('reset role');
      }
    });

  const server = http.createServer((req, res) => {
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': '*',
      'access-control-expose-headers': '*',
    };
    const send = (status, body) => {
      res.writeHead(status, { ...cors, 'content-type': 'application/json' });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }
    stats.requests++;
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      let body = {};
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        body = {};
      }
      try {
        // ---------------- Auth ----------------
        if (url.pathname === '/auth/v1/signup' && req.method === 'POST') {
          if (body.email) {
            const email = String(body.email).trim().toLowerCase();
            if (!/^\S+@\S+\.\S+$/.test(email)) return send(400, { code: 400, error_code: 'email_address_invalid', msg: 'Unable to validate email address: invalid format' });
            if (String(body.password ?? '').length < 6) return send(422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
            if (users.has(email)) return send(422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' });
            const u = { id: randomUUID(), email, anon: false };
            users.set(email, { id: u.id, password: body.password });
            byId.set(u.id, u);
            await exclusive(() => db.query('insert into auth.users (id) values ($1)', [u.id]));
            return send(200, makeSession(u));
          }
          const u = { id: randomUUID(), email: null, anon: true };
          byId.set(u.id, u);
          await exclusive(() => db.query('insert into auth.users (id) values ($1)', [u.id]));
          return send(200, makeSession(u));
        }
        if (url.pathname === '/auth/v1/token' && req.method === 'POST') {
          const grant = url.searchParams.get('grant_type');
          if (grant === 'password') {
            const email = String(body.email ?? '').trim().toLowerCase();
            const rec = users.get(email);
            if (!rec || rec.password !== body.password) {
              return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
            }
            return send(200, makeSession(byId.get(rec.id)));
          }
          if (grant === 'refresh_token') {
            const id = String(body.refresh_token ?? '').replace(/^r-/, '');
            const u = byId.get(id);
            return u ? send(200, makeSession(u)) : send(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
          }
        }
        if (url.pathname === '/auth/v1/logout') return send(204);
        if (url.pathname === '/auth/v1/user') {
          const c = claimsFrom(req);
          const u = c && byId.get(c.sub);
          return u ? send(200, makeSession(u).user) : send(401, { msg: 'invalid token' });
        }

        // ---------------- REST: RPC ----------------
        const rpcMatch = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
        if (rpcMatch && req.method === 'POST') {
          stats.rpc++;
          const keys = Object.keys(body);
          if (!keys.every((k) => /^[a-z_]+$/.test(k))) return send(400, { message: 'bad args' });
          const sql = `select public.${rpcMatch[1]}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
          try {
            const out = await runAs(claimsFrom(req), () => db.query(sql, keys.map((k) => body[k])));
            return send(200, out.rows[0].r);
          } catch (e) {
            stats.errors++;
            const msg = String(e.message);
            return send(/permission denied/.test(msg) ? 403 : 400, { code: /permission denied/.test(msg) ? '42501' : 'P0001', message: msg, details: null, hint: null });
          }
        }

        // ---------------- REST: чтение таблиц (с RLS) ----------------
        const tbl = url.pathname.match(/^\/rest\/v1\/(players|rooms)$/);
        if (tbl && req.method === 'GET') {
          const eq = (k) => (url.searchParams.get(k) ?? '').replace(/^eq\./, '');
          let sql;
          let params = [];
          if (tbl[1] === 'players') {
            sql = 'select name, late from public.players where room_id = $1 order by joined_at asc limit 500';
            params = [eq('room_id')];
          } else {
            sql = 'select id from public.rooms';
          }
          try {
            const out = await runAs(claimsFrom(req), () => db.query(sql, params));
            return send(200, out.rows);
          } catch (e) {
            return send(403, { code: '42501', message: String(e.message) });
          }
        }
        return send(404, { message: 'not found in mock' });
      } catch (e) {
        stats.errors++;
        return send(500, { message: String(e.message) });
      }
    });
  });
  // Realtime (websocket) не поддерживается — закрываем, приложение переходит на опрос.
  server.on('upgrade', (_req, socket) => socket.destroy());
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { port, db, stats, close: () => new Promise((r) => server.close(r)) };
}

if (process.argv[1] && process.argv[1].endsWith('mock-supabase.mjs')) {
  const m = await startMock(Number(process.env.PORT ?? 54321));
  console.log(`Локальный двойник Supabase: http://127.0.0.1:${m.port}`);
}
