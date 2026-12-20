import type { Phase } from '../lib/hooks';

interface Props {
  phase: Phase;
  /** Прогресс лидера, 0..1: во столько раз «выпито» из рюмок. */
  progress: number;
  leaderName?: string | null;
}

// Палитра как на баннере: чёрный и бордовый фон, красные акценты, жёлтое золото.
const C = {
  ink: '#120607',
  wall: '#4a121b',
  floor: '#1a0a0d',
  red: '#c1121f',
  gold: '#ffc233',
  skin: '#dcaa7c',
  skinShade: '#c68f62',
  hair: '#2a1b15',
  cardigan: '#1c1c22',
  tee: '#0c0c10',
};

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

/** Бокал-флейта с шампанским, как на картинке. Начало координат — на ножке, там где рука. */
function Flute({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} strokeLinejoin="round" strokeLinecap="round">
      <path d="M-11,-54 L11,-54 L9,-8 Q0,6 -9,-8 Z" fill="#fff6d6" fillOpacity="0.35" stroke="#f1ecef" strokeWidth="2.5" />
      <path d="M-9.4,-40 L9.4,-40 L8.2,-9 Q0,3 -8.2,-9 Z" fill="#f6c744" />
      <circle className="fizz f1" cx="-3" cy="-14" r="1.6" fill="#fff3b0" />
      <circle className="fizz f2" cx="3" cy="-20" r="1.4" fill="#fff3b0" />
      <circle className="fizz f3" cx="0" cy="-26" r="1.6" fill="#fff3b0" />
      <path d="M0,2 L0,26" stroke="#f1ecef" strokeWidth="3" />
      <path d="M-11,28 L11,28" stroke="#f1ecef" strokeWidth="4" />
    </g>
  );
}

