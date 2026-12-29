import { OrcaMascotSvg } from './OrcaMascot';

export function ItemIllustration({
  kind = 'generic',
  label,
}: {
  kind?:
    | 'student-id'
    | 'glasses'
    | 'calculator'
    | 'jacket-red-black'
    | 'goggles'
    | 'textbook'
    | 'generic';
  label: string;
}) {
  return (
    <div
      className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#F6EDF7] via-[#F8F7FA] to-[#E6F4F4] p-4"
      role="img"
      aria-label={`${label} 示意圖`}
    >
      {kind === 'student-id' && (
        <svg viewBox="0 0 160 110" className="h-24 w-auto">
          <rect x="14" y="14" width="132" height="82" rx="8" fill="#ffffff" stroke="#8C93B0" strokeWidth="2.5" />
          <rect x="14" y="14" width="132" height="22" rx="8" fill="#69056E" />
          <rect x="14" y="28" width="132" height="8" fill="#69056E" />
          <rect x="26" y="46" width="32" height="38" rx="4" fill="#E6F4F4" />
          <circle cx="42" cy="59" r="7" fill="#00868B" />
          <path d="M30 82 Q42 69 54 82" fill="#00868B" />
          <rect x="68" y="49" width="60" height="8" rx="3" fill="#D4CEE3" />
          <rect x="68" y="63" width="46" height="7" rx="3" fill="#E5E1EF" />
          <rect x="68" y="76" width="54" height="6" rx="3" fill="#E5E1EF" />
        </svg>
      )}

      {kind === 'glasses' && (
        <svg viewBox="0 0 160 110" className="h-24 w-auto">
          <rect x="24" y="66" width="112" height="28" rx="12" fill="#8C93B0" stroke="#151C50" strokeWidth="2" />
          <line x1="24" y1="79" x2="136" y2="79" stroke="#151C50" strokeWidth="1.5" />
          <g fill="rgba(255,255,255,0.75)" stroke="#151C50" strokeWidth="4">
            <rect x="22" y="26" width="46" height="28" rx="9" />
            <rect x="92" y="26" width="46" height="28" rx="9" />
          </g>
          <path d="M68 38 Q80 32 92 38" fill="none" stroke="#151C50" strokeWidth="4" />
          <path d="M22 36 L10 31 M138 36 L150 31" stroke="#151C50" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      )}

      {kind === 'calculator' && (
        <svg viewBox="0 0 140 120" className="h-24 w-auto">
          <rect x="34" y="10" width="72" height="100" rx="8" fill="#151C50" stroke="#0E133B" strokeWidth="2.5" />
          <rect x="43" y="20" width="54" height="22" rx="4" fill="#E6F4F4" />
          <text x="90" y="36" textAnchor="end" fontFamily="JetBrains Mono, monospace" fontSize="11" fill="#151C50">
            3.1415
          </text>
          {[0, 1, 2, 3].map((row) =>
            [0, 1, 2, 3].map((col) => (
              <rect
                key={`${row}-${col}`}
                x={44 + col * 13.5}
                y={50 + row * 13.5}
                width="10"
                height="9.5"
                rx="2"
                fill={col === 3 && row === 3 ? '#69056E' : row === 0 ? '#00868B' : '#E2DFEB'}
              />
            ))
          )}
        </svg>
      )}

      {kind === 'jacket-red-black' && (
        <svg viewBox="0 0 160 120" className="h-24 w-auto">
          <path
            d="M52 16 L108 16 L136 42 L120 58 L108 46 L108 104 L52 104 L52 46 L40 58 L24 42 Z"
            fill="#151C50"
            stroke="#0E133B"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path d="M52 16 L79 16 L79 104 L52 104 L52 46 L40 58 L24 42 Z" fill="#800D40" />
          <line x1="80" y1="18" x2="80" y2="104" stroke="#ffffff" strokeWidth="2.4" />
          <path d="M64 16 Q80 28 96 16" fill="#0E133B" />
        </svg>
      )}

      {kind === 'goggles' && (
        <svg viewBox="0 0 160 110" className="h-24 w-auto">
          <path d="M16 55 C16 32, 144 32, 144 55" fill="none" stroke="#151C50" strokeWidth="7" strokeLinecap="round" />
          <rect x="26" y="42" width="46" height="30" rx="14" fill="#E6F4F4" stroke="#00868B" strokeWidth="4" />
          <rect x="88" y="42" width="46" height="30" rx="14" fill="#E6F4F4" stroke="#00868B" strokeWidth="4" />
          <path d="M72 56 Q80 51 88 56" fill="none" stroke="#69056E" strokeWidth="5" strokeLinecap="round" />
          <line x1="37" y1="50" x2="52" y2="50" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
          <line x1="99" y1="50" x2="114" y2="50" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
        </svg>
      )}

      {kind === 'textbook' && (
        <svg viewBox="0 0 150 120" className="h-24 w-auto">
          <rect x="36" y="14" width="78" height="92" rx="4" fill="#00868B" stroke="#151C50" strokeWidth="2.4" />
          <rect x="36" y="14" width="14" height="92" fill="#69056E" />
          <rect x="60" y="30" width="42" height="16" rx="2" fill="#ffffff" />
          <line x1="60" y1="62" x2="100" y2="62" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
          <line x1="60" y1="74" x2="88" y2="74" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
          <rect x="108" y="42" width="12" height="24" rx="1" fill="#D4AF37" />
        </svg>
      )}

      {(!kind || kind === 'generic') && (
        <div className="flex flex-col items-center justify-center gap-1.5">
          <OrcaMascotSvg variant="peeking" className="h-14 w-24" animated={false} />
          <span className="font-mono text-[10px] font-semibold tracking-wider text-[#69056E]">
            KCIS L&amp;F
          </span>
        </div>
      )}
    </div>
  );
}
