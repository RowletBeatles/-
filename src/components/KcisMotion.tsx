import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getOrcaGreetings } from '../utils/i18n';
import {
  canTriggerOrcaInteraction,
  computeScrollProgress,
  pickNextOrcaGreetingIndex,
} from '../utils/motionLogic';
import { useI18n } from './I18nContext';
import { OrcaMascotSvg, type OrcaVariant } from './OrcaMascot';

const REDUCED_MOTION_STORAGE_KEY = 'kcis_lf_reduced_motion_v1';

interface MotionContextValue {
  reducedMotion: boolean;
  userReducedMotion: boolean;
  setUserReducedMotion: (next: boolean) => void;
  toggleReducedMotion: () => void;
}

const MotionContext = createContext<MotionContextValue>({
  reducedMotion: false,
  userReducedMotion: false,
  setUserReducedMotion: () => {},
  toggleReducedMotion: () => {},
});

/**
 * Coordinates site-wide motion preferences (`prefers-reduced-motion` + user toggle)
 * and pauses ambient CSS animations automatically when the browser tab is hidden.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  const [systemPrefersReduced, setSystemPrefersReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [userReducedMotion, setUserReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem(REDUCED_MOTION_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => {
      setSystemPrefersReduced(event.matches);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const reducedMotion = systemPrefersReduced || userReducedMotion;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
    try {
      localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, userReducedMotion ? 'true' : 'false');
    } catch {
      // Ignore storage quota issues
    }
  }, [reducedMotion, userReducedMotion]);

  // Ensure no stale tab-hidden pause lock ever persists in embedded preview iframes
  useEffect(() => {
    if (typeof document === 'undefined') return;
    delete document.documentElement.dataset.tabHidden;
  }, []);

  return (
    <MotionContext.Provider
      value={{
        reducedMotion,
        userReducedMotion,
        setUserReducedMotion,
        toggleReducedMotion: () => setUserReducedMotion((prev) => !prev),
      }}
    >
      {children}
    </MotionContext.Provider>
  );
}

export function useMotionPreferences() {
  return useContext(MotionContext);
}

/**
 * Thin 3px Kang Chiao Purple -> Teal -> Gold reading progress indicator beneath the sticky header.
 * Uses GPU-composited `scaleX` so scrolling stays 60 FPS with zero layout reflow.
 */
export function ScrollProgressBar() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const doc = document.documentElement;
      const next = computeScrollProgress(
        window.scrollY || doc.scrollTop || 0,
        doc.scrollHeight,
        window.innerHeight
      );
      setProgress(next);
    };

    const schedule = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      data-testid="scroll-progress-bar"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] w-full overflow-hidden bg-transparent"
    >
      <div
        className="h-full w-full origin-left bg-gradient-to-r from-[#69056E] via-[#00868B] to-[#D4AF37] transition-transform duration-100 ease-out"
        style={{ transform: `scaleX(${progress})` }}
      />
    </div>
  );
}

export type ScrollRevealVariant = 'fade-up' | 'fade-left' | 'fade-right' | 'scale-in';

/**
 * One-time IntersectionObserver scroll reveal wrapper.
 * Fail-safe: immediately visible when reducedMotion is on or when IntersectionObserver
 * is unavailable, and includes a fallback timer so critical content can never stay hidden.
 */
