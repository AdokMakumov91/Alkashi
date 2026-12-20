import type { CSSProperties } from 'react';

interface Props {
  /** Сколько тапов сделано. */
  taps: number;
  target: number;
  /** Пока true — человек бежит, иначе стоит. */
  running: boolean;
}

/** Дорожка: человек с рюмкой в руке бежит слева направо, пока игрок тапает. */
export default function Runner({ taps, target, running }: Props) {
  const p = Math.max(0, Math.min(1, taps / target));
  const style = { '--p': p } as CSSProperties;

  return (
    <div className={`runner-track${running ? ' running' : ''}`} style={style} aria-hidden="true">
      <div className="lane-fill" />
      <div className="lane-marks">
        <span />
        <span />
        <span />
      </div>
      <div className="finish">
        <span className="finish-boss">🤵</span>
        <span className="finish-flag">🏁</span>
      </div>

      <svg className="runner" viewBox="0 0 100 100">
        <g className="bob">
          {/* задняя рука */}
          <path d="M48,36 L34,48 L28,58" stroke="#a1001a" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          {/* ноги */}
          <g className="leg leg-a">
            <path d="M44,60 L52,78 L42,94" stroke="#17171c" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <path d="M40,95 L50,95" stroke="#ffd166" strokeWidth="6" strokeLinecap="round" />
          </g>
          <g className="leg leg-b">
            <path d="M44,60 L36,78 L46,94" stroke="#17171c" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <path d="M44,95 L54,95" stroke="#ffd166" strokeWidth="6" strokeLinecap="round" />
          </g>
          {/* туловище, наклон вперёд */}
          <path d="M50,32 L44,62" stroke="#d6001c" strokeWidth="15" strokeLinecap="round" />
          <path d="M53,38 L50,52" stroke="#ffc233" strokeWidth="4" strokeLinecap="round" />
          {/* голова */}
          <circle cx="57" cy="20" r="11" fill="#e8b98f" />
          <path d="M46,19 Q48,8 58,9 Q67,10 68,19 Q60,13 46,19 Z" fill="#4a2f1b" />
          <circle cx="62" cy="21" r="1.8" fill="#1c1530" />
          {/* рука с рюмкой впереди */}
          <path d="M52,36 L66,46 L78,36" stroke="#d6001c" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <circle cx="79" cy="34" r="5" fill="#e8b98f" />
          <g className="glass-hold">
            <path d="M72,12 L86,12 L84,30 L74,30 Z" fill="rgba(255,255,255,0.25)" stroke="#e9f2ff" strokeWidth="2" strokeLinejoin="round" />
            <path d="M73,18 L85,18 L84,30 L74,30 Z" fill="#cfeaff" />
          </g>
        </g>
      </svg>
    </div>
  );
}
