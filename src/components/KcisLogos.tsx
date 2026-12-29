/**
 * Kang Chiao International School (KCIS / 康橋國際學校) Three-Logo Visual Identity System
 *
 * Uses the three official uploaded Kang Chiao logo image assets with strict role separation
 * and tailored, dignified brand motion (Section 六):
 * - Logo 1 (`KcisLogo1GoldenEmblem`): `/assets/aistudio/IMG_5546_112db959.png`
 *   Golden Circular Emblem — formal brand identity (Footer & School/Project Info),
 *   soft hover golden halo + one-time diagonal metallic gold sheen.
 * - Logo 2 (`KcisLogo2ShieldCrest`): `/assets/aistudio/IMG_5547_9b1433c1.jpeg`
 *   Academic Shield Crest — Hero Section ceremonial centerpiece (dignified entrance & hover elevation).
 * - Logo 3 (`KcisLogo3MinimalistSymbol`): `/assets/aistudio/image_8eefb7bd.png`
 *   Minimalist Circular Symbol — Navigation bar (105% hover / 95% press), Favicon,
 *   section titles, and ultra-subtle breathing background watermark.
 */

export const KCIS_LOGO_PATHS = {
  logo1GoldenEmblem: '/assets/aistudio/IMG_5546_112db959.png',
  logo2ShieldCrest: '/assets/aistudio/IMG_5547_9b1433c1.jpeg',
  logo3MinimalistSymbol: '/assets/aistudio/image_8eefb7bd.png',
} as const;

/**
 * Logo 3: 簡約版康橋校徽 (Minimalist Circular Symbol)
 * Assigned to Navigation Bar leftmost, Favicon, modal/section headers, and 3%–6% background watermarks.
 */
export function KcisLogo3MinimalistSymbol({
  className = 'h-9 w-9',
  decorative = false,
  interactive = false,
}: {
  className?: string;
  decorative?: boolean;
  interactive?: boolean;
}) {
  return (
    <img
      src={KCIS_LOGO_PATHS.logo3MinimalistSymbol}
      alt={decorative ? '' : '康橋國際學校簡約版校徽'}
      aria-hidden={decorative ? true : undefined}
      decoding="async"
      draggable={false}
      className={`${className} select-none object-contain ${
        decorative
          ? 'kcis-logo3-watermark'
          : `rounded-full bg-white p-[2px] shadow-2xs ${interactive ? 'kcis-logo3-interactive' : ''}`
      }`}
    />
  );
}

/**
 * Logo 1: 金色圓形校徽 (Golden Circular Emblem)
 * Assigned exclusively to the site-wide Footer and Formal School/Project Info areas.
 * Includes a subtle golden sheen sweep and soft halo on hover without spinning or bouncing.
 */
export function KcisLogo1GoldenEmblem({
  className = 'h-16 w-16',
}: {
  className?: string;
}) {
  return (
    <span className="kcis-logo1-wrap shrink-0">
      <img
        src={KCIS_LOGO_PATHS.logo1GoldenEmblem}
        alt="康橋國際學校金色圓形校徽"
        decoding="async"
        draggable={false}
        className={`${className} select-none rounded-full object-contain drop-shadow-xs`}
      />
    </span>
  );
}

/**
 * Logo 2: 盾牌式康橋校徽 (Academic Shield Crest)
 * Assigned exclusively as the Hero / Ceremonial academic centerpiece.
 */
export function KcisLogo2ShieldCrest({
  className = 'h-44 w-auto',
}: {
  className?: string;
}) {
  return (
    <img
      src={KCIS_LOGO_PATHS.logo2ShieldCrest}
      alt="康橋國際學校盾牌式校徽"
      decoding="async"
      draggable={false}
      className={`${className} select-none object-contain`}
    />
  );
}

/**
 * Living Kang Chiao Architectural Motif Backdrop (Sections 四、八、十五):
 * Combines animated stepped geometric motifs (inspired by Logo 3 top),
 * soft ambient KCIS Purple/Teal/Gold light orbs, floating stepped squares,
 * and subtle desktop cursor + scroll parallax (strictly pointer-events-none).
 */
