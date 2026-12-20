import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, errorText, toApiError } from '../lib/api';
import { computePhase, countdownSeconds, useRoomState, useServerNow } from '../lib/hooks';
import { isConfigured, supabase } from '../lib/supabase';

type Stage = 'boot' | 'invalid' | 'closed' | 'name' | 'in' | 'error';

function Message({ emoji, title, text, action }: { emoji: string; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="guest center">
      <div className="g-emoji">{emoji}</div>
      <h1>{title}</h1>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

async function ensureSession(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session.user.id;
  const res = await supabase.auth.signInAnonymously();
  if (res.error || !res.data.user) throw res.error ?? new Error('anonymous sign-in failed');
  return res.data.user.id;
}

function Play({ code, uid }: { code: string; uid: string }) {
  const { state, error, offline, offset, refresh } = useRoomState(code, { pollMs: 2500 });
  const now = useServerNow(offset, 100);
  const phase = computePhase(state, now);
  const target = state?.target_taps ?? 150;

  const [local, setLocal] = useState(0);
  const [synced, setSynced] = useState(0);
  const localRef = useRef(0);
  const sentRef = useRef(0);
  const sendingRef = useRef(false);
  const roundRef = useRef<string | null>(null);
  localRef.current = local;

  const status = state?.status;
  const goAt = state?.go_at ?? null;
  const late = state?.me?.late ?? false;

  // Новый раунд — обнуляем локальный счёт.
  useEffect(() => {
    if (status === 'lobby') {
      roundRef.current = null;
      sentRef.current = 0;
      setLocal(0);
      setSynced(0);
    } else if (status === 'playing' && goAt !== roundRef.current) {
      roundRef.current = goAt;
      sentRef.current = 0;
      setLocal(0);
      setSynced(0);
    }
  }, [status, goAt]);

  // После обновления страницы подхватываем сохранённый на сервере счёт.
  useEffect(() => {
    const serverTaps = state?.me?.taps ?? 0;
    if (status === 'playing' && serverTaps > localRef.current) {
      setLocal(serverTaps);
      setSynced(serverTaps);
      sentRef.current = serverTaps;
    }
  }, [status, state?.me?.taps]);

  const flush = useCallback(async () => {
    if (sendingRef.current) return;
    const total = localRef.current;
    if (total <= sentRef.current) return;
    sendingRef.current = true;
    try {
      const r = await api.submitTaps(code, total);
      if (r.accepted) {
        sentRef.current = Math.max(sentRef.current, r.taps);
        setSynced(r.taps);
        // Сервер ограничил скорость — подгоняем локальный счёт, не теряя тапы, сделанные за время запроса.
        if (r.taps < total) setLocal((l) => r.taps + Math.max(0, l - total));
      }
      if (r.status !== 'playing') void refresh();
    } catch {
      /* соединение пропало: попробуем на следующем такте, результат не потеряется */
    } finally {
      sendingRef.current = false;
    }
  }, [code, refresh]);

  useEffect(() => {
    if (phase !== 'playing' || late) return;
    const id = setInterval(() => void flush(), 500);
    return () => clearInterval(id);
  }, [phase, late, flush]);

  useEffect(() => {
    if (phase === 'playing' && local >= target) void flush();
  }, [phase, local, target, flush]);

  const tap = () => {
    if (phase !== 'playing' || late || localRef.current >= target) return;
    setLocal((l) => Math.min(target, l + 1));
    if (navigator.vibrate) navigator.vibrate(6);
  };

  if (error?.code === 'room_not_found') {
    return <Message emoji="🤷" title="Комната не найдена" text={errorText(error.code)} />;
  }
  if (!state) {
    return (
      <div className="guest center">
        <div className="spinner" aria-label="Загрузка" />
      </div>
    );
  }

  const name = state.me?.name ?? 'Гость';
  const banner = offline ? <div className="banner warn">Нет соединения. Переподключаемся… Ваши тапы сохранены.</div> : null;

  if (phase === 'closed') {
    return (
      <>
        {banner}
        <Message emoji="🚪" title="Комната закрыта" text="Ведущий закрыл комнату. Спасибо за игру!" />
      </>
    );
  }

  if (phase === 'lobby') {
    return (
      <div className="guest center">
        {banner}
        <div className="g-emoji">🥃</div>
        <h1>Ты в игре, {name}!</h1>
        <p className="big-p">Ждём старта. Смотри на проектор.</p>
        <p className="muted">В комнате: {state.players_count}</p>
        <div className="how">
          <b>Как играть:</b> когда появится «ТАПАЙ!», жми на кнопку как можно быстрее. Кто первый наберёт {target} тапов — выпьет с боссом!
        </div>
      </div>
    );
  }

  if (late && phase !== 'finished') {
    return (
      <div className="guest center">
        {banner}
        <div className="g-emoji">⏳</div>
        <h1>Раунд уже идёт</h1>
        <p className="big-p">Ты присоединился после старта. Подожди следующий раунд — ведущий запустит его.</p>
      </div>
    );
  }

  if (phase === 'countdown') {
    const sec = countdownSeconds(state, now);
    return (
      <div className="guest center">
        {banner}
        <p className="big-p">Приготовься!</p>
        <div className="giant" key={sec}>
          {sec > 0 ? sec : 'ТАПАЙ!'}
        </div>
      </div>
    );
  }

  if (phase === 'playing') {
    const pct = Math.min(100, (local / target) * 100);
    const done = synced >= local;
    return (
      <div className="guest play">
        {banner}
        <div className="g-top">
          <span>{name}</span>
          <span className={done ? 'sync ok' : 'sync'}>{done ? '✓ принято' : 'отправка…'}</span>
        </div>
        <div className="g-count">
          {local}
          <small> / {target}</small>
        </div>
        <div className="g-bar">
          <div className="g-fill" style={{ width: `${pct}%` }} />
        </div>
        <button
          className="tap-btn"
          onPointerDown={(e) => {
            e.preventDefault();
            tap();
          }}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Тап"
        >
          ЖМИ!
        </button>
        {local >= target && <div className="g-hint">Готово! Ждём результата…</div>}
      </div>
    );
  }

  // finished
  const iWon = state.winner_id === uid;
  return (
    <div className="guest center">
      {banner}
      {state.winner_id ? (
        iWon ? (
          <>
            <div className="g-emoji">🏆</div>
            <h1>Ты победил!</h1>
            <p className="big-p">Иди выпивать с боссом на брудершафт! 🥃</p>
          </>
        ) : (
          <>
            <div className="g-emoji">🥃</div>
            <h1>Победил {state.winner_name}</h1>
            <p className="big-p">
              Твой результат: {state.me?.taps ?? local} тапов
              {state.me?.rank ? `, место ${state.me.rank}` : ''}
            </p>
          </>
        )
      ) : (
        <>
          <div className="g-emoji">🛑</div>
          <h1>Игра остановлена</h1>
          <p className="big-p">Ведущий остановил раунд.</p>
        </>
      )}
      <p className="muted">Ждём следующий раунд…</p>
    </div>
  );
}

export default function Join() {
  const { code = '' } = useParams();
  const roomCode = code.trim().toUpperCase();
  const [stage, setStage] = useState<Stage>('boot');
  const [uid, setUid] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const boot = useCallback(async () => {
    setStage('boot');
    setErr(null);
    if (!/^[A-Z0-9]{4,10}$/.test(roomCode)) {
      setStage('invalid');
      return;
    }
    try {
      setUid(await ensureSession());
    } catch {
      setErr('Не удалось подключиться. Проверьте интернет и попробуйте ещё раз.');
      setStage('error');
      return;
    }
    try {
      const peek = await api.peekRoom(roomCode);
      if (!peek.exists) setStage('invalid');
      else if (peek.joined) setStage('in');
      else if (peek.status === 'closed') setStage('closed');
      else setStage('name');
    } catch (e) {
      setErr(errorText(toApiError(e).code));
      setStage('error');
    }
  }, [roomCode]);

  useEffect(() => {
    if (isConfigured) void boot();
  }, [boot]);

  const join = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.joinRoom(roomCode, name);
      setStage('in');
    } catch (e2) {
      const apiErr = toApiError(e2);
      if (apiErr.code === 'room_closed') setStage('closed');
      else if (apiErr.code === 'room_not_found') setStage('invalid');
      else setErr(errorText(apiErr.code));
    } finally {
      setBusy(false);
    }
  };

  if (!isConfigured) {
    return <Message emoji="🔧" title="Игра ещё не настроена" text="Ведущему нужно подключить Supabase (см. README)." />;
  }
  if (stage === 'boot') {
    return (
      <div className="guest center">
        <div className="spinner" aria-label="Загрузка" />
      </div>
    );
  }
  if (stage === 'invalid') {
    return (
      <Message
        emoji="🔗"
        title="Неверная ссылка"
        text="Такой комнаты нет. Отсканируйте QR-код на проекторе ещё раз."
        action={
          <a className="btn ghost" href="/">
            Ввести код вручную
          </a>
        }
      />
    );
  }
  if (stage === 'closed') {
    return <Message emoji="🚪" title="Комната закрыта" text="Ведущий закрыл эту комнату — войти уже нельзя." />;
  }
  if (stage === 'error') {
    return (
      <Message
        emoji="📡"
        title="Нет соединения"
        text={err ?? 'Не получилось подключиться.'}
        action={
          <button className="btn primary" onClick={() => void boot()}>
            Повторить
          </button>
        }
      />
    );
  }
  if (stage === 'name') {
    return (
      <form className="guest center" onSubmit={join}>
        <div className="g-emoji">🥃</div>
        <h1>Кто первый выпьет с боссом</h1>
        <p className="muted">Комната {roomCode}</p>
        <label className="g-label">
          Как тебя зовут?
          <input
            autoFocus
            maxLength={24}
            placeholder="Имя (или оставь пустым)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {err && <div className="note warn">{err}</div>}
        <button className="btn primary big" disabled={busy}>
          {busy ? 'Входим…' : 'Войти в игру'}
        </button>
      </form>
    );
  }
  return <Play code={roomCode} uid={uid} />;
}