/** Босс: тёмные волосы, чёрные очки, щетина, чёрный кардиган на чёрной футболке. */
function Boss({ x }: { x: number }) {
  const o = { stroke: C.ink, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  return (
    <g>
      {/* кардиган и футболка */}
      <rect x={x - 82} y={262} width={164} height={140} rx={34} fill={C.cardigan} {...o} />
      <path d={`M${x - 34},262 L${x - 27},402 L${x + 27},402 L${x + 34},262 Z`} fill={C.tee} />
      <path d={`M${x - 34},262 L${x - 27},402`} stroke="#3b3b47" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d={`M${x + 34},262 L${x + 27},402`} stroke="#3b3b47" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d={`M${x - 34},262 Q${x - 56},258 ${x - 52},296`} stroke="#3b3b47" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d={`M${x + 34},262 Q${x + 56},258 ${x + 52},296`} stroke="#3b3b47" strokeWidth="4" fill="none" strokeLinecap="round" />
      <g stroke="#2e2e38" strokeWidth="3" strokeLinecap="round">
        {[-66, -56, 56, 66].map((dx) => (
          <path key={dx} d={`M${x + dx},300 L${x + dx},392`} />
        ))}
      </g>
      <circle cx={x + 40} cy={338} r={5} fill="#5a5f78" stroke={C.ink} strokeWidth="2" />
      <circle cx={x + 40} cy={368} r={5} fill="#5a5f78" stroke={C.ink} strokeWidth="2" />

      {/* шея */}
      <path d={`M${x - 15},236 L${x - 15},268 Q${x},276 ${x + 15},268 L${x + 15},236 Z`} fill={C.skinShade} {...o} />

      {/* уши и голова */}
      <ellipse cx={x - 45} cy={200} rx={7} ry={11} fill={C.skin} {...o} />
      <ellipse cx={x + 45} cy={200} rx={7} ry={11} fill={C.skin} {...o} />
      <path
        d={`M${x - 43},182 Q${x - 44},150 ${x},148 Q${x + 44},150 ${x + 43},182 Q${x + 44},232 ${x},248 Q${x - 44},232 ${x - 43},182 Z`}
        fill={C.skin}
        {...o}
      />

      {/* щетина */}
      <path
        d={`M${x - 41},206 Q${x - 42},238 ${x},247 Q${x + 42},238 ${x + 41},206 Q${x + 26},222 ${x + 12},220 Q${x},216 ${x - 12},220 Q${x - 26},222 ${x - 41},206 Z`}
        fill="#4a3228"
        opacity="0.42"
      />

      {/* волосы: тёмные, зачёс набок */}
      <path
        d={`M${x - 47},196 Q${x - 56},138 ${x - 6},130 Q${x + 44},124 ${x + 50},176 Q${x + 48},196 ${x + 44},190 Q${x + 40},160 ${x + 12},158 Q${x - 18},156 ${x - 36},178 Q${x - 42},190 ${x - 47},196 Z`}
        fill={C.hair}
        {...o}
      />
      <path d={`M${x - 24},144 Q${x - 2},134 ${x + 26},142`} stroke="#4d3328" strokeWidth="4" fill="none" strokeLinecap="round" />

      {/* брови, очки, глаза */}
      <path d={`M${x - 38},180 Q${x - 24},174 ${x - 9},180`} stroke={C.hair} strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d={`M${x + 9},180 Q${x + 24},174 ${x + 38},180`} stroke={C.hair} strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx={x - 22} cy={196} r={4.5} fill={C.ink} />
      <circle cx={x + 22} cy={196} r={4.5} fill={C.ink} />
      <rect x={x - 39} y={184} width={32} height={24} rx={9} fill="rgba(255,255,255,0.12)" stroke={C.ink} strokeWidth="5" />
      <rect x={x + 7} y={184} width={32} height={24} rx={9} fill="rgba(255,255,255,0.12)" stroke={C.ink} strokeWidth="5" />
      <path d={`M${x - 7},194 L${x + 7},194`} stroke={C.ink} strokeWidth="5" strokeLinecap="round" />
      <path d={`M${x - 39},192 L${x - 45},190`} stroke={C.ink} strokeWidth="4" strokeLinecap="round" />
      <path d={`M${x + 39},192 L${x + 45},190`} stroke={C.ink} strokeWidth="4" strokeLinecap="round" />

      {/* нос и уверенная улыбка */}
      <path d={`M${x - 2},204 Q${x - 8},216 ${x},218`} stroke="#9a6a48" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d={`M${x - 15},229 Q${x},238 ${x + 16},227`} stroke="#6f2f22" strokeWidth="3.5" fill="none" strokeLinecap="round" />

      {/* табличка */}
      <rect x={x - 54} y={326} width={108} height={34} rx={10} fill="rgba(18,6,7,0.82)" stroke={C.red} strokeWidth="2" />
      <text x={x} y={350} textAnchor="middle" fontSize="19" fontWeight="800" fill={C.gold}>
        БОСС
      </text>
    </g>
  );
}

/** Сотрудник. */
function Employee({ x, label }: { x: number; label: string }) {
  const skin = '#e8b98f';
  return (
    <g>
      <rect x={x - 82} y={262} width={164} height={140} rx={34} fill="#8a1f2d" stroke={C.ink} strokeWidth="3" />
      <path d={`M${x - 26},262 L${x},318 L${x + 26},262 Z`} fill="#f5f1e8" />
      <path d={`M${x - 8},290 L${x + 8},290 L${x + 12},360 L${x},372 L${x - 12},360 Z`} fill={C.gold} />
      <rect x={x - 14} y={238} width={28} height={30} fill={skin} />
      <circle cx={x} cy={196} r={46} fill={skin} stroke={C.ink} strokeWidth="3" />
      <path
        d={`M${x - 46},192 Q${x - 44},144 ${x},146 Q${x + 44},144 ${x + 46},192 Q${x + 30},166 ${x},168 Q${x - 30},166 ${x - 46},192 Z`}
        fill="#4a2f1b"
      />
      <circle cx={x - 16} cy={196} r={5} fill={C.ink} />
      <circle cx={x + 16} cy={196} r={5} fill={C.ink} />
      <path d={`M${x - 14},218 Q${x},230 ${x + 14},218`} stroke={C.ink} strokeWidth="4" fill="none" strokeLinecap="round" />
      <rect x={x - 70} y={326} width={140} height={34} rx={10} fill="rgba(18,6,7,0.82)" stroke={C.red} strokeWidth="2" />
      <text x={x} y={350} textAnchor="middle" fontSize="19" fontWeight="800" fill={C.gold}>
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
      <rect width="960" height="540" fill={C.wall} />
      <polygon points="960,0 960,250 790,0" fill="#8f0d1d" opacity="0.55" />
      <polygon points="0,540 0,300 210,540" fill="#8f0d1d" opacity="0.4" />
      <rect y="420" width="960" height="120" fill={C.floor} />
      {/* окно с городом */}
      <rect x="60" y="50" width="250" height="170" rx="8" fill="#1a0b12" stroke={C.red} strokeWidth="8" />
      <g>
        {[80, 112, 150, 190, 232, 262].map((cx, i) => (
          <rect key={cx} x={cx} y={150 - (i % 3) * 26} width={22} height={70 + (i % 3) * 26} fill="#3a1622" />
        ))}
        {[88, 120, 158, 198, 240, 270].map((cx, i) => (
          <rect key={cx} x={cx} y={162 - (i % 3) * 26} width={5} height={5} fill={C.gold} />
        ))}
      </g>
      <line x1="185" y1="50" x2="185" y2="220" stroke={C.red} strokeWidth="6" />
      {/* часы */}
      <circle cx="790" cy="100" r="46" fill="#f5f1e8" stroke={C.red} strokeWidth="8" />
      <line x1="790" y1="100" x2="790" y2="66" stroke={C.ink} strokeWidth="5" strokeLinecap="round" />
      <line x1="790" y1="100" x2="814" y2="112" stroke={C.ink} strokeWidth="5" strokeLinecap="round" />
      <text x="790" y="170" textAnchor="middle" fontSize="20" fontWeight="800" fill="#f2a7ad">
        17:59
      </text>
      {/* лампа */}
      <line x1="480" y1="0" x2="480" y2="34" stroke={C.red} strokeWidth="4" />
      <path d="M440,70 L460,34 L500,34 L520,70 Z" fill={C.gold} />
      <path d="M440,70 L330,420 L630,420 L520,70 Z" fill={C.gold} opacity="0.07" />
      {/* растение */}
      {!lobby && (
        <g>
          <path d="M850,420 L836,360 L896,360 L882,420 Z" fill="#b5651d" />
          <path d="M866,360 Q820,300 836,250 Q866,300 866,360 Z" fill="#3fa35b" />
          <path d="M866,360 Q900,290 940,270 Q910,330 866,360 Z" fill="#2e8548" />
          <path d="M866,360 Q860,290 870,236 Q890,300 866,360 Z" fill="#4ec06f" />
        </g>
      )}

      {/* на заставке (лобби) на экране только мужчина: крупно, с бокалом, зовёт к себе */}
      <g transform={lobby ? 'translate(29 -82) scale(1.2)' : undefined}>
        <Boss x={300} />
        {lobby && (
          <g>
            {/* жёлтые «искры» вокруг, как на баннере */}
            <g className="sparks" stroke={C.gold} strokeWidth="9" strokeLinecap="round">
              <path d="M214,132 L240,170" />
              <path d="M184,160 L222,178" />
              <path d="M236,108 L246,142" />
            </g>
            <g strokeLinecap="round" strokeLinejoin="round" fill="none" stroke={C.ink}>
              {/* левая рука (на экране) держит бокал */}
              <path d="M234,298 L196,336 L196,282" stroke={C.ink} strokeWidth="30" />
              <path d="M234,298 L196,336 L196,282" stroke={C.cardigan} strokeWidth="24" />
              <circle cx="196" cy="270" r="16" fill={C.skin} strokeWidth="3" />
              {/* правая рука машет: «иди сюда» */}
              <path d="M366,298 L420,308" stroke={C.ink} strokeWidth="30" />
              <path d="M366,298 L420,308" stroke={C.cardigan} strokeWidth="24" />
              <g className="beckon">
                <path d="M420,308 L448,238" stroke={C.ink} strokeWidth="28" />
                <path d="M420,308 L448,238" stroke={C.cardigan} strokeWidth="22" />
                <g strokeWidth="9" stroke={C.ink}>
                  <path d="M441,214 L437,196" />
                  <path d="M449,211 L448,191" />
                  <path d="M458,212 L461,193" />
                  <path d="M465,218 L473,202" />
                </g>
                <g strokeWidth="5" stroke={C.skin}>
                  <path d="M441,214 L437,196" />
                  <path d="M449,211 L448,191" />
                  <path d="M458,212 L461,193" />
                  <path d="M465,218 L473,202" />
                </g>
                <circle cx="451" cy="226" r="16" fill={C.skin} strokeWidth="3" />
              </g>
            </g>
            <Flute x={196} y={246} />
            <g className="bubble">
              <rect x="330" y="76" width="244" height="60" rx="30" fill="#fff" stroke={C.ink} strokeWidth="3" />
              <path d="M366,132 L346,168 L392,132 Z" fill="#fff" stroke={C.ink} strokeWidth="3" strokeLinejoin="round" />
              <rect x="352" y="80" width="190" height="52" fill="#fff" />
              <text x="452" y="119" textAnchor="middle" fontSize="30" fontWeight="900" fill={C.ink}>
                Жүр ішейік!
              </text>
            </g>
          </g>
        )}
      </g>
      {!lobby && <Employee x={660} label={leaderName && drinking ? leaderName : 'СОТРУДНИК'} />}

      {/* руки на брудершафт: предплечья скрещены */}
      {drinking && (
        <g className="arms" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M352,300 L505,296" stroke={C.cardigan} strokeWidth="26" />
          <path d="M608,300 L455,296" stroke="#8a1f2d" strokeWidth="26" />
          <path d="M505,296 L352,226" stroke={C.cardigan} strokeWidth="24" />
          <path d="M455,296 L608,226" stroke="#8a1f2d" strokeWidth="24" />
          <circle cx="352" cy="226" r="15" fill={C.skin} stroke="none" />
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
          <rect x="473" y="252" width="14" height="14" rx="3" fill={C.red} />
          <rect x="468" y="338" width="24" height="34" fill="#f5f1e8" />
          <text x="480" y="361" textAnchor="middle" fontSize="9" fontWeight="800" fill={C.ink}>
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