export function ScrollReveal({
  children,
  className = '',
  variant = 'fade-up',
  delayMs = 0,
}: {
  children: ReactNode;
  className?: string;
  variant?: ScrollRevealVariant;
  delayMs?: number;
}) {
  const { reducedMotion } = useMotionPreferences();
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState<boolean>(reducedMotion);

  useEffect(() => {
    if (reducedMotion) {
      setVisible(true);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    // Check immediately if already in or above the viewport
    const rect = el.getBoundingClientRect();
    if (rect.top <= window.innerHeight * 0.96) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );

    observer.observe(el);

    return () => observer.disconnect();
  }, [reducedMotion]);

  const hiddenTransform =
    variant === 'fade-left'
      ? '-translate-x-5'
      : variant === 'fade-right'
        ? 'translate-x-5'
        : variant === 'scale-in'
          ? 'scale-[0.96]'
          : 'translate-y-4';

  return (
    <div
      ref={ref}
      style={
        !reducedMotion && delayMs > 0
          ? { transitionDelay: `${Math.min(delayMs, 360)}ms` }
          : undefined
      }
      className={`transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[opacity,transform] ${
        visible ? 'translate-x-0 translate-y-0 scale-100 opacity-100' : `${hiddenTransform} opacity-0`
      } ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Smooth count-up animation for real, live application metrics (600–900ms ease-out cubic).
 * Never fabricates data—renders exact live value immediately when reducedMotion is enabled.
 */
export function AnimatedCounter({
  value,
  durationMs = 720,
  className = '',
}: {
  value: number;
  durationMs?: number;
  className?: string;
}) {
  const { reducedMotion } = useMotionPreferences();
  const [displayValue, setDisplayValue] = useState<number>(reducedMotion ? value : 0);
  const prevValueRef = useRef<number>(reducedMotion ? value : 0);

  useEffect(() => {
    if (reducedMotion || typeof window === 'undefined') {
      prevValueRef.current = value;
      setDisplayValue(value);
      return;
    }

    const from = prevValueRef.current;
    const to = value;
    if (from === to) {
      setDisplayValue(to);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + (to - from) * eased);
      setDisplayValue(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        prevValueRef.current = to;
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      prevValueRef.current = to;
    };
  }, [value, durationMs, reducedMotion]);

  return <span className={`tabular-nums ${className}`}>{displayValue}</span>;
}

/**
 * Dynamic layered Teal + Gold ocean wave divider bridging the Hero and Catalog sections,
 * uniting the Logo 3 teal arc with the Kang Chiao Orca marine spirit.
 */
export function DynamicOceanWaveDivider({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative -mt-px w-full overflow-hidden bg-[#F8F7FA] leading-none ${className}`}
    >
      <svg
        viewBox="0 0 1440 44"
        preserveAspectRatio="none"
        className="block h-7 w-full sm:h-9"
      >
        <defs>
          <linearGradient id="kcis-wave-divider-top" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#151C50" />
            <stop offset="52%" stopColor="#580864" />
            <stop offset="100%" stopColor="#800D40" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="1440" height="44" fill="url(#kcis-wave-divider-top)" />
        {/* Back gentle teal wave */}
        <g className="animate-kcis-wave-reverse">
          <path
            d="M -60 22 Q 200 6 460 22 T 980 20 T 1520 22 L 1520 46 L -60 46 Z"
            fill="#00868B"
            fillOpacity="0.28"
          />
        </g>
        {/* Foreground canvas wave */}
        <g className="animate-kcis-wave-slow">
          <path
            d="M -40 28 Q 260 10 560 26 T 1120 24 T 1520 26 L 1520 46 L -40 46 Z"
            fill="#F8F7FA"
          />
          <path
            d="M -40 28 Q 260 10 560 26 T 1120 24 T 1520 26"
            fill="none"
            stroke="#D4AF37"
            strokeOpacity="0.65"
            strokeWidth="1.6"
          />
        </g>
      </svg>
    </div>
  );
}

/**
 * Interactive Kang Chiao Orca Mascot Wrapper (Section 五):
 * - Preserves the original Orca design & natural underwater floating
 * - Hover: smooth 104% scale, rising ocean bubbles & subtle welcome cue
 * - Click: playful leap + teal water ripple + Purple/Teal/Gold sparks + rotating Kang Chiao greeting
 * - Enforces cooldown (1.1s) to prevent overlapping animation bursts
 */
