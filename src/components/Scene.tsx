import type { Phase } from '../lib/hooks';

interface Props {
  phase: Phase;
  /** Прогресс лидера, 0..1: во столько раз «выпито» из рюмок. */
  progress: number;
  leaderName?: string | null;
}

function Glass({ x, y, level, rotate = 0 }: { x: number; y: number; level: number; rotate?: number }) {
  const id = `clip-${Math.round(x)}-${Math.round(y)}`;
  const shape = 'M-15,-24 L15,-24 L11,20 L-11,20 Z';
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate})`}>
      <defs>
        <clipPath id={id}>
          <path d={shape} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect
          className="liquid"
          x={-16}
          y={-24}
          width={32}
          height={44}
          style={{ transform: `scaleY(${Math.max(0, Math.min(1, level))})`, transformBox: 'fill-box', transformOrigin: 'bottom' }}
        />
      </g>
      <path d={shape} fill="rgba(255,255,255,0.18)" stroke="#e9f2ff" strokeWidth="2.5" strokeLinejoin="round" />
      <rect x={-12} y={20} width={24} height={4} rx={2} fill="#e9f2ff" />
    </g>
  );
}

function Person({
  x,
  skin,
  hair,
  suit,
  tie,
  label,
  boss,
}: {
  x: number;
  skin: string;
  hair: string;
  suit: string;
  tie: string;
  label: string;
  boss?: boolean;
}) {
  return (
    <g>
      {/* туловище */}
      <rect x={x - 82} y={262} width={164} height={140} rx={34} fill={suit} />
      <path d={`M${x - 26},262 L${x},318 L${x + 26},262 Z`} fill="#f5f1e8" />
      <path d={`M${x - 8},290 L${x + 8},290 L${x + 12},360 L${x},372 L${x - 12},360 Z`} fill={tie} />
      {/* шея и голова */}
      <rect x={x - 14} y={238} width={28} height={30} fill={skin} />
      <circle cx={x} cy={196} r={46} fill={skin} />
      {/* волосы */}
      <path d={`M${x - 46},192 Q${x - 44},144 ${x},146 Q${x + 44},144 ${x + 46},192 Q${x + 30},166 ${x},168 Q${x - 30},166 ${x - 46},192 Z`} fill={hair} />
      {/* лицо */}
      <circle cx={x - 16} cy={196} r={5} fill="#1c1530" />
      <circle cx={x + 16} cy={196} r={5} fill="#1c1530" />
      <path d={`M${x - 14},218 Q${x},230 ${x + 14},218`} stroke="#1c1530" strokeWidth="4" fill="none" strokeLinecap="round" />
      {boss && (
        <>
          <path d={`M${x - 18},212 Q${x},204 ${x + 18},212`} stroke={hair} strokeWidth="6" fill="none" strokeLinecap="round" />
          <rect x={x - 32} y={187} width={26} height={18} rx={7} fill="none" stroke="#1c1530" strokeWidth="3" />
          <rect x={x + 6} y={187} width={26} height={18} rx={7} fill="none" stroke="#1c1530" strokeWidth="3" />
          <line x1={x - 6} y1={196} x2={x + 6} y2={196} stroke="#1c1530" strokeWidth="3" />
        </>
      )}
      {/* табличка */}
      <rect x={x - 70} y={326} width={140} height={34} rx={10} fill="rgba(20,15,36,0.78)" />
      <text x={x} y={350} textAnchor="middle" fontSize="19" fontWeight="800" fill="#ffd166">
        {label.length > 14 ? `${label.slice(0, 13)}…` : label}
      </text>
    </g>
  );
}

export default function Scene({ phase, progress, leaderName }: Props) {
  const drinking = phase === 'countdown' || phase === 'playing' || phase === 'finished';
  const lobby = !drinking;
  const level = 1 - Math.min(progress, 1);
  const tilt = phase === 'finished' && progress >= 1 ? 1 : 0;

  return (
    <svg className="scene" viewBox="0 0 960 540" role="img" aria-label="Босс и сотрудник пьют на брудершафт за офисным столом">
      {/* стена и пол */}
      <rect width="960" height="540" fill="#2b2250" />
      <rect y="420" width="960" height="120" fill="#1a1333" />
      {/* окно с городом */}
      <rect x="60" y="50" width="250" height="170" rx="8" fill="#0f1b3d" stroke="#6f5fb5" strokeWidth="8" />
      <g fill="#ffd166" opacity="0.9">
        {[80, 112, 150, 190, 232, 262].map((cx, i) => (
          <rect key={cx} x={cx} y={150 - (i % 3) * 26} width={22} height={70 + (i % 3) * 26} fill="#1c2c5b" />
        ))}
        {[88, 120, 158, 198, 240, 270].map((cx, i) => (
          <rect key={cx} x={cx} y={162 - (i % 3) * 26} width={5} height={5} />
        ))}
      </g>
      <line x1="185" y1="50" x2="185" y2="220" stroke="#6f5fb5" strokeWidth="6" />
      {/* часы */}
      <circle cx="790" cy="100" r="46" fill="#f5f1e8" stroke="#6f5fb5" strokeWidth="8" />
      <line x1="790" y1="100" x2="790" y2="66" stroke="#1c1530" strokeWidth="5" strokeLinecap="round" />
      <line x1="790" y1="100" x2="814" y2="112" stroke="#1c1530" strokeWidth="5" strokeLinecap="round" />
      <text x="790" y="170" textAnchor="middle" fontSize="20" fontWeight="800" fill="#b9aef0">
        17:59
      </text>
      {/* лампа */}
      <line x1="480" y1="0" x2="480" y2="34" stroke="#6f5fb5" strokeWidth="4" />
      <path d="M440,70 L460,34 L500,34 L520,70 Z" fill="#ffd166" />
      <path d="M440,70 L330,420 L630,420 L520,70 Z" fill="#ffd166" opacity="0.05" />
      {/* растение */}
      {!lobby && (
      <g>
        <path d="M850,420 L836,360 L896,360 L882,420 Z" fill="#b5651d" />
        <path d="M866,360 Q820,300 836,250 Q866,300 866,360 Z" fill="#3fa35b" />
        <path d="M866,360 Q900,290 940,270 Q910,330 866,360 Z" fill="#2e8548" />
        <path d="M866,360 Q860,290 870,236 Q890,300 866,360 Z" fill="#4ec06f" />
      </g>
      )}

      {/* на заставке (лобби) на экране только мужчина: крупно, с рюмкой, зовёт к себе */}
      <g transform={lobby ? 'translate(29 -82) scale(1.2)' : undefined}>
        <Person x={300} skin="#f0c8a0" hair="#9a9aa8" suit="#1f2a44" tie="#e63946" label="БОСС" boss />
      {/* лобби: босс сидит с рюмкой в одной руке, другой рукой зовёт всех к себе */}
      {lobby && (
        <g>
          <g strokeLinecap="round" strokeLinejoin="round" fill="none">
            {/* левая рука (на экране) держит рюмку */}
            <path d="M234,298 L196,336 L196,282" stroke="#1f2a44" strokeWidth="24" />
            <circle cx="196" cy="272" r="15" fill="#f0c8a0" stroke="none" />
            {/* правая рука машет: «иди сюда» */}
            <path d="M366,298 L420,308" stroke="#1f2a44" strokeWidth="24" />
            <g className="beckon">
              <path d="M420,308 L448,238" stroke="#1f2a44" strokeWidth="22" />
              <circle cx="451" cy="226" r="16" fill="#f0c8a0" stroke="none" />
              <g stroke="#f0c8a0" strokeWidth="7">
                <path d="M441,214 L437,196" />
                <path d="M449,211 L448,191" />
                <path d="M458,212 L461,193" />
                <path d="M465,218 L473,202" />
              </g>
            </g>
          </g>
          <Glass x={196} y={248} level={1} />
          <g className="bubble">
            <rect x="330" y="76" width="244" height="60" rx="30" fill="#fff" />
            <path d="M366,132 L346,168 L392,132 Z" fill="#fff" />
            <text x="452" y="119" textAnchor="middle" fontSize="30" fontWeight="900" fill="#140f24">
              Жүр ішейік!
            </text>
          </g>
        </g>
      )}
      </g>
      {!lobby && (
        <Person
          x={660}
          skin="#e8b98f"
          hair="#4a2f1b"
          suit="#4a6fa5"
          tie="#ffd166"
          label={leaderName && drinking ? leaderName : 'СОТРУДНИК'}
        />
      )}

      {/* руки на брудершафт: предплечья скрещены */}
      {drinking && (
        <g className="arms" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M352,300 L505,296" stroke="#1f2a44" strokeWidth="26" />
          <path d="M608,300 L455,296" stroke="#4a6fa5" strokeWidth="26" />
          <path d="M505,296 L352,226" stroke="#1f2a44" strokeWidth="24" />
          <path d="M455,296 L608,226" stroke="#4a6fa5" strokeWidth="24" />
          <circle cx="352" cy="226" r="15" fill="#f0c8a0" stroke="none" />
          <circle cx="608" cy="226" r="15" fill="#e8b98f" stroke="none" />
        </g>
      )}

      {/* стол */}
      <rect x="40" y="396" width="880" height="34" rx="8" fill="#9a6236" />
      <rect x="60" y="430" width="840" height="110" fill="#6e4423" />
      <rect x="440" y="446" width="80" height="14" rx="7" fill="#3b2412" />
      {!lobby && (
      <>
      <g>
        <rect x="120" y="380" width="120" height="16" rx="4" fill="#cfd6e6" />
        <rect x="132" y="330" width="96" height="52" rx="5" fill="#2a3a63" />
        <rect x="139" y="337" width="82" height="38" rx="3" fill="#7bd0ff" opacity="0.65" />
      </g>
      <rect x="725" y="384" width="90" height="12" rx="3" fill="#f5f1e8" />
      <rect x="735" y="376" width="90" height="10" rx="3" fill="#ffd9a8" />
      </>
      )}

      {/* бутылка */}
      {!lobby && (
      <g>
        <path d="M468,396 L468,330 Q468,314 474,298 L474,262 L486,262 L486,298 Q492,314 492,330 L492,396 Z" fill="#2f8f5b" stroke="#a6f0c4" strokeWidth="2" />
        <rect x="473" y="252" width="14" height="14" rx="3" fill="#e63946" />
        <rect x="468" y="338" width="24" height="34" fill="#f5f1e8" />
        <text x="480" y="361" textAnchor="middle" fontSize="9" fontWeight="800" fill="#1c1530">
          ВОДКА
        </text>
      </g>
      )}

      {/* рюмки в руках — во время игры */}
      {drinking && (
        <>
          <Glass x={344} y={196} level={level} rotate={tilt ? 28 : 0} />
          <Glass x={616} y={196} level={level} rotate={tilt ? -28 : 0} />
        </>
      )}
    </svg>
  );
}
