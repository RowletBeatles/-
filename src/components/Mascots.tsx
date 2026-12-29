import { useEffect, useId, useRef } from 'react';
import type { MascotOutfit } from '../utils/mascotOutfit';
import {
  computeBeeMotionFrame,
  computeBradyMotionFrame,
  computeDropletMotionFrame,
  shouldAnimateMascots,
} from '../utils/mascotMotion';
import { useMotionPreferences } from './KcisMotion';

export type BradyHeldProp =
  | 'eraser'
  | 'earbuds'
  | 'bottle-burgundy'
  | 'bottle-navy'
  | 'bottle-silver';

export type DropletHeldProp = 'pencil' | 'phone';

export const BRADY_PROPS: BradyHeldProp[] = [
  'eraser',
  'earbuds',
  'bottle-burgundy',
  'bottle-navy',
  'bottle-silver',
];

export const DROPLET_PROPS: DropletHeldProp[] = ['pencil', 'phone'];

export function pickRandomProp<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * 處長 Brady (樹懶布萊迪)
 * Supports 3 wardrobe styles:
 * - 'basic': 樹懶綠經典 L&F 帽T
 * - 'tech': 樹懶綠未來科技裝甲（金邊護甲＋青藍反應爐）
 * - 'orca-onesie': 康橋虎鯨軟萌連身布偶裝（背鰭連帽＋虎鯨眼斑＋尾鰭）
 */