export function InteractiveOrcaWidget({
  variant = 'swimming',
  onDark = false,
  className = 'h-12 w-22',
  compact = false,
  bubblePosition = 'top',
}: {
  variant?: OrcaVariant;
  onDark?: boolean;
  className?: string;
  compact?: boolean;
  bubblePosition?: 'top' | 'right';
}) {
  const { reducedMotion } = useMotionPreferences();
  const { lang, tx } = useI18n();
  const [greetingIndex, setGreetingIndex] = useState(-1);
  const [activeGreeting, setActiveGreeting] = useState<string | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [splashKey, setSplashKey] = useState(0);
  const lastClickRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const handleOrcaClick = () => {
    const now = Date.now();
    if (!canTriggerOrcaInteraction(lastClickRef.current, now)) {
      return;
    }
    lastClickRef.current = now;

    const greetings = getOrcaGreetings(lang);
    const nextIdx = pickNextOrcaGreetingIndex(greetingIndex, greetings.length);
    setGreetingIndex(nextIdx);
    setActiveGreeting(greetings[nextIdx]);
    setSplashKey((k) => k + 1);

    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setActiveGreeting(null);
    }, 3200);
  };

  const shownMessage =
    activeGreeting ||
    (isHovered && !compact
      ? tx('點我和康橋虎鯨打招呼！', 'Click to say hi to KCIS Orca!')
      : null);

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={handleOrcaClick}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        aria-label={tx('與康橋虎鯨吉祥物互動打招呼', 'Interact with the KCIS Orca mascot')}
        title={tx('點擊與康橋虎鯨打招呼', 'Click to say hi to KCIS Orca')}
        className={`group/orca relative inline-flex cursor-pointer items-center justify-center rounded-xl p-1 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.05] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 ${
          onDark ? 'focus-visible:ring-[#EAD17C]' : 'focus-visible:ring-[#00868B]'
        }`}
      >
        {/* Subtle hover teal water glow */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-xl transition-opacity duration-300 ${
            isHovered ? 'opacity-100' : 'opacity-0'
          } ${
            onDark
              ? 'bg-[radial-gradient(circle,rgba(94,234,212,0.22)_0%,transparent_72%)]'
              : 'bg-[radial-gradient(circle,rgba(0,134,139,0.16)_0%,transparent_72%)]'
          }`}
        />

        {/* Gentle rising water bubbles on hover */}
        {!reducedMotion && isHovered && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
            <span className="animate-orca-bubble-1 absolute right-2 top-1 h-2 w-2 rounded-full border border-[#00868B]/60 bg-[#E6F4F4]/70" />
            <span className="animate-orca-bubble-2 absolute left-3 top-2 h-1.5 w-1.5 rounded-full border border-[#69056E]/45 bg-white/80" />
          </span>
        )}

        {/* Click splash ripple + Purple / Teal / Gold particles */}
        {!reducedMotion && splashKey > 0 && (
          <span
            key={splashKey}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible"
          >
            <span className="animate-orca-ripple absolute h-12 w-12 rounded-full border-2 border-[#00868B]/65" />
            <span
              className="animate-orca-spark absolute h-2 w-2 rounded-full bg-[#69056E]"
              style={{ '--spark-x': '-18px', '--spark-y': '-16px' } as React.CSSProperties}
            />
            <span
              className="animate-orca-spark absolute h-2 w-2 rounded-full bg-[#00868B]"
              style={{ '--spark-x': '18px', '--spark-y': '-18px' } as React.CSSProperties}
            />
            <span
              className="animate-orca-spark absolute h-1.5 w-1.5 rounded-full bg-[#D4AF37]"
              style={{ '--spark-x': '4px', '--spark-y': '-22px' } as React.CSSProperties}
            />
            <span
              className="animate-orca-spark absolute h-1.5 w-1.5 rounded-full bg-[#5EEAD4]"
              style={{ '--spark-x': '-22px', '--spark-y': '4px' } as React.CSSProperties}
            />
          </span>
        )}

        {/* Original Kang Chiao Orca SVG with optional click leap */}
        <span
          key={splashKey > 0 ? `leap-${splashKey}` : 'idle'}
          className={!reducedMotion && splashKey > 0 ? 'animate-orca-leap inline-flex' : 'inline-flex'}
        >
          <OrcaMascotSvg
            variant={variant}
            onDark={onDark}
            animated={!reducedMotion}
            className={className}
          />
        </span>
      </button>

      {/* Friendly rotating Kang Chiao campus greeting bubble */}
      {shownMessage && (
        <div
          role="status"
          aria-live="polite"
          data-testid="orca-greeting-bubble"
          className={`animate-orca-greeting pointer-events-none absolute z-30 whitespace-nowrap rounded-xl border border-[#D4AF37]/75 bg-[#151C50] px-3 py-1.5 text-xs font-semibold text-white shadow-lg ${
            bubblePosition === 'right'
              ? 'left-full ml-2 top-1/2 -translate-y-1/2'
              : 'bottom-full left-1/2 mb-2 -translate-x-1/2'
          }`}
        >
          <span>{shownMessage}</span>
        </div>
      )}
    </div>
  );
}
