import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import ProjectorView from '../components/ProjectorView';
import { api, errorText, fetchPlayers, Leaderboard, toApiError } from '../lib/api';
import { computePhase, countdownSeconds, useRoomState, useServerNow } from '../lib/hooks';
import { isConfigured, supabase } from '../lib/supabase';

const LAST_ROOM_KEY = 'boss-shots-last-room';

function NotConfigured() {
  return (
    <div className="page center">
      <div className="card">
        <h1>Supabase не подключён</h1>
        <p>
          Скопируйте <code>.env.example</code> в <code>.env.local</code>, впишите{' '}
          <code>VITE_SUPABASE_URL</code> и <code>VITE_SUPABASE_ANON_KEY</code> и перезапустите{' '}
          <code>npm run dev</code>.
        </p>
        <a className="btn ghost" href="/demo">
          Посмотреть демо-режим
        </a>
      </div>
    </div>
  );
}

function LoginForm() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/host` },
        });
        if (error) throw error;
        if (!data.session) setMsg('Аккаунт создан. Подтвердите почту по ссылке из письма и войдите.');
      }
    } catch (err) {
      const text = err && typeof err === 'object' && 'message' in err ? String((err as { message: string }).message) : '';
      if (/invalid login/i.test(text)) setMsg('Неверная почта или пароль.');
      else if (/already registered/i.test(text)) setMsg('Эта почта уже зарегистрирована — войдите.');
      else if (/password/i.test(text)) setMsg('Пароль должен быть не короче 6 символов.');
      else if (/fetch|network/i.test(text)) setMsg('Нет соединения с сервером.');
      else setMsg(text || 'Не удалось войти.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page center">
      <form className="card" onSubmit={submit}>
        <h1>Вход для ведущего</h1>
        <label>
          Почта
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Пароль
          <input
            type="password"
            required
            minLength={6}
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {msg && <div className="note warn">{msg}</div>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Подождите…' : mode === 'in' ? 'Войти' : 'Создать аккаунт'}
        </button>
        <button type="button" className="btn link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'Нет аккаунта? Создать' : 'Уже есть аккаунт? Войти'}
        </button>
      </form>
    </div>
  );
}

function CreateRoom({ onSignOut }: { onSignOut: () => void }) {
  const navigate = useNavigate();
  const [target, setTarget] = useState(150);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  let last: string | null = null;
  try {
    last = localStorage.getItem(LAST_ROOM_KEY);
  } catch {
    last = null;
  }

  const create = async () => {
    setBusy(true);
    setErr(null);
    try {
      const room = await api.createRoom(target);
      try {
        localStorage.setItem(LAST_ROOM_KEY, room.code);
      } catch {
        /* хранилище недоступно — не страшно */
      }
      navigate(`/host/${room.code}`);
    } catch (e) {
      setErr(errorText(toApiError(e).code));
      setBusy(false);
    }
  };

  return (
    <div className="page center">
      <div className="card">
        <h1>Новая игра</h1>
        <label>
          Сколько тапов нужно для победы
          <input
            type="number"
            min={10}
            max={1000}
            value={target}
            onChange={(e) => setTarget(Math.max(10, Math.min(1000, Number(e.target.value) || 150)))}
          />
        </label>
        {err && <div className="note warn">{err}</div>}
        <button className="btn primary big" onClick={create} disabled={busy}>
          {busy ? 'Создаём…' : 'Создать комнату'}
        </button>
        {last && (
          <button className="btn ghost" onClick={() => navigate(`/host/${last}`)}>
            Вернуться в комнату {last}
          </button>
        )}
        <button className="btn link" onClick={onSignOut}>
          Выйти из аккаунта
        </button>
      </div>
    </div>
  );
}

function HostRoom({ code }: { code: string }) {
  const navigate = useNavigate();
  const { state, error, offline, offset, refresh } = useRoomState(code, { pollMs: 3000 });
  const now = useServerNow(offset);
  const phase = computePhase(state, now);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [players, setPlayers] = useState<{ name: string; late: boolean }[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const roomId = state?.id;
  const joinUrl = `${window.location.origin}/join/${code}`;

  // Таблица лидеров: чаще во время игры, реже в остальное время.
  const loadBoard = useCallback(async () => {
    try {
      setBoard(await api.getLeaderboard(code, 10));
    } catch {
      /* ошибка соединения покажет основной опрос */
    }
  }, [code]);

  useEffect(() => {
    if (!roomId) return;
    void loadBoard();
    const id = setInterval(() => void loadBoard(), phase === 'playing' ? 800 : 2500);
    return () => clearInterval(id);
  }, [roomId, phase, loadBoard]);

  // Список игроков в лобби: Realtime по таблице players + запасной опрос.
  useEffect(() => {
    if (!roomId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      fetchPlayers(roomId)
        .then(setPlayers)
        .catch(() => undefined);
    };
    const debounced = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, 300);
    };
    load();
    const poll = setInterval(load, 4000);
    const channel = supabase
      .channel(`players-${roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${roomId}` }, debounced)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [roomId]);

  // Как только отсчёт закончился или игра завершилась — сразу обновляем состояние.
  useEffect(() => {
    if (phase === 'finished') void refresh();
  }, [phase, refresh]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setToast(null);
    try {
      await fn();
      await refresh();
      await loadBoard();
    } catch (e) {
      setToast(errorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
    } catch {
      window.prompt('Скопируйте ссылку:', joinUrl);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };

  if (error && !state) {
    const mine = error.code === 'not_member';
    return (
      <div className="page center">
        <div className="card">
          <h1>{mine ? 'Чужая комната' : 'Комната не найдена'}</h1>
          <p>{mine ? 'Эта комната принадлежит другому ведущему.' : errorText(error.code)}</p>
          <button className="btn primary" onClick={() => navigate('/host')}>
            Создать новую комнату
          </button>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="page center">
        <div className="spinner" aria-label="Загрузка" />
      </div>
    );
  }

  const controls = (
    <>
      {phase === 'lobby' && (
        <button className="btn primary big" disabled={busy || state.players_count === 0} onClick={() => act(() => api.startGame(code))}>
          ▶ Запустить игру
        </button>
      )}
      {(phase === 'countdown' || phase === 'playing') && (
        <button className="btn danger" disabled={busy} onClick={() => act(() => api.stopGame(code))}>
          ■ Остановить
        </button>
      )}
      {phase === 'finished' && (
        <button className="btn primary big" disabled={busy} onClick={() => act(() => api.resetGame(code))}>
          ↻ Новый раунд
        </button>
      )}
      {phase !== 'closed' && (
        <button className="btn ghost" onClick={copy}>
          {copied ? '✓ Ссылка скопирована' : 'Скопировать ссылку'}
        </button>
      )}
      <button className="btn ghost" onClick={fullscreen}>
        На весь экран
      </button>
      {phase !== 'closed' ? (
        <button
          className="btn ghost"
          disabled={busy}
          onClick={() => {
            if (window.confirm('Закрыть комнату? Новые игроки не смогут войти.')) void act(() => api.closeRoom(code));
          }}
        >
          Закрыть комнату
        </button>
      ) : (
        <button className="btn primary" onClick={() => navigate('/host')}>
          Новая комната
        </button>
      )}
      {toast && <span className="toast">{toast}</span>}
    </>
  );

  return (
    <ProjectorView
      phase={phase}
      roomCode={state.code}
      joinUrl={joinUrl}
      players={players}
      playersCount={state.players_count}
      board={board?.top ?? []}
      target={state.target_taps}
      countdown={countdownSeconds(state, now)}
      winnerId={state.winner_id}
      winnerName={state.winner_name}
      banner={offline ? 'Потеряно соединение с сервером. Переподключаемся…' : null}
      controls={controls}
    />
  );
}

export default function Host() {
  const { code } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!isConfigured) return;
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!isConfigured) return <NotConfigured />;
  if (session === undefined) {
    return (
      <div className="page center">
        <div className="spinner" aria-label="Загрузка" />
      </div>
    );
  }

  const loggedIn = session && !session.user.is_anonymous;
  if (!loggedIn) return <LoginForm />;

  if (!code) {
    return (
      <CreateRoom
        onSignOut={() => {
          void supabase.auth.signOut().then(() => navigate('/host'));
        }}
      />
    );
  }
  return <HostRoom code={code.toUpperCase()} />;
}
