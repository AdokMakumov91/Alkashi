import { useEffect, useRef, useState } from 'react';
import ProjectorView from '../components/ProjectorView';
import type { LeaderRow } from '../lib/api';
import type { Phase } from '../lib/hooks';

// ДЕМО-РЕЖИМ: всё работает локально в браузере, без Supabase. Игроки — боты.
// Нужен, чтобы посмотреть проектор и оформление до подключения сервера.

const NAMES = [
  'Айгерим', 'Данияр', 'Марина', 'Тимур', 'Олег', 'Жанна', 'Руслан', 'Алина', 'Сергей', 'Динара',
  'Кирилл', 'Асем', 'Николай', 'Мадина', 'Артём', 'Света', 'Бекзат', 'Ольга', 'Ерлан', 'Юля',
  'Нурлан', 'Катя', 'Азамат', 'Лена', 'Игорь', 'Салтанат', 'Павел', 'Камила', 'Денис', 'Вика',
];
const TARGET = 150;

interface Bot {
  id: string;
  name: string;
  speed: number;
  taps: number;
  at: number;
}

function makeBots(n: number): Bot[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `bot-${i}`,
    name: `${NAMES[i % NAMES.length]}${i >= NAMES.length ? ` ${Math.floor(i / NAMES.length) + 1}` : ''}`,
    speed: 4 + Math.random() * 5,
    taps: 0,
    at: 0,
  }));
}

export default function Demo() {
  const [phase, setPhase] = useState<Phase>('lobby');
  const [count, setCount] = useState(3);
  const [bots, setBots] = useState<Bot[]>(() => makeBots(12));
  const [winner, setWinner] = useState<Bot | null>(null);
  const botsRef = useRef(bots);
  botsRef.current = bots;

  // Боты «заходят» в лобби.
  useEffect(() => {
    if (phase !== 'lobby') return;
    const id = setInterval(() => {
      setBots((b) => (b.length >= 100 ? b : [...b, ...makeBots(b.length + 3).slice(b.length)]));
    }, 600);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'countdown') return;
    setCount(3);
    const id = setInterval(() => {
      setCount((c) => {
        if (c <= 1) {
          clearInterval(id);
          setTimeout(() => setPhase('playing'), 700);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'playing') return;
    const t0 = Date.now();
    const id = setInterval(() => {
      const elapsed = (Date.now() - t0) / 1000;
      const next = botsRef.current.map((b) => ({
        ...b,
        taps: Math.min(TARGET, Math.floor(b.speed * elapsed * (0.85 + Math.random() * 0.3))),
        at: b.at,
      }));
      const win = next.filter((b) => b.taps >= TARGET).sort((a, b) => b.speed - a.speed)[0];
      setBots(next);
      if (win) {
        setWinner(win);
        setPhase('finished');
        clearInterval(id);
      }
    }, 250);
    return () => clearInterval(id);
  }, [phase]);

  const board: LeaderRow[] = [...bots]
    .sort((a, b) => b.taps - a.taps || a.name.localeCompare(b.name))
    .slice(0, 10)
    .map((b, i) => ({ user_id: b.id, name: b.name, taps: b.taps, rank: i + 1 }));

  const reset = () => {
    setBots((b) => b.map((x) => ({ ...x, taps: 0 })));
    setWinner(null);
    setPhase('lobby');
  };

  const controls = (
    <>
      {phase === 'lobby' && (
        <button className="btn primary big" onClick={() => setPhase('countdown')}>
          ▶ Запустить игру
        </button>
      )}
      {phase === 'finished' && (
        <button className="btn primary big" onClick={reset}>
          ↻ Новый раунд
        </button>
      )}
      <a className="btn ghost" href="/">
        На главную
      </a>
    </>
  );

  return (
    <ProjectorView
      demo
      phase={phase}
      roomCode="DEMO42"
      joinUrl={`${window.location.origin}/join/DEMO42`}
      players={bots.map((b) => ({ name: b.name, late: false }))}
      playersCount={bots.length}
      board={board}
      target={TARGET}
      countdown={count}
      winnerId={winner?.id ?? null}
      winnerName={winner?.name ?? null}
      controls={controls}
    />
  );
}
