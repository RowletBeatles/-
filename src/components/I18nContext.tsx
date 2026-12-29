import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { Globe } from 'lucide-react';
import { normalizeStoredLanguage, type Language } from '../utils/i18n';

const LANG_STORAGE_KEY = 'kcis_lf_lang_v1';

interface I18nContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  toggleLang: () => void;
  tx: (zh: string, en: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'zh',
  setLang: () => {},
  toggleLang: () => {},
  tx: (zh) => zh,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    if (typeof window === 'undefined') return 'zh';
    try {
      return normalizeStoredLanguage(localStorage.getItem(LANG_STORAGE_KEY));
    } catch {
      return 'zh';
    }
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant';
    }
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage quota issues
    }
  }, [lang]);

  const setLang = (next: Language) => setLangState(next);
  const toggleLang = () => setLangState((prev) => (prev === 'zh' ? 'en' : 'zh'));
  const tx = (zh: string, en: string) => (lang === 'en' ? en : zh);

  return (
    <I18nContext.Provider value={{ lang, setLang, toggleLang, tx }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

/**
 * Clean single-line language switch button (EN / 中文) styled for KCIS Deep Navy headers.
 */
export function LanguageToggleButton({ className = '' }: { className?: string }) {
  const { lang, toggleLang } = useI18n();
  return (
    <button
      type="button"
      onClick={toggleLang}
      aria-label={lang === 'en' ? 'Switch interface to Traditional Chinese' : '切換為英文介面'}
      title={lang === 'en' ? '切換為繁體中文' : 'Switch to English'}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition-all duration-200 hover:border-[#D4AF37]/80 hover:bg-white/20 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${className}`}
    >
      <Globe className="h-3.5 w-3.5 text-[#EAD17C]" />
      <span>{lang === 'en' ? '中文' : 'EN'}</span>
    </button>
  );
}
