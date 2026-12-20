import type { LeaderRow } from '../lib/api';

interface Props {
  rows: LeaderRow[];
  target: number;
  winnerId?: string | null;
  playersCount: number;
}

const MEDALS = ['🥇', '🥈', '🥉'];

export default function Leaderboard({ rows, target, winnerId, playersCount }: Props) {
  return (
    <div className="board">
      <div className="board-head">
        <h2>Турнирная таблица</h2>
        <span>
          {playersCount} {playersCount === 1 ? 'игрок' : 'игроков'}
        </span>
      </div>
      <ol className="board-list">
        {rows.map((r) => {
          const pct = Math.min(100, (r.taps / target) * 100);
          return (
            <li key={r.user_id} className={r.user_id === winnerId ? 'row winner' : 'row'}>
              <span className="rank">{r.rank <= 3 ? MEDALS[r.rank - 1] : r.rank}</span>
              <span className="who">
                <span className="nm">{r.name}</span>
                <span className="bar">
                  <span className="fill" style={{ width: `${pct}%` }} />
                </span>
              </span>
              <span className="cnt">{r.taps}</span>
            </li>
          );
        })}
        {rows.length === 0 && <li className="row empty">Пока никто не тапнул</li>}
      </ol>
      <div className="board-foot">Цель: {target} тапов</div>
    </div>
  );
}