export function KcisHeroMotifBackdrop({
  className = '',
  parallaxX = 0,
  parallaxY = 0,
  scrollOffset = 0,
  reducedMotion = false,
}: {
  className?: string;
  parallaxX?: number;
  parallaxY?: number;
  scrollOffset?: number;
  reducedMotion?: boolean;
}) {
  const orbTransform = reducedMotion
    ? undefined
    : `translate3d(${parallaxX}px, ${parallaxY + scrollOffset * 0.45}px, 0)`;
  const geoTransform = reducedMotion
    ? undefined
    : `translate3d(${(-parallaxX * 0.65).toFixed(2)}px, ${(
        -parallaxY * 0.65 +
        scrollOffset * 0.85
      ).toFixed(2)}px, 0)`;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    >
      {/* Layer 1: Soft animated ambient light orbs (KCIS Purple, Teal & Gold) */}
      <div
        className="absolute inset-0 transition-transform duration-300 ease-out will-change-transform"
        style={{ transform: orbTransform }}
      >
        <div
          className="animate-kcis-orb absolute -left-20 -top-24 h-72 w-72 rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(0, 134, 139, 0.34) 0%, rgba(0, 134, 139, 0) 70%)',
          }}
        />
        <div
          className="animate-kcis-orb-slow absolute right-[12%] -top-16 h-80 w-80 rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(212, 175, 55, 0.22) 0%, rgba(212, 175, 55, 0) 72%)',
          }}
        />
        <div
          className="animate-kcis-orb absolute bottom-0 left-[38%] h-64 w-64 rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(128, 13, 64, 0.32) 0%, rgba(128, 13, 64, 0) 72%)',
          }}
        />
      </div>

      {/* Layer 2: Stepped geometric architectural lines, floating Logo-3 squares & gold rings */}
      <svg
        viewBox="0 0 1200 380"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full transition-transform duration-300 ease-out will-change-transform"
        style={{ transform: geoTransform }}
      >
        {/* Low-opacity stepped geometric pattern on upper-left & upper-right */}
        <g fill="none" stroke="#FFFFFF" strokeOpacity="0.09" strokeWidth="2">
          <path d="M 0 110 H 90 V 78 H 170 V 46 H 260 V 78 H 340 V 110 H 440" />
          <path d="M 760 100 H 850 V 68 H 930 V 36 H 1020 V 68 H 1100 V 100 H 1200" />
        </g>

        {/* Floating stepped squares inspired by Logo 3's upper silhouette */}
        <g className="animate-kcis-step-float" fill="#FFFFFF">
          <rect x="132" y="54" width="16" height="16" rx="2" fillOpacity="0.14" />
          <rect x="148" y="38" width="16" height="16" rx="2" fillOpacity="0.1" />
          <rect x="520" y="34" width="14" height="14" rx="2" fill="#D4AF37" fillOpacity="0.16" />
          <rect x="534" y="48" width="14" height="14" rx="2" fillOpacity="0.1" />
        </g>
        <g className="animate-kcis-step-float-delayed" fill="#5EEAD4">
          <rect x="748" y="138" width="15" height="15" rx="2" fillOpacity="0.14" />
          <rect x="763" y="123" width="15" height="15" rx="2" fillOpacity="0.1" />
          <rect x="1095" y="146" width="14" height="14" rx="2" fill="#D4AF37" fillOpacity="0.16" />
        </g>

        {/* Subtle golden classical geometric corner lines & ceremonial crest halo rings */}
        <g fill="none" stroke="#D4AF37" strokeOpacity="0.28" strokeWidth="1.2">
          <path d="M 28 24 H 140 M 28 24 V 90" />
          <path d="M 1172 24 H 1060 M 1172 24 V 90" />
          <circle cx="980" cy="145" r="126" strokeDasharray="4 6" strokeOpacity="0.24" />
          <circle cx="980" cy="145" r="96" strokeOpacity="0.16" />
        </g>

        {/* Teal sweeping arc & ocean wave curves along lower edge */}
        <g className="animate-kcis-wave-slow">
          <path
            d="M -40 322 Q 280 256 620 306 T 1260 280 L 1260 380 L -40 380 Z"
            fill="#00868B"
            fillOpacity="0.22"
          />
          <path
            d="M -40 344 Q 260 290 560 330 T 1260 310"
            fill="none"
            stroke="#00868B"
            strokeOpacity="0.52"
            strokeWidth="3"
          />
        </g>
        <g className="animate-kcis-wave-reverse">
          <path
            d="M -40 358 Q 320 318 640 348 T 1260 336"
            fill="none"
            stroke="#D4AF37"
            strokeOpacity="0.34"
            strokeWidth="1.4"
          />
        </g>
      </svg>
    </div>
  );
}
