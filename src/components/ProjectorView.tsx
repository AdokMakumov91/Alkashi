import { ReactNode, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { LeaderRow } from '../lib/api';
import type { Phase } from '../lib/hooks';
import Leaderboard from './Leaderboard';
import Scene from './Scene';

interface Props {
  phase: Phase;
  roomCode: string;
  joinUrl: string;
  players: { name: string; late: boolean }[];
  playersCount: number;
  board: LeaderRow[];
  target: number;
  countdown: number;
  winnerId: string | null;
  winnerName: string | null;
  demo?: boolean;
  banner?: string | null;
  controls: ReactNode;
}

export default function ProjectorView({
  phase,
  roomCode,
  joinUrl,
  players,
  playersCount,
  board,
  target,
  countdown,
  winnerId,
  winnerName,
  demo,
  banner,
  controls,
}: Props) {
  const [qr, setQr] = useState('');

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(joinUrl, {
      width: 720,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#140709', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => {
        if (!cancelled) setQr('');
      });
    return () => {
      cancelled = true;
    };
  }, [joinUrl]);

  const leader = board[0];
  const progress =
    phase === 'finished' && winnerId ? 1 : leader ? Math.min(1, leader.taps / target) : 0;

  return (
    <div className="projector">
      <header className="p-title">
        <h1>
          Кто первый выпьет <span>с боссом</span>
        </h1>
        {demo && <span className="demo-badge">ДЕМО-РЕЖИМ · без сервера, игроки — боты</span>}
      </header>

      {banner && <div className="banner warn">{banner}</div>}

      <main className={`p-grid p-${phase}`}>
        <section className="p-stage">
          <Scene phase={phase} progress={progress} leaderName={leader?.name} />

          {phase === 'countdown' && (
            <div className="overlay">
              <div className="count" key={countdown}>
                {countdown > 0 ? countdown : 'ТАПАЙ!'}
              </div>
              <div className="sub">Приготовьтесь! Тапайте по экрану телефона</div>
            </div>
          )}

          {phase === 'playing' && (
            <div className="goal">
              Первый, кто набьёт <b>{target}</b> тапов, выпьет с боссом!
            </div>
          )}

          {phase === 'finished' && (
            <div className="overlay winner-overlay">
              {winnerName ? (
                <>
                  <div className="trophy">🏆</div>
                  <div className="winner-name">{winnerName}</div>
                  <div className="sub">выпивает с боссом на брудершафт!</div>
                </>
              ) : (
                <div className="winner-name small">Игра остановлена ведущим</div>
              )}
            </div>
          )}

          {phase === 'closed' && (
            <div className="overlay">
              <div className="winner-name small">Комната закрыта</div>
            </div>
          )}
        </section>

        <aside className="p-side">
          {phase === 'lobby' ? (
            <>
              <div className="qr-card">
                {qr ? <img src={qr} alt={`QR-код для входа в комнату ${roomCode}`} /> : <div className="qr-ph" />}
                <div className="qr-hint">Наведите камеру телефона</div>
                <div className="room-code">{roomCode}</div>
                <div className="join-url">{joinUrl.replace(/^https?:\/\//, '')}</div>
              </div>
              <div className="lobby-players">
                <div className="lp-head">
                  <span>В комнате</span>
                  <b>{playersCount}</b>
                </div>
                <div className="chips">
                  {players.slice(-60).map((p, i) => (
                    <span className="chip" key={`${p.name}-${i}`}>
                      {p.name}
                    </span>
                  ))}
                  {players.length === 0 && <span className="muted">Ждём игроков…</span>}
                </div>
              </div>
            </>
          ) : (
            <Leaderboard rows={board} target={target} winnerId={winnerId} playersCount={playersCount} />
          )}
        </aside>
      </main>

      <footer className="p-controls">{controls}</footer>
    </div>
  );
}