export function BradySlothSvg({
  className = 'w-36 h-36',
  isThinking = false,
  heldProp = 'bottle-burgundy',
  tiltDeg = -4.5,
  outfit = 'basic',
}: {
  className?: string;
  isThinking?: boolean;
  heldProp?: BradyHeldProp;
  tiltDeg?: number;
  outfit?: MascotOutfit;
}) {
  const uid = `${outfit}-${useId().replace(/:/g, '')}`;
  const hoodieGradId = `brady-hoodie-green-${uid}`;
  const pocketGradId = `brady-pocket-green-${uid}`;
  const techArmorId = `brady-tech-green-${uid}`;
  const techGoldId = `brady-tech-gold-${uid}`;
  const techCoreId = `brady-tech-core-${uid}`;
  const orcaPlushId = `brady-orca-plush-${uid}`;

  const isTech = outfit === 'tech';
  const isOrca = outfit === 'orca-onesie';
  const ink = isOrca ? '#0E133B' : '#173026';

  const bottleColor =
    heldProp === 'bottle-burgundy'
      ? '#800D40'
      : heldProp === 'bottle-navy'
        ? '#151C50'
        : '#C4C8D6';
  const bottleTopColor =
    heldProp === 'bottle-burgundy'
      ? '#9F1A54'
      : heldProp === 'bottle-navy'
        ? '#263175'
        : '#DCE0EC';

  const ariaLabel = isTech
    ? '處長 Brady 樹懶綠科技服吉祥物'
    : isOrca
      ? '處長 Brady 虎鯨布偶裝吉祥物'
      : '處長 Brady 樹懶綠帽T吉祥物';

  const { userReducedMotion } = useMotionPreferences();
  const animate = shouldAnimateMascots(userReducedMotion);
  const bodyRef = useRef<HTMLSpanElement | null>(null);
  const zzz1Ref = useRef<SVGGElement | null>(null);
  const zzz2Ref = useRef<SVGGElement | null>(null);
  const zzz3Ref = useRef<SVGGElement | null>(null);

  useEffect(() => {
    const bodyEl = bodyRef.current;
    const zzzEls = [zzz1Ref.current, zzz2Ref.current, zzz3Ref.current];
    const anchors: ReadonlyArray<[number, number]> = [
      [136, 45],
      [150, 30],
      [165, 16],
    ];

    if (!animate) {
      if (bodyEl) bodyEl.style.transform = '';
      zzzEls.forEach((el) => {
        if (el) {
          el.removeAttribute('transform');
          el.setAttribute('opacity', '0.85');
        }
      });
      return;
    }

    let rafId = 0;
    const startMs = performance.now();

    const tick = (now: number) => {
      const frame = computeBradyMotionFrame(now - startMs);
      if (bodyEl) {
        bodyEl.style.transformOrigin = 'center bottom';
        bodyEl.style.transform = `translate3d(0, ${frame.bodyY.toFixed(2)}px, 0) scale(${frame.bodyScaleX.toFixed(4)}, ${frame.bodyScaleY.toFixed(4)})`;
      }
      for (let i = 0; i < 3; i += 1) {
        const zEl = zzzEls[i];
        if (!zEl) continue;
        const p = frame.zzz[i];
        const [cx, cy] = anchors[i];
        zEl.setAttribute(
          'transform',
          `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) translate(${cx} ${cy}) scale(${p.scale.toFixed(3)}) translate(${-cx} ${-cy})`
        );
        zEl.setAttribute('opacity', p.opacity.toFixed(3));
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [outfit, isThinking, animate]);

  return (
    <span
      key={outfit}
      ref={bodyRef}
      data-mascot-motion={animate ? 'running' : 'paused'}
      className="inline-flex shrink-0 items-center justify-center"
    >
      <svg
        viewBox="0 0 194 198"
        className={className}
        role="img"
        aria-label={ariaLabel}
        data-mascot="brady"
        data-outfit={outfit}
      >
      <defs>
        <linearGradient id={hoodieGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#2FB86E" />
          <stop offset="55%" stopColor="#1E9655" />
          <stop offset="100%" stopColor="#146E3D" />
        </linearGradient>
        <linearGradient id={pocketGradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#177A44" />
          <stop offset="100%" stopColor="#115C33" />
        </linearGradient>
        <linearGradient id={techArmorId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="48%" stopColor="#059669" />
          <stop offset="100%" stopColor="#064E3B" />
        </linearGradient>
        <linearGradient id={techGoldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="52%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <radialGradient id={techCoreId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="45%" stopColor="#67E8F9" />
          <stop offset="100%" stopColor="#0891B2" />
        </radialGradient>
        <linearGradient id={orcaPlushId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#232E6D" />
          <stop offset="55%" stopColor="#151C50" />
          <stop offset="100%" stopColor="#0C1133" />
        </linearGradient>
      </defs>

      {/* Cozy floating Zzz sleep letters (or thinking dots) */}
      {!isThinking ? (
        <g fontFamily="Outfit, sans-serif" fontWeight="800">
          <g ref={zzz1Ref} data-anim="zzz-1">
            <text x="136" y="45" fontSize="14" fill={isOrca ? '#00868B' : '#1E9655'}>
              z
            </text>
          </g>
          <g ref={zzz2Ref} data-anim="zzz-2">
            <text x="150" y="30" fontSize="18" fill={isOrca ? '#151C50' : '#146E3D'}>
              Z
            </text>
          </g>
          <g ref={zzz3Ref} data-anim="zzz-3">
            <text x="165" y="16" fontSize="13" fill={isTech ? '#0891B2' : '#0F766E'}>
              z
            </text>
          </g>
        </g>
      ) : (
        <g>
          <g ref={zzz1Ref} data-anim="zzz-1">
            <circle cx="139" cy="40" r="4" fill={isOrca ? '#00868B' : '#2FB86E'} />
          </g>
          <g ref={zzz2Ref} data-anim="zzz-2">
            <circle cx="152" cy="28" r="6" fill={isOrca ? '#151C50' : '#1E9655'} />
          </g>
          <g ref={zzz3Ref} data-anim="zzz-3">
            <circle cx="164" cy="16" r="7.5" fill={isTech ? '#0891B2' : '#146E3D'} />
          </g>
        </g>
      )}

      {/* Soft grounded shadow oval */}
      <ellipse
        cx="95"
        cy="180"
        rx="49"
        ry="7.5"
        fill={isOrca ? '#C4D7E4' : isTech ? '#A7F3D0' : '#C2DEC9'}
        opacity="0.58"
      />

      {/* Outer static cozy sloth lean (primary breathing runs on HTML wrapper for 100% browser reliability) */}
      <g transform={`translate(3, 2) rotate(${tiltDeg} 90 160)`}>
        <g>
          {/* Orca Onesie: Playful plush tail fluke peeking behind right hip */}
          {isOrca && (
            <path
              d="M128 142 C145 140, 155 127, 165 130 C161 138, 155 142, 151 146 C158 151, 162 158, 155 162 C146 161, 138 154, 129 152 Z"
              fill={`url(#${orcaPlushId})`}
              stroke={ink}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          )}

          {/* Feet: Tech armored boots vs Orca plush booties vs Natural sloth feet */}
          {isTech ? (
            <g stroke={ink} strokeWidth="2.4" strokeLinejoin="round">
              <path
                d="M56 147 L45 165 C44 170, 52 174, 62 171 L73 160 Z"
                fill={`url(#${techArmorId})`}
              />
              <path d="M48 164 L61 168" stroke={`url(#${techGoldId})`} strokeWidth="3.2" strokeLinecap="round" />
              <path
                d="M124 147 L135 165 C136 170, 128 174, 118 171 L107 160 Z"
                fill={`url(#${techArmorId})`}
              />
              <path d="M132 164 L119 168" stroke={`url(#${techGoldId})`} strokeWidth="3.2" strokeLinecap="round" />
            </g>
          ) : isOrca ? (
            <g stroke={ink} strokeWidth="2.4" strokeLinejoin="round">
              <path
                d="M57 148 L47 164 C45 170, 53 174, 61 170 L72 160 Z"
                fill={`url(#${orcaPlushId})`}
              />
              <ellipse cx="55" cy="166" rx="5" ry="2.6" fill="#FFFFFF" opacity="0.9" />
              <path
                d="M123 148 L133 164 C135 170, 127 174, 119 170 L108 160 Z"
                fill={`url(#${orcaPlushId})`}
              />
              <ellipse cx="125" cy="166" rx="5" ry="2.6" fill="#FFFFFF" opacity="0.9" />
            </g>
          ) : (
            <>
              <g fill="#C9A075" stroke={ink} strokeWidth="2.5" strokeLinejoin="round">
                <path d="M58 148 L48 164 C46 169, 53 173, 60 170 L71 160 Z" />
                <path d="M122 148 L132 164 C134 169, 127 173, 120 170 L109 160 Z" />
              </g>
              <g stroke="#FAF3E6" strokeWidth="2.2" strokeLinecap="round">
                <line x1="50" y1="166" x2="46.5" y2="170" />
                <line x1="54.5" y1="168.5" x2="52" y2="172.5" />
                <line x1="130" y1="166" x2="133.5" y2="170" />
                <line x1="125.5" y1="168.5" x2="128" y2="172.5" />
              </g>
            </>
          )}

          {/* Torso Outfit Layer */}
          {isTech ? (
            <g>
              {/* Futuristic Emerald & Gold Iron-Suit Torso */}
              <path
                d="M44 96 C42 78, 60 72, 90 72 C120 72, 138 78, 136 96 L136 146 C136 156, 118 162, 90 162 C62 162, 44 156, 44 146 Z"
                fill={`url(#${techArmorId})`}
                stroke={ink}
                strokeWidth="2.7"
                strokeLinejoin="round"
              />
              {/* Metallic Gold Shoulder Pauldrons */}
              <path
                d="M44 96 C45 81, 57 75, 69 78 L63 97 L44 99 Z"
                fill={`url(#${techGoldId})`}
                stroke={ink}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path
                d="M136 96 C135 81, 123 75, 111 78 L117 97 L136 99 Z"
                fill={`url(#${techGoldId})`}
                stroke={ink}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              {/* Chest Armor Plate Lines & Gold Belt */}
              <path
                d="M52 104 L68 95 L112 95 L128 104"
                fill="none"
                stroke="#A7F3D0"
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.7"
              />
              <path
                d="M46 135 Q90 142 134 135 L134 146 Q90 153 46 146 Z"
                fill={`url(#${techGoldId})`}
                stroke={ink}
                strokeWidth="2"
              />
              {/* Glowing Cyan Arc Reactor Chest Core */}
              <circle cx="90" cy="97" r="9.5" fill="#0F172A" stroke="#FDE68A" strokeWidth="2.2" />
              <circle cx="90" cy="97" r="6.5" fill={`url(#${techCoreId})`} />
              <circle cx="90" cy="97" r="2.6" fill="#FFFFFF" />
              {/* Sleek L&F Chest Emblem */}
              <rect
                x="69"
                y="134"
                width="42"
                height="16"
                rx="4"
                fill="#064E3B"
                stroke={ink}
                strokeWidth="1.8"
              />
              <text
                x="90"
                y="146"
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="800"
                fontFamily="Outfit, sans-serif"
                fill="#A7F3D0"
                letterSpacing="1.2"
              >
                L&amp;F
              </text>
              {/* Armored Sleeves & Gold Forearm Gauntlets */}
              <path
                d="M45 96 C29 107, 34 126, 62 126 L69 126 L69 113 C57 112, 50 109, 48 102"
                fill={`url(#${techArmorId})`}
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path
                d="M135 96 C151 107, 146 126, 118 126 L111 126 L111 113 C123 112, 130 109, 132 102"
                fill={`url(#${techArmorId})`}
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <rect x="57" y="112" width="9" height="15" rx="2.5" fill={`url(#${techGoldId})`} stroke={ink} strokeWidth="1.7" />
              <rect x="114" y="112" width="9" height="15" rx="2.5" fill={`url(#${techGoldId})`} stroke={ink} strokeWidth="1.7" />
            </g>
          ) : isOrca ? (
            <g>
              {/* Cozy Kang Chiao Orca Plush Onesie Torso */}
              <path
                d="M44 96 C42 78, 60 72, 90 72 C120 72, 138 78, 136 96 L137 146 C137 156, 118 162, 90 162 C62 162, 43 156, 43 146 Z"
                fill={`url(#${orcaPlushId})`}
                stroke={ink}
                strokeWidth="2.7"
                strokeLinejoin="round"
              />
              {/* Crisp Fluffy White Orca Belly Patch */}
              <path
                d="M60 95 C60 85, 74 82, 90 82 C106 82, 120 85, 120 95 L123 149 C123 156, 108 160, 90 160 C72 160, 57 156, 57 149 Z"
                fill="#FFFFFF"
                stroke="#D6E2EE"
                strokeWidth="1.6"
              />
              {/* Cute Cozy Zipper Line & Stitched L&F Belly Patch */}
              <line
                x1="90"
                y1="85"
                x2="90"
                y2="132"
                stroke="#CBD5E1"
                strokeWidth="1.6"
                strokeDasharray="3 3"
              />
              <rect
                x="69"
                y="134"
                width="42"
                height="18"
                rx="6"
                fill="#00868B"
                stroke={ink}
                strokeWidth="1.9"
              />
              <text
                x="90"
                y="147"
                textAnchor="middle"
                fontSize="12"
                fontWeight="800"
                fontFamily="Outfit, sans-serif"
                fill="#FFFFFF"
                letterSpacing="1.2"
              >
                L&amp;F
              </text>
              {/* Plush Orca Flipper Sleeves hugging forward */}
              <path
                d="M45 96 C28 107, 33 127, 62 127 L69 127 L69 113 C57 112, 50 109, 48 102"
                fill={`url(#${orcaPlushId})`}
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path
                d="M135 96 C152 107, 147 127, 118 127 L111 127 L111 113 C123 112, 130 109, 132 102"
                fill={`url(#${orcaPlushId})`}
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {/* Teal plush sleeve trim */}
              <path d="M63 113 L63 127" stroke="#5EEAD4" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M117 113 L117 127" stroke="#5EEAD4" strokeWidth="2.4" strokeLinecap="round" />
            </g>
          ) : (
            <g>
              {/* Cozy Emerald-Green Pullover Hoodie Body (Basic) */}
              <path
                d="M45 96 C43 79, 61 72, 90 72 C119 72, 137 79, 135 96 L136 146 C136 156, 118 162, 90 162 C62 162, 44 156, 44 146 Z"
                fill={`url(#${hoodieGradId})`}
                stroke={ink}
                strokeWidth="2.7"
                strokeLinejoin="round"
              />
              <path
                d="M46 151 Q90 158 134 151"
                fill="none"
                stroke="#105730"
                strokeWidth="2.2"
                strokeLinecap="round"
                opacity="0.7"
              />
              <path
                d="M62 81 Q90 95 118 81"
                fill="none"
                stroke="#105730"
                strokeWidth="4.5"
                strokeLinecap="round"
                opacity="0.35"
              />
              <path
                d="M64 80 Q90 93 116 80"
                fill="none"
                stroke={ink}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <path
                d="M79 87 Q77 97 78 104"
                fill="none"
                stroke="#FAF6EE"
                strokeWidth="2.3"
                strokeLinecap="round"
              />
              <path
                d="M101 87 Q103 97 102 104"
                fill="none"
                stroke="#FAF6EE"
                strokeWidth="2.3"
                strokeLinecap="round"
              />
              <circle cx="78" cy="105" r="1.8" fill="#FAF6EE" stroke={ink} strokeWidth="0.9" />
              <circle cx="102" cy="105" r="1.8" fill="#FAF6EE" stroke={ink} strokeWidth="0.9" />
              {/* Front Kangaroo Pocket with Crisp "L&F" */}
              <path
                d="M62 131 L118 131 L122 152 Q90 157 58 152 Z"
                fill={`url(#${pocketGradId})`}
                stroke={ink}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <text
                x="90"
                y="147.5"
                textAnchor="middle"
                fontSize="14.5"
                fontWeight="800"
                fontFamily="Outfit, sans-serif"
                fill="#F5FCF7"
                letterSpacing="1.2"
              >
                L&amp;F
              </text>
              {/* Cozy Green Hoodie Sleeves hugging forward */}
              <path
                d="M46 96 C30 107, 34 126, 62 126 L69 126 L69 113 C57 112, 50 109, 48 102"
                fill={`url(#${hoodieGradId})`}
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path
                d="M134 96 C150 107, 146 126, 118 126 L111 126 L111 113 C123 112, 130 109, 132 102"
                fill={`url(#${hoodieGradId})`}
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path d="M63 113 L63 126" stroke="#105730" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M117 113 L117 126" stroke="#105730" strokeWidth="2.2" strokeLinecap="round" />
            </g>
          )}

          {/* Randomly hugged Lost & Found item cradled warmly */}
          <g transform="translate(90, 117) scale(0.7)">
            {heldProp === 'eraser' && (
              <g transform="rotate(-10)">
                <path
                  d="M-14 -16 L11 -19 L14 -6 L-11 -3 Z"
                  fill="#FFFFFF"
                  stroke={ink}
                  strokeWidth="2.1"
                  strokeLinejoin="round"
                />
                <path
                  d="M-11 -3 L14 -6 L16 3 L-9 6 Z"
                  fill="#EAC34B"
                  stroke={ink}
                  strokeWidth="2.1"
                  strokeLinejoin="round"
                />
                <path
                  d="M-9 6 L16 3 L18 19 L-7 22 Z"
                  fill="#E488A5"
                  stroke={ink}
                  strokeWidth="2.1"
                  strokeLinejoin="round"
                />
                <path
                  d="M-14 -16 L-18 -12 L-11 24 L-7 22 Z"
                  fill="#CC718E"
                  stroke={ink}
                  strokeWidth="1.9"
                  strokeLinejoin="round"
                />
              </g>
            )}

            {heldProp === 'earbuds' && (
              <g transform="rotate(4)">
                <rect
                  x="-18"
                  y="-13"
                  width="36"
                  height="26"
                  rx="9"
                  fill="#FFFFFF"
                  stroke={ink}
                  strokeWidth="2.3"
                />
                <line x1="-18" y1="-3" x2="18" y2="-3" stroke={ink} strokeWidth="1.9" />
                <path
                  d="M-4.5 -3 L-3.2 1.2 L3.2 1.2 L4.5 -3 Z"
                  fill="#ECEBF4"
                  stroke={ink}
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </g>
            )}

            {(heldProp === 'bottle-burgundy' ||
              heldProp === 'bottle-navy' ||
              heldProp === 'bottle-silver') && (
              <g transform="rotate(8)">
                <path
                  d="M-12 -15 L-12 16 A12 5 0 0 0 12 16 L12 -15 Z"
                  fill={bottleColor}
                  stroke={ink}
                  strokeWidth="2.3"
                  strokeLinejoin="round"
                />
                <path
                  d="M-12 -8 A12 4.5 0 0 0 12 -8"
                  fill="none"
                  stroke={ink}
                  strokeWidth="1.9"
                />
                <ellipse
                  cx="0"
                  cy="-15"
                  rx="12"
                  ry="4.5"
                  fill={bottleTopColor}
                  stroke={ink}
                  strokeWidth="2.2"
                />
                <line
                  x1="-6"
                  y1="-3"
                  x2="-6"
                  y2="13"
                  stroke="#FFFFFF"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  opacity="0.4"
                />
              </g>
            )}
          </g>

          {/* Signature Warm Cocoa 3-Clawed Sloth Paws */}
          <g stroke={ink} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
            <ellipse cx="71" cy="119.5" rx="5.5" ry="5.8" fill="#C9A075" />
            <path d="M73.5 115 L80 112.5 M74.5 119 L81.5 118 M73.5 123 L80 124" stroke="#FAF3E6" strokeWidth="2.5" />
            <path d="M73.5 115 L80 112.5 M74.5 119 L81.5 118 M73.5 123 L80 124" stroke={ink} strokeWidth="0.95" />

            <ellipse cx="109" cy="119.5" rx="5.5" ry="5.8" fill="#C9A075" />
            <path d="M106.5 115 L100 112.5 M105.5 119 L98.5 118 M106.5 123 L100 124" stroke="#FAF3E6" strokeWidth="2.5" />
            <path d="M106.5 115 L100 112.5 M105.5 119 L98.5 118 M106.5 123 L100 124" stroke={ink} strokeWidth="0.95" />
          </g>

          {/* Head & Outfit Headgear */}
          {isOrca ? (
            <g>
              {/* Plush Orca Dorsal Fin on top of Hood */}
              <path
                d="M84 22 C83 5, 97 1, 104 9 C101 16, 102 21, 104 26 Z"
                fill={`url(#${orcaPlushId})`}
                stroke={ink}
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              {/* Snug Round Plush Orca Hood wrapping Brady's head */}
              <path
                d="M44 63 C42 36, 62 21, 90 21 C118 21, 138 36, 136 63 C134 83, 117 91, 90 91 C63 91, 46 83, 44 63 Z"
                fill={`url(#${orcaPlushId})`}
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              {/* Iconic White Orca Eye Patches on Hood Sides */}
              <ellipse
                cx="56"
                cy="39"
                rx="10"
                ry="5"
                transform="rotate(-28 56 39)"
                fill="#FFFFFF"
              />
              <ellipse
                cx="124"
                cy="39"
                rx="10"
                ry="5"
                transform="rotate(28 124 39)"
                fill="#FFFFFF"
              />
              {/* Cute tiny stitched hood eyes on forehead rim */}
              <circle cx="71" cy="31" r="2.2" fill="#FFFFFF" />
              <circle cx="71.6" cy="30.8" r="1.1" fill="#0E133B" />
              <circle cx="109" cy="31" r="2.2" fill="#FFFFFF" />
              <circle cx="109.6" cy="30.8" r="1.1" fill="#0E133B" />
              {/* Cozy inner sloth fur rim peeking inside hood */}
              <path
                d="M52 63 C52 44, 68 35, 90 35 C112 35, 128 44, 128 63 C128 79, 112 87, 90 87 C68 87, 52 79, 52 63 Z"
                fill="#C9A075"
                stroke={ink}
                strokeWidth="2.1"
              />
            </g>
          ) : (
            <g>
              {/* Brady's Classic Round Sloth Head + 3 Hair Tufts */}
              <path
                d="M78 26 C80 14, 86 15, 88 24 C92 12, 99 14, 98 25 C104 17, 108 21, 105 29 C123 33, 132 48, 130 66 C128 81, 113 88, 90 88 C67 88, 52 81, 50 66 C48 48, 58 30, 78 26 Z"
                fill="#C9A075"
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              {/* Tech Suit Open-Face Emerald & Gold Exo-Helmet Crown + Ear Comms */}
              {isTech && (
                <g>
                  <path
                    d="M50 57 C50 38, 66 26, 90 26 C114 26, 130 38, 130 57 C126 42, 111 35, 90 35 C69 35, 54 42, 50 57 Z"
                    fill={`url(#${techArmorId})`}
                    stroke={ink}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />
                  {/* Gold Forehead Crest */}
                  <path
                    d="M74 28 L90 23 L106 28 L101 37 L79 37 Z"
                    fill={`url(#${techGoldId})`}
                    stroke={ink}
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  {/* Cyan Brow Sensor Strip */}
                  <path
                    d="M81 32 L99 32"
                    stroke="#67E8F9"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  {/* Armored Ear-Comms Pods */}
                  <rect
                    x="43"
                    y="49"
                    width="8.5"
                    height="17"
                    rx="3.5"
                    fill={`url(#${techGoldId})`}
                    stroke={ink}
                    strokeWidth="1.9"
                  />
                  <rect
                    x="128.5"
                    y="49"
                    width="8.5"
                    height="17"
                    rx="3.5"
                    fill={`url(#${techGoldId})`}
                    stroke={ink}
                    strokeWidth="1.9"
                  />
                  <circle cx="47.2" cy="57.5" r="2.2" fill="#67E8F9" />
                  <circle cx="132.8" cy="57.5" r="2.2" fill="#67E8F9" />
                </g>
              )}
            </g>
          )}

          {/* Wide cream face oval (always recognizable across all outfits) */}
          <path
            d="M57 62 C57 44, 72 37, 90 37 C108 37, 123 44, 123 62 C123 78, 109 86, 90 86 C71 86, 57 78, 57 62 Z"
            fill="#FCF7EF"
            stroke={ink}
            strokeWidth="2.3"
          />

          {/* Slanted warm cocoa eye patches */}
          <ellipse
            cx="73"
            cy="58"
            rx="12.4"
            ry="8.2"
            transform="rotate(14 73 58)"
            fill="#85654E"
            stroke={ink}
            strokeWidth="1.8"
          />
          <ellipse
            cx="107"
            cy="58"
            rx="12.4"
            ry="8.2"
            transform="rotate(-14 107 58)"
            fill="#85654E"
            stroke={ink}
            strokeWidth="1.8"
          />

          {/* Closed peaceful sleeping curved eyelids */}
          <path
            d="M65 59 Q73 65 81 59"
            fill="none"
            stroke={ink}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M99 59 Q107 65 115 59"
            fill="none"
            stroke={ink}
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Soft cozy rosy cheek blushes */}
          <ellipse cx="64" cy="69" rx="4.5" ry="2.4" fill="#F2B5A7" opacity="0.55" />
          <ellipse cx="116" cy="69" rx="4.5" ry="2.4" fill="#F2B5A7" opacity="0.55" />

          {/* Simple bold "ω" mouth */}
          <path
            d="M82 68.5 Q85.5 78 90 69.5 Q94.5 78 98 68.5"
            fill="none"
            stroke={ink}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </g>
    </svg>
    </span>
  );
}

/**
 * 秘書小水滴
 * Supports 3 wardrobe styles:
 * - 'basic': 水滴紅三顆星巫師帽＋經典水藍身體＋一般小腳
 * - 'tech': 水滴紅未來科技裝甲（金邊星冠頭盔＋青藍核心反應爐）
 * - 'orca-onesie': 康橋虎鯨軟萌連身布偶裝（背鰭連帽＋白肚肚＋小尾鰭）
 */
export function DropletSecretarySvg({
  className = 'w-20 h-22',
  active = false,
  heldProp = 'pencil',
  tiltDeg = 6,
  outfit = 'basic',
}: {
  className?: string;
  active?: boolean;
  heldProp?: DropletHeldProp;
  tiltDeg?: number;
  outfit?: MascotOutfit;
}) {
  const uid = `${outfit}-${useId().replace(/:/g, '')}`;
  const hatRedId = `drop-hat-red-${uid}`;
  const brimRedId = `drop-brim-red-${uid}`;
  const techRedId = `drop-tech-red-${uid}`;
  const techGoldId = `drop-tech-gold-${uid}`;
  const techCoreId = `drop-tech-core-${uid}`;
  const orcaPlushId = `drop-orca-plush-${uid}`;

  const isTech = outfit === 'tech';
  const isOrca = outfit === 'orca-onesie';
  const ink = '#1A2040';

  const ariaLabel = isTech
    ? '秘書小水滴水滴紅科技服吉祥物'
    : isOrca
      ? '秘書小水滴虎鯨布偶裝吉祥物'
      : '秘書小水滴水滴紅巫師帽吉祥物';

  const { userReducedMotion } = useMotionPreferences();
  const animate = shouldAnimateMascots(userReducedMotion);
  const bodyRef = useRef<HTMLSpanElement | null>(null);
  const leftArmRef = useRef<SVGGElement | null>(null);
  const rightArmRef = useRef<SVGGElement | null>(null);
  const star1Ref = useRef<SVGPathElement | null>(null);
  const star2Ref = useRef<SVGPathElement | null>(null);

  useEffect(() => {
    const bodyEl = bodyRef.current;
    const leftArmEl = leftArmRef.current;
    const rightArmEl = rightArmRef.current;
    const star1El = star1Ref.current;
    const star2El = star2Ref.current;

    if (!animate) {
      if (bodyEl) bodyEl.style.transform = '';
      if (leftArmEl) leftArmEl.removeAttribute('transform');
      if (rightArmEl) rightArmEl.removeAttribute('transform');
      if (star1El) {
        star1El.removeAttribute('transform');
        star1El.setAttribute('opacity', '0.85');
      }
      if (star2El) {
        star2El.removeAttribute('transform');
        star2El.setAttribute('opacity', '0.85');
      }
      return;
    }

    let rafId = 0;
    const startMs = performance.now();

    const tick = (now: number) => {
      const frame = computeDropletMotionFrame(now - startMs, active);
      if (bodyEl) {
        bodyEl.style.transformOrigin = 'center bottom';
        bodyEl.style.transform = `translate3d(0, ${frame.bodyY.toFixed(2)}px, 0) rotate(${frame.bodyRotateDeg.toFixed(2)}deg)`;
      }
      if (leftArmEl) {
        leftArmEl.setAttribute('transform', `rotate(${frame.leftArmDeg.toFixed(2)} 35 86)`);
      }
      if (rightArmEl) {
        rightArmEl.setAttribute('transform', `rotate(${frame.rightArmDeg.toFixed(2)} 89 86)`);
      }
      if (star1El) {
        star1El.setAttribute(
          'transform',
          `translate(22 52) scale(${frame.star1Scale.toFixed(3)}) translate(-22 -52)`
        );
        star1El.setAttribute('opacity', frame.star1Opacity.toFixed(3));
      }
      if (star2El) {
        star2El.setAttribute(
          'transform',
          `translate(101 38) scale(${frame.star2Scale.toFixed(3)}) translate(-101 -38)`
        );
        star2El.setAttribute('opacity', frame.star2Opacity.toFixed(3));
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [outfit, active, animate]);

  return (
    <span
      key={outfit}
      ref={bodyRef}
      data-mascot-motion={animate ? 'running' : 'paused'}
      className="inline-flex shrink-0 items-center justify-center"
    >
      <svg
        viewBox="-4 0 148 152"
        className={className}
        role="img"
        aria-label={ariaLabel}
        data-mascot="droplet"
        data-outfit={outfit}
      >
      <defs>
        <linearGradient id={hatRedId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F43F5E" />
          <stop offset="52%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#991B1B" />
        </linearGradient>
        <linearGradient id={brimRedId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#B91C1C" />
          <stop offset="50%" stopColor="#E11D48" />
          <stop offset="100%" stopColor="#991B1B" />
        </linearGradient>
        <linearGradient id={techRedId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="48%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#7F1D1D" />
        </linearGradient>
        <linearGradient id={techGoldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="52%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <radialGradient id={techCoreId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="48%" stopColor="#67E8F9" />
          <stop offset="100%" stopColor="#0891B2" />
        </radialGradient>
        <linearGradient id={orcaPlushId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#232E6D" />
          <stop offset="55%" stopColor="#151C50" />
          <stop offset="100%" stopColor="#0C1133" />
        </linearGradient>
      </defs>

      {/* Soft grounded shadow */}
      <ellipse
        cx="64"
        cy="141"
        rx="28"
        ry="5"
        fill={isOrca ? '#C4D7E4' : '#E8C2C8'}
        opacity="0.56"
      />

      {/* Outer friendly tilt toward Brady (primary float runs on HTML wrapper for 100% browser reliability) */}
      <g transform={`rotate(${tiltDeg} 62 118)`}>
        <g>
          {/* Playful twinkle stars */}
          <g fill={isOrca ? '#00868B' : active ? '#EF4444' : '#E0B12E'}>
            <path
              ref={star1Ref}
              data-anim="twinkle-1"
              d="M20 50 L22 45 L24 50 L29 52 L24 54 L22 59 L20 54 L15 52 Z"
            />
            <path
              ref={star2Ref}
              data-anim="twinkle-2"
              d="M99 36 L101 31 L103 36 L108 38 L103 40 L101 45 L99 40 L94 38 Z"
              fill={isOrca ? '#5EEAD4' : isTech ? '#22D3EE' : '#E11D48'}
            />
          </g>

          {/* Orca Onesie: Cute plush tail fluke peeking behind left hip */}
          {isOrca && (
            <path
              d="M36 104 C24 103, 17 94, 10 97 C13 103, 17 106, 20 108 C14 112, 12 118, 18 120 C24 119, 30 113, 36 111 Z"
              fill={`url(#${orcaPlushId})`}
              stroke={ink}
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
          )}

          {/* Legs & Feet */}
          {isTech ? (
            <g stroke={ink} strokeWidth="2.2" strokeLinejoin="round">
              <path d="M52 114 L49 125" fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
              <path
                d="M41 124 L54 124 L53 132 L40 132 C38 130, 39 126, 41 124 Z"
                fill={`url(#${techRedId})`}
              />
              <line x1="42" y1="127.5" x2="52" y2="127.5" stroke="#FDE047" strokeWidth="1.8" />

              <path d="M72 114 L75 125" fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
              <path
                d="M70 124 L83 124 C85 126, 86 130, 84 132 L71 132 Z"
                fill={`url(#${techRedId})`}
              />
              <line x1="72" y1="127.5" x2="82" y2="127.5" stroke="#FDE047" strokeWidth="1.8" />
            </g>
          ) : isOrca ? (
            <g stroke={ink} strokeWidth="2.2" strokeLinejoin="round">
              <path d="M52 114 L49 127" fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
              <ellipse cx="46.5" cy="129.5" rx="6.2" ry="3.6" fill={`url(#${orcaPlushId})`} />
              <path d="M72 114 L75 127" fill="none" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
              <ellipse cx="77.5" cy="129.5" rx="6.2" ry="3.6" fill={`url(#${orcaPlushId})`} />
            </g>
          ) : (
            <>
              <path
                d="M52 114 L49 128"
                fill="none"
                stroke={ink}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <ellipse cx="46.5" cy="129.5" rx="5.5" ry="3.1" fill={ink} />

              <path
                d="M72 114 L75 128"
                fill="none"
                stroke={ink}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <ellipse cx="77.5" cy="129.5" rx="5.5" ry="3.1" fill={ink} />
            </>
          )}

          {/* Left cheerful waving arm */}
          <g ref={leftArmRef} data-anim="wave-l">
            {isOrca ? (
              <path
                d="M36 92 C23 88, 16 79, 17 70 C21 71, 29 77, 36 83 Z"
                fill={`url(#${orcaPlushId})`}
                stroke={ink}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
            ) : (
              <path
                d="M35 88 Q21 82 18 68"
                fill="none"
                stroke={isTech ? '#B91C1C' : ink}
                strokeWidth={isTech ? '4.4' : '3.2'}
                strokeLinecap="round"
              />
            )}
            <circle
              cx="17.5"
              cy="67"
              r={isTech ? '3.4' : '3'}
              fill={isTech ? '#F59E0B' : '#2BB3BA'}
              stroke={ink}
              strokeWidth="1.8"
            />
          </g>

          {/* Right waving arm holding pencil OR 12-lens PHONE */}
          <g ref={rightArmRef} data-anim="wave-r">
            {isOrca ? (
              <path
                d="M88 92 C101 88, 108 79, 107 70 C103 71, 95 77, 88 83 Z"
                fill={`url(#${orcaPlushId})`}
                stroke={ink}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
            ) : (
              <path
                d="M89 88 Q103 82 108 69"
                fill="none"
                stroke={isTech ? '#B91C1C' : ink}
                strokeWidth={isTech ? '4.4' : '3.2'}
                strokeLinecap="round"
              />
            )}
            <circle
              cx="107.5"
              cy="69"
              r={isTech ? '3.4' : '3'}
              fill={isTech ? '#F59E0B' : '#2BB3BA'}
              stroke={ink}
              strokeWidth="1.8"
            />

            {heldProp === 'pencil' && (
              <g transform="translate(111, 61) rotate(12)">
                <rect
                  x="-5.5"
                  y="-28"
                  width="11"
                  height="7"
                  rx="2"
                  fill="#E488A5"
                  stroke={ink}
                  strokeWidth="1.9"
                />
                <rect
                  x="-5.5"
                  y="-22"
                  width="11"
                  height="5"
                  fill="#DCE0EC"
                  stroke={ink}
                  strokeWidth="1.7"
                />
                <rect
                  x="-5.5"
                  y="-17"
                  width="11"
                  height="34"
                  fill="#EAC34B"
                  stroke={ink}
                  strokeWidth="1.9"
                />
                <line x1="-1.8" y1="-17" x2="-1.8" y2="17" stroke="#A68216" strokeWidth="1.2" />
                <line x1="1.8" y1="-17" x2="1.8" y2="17" stroke="#A68216" strokeWidth="1.2" />
                <polygon
                  points="-5.5,17 5.5,17 0,27"
                  fill="#F4DEC0"
                  stroke={ink}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <polygon points="-2.2,23 2.2,23 0,27" fill={ink} />
              </g>
            )}

            {heldProp === 'phone' && (
              <g transform="translate(113, 60) rotate(6)">
                {/* Playful 12-lens smartphone prop */}
                <rect
                  x="-12"
                  y="-27"
                  width="24"
                  height="50"
                  rx="4"
                  fill="#3B4261"
                  stroke={ink}
                  strokeWidth="2"
                />
                {[0, 1, 2, 3, 4, 5].map((row) => (
                  <g key={row}>
                    <circle
                      cx="-6.8"
                      cy={-19 + row * 7.2}
                      r="2.2"
                      fill="#151C3D"
                      stroke="#E2E8F0"
                      strokeWidth="0.65"
                    />
                    <circle
                      cx="-1"
                      cy={-19 + row * 7.2}
                      r="2.2"
                      fill="#151C3D"
                      stroke="#E2E8F0"
                      strokeWidth="0.65"
                    />
                  </g>
                ))}
                {['P', 'H', 'O', 'N', 'E'].map((ch, idx) => (
                  <text
                    key={ch}
                    x="6.8"
                    y={-15 + idx * 8.5}
                    textAnchor="middle"
                    fontSize="6.4"
                    fontFamily="Outfit, sans-serif"
                    fontWeight="800"
                    fill="#F8FAFC"
                  >
                    {ch}
                  </text>
                ))}
              </g>
            )}
          </g>

          {/* Body Layer */}
          {isOrca ? (
            <g>
              {/* Plush Orca Dorsal Fin on top */}
              <path
                d="M57 36 C56 20, 68 15, 74 23 C71 29, 71 34, 73 39 Z"
                fill={`url(#${orcaPlushId})`}
                stroke={ink}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
              {/* Plump Navy-Black Plush Orca Onesie Suit wrapping teardrop */}
              <path
                d="M62 34 C40 56, 30 74, 30 92 C30 110, 44 118, 62 118 C80 118, 94 110, 94 92 C94 74, 84 56, 62 34 Z"
                fill={`url(#${orcaPlushId})`}
                stroke={ink}
                strokeWidth="2.7"
                strokeLinejoin="round"
              />
              {/* Iconic White Orca Eye Patches on Hood Sides */}
              <ellipse
                cx="42"
                cy="62"
                rx="7.5"
                ry="3.8"
                transform="rotate(-38 42 62)"
                fill="#FFFFFF"
              />
              <ellipse
                cx="82"
                cy="62"
                rx="7.5"
                ry="3.8"
                transform="rotate(38 82 62)"
                fill="#FFFFFF"
              />
              {/* Cute tiny plush hood eyes above face opening */}
              <circle cx="53" cy="51" r="1.9" fill="#FFFFFF" />
              <circle cx="53.5" cy="50.8" r="0.9" fill="#0E133B" />
              <circle cx="71" cy="51" r="1.9" fill="#FFFFFF" />
              <circle cx="71.5" cy="50.8" r="0.9" fill="#0E133B" />
              {/* Cozy Crisp White Plush Belly at bottom */}
              <path
                d="M42 103 Q62 96 82 103 C80 113, 72 117, 62 117 C52 117, 44 113, 42 103 Z"
                fill="#FFFFFF"
              />
              {/* Aqua Face Opening inside the Orca Hood */}
              <ellipse
                cx="62"
                cy="84"
                rx="21.5"
                ry="19.5"
                fill="#2BB3BA"
                stroke={ink}
                strokeWidth="2.2"
              />
              <path
                d="M46 77 Q45 83 48 87"
                fill="none"
                stroke="#D6FAFB"
                strokeWidth="2.4"
                strokeLinecap="round"
                opacity="0.9"
              />
            </g>
          ) : (
            <g>
              {/* Classic Plump Aqua-Teal Teardrop Body */}
              <path
                d="M62 42 C43 66, 33 78, 33 92 C33 108, 46 116, 62 116 C78 116, 91 108, 91 92 C91 78, 81 66, 62 42 Z"
                fill="#2BB3BA"
                stroke={ink}
                strokeWidth="2.8"
                strokeLinejoin="round"
              />

              {/* Crisp ice-aqua glossy highlight on teardrop */}
              <path
                d="M44 77 Q43 84 47 89"
                fill="none"
                stroke="#D6FAFB"
                strokeWidth="3"
                strokeLinecap="round"
                opacity="0.92"
              />

              {/* Tech Suit Crimson & Gold Lower Exo-Armor Vest + Arc Core */}
              {isTech && (
                <g>
                  <path
                    d="M34 96 Q62 104 90 96 C88 110, 77 116, 62 116 C47 116, 36 110, 34 96 Z"
                    fill={`url(#${techRedId})`}
                    stroke={ink}
                    strokeWidth="2.3"
                    strokeLinejoin="round"
                  />
                  {/* Gold armor shoulder collar trim */}
                  <path
                    d="M37 97 Q62 105 87 97"
                    fill="none"
                    stroke={`url(#${techGoldId})`}
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                  {/* Glowing Cyan Arc Reactor on Chest */}
                  <circle cx="62" cy="108" r="5.2" fill="#0F172A" stroke="#FDE047" strokeWidth="1.5" />
                  <circle cx="62" cy="108" r="3.4" fill={`url(#${techCoreId})`} />
                  <circle cx="62" cy="108" r="1.4" fill="#FFFFFF" />
                </g>
              )}
            </g>
          )}

          {/* Cute dot eyes + rosy cheeks + big happy open mouth (consistent across all outfits) */}
          <ellipse cx="53" cy="79" rx="2.9" ry="3.7" fill={ink} />
          <ellipse cx="71" cy="79" rx="2.9" ry="3.7" fill={ink} />
          <ellipse cx="45" cy="86" rx="3.4" ry="2" fill="#F43F5E" opacity="0.35" />
          <ellipse cx="79" cy="86" rx="3.4" ry="2" fill="#F43F5E" opacity="0.35" />
          <path
            d="M53 88 Q62 91 71 88 Q68.5 100 62 100 Q55.5 100 53 88 Z"
            fill="#C82852"
            stroke={ink}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />

          {/* Headgear for Basic & Tech (Orca onesie uses integrated plush hood above) */}
          {!isOrca && (
            <g>
              {/* Crimson-Red 3-Star Hat / Futuristic Crimson Tech Star-Helm */}
              <path
                d="M36 53 C42 36, 52 17, 74 10 C67 24, 77 41, 88 50 Q62 60 36 53 Z"
                fill={isTech ? `url(#${techRedId})` : `url(#${hatRedId})`}
                stroke={ink}
                strokeWidth="2.7"
                strokeLinejoin="round"
              />
              <path
                d="M46 52 C51 38, 57 25, 69 15"
                fill="none"
                stroke={isTech ? '#FDE047' : '#FDA4AF'}
                strokeWidth="2"
                strokeLinecap="round"
                opacity={isTech ? '0.85' : '0.58'}
              />
              {/* Wide Hat Brim / Aero Gold-Trimmed Visor Brim */}
              <path
                d="M27 54 Q62 45 97 51 Q62 63 27 54 Z"
                fill={isTech ? `url(#${techGoldId})` : `url(#${brimRedId})`}
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <path
                d="M38 51 Q62 56 86 49"
                fill="none"
                stroke={isTech ? '#67E8F9' : '#FDE047'}
                strokeWidth={isTech ? '2.8' : '2.2'}
                strokeLinecap="round"
              />
              {/* 3 Warm Gold / Holographic Cyan-Gold Stars */}
              <g
                fill={isTech ? '#FEF08A' : '#FDE047'}
                stroke={isTech ? '#0891B2' : ink}
                strokeWidth="1.2"
                strokeLinejoin="round"
              >
                <path d="M55 24 L57.1 28.6 L62.2 29.2 L58.4 32.6 L59.4 37.6 L55 35 L50.6 37.6 L51.6 32.6 L47.8 29.2 L52.9 28.6 Z" />
                <path d="M68 35 L69.5 38.4 L73.2 38.8 L70.4 41.2 L71.2 44.8 L68 42.9 L64.8 44.8 L65.6 41.2 L62.8 38.8 L66.5 38.4 Z" />
                <path d="M44 41 L45.1 43.4 L47.8 43.7 L45.8 45.5 L46.4 48.2 L44 46.8 L41.6 48.2 L42.2 45.5 L40.2 43.7 L42.9 43.4 Z" />
              </g>
            </g>
          )}
        </g>
      </g>
    </svg>
    </span>
  );
}

/**
 * 管理員蜜蜂
 * Supports 3 wardrobe styles:
 * - 'basic': 經典金黃黑條紋身體（無巡邏背心！）＋蜜蜂藍噴射背包、藍框墨鏡與藍色觸角珠
 * - 'tech': 蜜蜂藍未來科技飛行裝甲（金邊裝甲＋青藍電漿推進器＋全息護目鏡）
 * - 'orca-onesie': 康橋虎鯨軟萌連身布偶裝（背鰭＋白肚肚＋小尾鰭＋虎鯨兜帽，露臉戴墨鏡＋噴射背包）
 */
export function BeeManagerSvg({
  className = 'w-14 h-14',
  facing = 'right',
  tiltDeg = 6,
  outfit = 'basic',
}: {
  className?: string;
  facing?: 'left' | 'right';
  tiltDeg?: number;
  outfit?: MascotOutfit;
}) {
  const uid = `${outfit}-${useId().replace(/:/g, '')}`;
  const clipId = `bee-body-clip-${uid}`;
  const packBlueId = `bee-pack-blue-${uid}`;
  const techBlueId = `bee-tech-blue-${uid}`;
  const techGoldId = `bee-tech-gold-${uid}`;
  const orcaPlushId = `bee-orca-plush-${uid}`;

  const isTech = outfit === 'tech';
  const isOrca = outfit === 'orca-onesie';
  const ink = '#1B2038';

  const orientationTransform =
    facing === 'right'
      ? `rotate(${tiltDeg} 58 48) translate(116 0) scale(-1 1)`
      : `rotate(${tiltDeg} 58 48)`;

  const ariaLabel = isTech
    ? '管理員蜜蜂蜜蜂藍科技服吉祥物'
    : isOrca
      ? '管理員蜜蜂虎鯨布偶裝吉祥物'
      : '管理員蜜蜂黃色條紋身體與藍色配件吉祥物';

  const { userReducedMotion } = useMotionPreferences();
  const animate = shouldAnimateMascots(userReducedMotion);
  const bodyRef = useRef<HTMLSpanElement | null>(null);
  const wingRef = useRef<SVGGElement | null>(null);
  const jetRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    const bodyEl = bodyRef.current;
    const wingEl = wingRef.current;
    const jetEl = jetRef.current;

    if (!animate) {
      if (bodyEl) bodyEl.style.transform = '';
      if (wingEl) wingEl.removeAttribute('transform');
      if (jetEl) {
        jetEl.removeAttribute('transform');
        jetEl.setAttribute('opacity', '0.9');
      }
      return;
    }

    let rafId = 0;
    const startMs = performance.now();

    const tick = (now: number) => {
      const frame = computeBeeMotionFrame(now - startMs);
      if (bodyEl) {
        bodyEl.style.transformOrigin = 'center center';
        bodyEl.style.transform = `translate3d(0, ${frame.bodyY.toFixed(2)}px, 0) rotate(${frame.bodyRotateDeg.toFixed(2)}deg)`;
      }
      if (wingEl) {
        wingEl.setAttribute('transform', `rotate(${frame.wingDeg.toFixed(2)} 65 38)`);
      }
      if (jetEl) {
        jetEl.setAttribute(
          'transform',
          `translate(88 60) scale(${frame.jetScaleX.toFixed(3)} 1) translate(-88 -60)`
        );
        jetEl.setAttribute('opacity', frame.jetOpacity.toFixed(3));
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [outfit, animate]);

  return (
    <span
      key={outfit}
      ref={bodyRef}
      data-mascot-motion={animate ? 'running' : 'paused'}
      className="inline-flex shrink-0 items-center justify-center"
    >
      <svg
        viewBox="-4 -6 126 108"
        className={className}
        role="img"
        aria-label={ariaLabel}
        data-mascot="bee"
        data-outfit={outfit}
      >
      <defs>
        <linearGradient id={packBlueId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="55%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
        <linearGradient id={techBlueId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="48%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
        <linearGradient id={techGoldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id={orcaPlushId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#232E6D" />
          <stop offset="55%" stopColor="#151C50" />
          <stop offset="100%" stopColor="#0C1133" />
        </linearGradient>
      </defs>

      <g transform={orientationTransform}>
        {/* Jetpack Exhaust Flame (Cyan plasma in Tech mode, classic warm cartoon flame otherwise) */}
        <g ref={jetRef} data-anim="jet">
          <path
            d="M91 53 L109 60 L98 63 L105 69 L88 64 L92 60 L86 58 Z"
            fill={isTech ? '#06B6D4' : '#F59E0B'}
            stroke={ink}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M90 56 L100 60 L93 62 L97 65.5 L87 62 Z"
            fill={isTech ? '#CFFAFE' : '#FEF08A'}
          />
        </g>

        {/* Wings (Holographic energy wings in Tech mode, classic translucent wings otherwise) */}
        <g ref={wingRef} data-anim="wing">
          <ellipse
            cx="69"
            cy="25"
            rx="11"
            ry="16"
            transform="rotate(24 69 25)"
            fill={isTech ? '#67E8F9' : '#E0F2FE'}
            fillOpacity={isTech ? '0.68' : '0.82'}
            stroke={isTech ? '#0284C7' : ink}
            strokeWidth="2.1"
          />
          <ellipse
            cx="58"
            cy="28"
            rx="8.5"
            ry="12"
            transform="rotate(8 58 28)"
            fill={isTech ? '#CFFAFE' : '#F0F9FF'}
            fillOpacity="0.88"
            stroke={isTech ? '#0284C7' : ink}
            strokeWidth="1.9"
          />
        </g>

        {/* Orca Onesie: Cute Plush Dorsal Fin on Back & Plush Tail Fluke at Rear */}
        {isOrca && (
          <g>
            <path
              d="M55 34 C56 20, 68 18, 72 27 C69 31, 68 35, 68 38 Z"
              fill={`url(#${orcaPlushId})`}
              stroke={ink}
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <path
              d="M83 62 C93 58, 102 60, 106 66 C100 67, 96 69, 93 71 C98 75, 99 80, 93 82 C87 80, 82 74, 79 69 Z"
              fill={`url(#${orcaPlushId})`}
              stroke={ink}
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* Cobalt-Blue Backpack Jetpack (Gold-trimmed in Tech mode) */}
        <g transform="translate(80, 44) rotate(-32)">
          <rect
            x="-8"
            y="-14"
            width="17"
            height="28"
            rx="4.5"
            fill={`url(#${packBlueId})`}
            stroke={ink}
            strokeWidth="2.3"
          />
          <rect
            x="-8"
            y="-7"
            width="17"
            height="6"
            fill={isTech ? `url(#${techGoldId})` : '#93C5FD'}
            stroke={ink}
            strokeWidth="1.5"
          />
          <circle
            cx="0.5"
            cy="6"
            r="2.6"
            fill={isTech ? '#67E8F9' : '#DBEAFE'}
            stroke={ink}
            strokeWidth="1.2"
          />
        </g>

        {/* Simple cute stubby bee legs */}
        <path d="M51 74 L48 82" stroke={ink} strokeWidth="3" strokeLinecap="round" />
        <path d="M67 74 L70 81" stroke={ink} strokeWidth="3" strokeLinecap="round" />

        {/* Body Contour */}
        <clipPath id={clipId}>
          <ellipse cx="56" cy="54" rx="30" ry="23" transform="rotate(14 56 54)" />
        </clipPath>

        {isOrca ? (
          <g>
            {/* Plush Orca Onesie Body */}
            <ellipse
              cx="56"
              cy="54"
              rx="30"
              ry="23"
              transform="rotate(14 56 54)"
              fill={`url(#${orcaPlushId})`}
              stroke={ink}
              strokeWidth="2.8"
            />
            <g clipPath={`url(#${clipId})`}>
              {/* Soft White Orca Belly along underside */}
              <ellipse
                cx="53"
                cy="70"
                rx="26"
                ry="12"
                transform="rotate(14 53 70)"
                fill="#FFFFFF"
              />
              {/* Subtle teal plush belly seam */}
              <path
                d="M34 59 Q55 67 79 65"
                fill="none"
                stroke="#5EEAD4"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.7"
              />
            </g>
            <ellipse
              cx="56"
              cy="54"
              rx="30"
              ry="23"
              transform="rotate(14 56 54)"
              fill="none"
              stroke={ink}
              strokeWidth="2.8"
            />
          </g>
        ) : isTech ? (
          <g>
            {/* Cobalt-Blue & Gold Futuristic Flight Armor Body */}
            <ellipse
              cx="56"
              cy="54"
              rx="30"
              ry="23"
              transform="rotate(14 56 54)"
              fill={`url(#${techBlueId})`}
              stroke={ink}
              strokeWidth="2.8"
            />
            <g clipPath={`url(#${clipId})`}>
              {/* Sleek Gold-Accented Armor Stripes */}
              <path d="M52 24 L60 24 L41 84 L33 84 Z" fill="#0F172A" opacity="0.75" />
              <path d="M66 26 L74 26 L55 84 L47 84 Z" fill={`url(#${techGoldId})`} />
              <path d="M78 32 L92 38 L74 88 L60 88 Z" fill="#0F172A" opacity="0.75" />
              {/* Glowing Cyan Side Core */}
              <circle cx="58" cy="56" r="5" fill="#0F172A" stroke="#FDE047" strokeWidth="1.5" />
              <circle cx="58" cy="56" r="2.8" fill="#67E8F9" />
            </g>
            <ellipse
              cx="56"
              cy="54"
              rx="30"
              ry="23"
              transform="rotate(14 56 54)"
              fill="none"
              stroke={ink}
              strokeWidth="2.8"
            />
          </g>
        ) : (
          <g>
            {/* Classic Golden-Yellow Striped Bee Body (NO patrol vest!) */}
            <ellipse
              cx="56"
              cy="54"
              rx="30"
              ry="23"
              transform="rotate(14 56 54)"
              fill="#F9D54B"
              stroke={ink}
              strokeWidth="2.8"
            />
            <g clipPath={`url(#${clipId})`}>
              {/* 3 clean classic diagonal dark bee stripes */}
              <path d="M52 24 L61 24 L42 84 L32 84 Z" fill="#1F243D" />
              <path d="M66 26 L75 26 L56 84 L46 84 Z" fill="#1F243D" />
              <path d="M78 32 L92 38 L74 88 L60 88 Z" fill="#1F243D" />
            </g>
            <ellipse
              cx="56"
              cy="54"
              rx="30"
              ry="23"
              transform="rotate(14 56 54)"
              fill="none"
              stroke={ink}
              strokeWidth="2.8"
            />
          </g>
        )}

        {/* Blue Jetpack Shoulder Strap */}
        <path
          d="M65 36 Q61 52 44 68"
          fill="none"
          stroke={isTech ? '#F59E0B' : '#1D4ED8'}
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M65 36 Q61 52 44 68"
          fill="none"
          stroke={ink}
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        {/* Head & Outfit Hood/Helmet */}
        {isOrca ? (
          <g>
            {/* Plush Orca Hood framing Bee's Yellow Face */}
            <circle
              cx="41"
              cy="47"
              r="22.5"
              fill={`url(#${orcaPlushId})`}
              stroke={ink}
              strokeWidth="2.6"
            />
            {/* Iconic White Orca Eye Patch on Hood */}
            <ellipse
              cx="54"
              cy="37"
              rx="6.2"
              ry="3.1"
              transform="rotate(24 54 37)"
              fill="#FFFFFF"
            />
            <circle cx="48" cy="30" r="1.6" fill="#FFFFFF" />
            <circle cx="48.4" cy="29.8" r="0.8" fill="#0E133B" />
            {/* Inner Golden-Yellow Bee Face peeking out of Hood */}
            <circle
              cx="39"
              cy="48.5"
              r="16.2"
              fill="#F9D54B"
              stroke={ink}
              strokeWidth="2.2"
            />
          </g>
        ) : (
          <g>
            {/* Classic Round Golden-Yellow Bee Head */}
            <circle
              cx="41"
              cy="47"
              r="20"
              fill="#F9D54B"
              stroke={ink}
              strokeWidth="2.8"
            />
            {/* Tech Suit Blue & Gold Helmet Crown */}
            {isTech && (
              <g>
                <path
                  d="M22 43 C24 30, 33 25, 44 26 C55 27, 61 35, 60 44 C54 36, 46 33, 39 33 C31 33, 25 37, 22 43 Z"
                  fill={`url(#${techBlueId})`}
                  stroke={ink}
                  strokeWidth="2.1"
                  strokeLinejoin="round"
                />
                <path
                  d="M34 28 L43 25 L51 29 L48 35 L36 35 Z"
                  fill={`url(#${techGoldId})`}
                  stroke={ink}
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </g>
            )}
          </g>
        )}

        {/* Soft warm cheek blush */}
        <ellipse cx="31" cy="54" rx="3.2" ry="1.9" fill="#F59E0B" opacity="0.48" />
        <ellipse cx="50" cy="54" rx="3.2" ry="1.9" fill="#F59E0B" opacity="0.48" />

        {/* Classic Cute Curved Antennae poking up cleanly */}
        <path
          d="M36 27 Q30 15 25 17"
          fill="none"
          stroke={ink}
          strokeWidth="2.3"
          strokeLinecap="round"
        />
        <path
          d="M44 26 Q43 13 48 13"
          fill="none"
          stroke={ink}
          strokeWidth="2.3"
          strokeLinecap="round"
        />
        <circle
          cx="25"
          cy="17"
          r="2.6"
          fill={isTech ? '#22D3EE' : '#2563EB'}
          stroke={ink}
          strokeWidth="1.2"
        />
        <circle
          cx="48"
          cy="13"
          r="2.6"
          fill={isTech ? '#22D3EE' : '#2563EB'}
          stroke={ink}
          strokeWidth="1.2"
        />

        {/* Cool Sunglasses (Holographic Cyan HUD Visor in Tech mode, Cobalt-Blue shades otherwise) */}
        {isTech ? (
          <g>
            <path
              d="M21 43.5 L59 43.5 L56 52.5 Q40 54.5 24 52.5 Z"
              fill="#0891B2"
              fillOpacity="0.92"
              stroke={`url(#${techGoldId})`}
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <line
              x1="27"
              y1="47"
              x2="36"
              y2="47"
              stroke="#ECFEFF"
              strokeWidth="1.9"
              strokeLinecap="round"
              opacity="0.88"
            />
            <line
              x1="44"
              y1="47"
              x2="52"
              y2="47"
              stroke="#ECFEFF"
              strokeWidth="1.9"
              strokeLinecap="round"
              opacity="0.88"
            />
          </g>
        ) : (
          <g>
            <path d="M22 44 L59 44" stroke="#1D4ED8" strokeWidth="3.2" strokeLinecap="round" />
            <rect x="24" y="42" width="14" height="10" rx="4" fill="#151C3D" stroke="#2563EB" strokeWidth="1.9" />
            <rect x="42" y="42" width="14" height="10" rx="4" fill="#151C3D" stroke="#2563EB" strokeWidth="1.9" />
            <line x1="27" y1="45.5" x2="31" y2="49" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.72" />
            <line x1="45" y1="45.5" x2="49" y2="49" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" opacity="0.72" />
          </g>
        )}

        {/* Deadpan Cool Straight-Line Mouth */}
        <line
          x1="36"
          y1="57.5"
          x2="45.5"
          y2="57.5"
          stroke={ink}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </g>
    </svg>
    </span>
  );
}
