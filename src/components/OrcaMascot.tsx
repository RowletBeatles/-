import { useId } from 'react';
import { KcisLogo3MinimalistSymbol } from './KcisLogos';

/**
 * Legacy compatibility export delegating to Logo 3 minimalist symbol.
 */
export function KcisCrestSvg({ className = 'h-9 w-9' }: { className?: string }) {
  return <KcisLogo3MinimalistSymbol className={className} />;
}

export type OrcaVariant = 'hero' | 'swimming' | 'peeking' | 'emblem';

/**
 * Kang Chiao International School Official Orca Mascot (康橋虎鯨 · 經典自然原色)
 * Clean, joyful, unarmored Kang Chiao Orca gliding freely through KCIS purple-teal-gold ocean waves.
 */
export function OrcaMascotSvg({
  variant = 'swimming',
  className,
  animated = true,
  onDark = false,
}: {
  variant?: OrcaVariant;
  className?: string;
  animated?: boolean;
  onDark?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const waveGradId = `orca-wave-${uid}`;
  const badgeGradId = `orca-badge-${uid}`;
  const haloGradId = `orca-halo-${uid}`;

  if (variant === 'emblem') {
    return (
      <svg
        viewBox="0 0 64 64"
        className={className ?? 'h-8 w-8'}
        role="img"
        aria-label="康橋虎鯨吉祥物徽章"
      >
        <defs>
          <linearGradient id={badgeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#151C50" />
            <stop offset="55%" stopColor="#69056E" />
            <stop offset="100%" stopColor="#00868B" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="30" fill={`url(#${badgeGradId})`} />
        <circle cx="32" cy="32" r="27.5" fill="none" stroke="#EAD17C" strokeOpacity="0.65" strokeWidth="1.3" />

        {/* Classic KCIS teal ocean wave arc */}
        <path
          d="M9 43 Q20 37 32 42.5 Q44 48 55 41.5 L55 56 L9 56 Z"
          fill="#00868B"
          fillOpacity="0.35"
        />
        <path
          d="M11 45 Q21.5 39.5 32 44.5 Q42.5 49.5 53 43.5"
          fill="none"
          stroke="#5EEAD4"
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Crisp leaping natural KCIS Orca */}
        <g transform="rotate(-4 32 30)">
          <g className={animated ? 'animate-orca-swim' : undefined}>
            <path
              d="M29 21 C30 13 36 12 37 19.5 Z"
              fill="#111633"
              stroke="#FFFFFF"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d="M14 36 C16 25 26 19 37 20 C46 21 52 27 51 33 C50 37 44 39 36 39 C29 39 23 37 18 39 C15 41 11 42 9 39 C12 38 13 37 14 36 Z"
              fill="#111633"
              stroke="#FFFFFF"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              d="M27 38 C34 39 45 38 49.5 33.5 C46 31.5 39 32.5 34 35 C31 36.2 28.5 37 27 38 Z"
              fill="#FFFFFF"
            />
            <ellipse
              cx="42.5"
              cy="26.5"
              rx="4.2"
              ry="2.2"
              transform="rotate(-14 42.5 26.5)"
              fill="#FFFFFF"
            />
            <circle cx="38.2" cy="28.6" r="1.4" fill="#FFFFFF" />
            <circle cx="38.5" cy="28.4" r="0.7" fill="#111633" />
            <path
              d="M15 37 C11 34 8 34 7 37 C10 38 11 40 10 43 C13 42 15 40 16.5 38.5 Z"
              fill="#111633"
              stroke="#FFFFFF"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
          </g>
        </g>
      </svg>
    );
  }

  if (variant === 'peeking') {
    return (
      <svg
        viewBox="0 0 120 68"
        className={className ?? 'h-12 w-22'}
        role="img"
        aria-label="康橋虎鯨吉祥物"
      >
        <defs>
          <linearGradient id={waveGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#69056E" />
            <stop offset="50%" stopColor="#00868B" />
            <stop offset="100%" stopColor="#D4AF37" />
          </linearGradient>
        </defs>
        <g className={animated ? 'animate-orca-swim' : undefined}>
          <path
            d="M26 52 C26 26 42 13 61 13 C80 13 94 26 94 52 Z"
            fill="#151C50"
            stroke="#0E133B"
            strokeWidth="2.2"
          />
          <ellipse cx="42" cy="31" rx="7.5" ry="4.4" transform="rotate(-24 42 31)" fill="#FFFFFF" />
          <ellipse cx="78" cy="31" rx="7.5" ry="4.4" transform="rotate(24 78 31)" fill="#FFFFFF" />
          <path
            d="M36 52 C38 41 48 37 60 37 C72 37 82 41 84 52 Z"
            fill="#FFFFFF"
          />
          <circle cx="48.5" cy="35.5" r="3" fill="#151C50" />
          <circle cx="49.5" cy="34.5" r="1.15" fill="#FFFFFF" />
          <circle cx="71.5" cy="35.5" r="3" fill="#151C50" />
          <circle cx="72.5" cy="34.5" r="1.15" fill="#FFFFFF" />
          <path
            d="M54 42.2 Q60 45.8 66 42.2"
            fill="none"
            stroke="#151C50"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <ellipse cx="29" cy="49" rx="9" ry="5" transform="rotate(-18 29 49)" fill="#151C50" />
          <ellipse cx="91" cy="49" rx="9" ry="5" transform="rotate(18 91 49)" fill="#151C50" />
        </g>
        <path
          d="M6 55 Q24 48 42 54 Q60 60 78 54 Q96 48 114 55"
          fill="none"
          stroke={`url(#${waveGradId})`}
          strokeWidth="4.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (variant === 'hero') {
    return (
      <svg
        viewBox="0 0 220 160"
        className={className ?? 'h-32 w-44'}
        role="img"
        aria-label="康橋國際學校虎鯨吉祥物躍出水花"
      >
        <defs>
          <linearGradient id={waveGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={onDark ? '#EAD17C' : '#69056E'} />
            <stop offset="50%" stopColor="#00868B" />
            <stop offset="100%" stopColor={onDark ? '#5EEAD4' : '#151C50'} />
          </linearGradient>
          <linearGradient id={haloGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={onDark ? '#00868B' : '#F3EAF6'} stopOpacity={onDark ? '0.24' : '1'} />
            <stop offset="100%" stopColor={onDark ? '#69056E' : '#E3F4F4'} stopOpacity={onDark ? '0.2' : '1'} />
          </linearGradient>
        </defs>

        {/* Soft ocean crest halo */}
        <circle cx="112" cy="78" r="64" fill={`url(#${haloGradId})`} />

        {/* Water splash droplets */}
        <g fill={onDark ? '#5EEAD4' : '#00868B'} opacity="0.72">
          <circle cx="36" cy="54" r="3.2" />
          <circle cx="48" cy="38" r="2.3" fill="#D4AF37" />
          <circle cx="182" cy="48" r="3" />
          <circle cx="192" cy="66" r="2.2" fill="#69056E" />
        </g>

        {/* Back teal wave swell */}
        <path
          d="M14 120 Q56 98 100 115 Q144 132 204 108 L204 132 Q150 148 100 132 Q54 118 14 134 Z"
          fill="#00868B"
          opacity={onDark ? '0.32' : '0.2'}
        />

        {/* Classic natural leaping Kang Chiao Orca */}
        <g className={animated ? 'animate-orca-breach' : undefined}>
          {/* Natural Dorsal Fin */}
          <path
            d="M86 45 C84 22 100 14 109 23 C106 31 106 38 109 46 Z"
            fill="#151C50"
            stroke="#FFFFFF"
            strokeOpacity={onDark ? '0.65' : '0.25'}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* Far pectoral flipper */}
          <path
            d="M123 90 C130 103 143 106 146 99 C148 93 139 86 130 85 Z"
            fill="#1D266B"
          />
          {/* Main sleek Orca body */}
          <path
            d="M38 98 C48 67 74 41 112 39 C146 37 173 54 174 74 C175 86 162 95 140 96 C115 98 88 94 66 105 C56 110 47 115 40 111 C36 108 36 103 38 98 Z"
            fill="#111633"
            stroke="#FFFFFF"
            strokeOpacity={onDark ? '0.78' : '0.22'}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Subtle natural slate-blue saddle patch behind dorsal fin */}
          <path
            d="M78 53 C88 47 101 47 110 54 C101 60 88 60 78 53 Z"
            fill="#3B497D"
            opacity="0.58"
          />
          {/* Glossy marine dorsal highlight */}
          <path
            d="M66 64 C84 48 112 43 138 48"
            fill="none"
            stroke="#5EEAD4"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.45"
          />
          {/* Crisp pure-white belly & lower jaw */}
          <path
            d="M78 95 C101 85 132 82 161 87 C168 85 172 81 173 77 C159 81 139 78 126 82 C110 86 93 90 78 95 Z"
            fill="#FFFFFF"
          />
          <path
            d="M95 96 C117 98 150 97 167 87 C156 84 139 83 123 86 C110 88 101 92 95 96 Z"
            fill="#FFFFFF"
          />
          <path
            d="M68 100 C78 90 89 87 98 91 C91 96 81 99 68 100 Z"
            fill="#FFFFFF"
          />
          {/* Signature white eye patch */}
          <ellipse
            cx="148"
            cy="59"
            rx="14"
            ry="7"
            transform="rotate(-14 148 59)"
            fill="#FFFFFF"
          />
          {/* Cheerful blinking eye & friendly smile */}
          <g className={animated ? 'animate-orca-blink' : undefined}>
            <circle cx="135" cy="68" r="3.6" fill="#FFFFFF" />
            <circle cx="135.8" cy="67.6" r="2" fill="#111633" />
            <circle cx="136.6" cy="66.7" r="0.95" fill="#FFFFFF" />
          </g>
          <path
            d="M152 79 Q160 82 168 77.5"
            fill="none"
            stroke="#111633"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Natural Near Pectoral Flipper */}
          <path
            d="M107 84 C100 100 109 113 120 109 C127 106 126 92 119 85 Z"
            fill="#151C50"
            stroke="#FFFFFF"
            strokeOpacity={onDark ? '0.65' : '0.28'}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Graceful split tail flukes */}
          <path
            className={animated ? 'animate-orca-tail' : undefined}
            d="M44 103 C30 93 20 92 16 100 C24 102 30 106 33 110 C26 115 23 122 28 126 C36 123 42 116 47 109 Z"
            fill="#111633"
            stroke="#FFFFFF"
            strokeOpacity={onDark ? '0.72' : '0.25'}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </g>

        {/* Foreground layered wave ribbons */}
        <path
          d="M14 130 Q54 108 98 126 Q142 144 206 120"
          fill="none"
          stroke={`url(#${waveGradId})`}
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <path
          d="M30 143 Q72 126 114 139 Q156 151 194 134"
          fill="none"
          stroke="#00868B"
          strokeOpacity={onDark ? '0.68' : '0.42'}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // Default variant: 'swimming' (classic natural KCIS Orca gliding over ocean waves)
  const swimStroke = onDark ? '#FFFFFF' : '#151C50';
  const swimStrokeOpacity = onDark ? '0.88' : '1';

  return (
    <svg
      viewBox="0 0 172 102"
      className={className ?? 'h-16 w-28'}
      role="img"
      aria-label="康橋虎鯨吉祥物悠游中"
    >
      <defs>
        <linearGradient id={waveGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={onDark ? '#EAD17C' : '#69056E'} />
          <stop offset="50%" stopColor="#00868B" />
          <stop offset="100%" stopColor={onDark ? '#5EEAD4' : '#151C50'} />
        </linearGradient>
      </defs>

      {/* Subtle ambient ocean bubbles */}
      {animated && (
        <g aria-hidden="true" fill="#5EEAD4" fillOpacity="0.65">
          <circle className="animate-orca-bubble-1" cx="152" cy="30" r="2.2" />
          <circle className="animate-orca-bubble-2" cx="143" cy="22" r="1.5" fill="#EAD17C" />
        </g>
      )}

      {/* Outer buoyant upward swim pitch so CSS orca-swim animation stays smooth */}
      <g transform="rotate(-3.5 88 52)">
        <g className={animated ? 'animate-orca-swim' : undefined}>
          {/* Natural Dorsal Fin */}
          <path
            d="M72 34 C74 16 88 12 94 22 C91 28 91 33 93 36 Z"
            fill="#111633"
            stroke={swimStroke}
            strokeOpacity={swimStrokeOpacity}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* Natural Tail Flukes */}
          <path
            className={animated ? 'animate-orca-tail' : undefined}
            d="M34 55 C21 44 12 43 9 50 C17 52 22 56 24 59 C17 64 15 70 21 73 C29 70 34 64 38 59 Z"
            fill="#111633"
            stroke={swimStroke}
            strokeOpacity={swimStrokeOpacity}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* Main Natural Orca Body */}
          <path
            d="M32 58 C42 36 69 27 104 28 C134 29 156 42 156 57 C156 68 143 75 120 75 C94 75 68 69 47 68 C39 67 30 65 32 58 Z"
            fill="#111633"
            stroke={swimStroke}
            strokeOpacity={swimStrokeOpacity}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Soft natural saddle patch behind dorsal fin */}
          <path
            d="M66 40 C75 35 87 35 95 40 C87 45 75 45 66 40 Z"
            fill="#3B497D"
            opacity="0.58"
          />
          {/* Subtle ocean-sheen dorsal curve */}
          <path
            d="M58 40 C78 32 106 31 128 36"
            fill="none"
            stroke="#5EEAD4"
            strokeWidth="2.1"
            strokeLinecap="round"
            opacity="0.45"
          />
          {/* Crisp White Belly & Side Patch */}
          <path
            d="M66 69 C88 64 122 63 148 66 C141 72 126 75 104 75 C87 75 74 72 66 69 Z"
            fill="#FFFFFF"
          />
          <path
            d="M52 67 C61 59 73 57 82 61 C74 66 64 68 52 67 Z"
            fill="#FFFFFF"
          />
          {/* Iconic White Eye Patch */}
          <ellipse
            cx="133"
            cy="45"
            rx="11"
            ry="5.5"
            transform="rotate(-10 133 45)"
            fill="#FFFFFF"
          />
          {/* Cheerful Blinking Eye */}
          <g className={animated ? 'animate-orca-blink' : undefined}>
            <circle cx="122" cy="52.5" r="2.8" fill="#FFFFFF" />
            <circle cx="122.6" cy="52.2" r="1.5" fill="#111633" />
            <circle cx="123.3" cy="51.4" r="0.65" fill="#FFFFFF" />
          </g>
          <path
            d="M138 61 Q145 64 151 60"
            fill="none"
            stroke="#111633"
            strokeWidth="2"
            strokeLinecap="round"
          />
          {/* Natural Pectoral Flipper */}
          <path
            d="M92 62 C86 75 94 84 103 80 C108 77 107 67 101 62 Z"
            fill="#151C50"
            stroke={swimStroke}
            strokeOpacity={swimStrokeOpacity}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </g>
      </g>

      <path
        d="M12 87 Q46 76 84 86 Q122 96 160 83"
        fill="none"
        stroke={`url(#${waveGradId})`}
        strokeWidth="4.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
