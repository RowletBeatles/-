/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { RotateCcw, Search, Shield } from 'lucide-react';
import { AboutUsView } from './components/AboutUsView';
import { AiOfficeSidebar } from './components/AiOfficeSidebar';
import { AdminAuthGate, type AdminAuthSession } from './components/AdminAuthGate';
import { I18nProvider, LanguageToggleButton, useI18n } from './components/I18nContext';
import { ItemCard } from './components/ItemCard';
import { ItemDetailModal } from './components/ItemDetailModal';
import {
  BRADY_PROPS,
  DROPLET_PROPS,
  pickRandomProp,
} from './components/Mascots';
import { DEFAULT_MASCOT_OUTFIT, type MascotOutfit } from './utils/mascotOutfit';
import {
  KcisHeroMotifBackdrop,
  KcisLogo1GoldenEmblem,
  KcisLogo2ShieldCrest,
  KcisLogo3MinimalistSymbol,
} from './components/KcisLogos';
import {
  AnimatedCounter,
  DynamicOceanWaveDivider,
  InteractiveOrcaWidget,
  MotionProvider,
  ScrollProgressBar,
  ScrollReveal,
  useMotionPreferences,
} from './components/KcisMotion';
import { OrcaMascotSvg } from './components/OrcaMascot';
import {
  SheetsAndLogsModal,
  type AdminModalTab,
} from './components/SheetsAndLogsModal';
import {
  parseInitialViewMode,
  translateMainCategory,
  translateSubCategory,
  type AppViewMode,
} from './utils/i18n';
import {
  CATALOG_ACTION_LOCK_MS,
  computeHeroScrollParallax,
  computeParallaxOffset,
  isClickLocked,
} from './utils/motionLogic';
import { MAIN_CATEGORIES, getSubCategories } from './data/categories';
import {
  DEFAULT_APPS_SCRIPT_URL,
  DEFAULT_GOOGLE_SHEET_URL,
  DEFAULT_TEACHER_EMAIL,
} from './data/seedItems';
import type {
  BradyHistoryEntry,
  DelistPolicyConfig,
  LostItem,
  ReservationEntry,
  SearchLogEntry,
  SheetsConfig,
  UnavailableDateRule,
} from './types';
import {
  DEFAULT_DELIST_POLICY,
  applyCompleteReservation,
  applyDeleteReservationRecord,
  applyWithdrawReservation,
  buildColumnsBDWritebackPayload,
  migrateLegacySheetsConfig,
  filterLostItems,
  formatAppsScriptEndpoint,
  getItemEffectiveDelistStatus,
  mergeLostItems,
  normalizeItemIdKey,
  parseGoogleSheetCsv,
  parseTabularRows,
  resolveItemDisplayName,
  sanitizeLostItemName,
} from './utils/lostFoundLogic';
import {
  deleteCloudCatalogItem,
  deleteCloudReservation,
  fetchCloudAnalyticsEvents,
  fetchPublicCloudState,
  recordCloudAnalyticsEvent,
  saveCloudDeletedItemIds,
  saveCloudDelistPolicy,
  submitCloudReservation,
  subscribeCloudReservations,
  updateCloudReservation,
  upsertCloudCatalogItem,
  type PublicReservationLockDoc,
} from './utils/firestoreSyncService';

const STORAGE_KEYS = {
  items: 'brady_lf_items_v2',
  views: 'brady_lf_views_v2',
  searchLogs: 'brady_lf_search_logs_v2',
  history: 'brady_lf_brady_history_v2',
  sheets: 'brady_lf_sheets_v2',
  reservations: 'brady_lf_reservations_v1',
  delistPolicy: 'brady_lf_delist_policy_v1',
  deletedItemIds: 'brady_lf_deleted_item_ids_v1',
};

const CATALOG_PAGE_SIZE = 12;

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  return (
    <I18nProvider>
      <MotionProvider>
        <AppContent />
      </MotionProvider>
    </I18nProvider>
  );
}

function AppContent() {
  const { lang, tx } = useI18n();
  const { reducedMotion, toggleReducedMotion } = useMotionPreferences();
  const [viewMode, setViewMode] = useState<AppViewMode>(() =>
    typeof window !== 'undefined' ? parseInitialViewMode(window.location.search) : 'user'
  );
  // Admin Bearer session kept strictly in React memory (never persisted to localStorage/sessionStorage)
  const [adminSession, setAdminSession] = useState<AdminAuthSession | null>(null);
  const [navScrolled, setNavScrolled] = useState(false);
  const [heroScrollOffset, setHeroScrollOffset] = useState(0);
  const [heroParallax, setHeroParallax] = useState({ x: 0, y: 0 });
  const heroSectionRef = useRef<HTMLElement | null>(null);

  const [items, setItems] = useState<LostItem[]>(() =>
    readStorage<LostItem[]>(STORAGE_KEYS.items, []).map((it) => ({
      ...it,
      name: resolveItemDisplayName(it),
    }))
  );
  const [searchLogs, setSearchLogs] = useState<SearchLogEntry[]>(() =>
    readStorage<SearchLogEntry[]>(STORAGE_KEYS.searchLogs, [])
  );
  const [bradyHistory, setBradyHistory] = useState<BradyHistoryEntry[]>(() =>
    readStorage<BradyHistoryEntry[]>(STORAGE_KEYS.history, [])
  );
  const [viewCount, setViewCount] = useState<number>(() => {
    const prev = readStorage<number>(STORAGE_KEYS.views, 0);
    return prev + 1;
  });
  const [reservations, setReservations] = useState<ReservationEntry[]>(() =>
    readStorage<ReservationEntry[]>(STORAGE_KEYS.reservations, [])
  );
  const [delistPolicy, setDelistPolicy] = useState<DelistPolicyConfig>(() =>
    readStorage<DelistPolicyConfig>(STORAGE_KEYS.delistPolicy, DEFAULT_DELIST_POLICY)
  );
  const [deletedItemIds, setDeletedItemIds] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.deletedItemIds, [])
  );
  const deletedItemIdsRef = useRef<string[]>(deletedItemIds);
  deletedItemIdsRef.current = deletedItemIds;
  const [cloudLocks, setCloudLocks] = useState<PublicReservationLockDoc[]>([]);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [catalogPage, setCatalogPage] = useState(1);
  const [sheetsConfig, setSheetsConfig] = useState<SheetsConfig>(() => {
    const saved = readStorage<SheetsConfig>(STORAGE_KEYS.sheets, {
      csvUrl: DEFAULT_GOOGLE_SHEET_URL,
      appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
      teacherEmail: DEFAULT_TEACHER_EMAIL,
      lastSyncedAt: null,
      lastWriteBackAt: null,
      sourceMode: 'google-sheet',
      autoSyncOnLoad: true,
      autoWriteBackBD: true,
    });
    return migrateLegacySheetsConfig(saved);
  });
  const [lastAutoWriteBackError, setLastAutoWriteBackError] = useState('');

  // Randomly chosen mascot props on each visit (no hardcoded demo items!)
  const [bradyProp] = useState(() => pickRandomProp(BRADY_PROPS));
  const [dropletProp] = useState(() => pickRandomProp(DROPLET_PROPS));
  // Mascot wardrobe stays in React memory only so every fresh visit starts with Basic ('basic')
  const [mascotOutfit, setMascotOutfit] = useState<MascotOutfit>(DEFAULT_MASCOT_OUTFIT);

  // Filter draft & applied state
  const [draftMain, setDraftMain] = useState<string>('all');
  const [draftSub, setDraftSub] = useState<string>('all');
  const [draftKeyword, setDraftKeyword] = useState<string>('');
  const [appliedMain, setAppliedMain] = useState<string>('all');
  const [appliedSub, setAppliedSub] = useState<string>('all');
  const [appliedKeyword, setAppliedKeyword] = useState<string>('');
  const [actionLocked, setActionLocked] = useState(false);
  const lastCatalogActionRef = useRef<number>(0);
  const actionUnlockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (actionUnlockTimerRef.current !== null) {
        window.clearTimeout(actionUnlockTimerRef.current);
      }
    };
  }, []);

  /**
   * Anti-crash rapid-click lock (Proposal #6): locks search, filter, and pagination
   * buttons briefly (~650ms) to prevent accidental spam clicks from overloading requests.
   */
  const acquireCatalogClickLock = (): boolean => {
    const now = Date.now();
    if (isClickLocked(lastCatalogActionRef.current, now, CATALOG_ACTION_LOCK_MS)) {
      return false;
    }
    lastCatalogActionRef.current = now;
    setActionLocked(true);
    if (actionUnlockTimerRef.current !== null) {
      window.clearTimeout(actionUnlockTimerRef.current);
    }
    actionUnlockTimerRef.current = window.setTimeout(() => {
      setActionLocked(false);
      actionUnlockTimerRef.current = null;
    }, CATALOG_ACTION_LOCK_MS);
    return true;
  };

  // UI & Modal states
  const [selectedItem, setSelectedItem] = useState<LostItem | null>(null);
  const [adminInitialTab, setAdminInitialTab] = useState<AdminModalTab>('sheets');
  const [officeCollapsed, setOfficeCollapsed] = useState(false);
  const [mobileOfficeOpen, setMobileOfficeOpen] = useState(false);
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState('');

  // Character-mode AI Office direct speech state (NOT a chatbot thread)
  const [currentSpeech, setCurrentSpeech] = useState<string>('今天有要找什麼嗎？');
  const [currentMatchedIds, setCurrentMatchedIds] = useState<string[]>([]);
  const [currentIsSensitive, setCurrentIsSensitive] = useState(false);
  const [currentIsError, setCurrentIsError] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  // Persist to localStorage
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.items, JSON.stringify(items));
  }, [items]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.searchLogs, JSON.stringify(searchLogs));
  }, [searchLogs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(bradyHistory));
  }, [bradyHistory]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.views, JSON.stringify(viewCount));
  }, [viewCount]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.sheets, JSON.stringify(sheetsConfig));
  }, [sheetsConfig]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.reservations, JSON.stringify(reservations));
  }, [reservations]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.delistPolicy, JSON.stringify(delistPolicy));
  }, [delistPolicy]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.deletedItemIds, JSON.stringify(deletedItemIds));
  }, [deletedItemIds]);

  useEffect(() => {
    if (lang === 'en') {
      document.title =
        viewMode === 'admin'
          ? 'KCIS Lost & Found · Admin Portal'
          : viewMode === 'about'
            ? 'KCIS Lost & Found · User Guide'
            : 'KCIS Lost & Found';
    } else {
      document.title =
        viewMode === 'admin'
          ? '康橋失物招領處 · 管理員介面'
          : viewMode === 'about'
            ? '康橋失物招領處 · 操作說明'
            : '失物招領處 version 1.0';
    }
  }, [lang, viewMode]);

  // Cloud Firestore Cross-Device Sync: load non-PII public state on mount & log anonymized page view
  useEffect(() => {
    let cancelled = false;
    void recordCloudAnalyticsEvent({
      source: 'view',
      mainCategory: 'all',
      subCategory: 'all',
      keyword: '',
      resultCount: 0,
    });
    fetchPublicCloudState()
      .then((snapshot) => {
        if (cancelled) return;
        setCloudSynced(true);
        if (snapshot.delistPolicy) {
          setDelistPolicy(snapshot.delistPolicy);
        }
        if (snapshot.deletedItemIds && snapshot.deletedItemIds.length > 0) {
          const mergedDeleted = Array.from(
            new Set([
              ...deletedItemIdsRef.current.map((id) => normalizeItemIdKey(id)),
              ...snapshot.deletedItemIds,
            ])
          );
          deletedItemIdsRef.current = mergedDeleted;
          setDeletedItemIds(mergedDeleted);
        }
        if (snapshot.catalogItems.length > 0) {
          setItems((prev) =>
            mergeLostItems(prev, snapshot.catalogItems, 'merge', {
              excludedIds: deletedItemIdsRef.current,
            }).items
          );
        }
        if (snapshot.reservationLocks.length > 0) {
          setCloudLocks(snapshot.reservationLocks);
        }
      })
      .catch(() => {
        // Offline or unconfigured fallback stays on localStorage
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Admin-only Cloud Firestore Sync: subscribe to live shared reservations & load anonymized cloud analytics
  useEffect(() => {
    if (!adminSession) return;
    const unsubscribe = subscribeCloudReservations((cloudEntries) => {
      setCloudSynced(true);
      setReservations((localPrev) => {
        const byId = new Map<string, ReservationEntry>();
        for (const c of cloudEntries) {
          byId.set(c.id, c);
        }
        for (const l of localPrev) {
          const safeId = l.id.startsWith('res_')
            ? l.id
            : `res_${l.id.replace(/[^a-zA-Z0-9_-]+/g, '_')}`;
          if (!byId.has(l.id) && !byId.has(safeId)) {
            byId.set(l.id, l);
          }
        }
        return Array.from(byId.values())
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 200);
      });
    });

    fetchCloudAnalyticsEvents()
      .then((cloudLogs) => {
        if (cloudLogs.length === 0) return;
        setSearchLogs((localPrev) => {
          const byId = new Map<string, SearchLogEntry>();
          for (const l of cloudLogs) byId.set(l.id, l);
          for (const l of localPrev) {
            if (!byId.has(l.id)) byId.set(l.id, l);
          }
          return Array.from(byId.values())
            .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
            .slice(0, 300);
        });
      })
      .catch(() => {
        // Non-blocking fallback
      });

    return () => {
      unsubscribe?.();
    };
  }, [adminSession]);

  // Navbar scroll elevation & subtle desktop-only Hero scroll parallax
  useEffect(() => {
    let rafId = 0;
    const syncScroll = () => {
      rafId = 0;
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      setNavScrolled(y > 12);
      if (reducedMotion || window.innerWidth < 1024) {
        setHeroScrollOffset(0);
      } else {
        setHeroScrollOffset(computeHeroScrollParallax(y, 0.14, 34));
      }
    };
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(syncScroll);
    };
    syncScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
    };
  }, [reducedMotion]);

  const handleHeroMouseMove = (e: MouseEvent<HTMLElement>) => {
    if (reducedMotion || window.innerWidth < 1024) return;
    const rect = heroSectionRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const ratioX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ratioY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setHeroParallax({
      x: computeParallaxOffset(ratioX, 9),
      y: computeParallaxOffset(ratioY, 7),
    });
  };

  const handleHeroMouseLeave = () => {
    setHeroParallax({ x: 0, y: 0 });
  };

  // Automatically sync latest rows from bound Google Sheets URL on app open,
  // and write back analyzed B–D column classifications when any row is blank/outdated
  useEffect(() => {
    const targetUrl = sheetsConfig.csvUrl || DEFAULT_GOOGLE_SHEET_URL;
    const scriptEndpoint = formatAppsScriptEndpoint(
      sheetsConfig.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL
    );
    const shouldAutoWriteBack = sheetsConfig.autoWriteBackBD !== false;
    if (!targetUrl || sheetsConfig.autoSyncOnLoad === false) return;
    let cancelled = false;

    fetch('/api/sheets/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: targetUrl, appsScriptUrl: scriptEndpoint }),
    })
      .then((res) => res.json())
      .then(
        async (data: {
          ok?: boolean;
          mode?: 'xlsx' | 'text';
          rows?: string[][];
          rowImages?: Record<number, string>;
          unavailableSheetName?: string;
          unavailableRules?: UnavailableDateRule[];
          text?: string;
        }) => {
          if (cancelled || !data?.ok) return;
          const parsed =
            data.mode === 'xlsx' && Array.isArray(data.rows)
              ? parseTabularRows(data.rows, {}, 0, data.rowImages, true)
              : data.text
                ? parseGoogleSheetCsv(data.text, {}, true)
                : null;
          if (!parsed || parsed.mode !== 'items') return;

          // Mirror Google Sheets so items deleted from Google Sheets also disappear here
          setItems((prev) =>
            mergeLostItems(prev, parsed.items, 'sync', {
              excludedIds: deletedItemIdsRef.current,
            }).items
          );
          setSheetsConfig((prev) => ({
            ...prev,
            csvUrl: targetUrl,
            sourceMode: 'google-sheet',
            lastSyncedAt: new Date().toISOString(),
            unavailableSheetName:
              data.unavailableSheetName ?? prev.unavailableSheetName,
            unavailableRules: Array.isArray(data.unavailableRules)
              ? data.unavailableRules
              : prev.unavailableRules,
          }));
          // Note: Spreadsheet Columns B–D write-back requires verified admin authentication
          // and is triggered inside the Admin Portal once an administrator signs in.
          void shouldAutoWriteBack;
          void scriptEndpoint;
        }
      )
      .catch(() => {
        // Silent background sync failure; cached items stay visible
      });

    return () => {
      cancelled = true;
    };
    // Run once on initial mount for the bound Google Sheet
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? '' : prev));
    }, 3000);
  };

  const recordSearchTrace = (entry: Omit<SearchLogEntry, 'id' | 'timestamp'>) => {
    const logItem: SearchLogEntry = {
      ...entry,
      id: `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
    };
    setSearchLogs((prev) => [logItem, ...prev].slice(0, 200));

    void recordCloudAnalyticsEvent({
      source: entry.source,
      mainCategory: entry.mainCategory,
      subCategory: entry.subCategory,
      keyword: entry.keyword,
      resultCount: entry.resultCount,
    });

    if (sheetsConfig.appsScriptUrl) {
      fetch('/api/sheets/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appsScriptUrl: sheetsConfig.appsScriptUrl,
          payload: { type: 'search_log', ...logItem },
        }),
      }).catch(() => {
        // Non-blocking background log sync
      });
    }
  };

  const subCategoryOptions = useMemo(
    () => getSubCategories(draftMain),
    [draftMain]
  );

  // Combine local reservations with non-PII cloud reservation locks for cross-device delist status
  const effectiveReservationsForDelist = useMemo<ReservationEntry[]>(() => {
    const existingItemIds = new Set(
      reservations
        .filter((r) => r.status !== 'withdrawn')
        .map((r) => normalizeItemIdKey(r.itemId))
    );
    const syntheticFromLocks: ReservationEntry[] = cloudLocks
      .filter((lock) => lock.active && !existingItemIds.has(normalizeItemIdKey(lock.itemId)))
      .map((lock) => ({
        id: `cloud_lock_${lock.itemId}`,
        itemId: lock.itemId,
        itemName: lock.itemId,
        mainCategory: '',
        subCategory: '',
        studentName: '',
        studentId: '',
        pickupDate: lock.pickupDate,
        pickupSlot: lock.pickupSlot,
        pickupTimeLabel: lock.pickupTimeLabel,
        teacherEmail: '',
        createdAt: lock.updatedAt,
        syncStatus: 'synced',
        status: 'active',
      }));
    return [...reservations, ...syntheticFromLocks];
  }, [reservations, cloudLocks]);

  const delistStatusById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getItemEffectiveDelistStatus>>();
    for (const item of items) {
      map.set(
        item.id,
        getItemEffectiveDelistStatus(item, effectiveReservationsForDelist, delistPolicy)
      );
    }
    return map;
  }, [items, effectiveReservationsForDelist, delistPolicy]);

  const reservationsByItemId = useMemo(() => {
    const map = new Map<string, ReservationEntry[]>();
    for (const r of effectiveReservationsForDelist) {
      if (r.status === 'withdrawn') continue;
      const list = map.get(r.itemId) ?? [];
      list.push(r);
      map.set(r.itemId, list);
    }
    return map;
  }, [effectiveReservationsForDelist]);

  const delistedItemCount = useMemo(() => {
    let count = 0;
    for (const st of delistStatusById.values()) {
      if (st.delisted) count += 1;
    }
    return count;
  }, [delistStatusById]);

  const filteredItems = useMemo(
    () =>
      filterLostItems(
        items,
        {
          mainCategory: appliedMain,
          subCategory: appliedSub,
          keyword: appliedKeyword,
        },
        { reservations: effectiveReservationsForDelist, delistPolicy }
      ),
    [items, appliedMain, appliedSub, appliedKeyword, effectiveReservationsForDelist, delistPolicy]
  );

  const totalCatalogPages = Math.max(1, Math.ceil(filteredItems.length / CATALOG_PAGE_SIZE));
  const safeCatalogPage = Math.min(catalogPage, totalCatalogPages);
  const paginatedItems = useMemo(() => {
    const start = (safeCatalogPage - 1) * CATALOG_PAGE_SIZE;
    return filteredItems.slice(start, start + CATALOG_PAGE_SIZE);
  }, [filteredItems, safeCatalogPage]);

  const itemsById = useMemo(() => {
    const map = new Map<string, LostItem>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const handleMainChange = (nextMain: string) => {
    if (!acquireCatalogClickLock()) return;
    setDraftMain(nextMain);
    setDraftSub('all');
    setAppliedMain(nextMain);
    setAppliedSub('all');
    setCatalogPage(1);
    const results = filterLostItems(
      items,
      {
        mainCategory: nextMain,
        subCategory: 'all',
        keyword: appliedKeyword,
      },
      { reservations, delistPolicy }
    );
    recordSearchTrace({
      source: 'filter',
      mainCategory: nextMain,
      subCategory: 'all',
      keyword: appliedKeyword.trim(),
      resultCount: results.length,
    });
  };

  const handleSubChange = (nextSub: string) => {
    if (!acquireCatalogClickLock()) return;
    setDraftSub(nextSub);
    setAppliedSub(nextSub);
    setCatalogPage(1);
    const results = filterLostItems(
      items,
      {
        mainCategory: draftMain,
        subCategory: nextSub,
        keyword: appliedKeyword,
      },
      { reservations, delistPolicy }
    );
    recordSearchTrace({
      source: 'filter',
      mainCategory: draftMain,
      subCategory: nextSub,
      keyword: appliedKeyword.trim(),
      resultCount: results.length,
    });
  };

  const handleSearchSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!acquireCatalogClickLock()) return;
    setAppliedMain(draftMain);
    setAppliedSub(draftSub);
    setAppliedKeyword(draftKeyword);
    setCatalogPage(1);

    const results = filterLostItems(
      items,
      {
        mainCategory: draftMain,
        subCategory: draftSub,
        keyword: draftKeyword,
      },
      { reservations, delistPolicy }
    );

    recordSearchTrace({
      source: 'filter',
      mainCategory: draftMain,
      subCategory: draftSub,
      keyword: draftKeyword.trim(),
      resultCount: results.length,
    });
  };

  const handleResetFilters = () => {
    if (!acquireCatalogClickLock()) return;
    setDraftMain('all');
    setDraftSub('all');
    setDraftKeyword('');
    setAppliedMain('all');
    setAppliedSub('all');
    setAppliedKeyword('');
    setCatalogPage(1);
    setHighlightedIds([]);
  };

  const handleCatalogPageStep = (delta: number) => {
    if (!acquireCatalogClickLock()) return;
    setCatalogPage((p) => Math.max(1, Math.min(totalCatalogPages, p + delta)));
  };

  const handleReservationCreated = (entry: ReservationEntry) => {
    setReservations((prev) => [entry, ...prev].slice(0, 200));
    setCloudLocks((prev) => [
      {
        itemId: entry.itemId,
        pickupDate: entry.pickupDate,
        pickupSlot: entry.pickupSlot,
        pickupTimeLabel: entry.pickupTimeLabel,
        active: true,
        updatedAt: entry.createdAt,
      },
      ...prev.filter((l) => normalizeItemIdKey(l.itemId) !== normalizeItemIdKey(entry.itemId)),
    ]);
    void submitCloudReservation(entry);
    recordSearchTrace({
      source: 'reservation',
      mainCategory: entry.mainCategory,
      subCategory: entry.subCategory,
      keyword: `${entry.itemId} ${entry.pickupTimeLabel}`,
      resultCount: 1,
    });
    if (
      delistPolicy.reservationDelistEnabled &&
      delistPolicy.reservationDelistTiming === 'immediate'
    ) {
      showToast(`已送出 ${entry.itemId} 預約，並依「預約下架」規則自預設列表隱藏（仍可搜尋查閱）`);
    } else {
      showToast(`已送出 ${entry.itemId} 預約領取（${entry.pickupTimeLabel}）`);
    }
  };

  const handleRetrySyncReservation = async (entry: ReservationEntry) => {
    const endpoint = formatAppsScriptEndpoint(
      sheetsConfig.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL
    );
    if (!endpoint) {
      showToast('請先於「Sheets 連動」設定 Apps Script /exec 網址');
      return;
    }
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminSession?.token) {
        headers.Authorization = `Bearer ${adminSession.token}`;
      }
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          itemId: entry.itemId,
          itemName: entry.itemName,
          mainCategory: entry.mainCategory,
          subCategory: entry.subCategory,
          studentName: entry.studentName,
          studentId: entry.studentId,
          pickupDate: entry.pickupDate,
          pickupSlot: entry.pickupSlot,
          teacherEmail:
            entry.teacherEmail || sheetsConfig.teacherEmail || DEFAULT_TEACHER_EMAIL,
          appsScriptUrl: endpoint,
          sheetUrl: sheetsConfig.csvUrl || DEFAULT_GOOGLE_SHEET_URL,
          unavailableRules: sheetsConfig.unavailableRules ?? [],
          adminRetry: true,
        }),
      });
      if (res.status === 401) {
        handleAdminUnauthorized();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        sheetWritten?: boolean;
        sheetName?: string;
        rowNumber?: number;
        emailSent?: boolean;
        emailError?: string;
        calendarCreated?: boolean;
        calendarEventId?: string;
        calendarError?: string;
        reminderScheduled?: boolean;
        reminderStatusText?: string;
        error?: string;
      };
      if (res.ok && data.ok) {
        const calendarSynced = Boolean(data.calendarCreated);
        const reminderScheduled = data.reminderScheduled !== false;
        const fullySynced = data.sheetWritten !== false && calendarSynced && reminderScheduled;
        const reminderNote =
          data.reminderStatusText ||
          `將於 ${entry.pickupDate} 早上 08:00 通知老師`;
        const calFailReason = data.calendarError
          ? `日曆失敗：${data.calendarError}`
          : '日曆待升級 v2.7 並執行 authorizeAllPermissions 授權';
        const nextSyncStatus = fullySynced ? 'synced' : 'sheet-only';
        const nextSyncMessage = fullySynced
          ? `已補傳至「${data.sheetName || '預約紀錄'}」與 Google 日曆；${reminderNote}`
          : `已補傳至「${data.sheetName || '預約紀錄'}」${calendarSynced ? '與日曆' : `（${calFailReason}）`}；${reminderNote}`;
        setReservations((prev) =>
          prev.map((r) =>
            r.id === entry.id
              ? {
                  ...r,
                  syncStatus: nextSyncStatus,
                  calendarSynced,
                  calendarEventId: data.calendarEventId,
                  reminderScheduled,
                  reminderStatusText: reminderNote,
                  syncMessage: nextSyncMessage,
                }
              : r
          )
        );
        void updateCloudReservation(entry.id, entry.itemId, {
          syncStatus: nextSyncStatus,
          calendarSynced,
          calendarEventId: data.calendarEventId,
          reminderScheduled,
          reminderStatusText: reminderNote,
          syncMessage: nextSyncMessage,
        });
        showToast(
          fullySynced
            ? `已成功補傳 ${entry.itemId} 預約、寫入 Google 日曆並排程當日 08:00 通知`
            : `已補傳 ${entry.itemId} 至試算表（${calendarSynced ? '待授權 08:00 排程' : calFailReason}）`
        );
      } else {
        setReservations((prev) =>
          prev.map((r) =>
            r.id === entry.id
              ? { ...r, syncMessage: data.error || '補傳失敗，請檢查 Apps Script 部署' }
              : r
          )
        );
        showToast(data.error || '補傳失敗，請確認 Apps Script 設定');
      }
    } catch {
      showToast('補傳逾時，請稍後再試');
    }
  };

  const handleWithdrawReservation = async (entry: ReservationEntry) => {
    const nowIso = new Date().toISOString();
    const next = applyWithdrawReservation(items, reservations, entry.id, nowIso);
    setItems(next.items);
    setReservations(next.reservations);
    setCloudLocks((prev) =>
      prev.filter((l) => normalizeItemIdKey(l.itemId) !== normalizeItemIdKey(entry.itemId))
    );
    void updateCloudReservation(
      entry.id,
      entry.itemId,
      { status: 'withdrawn', withdrawnAt: nowIso },
      true
    );

    const endpoint = formatAppsScriptEndpoint(
      sheetsConfig.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL
    );
    if (endpoint && adminSession?.token) {
      try {
        const res = await fetch('/api/reservations/withdraw', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminSession.token}`,
          },
          body: JSON.stringify({
            appsScriptUrl: endpoint,
            reservationId: entry.id,
            itemId: entry.itemId,
            studentId: entry.studentId,
            pickupDate: entry.pickupDate,
            calendarEventId: entry.calendarEventId,
          }),
        });
        if (res.status === 401) {
          handleAdminUnauthorized();
        } else if (res.ok) {
          const data = (await res.json()) as {
            sheetUpdated?: boolean;
            calendarDeleted?: boolean;
            message?: string;
          };
          if (data.sheetUpdated) {
            const msg =
              data.message ||
              (data.calendarDeleted
                ? '已撤回預約、重新上架並移除 Google 日曆行程'
                : '已撤回預約並同步至試算表');
            setReservations((prev) =>
              prev.map((r) => (r.id === entry.id ? { ...r, syncMessage: msg } : r))
            );
            void updateCloudReservation(entry.id, entry.itemId, { syncMessage: msg }, true);
          }
        }
      } catch {
        // Non-blocking remote status update; local withdrawal & item relisting already succeeded
      }
    }

    showToast(
      tx(
        `已撤回 ${entry.itemId} 的預約，該遺失物已重新上架`,
        `Withdrew reservation for ${entry.itemId}; item is back on the catalog`
      )
    );
  };

  const handleCompleteReservation = async (entry: ReservationEntry) => {
    const nowIso = new Date().toISOString();
    const next = applyCompleteReservation(
      items,
      reservations,
      deletedItemIds,
      entry.id,
      nowIso
    );
    setItems(next.items);
    setReservations(next.reservations);
    setDeletedItemIds(next.deletedItemIds);
    setCloudLocks((prev) =>
      prev.filter((l) => normalizeItemIdKey(l.itemId) !== normalizeItemIdKey(entry.itemId))
    );
    void updateCloudReservation(
      entry.id,
      entry.itemId,
      { status: 'completed', completedAt: nowIso },
      true
    );
    void deleteCloudCatalogItem(entry.itemId);
    void saveCloudDeletedItemIds(next.deletedItemIds);
    if (
      selectedItem &&
      normalizeItemIdKey(selectedItem.id) === normalizeItemIdKey(entry.itemId)
    ) {
      setSelectedItem(null);
    }

    const endpoint = formatAppsScriptEndpoint(
      sheetsConfig.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL
    );
    if (!endpoint || !adminSession?.token) {
      showToast(
        tx(
          `已完成 ${entry.itemId} 預約並從網站永久移除（尚未綁定 Apps Script，請手動刪除試算表列）`,
          `Completed ${entry.itemId} and removed locally (Apps Script not configured)`
        )
      );
      return;
    }

    try {
      const res = await fetch('/api/reservations/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminSession.token}`,
        },
        body: JSON.stringify({
          appsScriptUrl: endpoint,
          reservationId: entry.id,
          itemId: entry.itemId,
          studentName: entry.studentName,
          studentId: entry.studentId,
          pickupDate: entry.pickupDate,
          pickupSlot: entry.pickupSlot,
          calendarEventId: entry.calendarEventId,
        }),
      });
      if (res.status === 401) {
        handleAdminUnauthorized();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        sheetDeleted?: boolean;
        deletedRows?: number;
        warning?: string;
        message?: string;
        error?: string;
      };
      if (res.ok && data.ok && data.sheetDeleted) {
        const msg =
          data.message ||
          `已完成領取，並從網站與 Google Sheets 永久刪除 ${entry.itemId}`;
        setReservations((prev) =>
          prev.map((r) => (r.id === entry.id ? { ...r, syncMessage: msg } : r))
        );
        void updateCloudReservation(entry.id, entry.itemId, { syncMessage: msg }, true);
        showToast(msg);
      } else {
        const warnMsg =
          data.warning ||
          data.error ||
          '網站介面已永久刪除，但 Google Sheets 同步刪除尚未完成（請確認 Apps Script 已升級至 v2.7）。';
        setReservations((prev) =>
          prev.map((r) => (r.id === entry.id ? { ...r, syncMessage: warnMsg } : r))
        );
        showToast(warnMsg);
      }
    } catch {
      const warnMsg =
        '網站介面已永久刪除，但連線 Google Sheets 逾時；此物品已鎖定不會重新出現。';
      setReservations((prev) =>
        prev.map((r) => (r.id === entry.id ? { ...r, syncMessage: warnMsg } : r))
      );
      showToast(warnMsg);
    }
  };

  const handleDeleteReservationRecord = (entryId: string) => {
    const target = reservations.find((r) => r.id === entryId);
    setReservations((prev) => applyDeleteReservationRecord(prev, entryId));
    void deleteCloudReservation(entryId, target?.itemId);
    showToast(tx('已刪除此筆預約紀錄', 'Reservation record deleted'));
  };

  const handleUpsertAdminItem = async (nextItem: LostItem, syncToSheet: boolean) => {
    const normalizedId = normalizeItemIdKey(nextItem.id);
    setItems((prev) => {
      const idx = prev.findIndex((it) => normalizeItemIdKey(it.id) === normalizedId);
      if (idx >= 0) {
        const clone = [...prev];
        clone[idx] = nextItem;
        return clone;
      }
      return [nextItem, ...prev];
    });
    if (deletedItemIdsRef.current.some((id) => normalizeItemIdKey(id) === normalizedId)) {
      const cleaned = deletedItemIdsRef.current.filter(
        (id) => normalizeItemIdKey(id) !== normalizedId
      );
      setDeletedItemIds(cleaned);
      void saveCloudDeletedItemIds(cleaned);
    }
    await upsertCloudCatalogItem(nextItem, 'admin');

    const endpoint = formatAppsScriptEndpoint(
      sheetsConfig.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL
    );
    if (syncToSheet && endpoint && adminSession?.token) {
      try {
        await fetch('/api/sheets/log', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminSession.token}`,
          },
          body: JSON.stringify({
            appsScriptUrl: endpoint,
            payload: buildColumnsBDWritebackPayload([nextItem]),
          }),
        });
      } catch {
        // Cloud item already persisted; Sheets write-back is best-effort
      }
    }
    showToast(tx(`已儲存失物 ${nextItem.id} 並同步至雲端`, `Saved ${nextItem.id} to catalog & cloud`));
  };

  const handleRenameCatalogItem = async (
    targetItem: LostItem,
    rawNewName: string
  ): Promise<{ sheetUpdated: boolean; message: string }> => {
    const cleanName = sanitizeLostItemName(rawNewName);
    if (!cleanName) {
      throw new Error(tx('請輸入有效的失物名稱（1～80 字）。', 'Please enter a valid item name.'));
    }

    const normalizedId = normalizeItemIdKey(targetItem.id);
    const updatedItem: LostItem = {
      ...targetItem,
      name: cleanName,
      updatedAt: new Date().toISOString(),
    };

    setItems((prev) =>
      prev.map((it) => (normalizeItemIdKey(it.id) === normalizedId ? updatedItem : it))
    );
    if (selectedItem && normalizeItemIdKey(selectedItem.id) === normalizedId) {
      setSelectedItem(updatedItem);
    }

    await upsertCloudCatalogItem(updatedItem, 'override');

    const endpoint = formatAppsScriptEndpoint(
      sheetsConfig.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL
    );
    if (!endpoint || !adminSession?.token) {
      const localMsg = tx(
        `已將 ${targetItem.id} 命名為「${cleanName}」並同步至雲端資料庫（尚未綁定 Apps Script）。`,
        `Renamed ${targetItem.id} to "${cleanName}" in catalog & cloud.`
      );
      showToast(localMsg);
      return { sheetUpdated: false, message: localMsg };
    }

    try {
      const res = await fetch('/api/items/rename', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminSession.token}`,
        },
        body: JSON.stringify({
          appsScriptUrl: endpoint,
          itemId: updatedItem.id,
          name: cleanName,
          mainCategory: updatedItem.mainCategory,
          subCategory: updatedItem.subCategory,
          itemSeq: updatedItem.itemSeq,
        }),
      });
      if (res.status === 401) {
        handleAdminUnauthorized();
        throw new Error(
          tx('管理員驗證已逾時，請重新登入後再試。', 'Admin session expired. Please sign in again.')
        );
      }
      const data = (await res.json()) as {
        ok?: boolean;
        sheetUpdated?: boolean;
        warning?: string;
        message?: string;
        error?: string;
      };
      if (res.ok && data.ok && data.sheetUpdated) {
        const msg =
          data.message ||
          tx(
            `已將 ${updatedItem.id} 命名為「${cleanName}」並自動回寫至 Google Sheets！`,
            `Renamed ${updatedItem.id} to "${cleanName}" and wrote back to Google Sheets!`
          );
        showToast(msg);
        return { sheetUpdated: true, message: msg };
      }
      const warnMsg =
        data.warning ||
        data.error ||
        tx(
          `已將 ${updatedItem.id} 命名為「${cleanName}」（雲端已儲存；若要自動回寫 Google Sheets 請至「Sheets 連動」升級至 v2.7）。`,
          `Renamed ${updatedItem.id} to "${cleanName}" in cloud (upgrade Apps Script to v2.7 for Sheets write-back).`
        );
      showToast(warnMsg);
      return { sheetUpdated: false, message: warnMsg };
    } catch (err) {
      if (err instanceof Error && err.message.includes('逾時')) {
        throw err;
      }
      const fallbackMsg = tx(
        `已將 ${updatedItem.id} 命名為「${cleanName}」並儲存至雲端，但回寫 Google Sheets 逾時。`,
        `Renamed ${updatedItem.id} to "${cleanName}" in cloud, but Google Sheets write-back timed out.`
      );
      showToast(fallbackMsg);
      return { sheetUpdated: false, message: fallbackMsg };
    }
  };

  const handleDeleteCatalogItem = async (itemId: string) => {
    const normalizedId = normalizeItemIdKey(itemId);
    setItems((prev) => prev.filter((it) => normalizeItemIdKey(it.id) !== normalizedId));
    const nextDeleted = Array.from(new Set([...deletedItemIdsRef.current, normalizedId]));
    setDeletedItemIds(nextDeleted);
    await deleteCloudCatalogItem(itemId);
    await saveCloudDeletedItemIds(nextDeleted);
    showToast(tx(`已從網站與雲端移除 ${itemId}`, `Removed ${itemId} from catalog & cloud`));
  };

  const handleToggleManualDelist = (itemId: string, delist: boolean) => {
    const nowIso = new Date().toISOString();
    let updatedItem: LostItem | null = null;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        updatedItem = {
          ...it,
          delist: {
            ...(it.delist ?? {}),
            manualDelisted: delist,
            delistedAt: delist ? nowIso : undefined,
            delistReason: delist ? '管理員一鍵下架' : undefined,
          },
        };
        return updatedItem;
      })
    );
    if (updatedItem) {
      void upsertCloudCatalogItem(updatedItem, 'override');
    }
    showToast(
      delist
        ? `已一鍵下架 ${itemId}（首頁列表隱藏，仍可透過搜尋找到）`
        : `已重新上架 ${itemId}`
    );
  };

  const handleBatchManualDelist = (itemIds: string[], delist: boolean) => {
    if (itemIds.length === 0) return;
    const idSet = new Set(itemIds);
    const nowIso = new Date().toISOString();
    const updatedList: LostItem[] = [];
    setItems((prev) =>
      prev.map((it) => {
        if (!idSet.has(it.id)) return it;
        const nextIt: LostItem = {
          ...it,
          delist: {
            ...(it.delist ?? {}),
            manualDelisted: delist,
            delistedAt: delist ? nowIso : undefined,
            delistReason: delist ? '管理員批次一鍵下架' : undefined,
          },
        };
        updatedList.push(nextIt);
        return nextIt;
      })
    );
    for (const it of updatedList) {
      void upsertCloudCatalogItem(it, 'override');
    }
    showToast(
      delist
        ? `已批次下架 ${itemIds.length} 件物品（仍可透過搜尋找到）`
        : `已批次重新上架 ${itemIds.length} 件物品`
    );
  };

  const handleSetScheduledDelistDate = (itemId: string, dateStr: string) => {
    let updatedItem: LostItem | null = null;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        updatedItem = {
          ...it,
          delist: {
            ...(it.delist ?? {}),
            scheduledDelistAt: dateStr.trim() || undefined,
          },
        };
        return updatedItem;
      })
    );
    if (updatedItem) {
      void upsertCloudCatalogItem(updatedItem, 'override');
    }
    showToast(
      dateStr.trim()
        ? `已設定 ${itemId} 定期下架日期為 ${dateStr.trim()}`
        : `已清除 ${itemId} 的指定下架日期`
    );
  };

  const handleSelectItem = (item: LostItem) => {
    setSelectedItem(item);
    recordSearchTrace({
      source: 'view',
      mainCategory: item.mainCategory,
      subCategory: item.subCategory,
      keyword: item.id,
      resultCount: 1,
    });
  };

  const handleSendAiMessage = async (
    text: string,
    image?: { base64: string; mimeType: string; previewUrl: string }
  ) => {
    setAiLoading(true);
    setCurrentIsError(false);
    setCurrentIsSensitive(false);
    setCurrentMatchedIds([]);

    const displayQuery = text || '（上傳照片比對失物）';

    try {
      const response = await fetch('/api/brady', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          imageBase64: image?.base64,
          imageMimeType: image?.mimeType,
          items: items.map((it) => ({
            id: it.id,
            name: it.name,
            mainCategory: it.mainCategory,
            subCategory: it.subCategory,
            notes: it.notes,
            imageUrl: it.imageUrl,
          })),
        }),
      });

      const data = (await response.json()) as {
        reply?: string;
        matchedIds?: string[];
        isSensitive?: boolean;
        error?: string;
      };

      if (!response.ok) {
        const errText = data.error || '處長暫時沒有回應，請稍後再試。';
        setCurrentSpeech(errText);
        setCurrentIsError(true);
        setBradyHistory((prev) => [
          {
            id: `H-${Date.now()}`,
            timestamp: new Date().toISOString(),
            query: displayQuery,
            reply: errText,
            matchedIds: [],
            isSensitive: false,
            isError: true,
            imagePreview: image?.previewUrl,
          },
          ...prev,
        ]);
        return;
      }

      const replyText =
        data.reply || '小水滴幫你看過了，暫時沒有找到完全符合的物品。';
      const matchedIds = Array.isArray(data.matchedIds) ? data.matchedIds : [];
      const isSensitive = Boolean(data.isSensitive);

      setCurrentSpeech(replyText);
      setCurrentMatchedIds(matchedIds);
      setCurrentIsSensitive(isSensitive);
      if (matchedIds.length > 0) {
        setHighlightedIds(matchedIds);
      }

      setBradyHistory((prev) => [
        {
          id: `H-${Date.now()}`,
          timestamp: new Date().toISOString(),
          query: displayQuery,
          reply: replyText,
          matchedIds,
          isSensitive,
          imagePreview: image?.previewUrl,
        },
        ...prev,
      ]);

      recordSearchTrace({
        source: 'ai',
        mainCategory: 'all',
        subCategory: 'all',
        keyword: displayQuery,
        resultCount: matchedIds.length,
      });
    } catch {
      const errText = '網路連線不穩，暫時叫不醒處長 Brady。請先使用左側分類篩選。';
      setCurrentSpeech(errText);
      setCurrentIsError(true);
    } finally {
      setAiLoading(false);
    }
  };

  const switchViewMode = (nextMode: AppViewMode, tab: AdminModalTab = 'sheets') => {
    if (nextMode === 'admin') {
      setAdminInitialTab(tab);
      setSelectedItem(null);
      setMobileOfficeOpen(false);
    }
    if (nextMode === 'about') {
      setSelectedItem(null);
    }
    setViewMode(nextMode);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextMode === 'admin' || nextMode === 'about') {
        url.searchParams.set('mode', nextMode);
      } else {
        url.searchParams.delete('mode');
      }
      window.history.replaceState({}, '', url.toString());
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleNavigateToCatalog = () => {
    if (viewMode !== 'user') {
      switchViewMode('user');
      window.setTimeout(() => {
        document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleOpenAiOffice = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileOfficeOpen(true);
    } else {
      setOfficeCollapsed(false);
      window.setTimeout(() => {
        document.getElementById('brady-command-input')?.focus();
      }, 60);
    }
  };

  const hasActiveFilter =
    appliedMain !== 'all' ||
    appliedSub !== 'all' ||
    appliedKeyword.trim() !== '';

  const handleAdminLogout = () => {
    const activeToken = adminSession?.token;
    setAdminSession(null);
    if (activeToken) {
      fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      }).catch(() => {
        // Best-effort server revocation
      });
    }
    showToast(tx('已登出管理員鑰匙金庫', 'Signed out of Admin Key Vault'));
  };

  const handleAdminUnauthorized = () => {
    setAdminSession(null);
    showToast(
      tx(
        '管理員工作階段已逾時，請重新輸入鑰匙金庫密碼',
        'Admin session expired — please enter Key Vault passcode again'
      )
    );
  };

  // Dedicated Full-Page Administrator Interface (protected by server-verified Key Vault passcode)
  if (viewMode === 'admin') {
    if (!adminSession || Date.now() >= adminSession.expiresAt) {
      return (
        <>
          <AdminAuthGate
            onAuthenticated={(session) => {
              setAdminSession(session);
              showToast(tx('已通過鑰匙金庫驗證', 'Key Vault unlocked'));
            }}
            onReturnToUser={() => switchViewMode('user')}
          />
          {toastMessage && (
            <div
              role="status"
              className="kcis-toast-enter fixed bottom-5 left-1/2 z-[60] max-w-[calc(100vw-2rem)] -translate-x-1/2 truncate rounded-full bg-[#151C50] px-4 py-2 text-xs font-medium text-white shadow-lg ring-1 ring-[#D4AF37]/60"
            >
              {toastMessage}
            </div>
          )}
        </>
      );
    }

    return (
      <>
        <SheetsAndLogsModal
          key={`admin-page-${adminInitialTab}`}
          open
          pageMode
          initialTab={adminInitialTab}
          onClose={() => switchViewMode('user')}
          adminToken={adminSession.token}
          adminCredentialMode={adminSession.mode}
          adminExpiresAt={adminSession.expiresAt}
          onAdminTokenRotated={(nextToken, nextExpiresAt) => {
            setAdminSession((prev) =>
              prev
                ? { ...prev, token: nextToken, expiresAt: nextExpiresAt }
                : { token: nextToken, expiresAt: nextExpiresAt, mode: 'claimed' }
            );
            showToast(tx('已更新鑰匙金庫密碼並換發安全憑證', 'Key Vault passcode updated'));
          }}
          onAdminLogout={handleAdminLogout}
          onAdminUnauthorized={handleAdminUnauthorized}
          items={items}
          delistedCount={delistedItemCount}
          viewCount={viewCount}
          searchLogs={searchLogs}
          onClearSearchLogs={() => {
            setSearchLogs([]);
            showToast(tx('已清除搜尋紀錄痕跡', 'Search logs cleared'));
          }}
          aiHistory={bradyHistory}
          onClearAiHistory={() => {
            setBradyHistory([]);
            showToast(tx('已清除 AI 辦公室歷史紀錄', 'AI Office chat history cleared'));
          }}
          reservations={reservations}
          deletedItemIds={deletedItemIds}
          onRetrySyncReservation={handleRetrySyncReservation}
          onWithdrawReservation={handleWithdrawReservation}
          onCompleteReservation={handleCompleteReservation}
          onDeleteReservationRecord={handleDeleteReservationRecord}
          onClearReservations={() => {
            setReservations([]);
            showToast(tx('已清除本機預約紀錄', 'Local reservation logs cleared'));
          }}
          delistPolicy={delistPolicy}
          onUpdateDelistPolicy={(next) => {
            setDelistPolicy(next);
            void saveCloudDelistPolicy(next);
            showToast(tx('已更新下架規則設定並同步雲端', 'Delisting policy updated & synced'));
          }}
          onToggleManualDelist={handleToggleManualDelist}
          onSetScheduledDelistDate={handleSetScheduledDelistDate}
          onBatchManualDelist={handleBatchManualDelist}
          onUpsertItem={handleUpsertAdminItem}
          onRenameItem={handleRenameCatalogItem}
          onDeleteCatalogItem={handleDeleteCatalogItem}
          cloudSynced={cloudSynced}
          sheetsConfig={sheetsConfig}
          autoWriteBackError={lastAutoWriteBackError}
          onClearAutoWriteBackError={() => setLastAutoWriteBackError('')}
          onUpdateSheetsConfig={(next) => {
            setSheetsConfig(next);
            showToast(tx('已儲存連動設定', 'Sync settings saved'));
          }}
          onApplyImportedItems={(nextItems, sourceMode, excelMeta) => {
            setItems(nextItems);
            setSheetsConfig((prev) => ({
              ...prev,
              sourceMode,
              lastSyncedAt: new Date().toISOString(),
              excelMeta: excelMeta ?? prev.excelMeta,
            }));
            handleResetFilters();
            showToast(
              tx(
                `已同步資料（目前共 ${nextItems.length} 筆）`,
                `Data synced (${nextItems.length} items total)`
              )
            );
          }}
          onResetConnectionSettings={() => {
            setDeletedItemIds([]);
            setSheetsConfig({
              csvUrl: DEFAULT_GOOGLE_SHEET_URL,
              appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
              teacherEmail: DEFAULT_TEACHER_EMAIL,
              lastSyncedAt: null,
              lastWriteBackAt: null,
              sourceMode: 'google-sheet',
              autoSyncOnLoad: true,
              autoWriteBackBD: true,
              excelMeta: undefined,
            });
            setLastAutoWriteBackError('');
            handleResetFilters();
            showToast(
              tx(
                '已重設為預設 Google Sheets、Apps Script 與通知信箱設定，請點「立即同步讀取」載入最新失物。',
                'Reset to default Google Sheets, Apps Script, and email settings. Click "Sync Now" to reload.'
              )
            );
          }}
        />

        {toastMessage && (
          <div
            role="status"
            className="kcis-toast-enter fixed bottom-5 left-1/2 z-[60] max-w-[calc(100vw-2rem)] -translate-x-1/2 truncate rounded-full bg-[#151C50] px-4 py-2 text-xs font-medium text-white shadow-lg ring-1 ring-[#D4AF37]/60"
          >
            {toastMessage}
          </div>
        )}
      </>
    );
  }

  // Clean Student / Public User Interface
  return (
    <div className="kcis-page-canvas min-h-screen text-[#202331]">
      <div className="flex min-h-screen flex-col lg:flex-row">
        {/* Main Left Area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Sticky Academic Deep Navy Navigation Bar with Logo 3 (Minimalist Symbol) at Leftmost */}
          <div className="sticky top-0 z-30">
            <header
              className={`kcis-nav-enter relative flex items-center justify-between gap-2 px-3 py-2.5 text-white transition-all duration-300 sm:gap-4 sm:px-8 ${
                navScrolled
                  ? 'kcis-navy-bar-scrolled shadow-lg'
                  : 'kcis-navy-bar shadow-sm'
              }`}
            >
              <a
                href="#top"
                onClick={(e) => {
                  if (viewMode !== 'user') {
                    e.preventDefault();
                    switchViewMode('user');
                  }
                }}
                className="group flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] sm:gap-2.5"
              >
                <KcisLogo3MinimalistSymbol
                  interactive
                  className="h-8 w-8 shrink-0 sm:h-10 sm:w-10"
                />
                <span className="flex flex-col leading-none">
                  <span className="whitespace-nowrap font-display text-sm font-bold tracking-tight text-white transition-colors group-hover:text-[#EAD17C] sm:text-base">
                    <span className="sm:hidden">{tx('KCIS 康橋', 'KCIS L&F')}</span>
                    <span className="hidden sm:inline">
                      {tx('康橋失物招領處', 'KCIS Lost & Found')}
                    </span>
                  </span>
                  <span className="mt-0.5 hidden whitespace-nowrap font-display text-[10px] font-medium tracking-[0.12em] text-[#EAD17C] uppercase sm:inline">
                    Kang Chiao International School
                  </span>
                </span>
              </a>

              <nav
                aria-label={tx('主導覽列', 'Primary Navigation')}
                className="hidden items-center gap-5 text-sm font-medium text-white/85 md:flex"
              >
                <button
                  type="button"
                  onClick={handleNavigateToCatalog}
                  data-active={viewMode === 'user' ? 'true' : undefined}
                  className={`kcis-nav-link shrink-0 whitespace-nowrap pb-1 hover:text-white ${
                    viewMode === 'user' ? 'font-semibold text-white' : ''
                  }`}
                >
                  {tx('失物列表', 'Lost Items')}
                </button>
                <button
                  type="button"
                  onClick={handleOpenAiOffice}
                  className="kcis-nav-link shrink-0 whitespace-nowrap pb-1 hover:text-white"
                >
                  {tx('AI 辦公室', 'AI Office')}
                </button>
                <button
                  type="button"
                  onClick={() => switchViewMode('about')}
                  data-active={viewMode === 'about' ? 'true' : undefined}
                  className={`kcis-nav-link shrink-0 whitespace-nowrap pb-1 hover:text-white ${
                    viewMode === 'about' ? 'font-semibold text-white' : ''
                  }`}
                >
                  {tx('操作說明', 'User Guide')}
                </button>
              </nav>

              <div className="flex shrink-0 items-center gap-2">
                <LanguageToggleButton />
                <button
                  type="button"
                  onClick={() => switchViewMode('admin', 'sheets')}
                  className="kcis-btn-primary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D4AF37]/60 bg-[#69056E] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#800D40] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] sm:px-3.5"
                >
                  <Shield className="h-3.5 w-3.5 text-[#EAD17C]" />
                  <span>{tx('管理員介面', 'Admin')}</span>
                </button>
              </div>
            </header>
            {/* Animated Ornamental Gold Line + Scroll Reading Progress Indicator */}
            <div
              aria-hidden="true"
              className="kcis-gold-rule kcis-gold-rule-draw h-[2px] w-full"
            />
            <ScrollProgressBar />
          </div>

          {viewMode === 'about' ? (
            <AboutUsView
              onReturnToCatalog={() => switchViewMode('user')}
              onOpenAiOffice={handleOpenAiOffice}
              initialBradyProp={bradyProp}
              initialDropletProp={dropletProp}
              mascotOutfit={mascotOutfit}
              onChangeMascotOutfit={(next) => {
                setMascotOutfit(next);
              }}
            />
          ) : (
            <main id="top" className="flex-1">
            {/* Living Academic Kang Chiao Hero Section (Deep Navy → KCIS Purple → Burgundy) with Logo 2 Shield Crest */}
            <section
              ref={heroSectionRef}
              onMouseMove={handleHeroMouseMove}
              onMouseLeave={handleHeroMouseLeave}
              className="kcis-hero-academic relative overflow-hidden px-4 pt-7 pb-9 sm:px-8 sm:pt-10 sm:pb-11"
            >
              <KcisHeroMotifBackdrop
                className="absolute inset-0 h-full w-full"
                parallaxX={heroParallax.x}
                parallaxY={heroParallax.y}
                scrollOffset={heroScrollOffset}
                reducedMotion={reducedMotion}
              />

              <div className="relative z-10 mx-auto max-w-5xl">
                {/* Top Hero Row: Staggered Left Title & CTAs | Right Ceremonial Logo 2 Shield Crest */}
                <div className="flex flex-col-reverse items-center justify-between gap-6 sm:flex-row sm:items-center">
                  <div className="max-w-xl text-center sm:text-left">
                    <p className="kcis-stagger-1 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 font-display text-[11px] font-bold tracking-[0.16em] text-[#EAD17C] uppercase sm:justify-start sm:text-xs">
                      <span>Kang Chiao International School</span>
                      <span aria-hidden="true" className="hidden text-[#D4AF37]/70 sm:inline">
                        ·
                      </span>
                      <span className="whitespace-nowrap tracking-normal text-white">
                        {tx('康橋國際學校', 'Campus Portal')}
                      </span>
                    </p>
                    <h1 className="kcis-stagger-2 mt-2 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-[44px]">
                      {tx('康橋失物招領處', 'KCIS Lost & Found')}
                    </h1>
                    <p className="kcis-stagger-3 mt-2 text-xs leading-relaxed text-[#E7E5F2] sm:text-sm">
                      {tx(
                        '分類檢索、編號查詢、線上預約領取與 AI 辦公室協尋，協助康橋同學快速找回校園遺失物。',
                        'Browse by category, search by item code, reserve recess pickup online, or ask AI Office to help locate your lost belongings.'
                      )}
                    </p>

                    <div className="kcis-stagger-4 mt-4 flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
                      <a
                        href="#catalog"
                        className="kcis-btn-primary group inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/55 bg-[#69056E] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#7D0A83] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
                      >
                        <span>{tx('瀏覽失物列表', 'Browse Lost Items')}</span>
                        <span
                          aria-hidden="true"
                          className="inline-block transition-transform duration-200 group-hover:translate-x-0.5"
                        >
                          →
                        </span>
                      </a>
                      <button
                        type="button"
                        onClick={handleOpenAiOffice}
                        className="kcis-btn-secondary inline-flex items-center rounded-lg bg-[#00868B] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#006F73] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                      >
                        {tx('開啟 AI 辦公室', 'Ask AI Office')}
                      </button>
                      <button
                        type="button"
                        onClick={() => switchViewMode('about')}
                        className="inline-flex items-center rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAD17C]"
                      >
                        {tx('操作說明', 'User Guide')}
                      </button>
                    </div>
                  </div>

                  {/* Right Ceremonial Academic Focal Element: Logo 2 Shield Crest (dignified entrance & hover elevation) */}
                  <div className="kcis-stagger-5 relative flex shrink-0 items-center justify-center">
                    <div
                      aria-hidden="true"
                      className="kcis-logo2-aura pointer-events-none absolute -inset-4 rounded-3xl bg-[radial-gradient(circle,rgba(212,175,55,0.34)_0%,rgba(212,175,55,0)_72%)]"
                    />
                    <div className="kcis-logo2-plaque relative rounded-2xl border-2 border-[#D4AF37]/85 bg-white px-4 py-3 shadow-xl ring-4 ring-[#D4AF37]/15 sm:px-5 sm:py-3.5">
                      <KcisLogo2ShieldCrest className="h-[112px] w-auto sm:h-[172px] lg:h-[188px]" />
                    </div>
                  </div>
                </div>

                {/* Separated Student Welcome & Search Card featuring Interactive Kang Chiao Orca Mascot */}
                <div className="kcis-stagger-6 mt-7 rounded-2xl border border-[#D4AF37]/45 bg-white shadow-lg">
                  {/* Friendly Student Orca Welcome Ribbon (distinct hierarchy from Logo 2 above) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-2xl border-b border-[#EAE7F2] bg-gradient-to-r from-[#F6EDF7] via-[#FFFFFF] to-[#E6F4F4] px-4 py-2.5 sm:px-5">
                    <div className="flex items-center gap-3">
                      <InteractiveOrcaWidget
                        variant="swimming"
                        className="-my-1 h-12 w-[84px] shrink-0"
                        bubblePosition="top"
                      />
                      <div className="min-w-0">
                        <p className="font-display text-xs font-bold text-[#151C50] sm:text-sm">
                          {tx(
                            '康橋虎鯨協尋站 · 失物快速檢索',
                            'KCIS Orca Search Desk · Quick Lookup'
                          )}
                        </p>
                        <p className="text-[11px] text-[#575C74]">
                          {tx(
                            '點擊虎鯨可互動打招呼 · 可依分類或編號（如 #1-1-1）查詢並線上預約大下課領取',
                            'Click Orca to say hi · Filter by category or code (e.g. #1-1-1) and reserve recess pickup'
                          )}
                        </p>
                      </div>
                    </div>
                    <span className="hidden font-mono text-[11px] font-semibold tabular-nums text-[#00868B] md:inline">
                      {lang === 'en' ? (
                        <>
                          <AnimatedCounter value={items.length} /> items indexed
                        </>
                      ) : (
                        <>
                          目前收錄 <AnimatedCounter value={items.length} /> 件失物
                        </>
                      )}
                    </span>
                  </div>

                  {/* Search & Filter Form */}
                  <form
                    onSubmit={handleSearchSubmit}
                    className="grid grid-cols-1 gap-3 p-4 text-left sm:grid-cols-2 sm:p-5 lg:grid-cols-[1fr_1fr_1.35fr_auto]"
                    aria-label={tx('失物分類與編號搜尋', 'Search lost items by category and code')}
                  >
                    <div>
                      <label
                        htmlFor="filter-main-category"
                        className="mb-1 block text-xs font-semibold text-[#151C50]"
                      >
                        {tx('總分類', 'Category')}
                      </label>
                      <select
                        id="filter-main-category"
                        value={draftMain}
                        onChange={(e) => handleMainChange(e.target.value)}
                        className="h-11 w-full rounded-lg border border-[#D6D2E4] bg-white px-3 text-sm text-[#202331] transition-all duration-200 hover:border-[#00868B]/60 focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                      >
                        <option value="all">{tx('總分類（全部）', 'All Categories')}</option>
                        {MAIN_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {translateMainCategory(cat, lang)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="filter-sub-category"
                        className="mb-1 block text-xs font-semibold text-[#151C50]"
                      >
                        {tx('細分類', 'Subcategory')}
                      </label>
                      <select
                        id="filter-sub-category"
                        value={draftSub}
                        disabled={draftMain === 'all'}
                        onChange={(e) => handleSubChange(e.target.value)}
                        className="h-11 w-full rounded-lg border border-[#D6D2E4] bg-white px-3 text-sm text-[#202331] transition-all duration-200 hover:border-[#00868B]/60 focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20 disabled:cursor-not-allowed disabled:bg-[#F4F3F8] disabled:text-[#868BA3]"
                      >
                        <option value="all">
                          {draftMain === 'all'
                            ? tx('細分類（先選總分類）', 'Select category first')
                            : tx('全部細分類', 'All Subcategories')}
                        </option>
                        {subCategoryOptions.map((sub) => (
                          <option key={sub} value={sub}>
                            {translateSubCategory(sub, lang)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2 lg:col-span-1">
                      <label
                        htmlFor="filter-keyword"
                        className="mb-1 block text-xs font-semibold text-[#151C50]"
                      >
                        {tx('編號搜尋', 'Code / Keyword')}
                      </label>
                      <input
                        id="filter-keyword"
                        type="text"
                        value={draftKeyword}
                        onChange={(e) => setDraftKeyword(e.target.value)}
                        placeholder={tx('例如：#1-1-1、#2-1-1', 'e.g. #1-1-1, #2-1-1')}
                        className="h-11 w-full rounded-lg border border-[#D6D2E4] bg-white px-3 text-sm text-[#202331] placeholder-[#868BA3] transition-all duration-200 hover:border-[#00868B]/60 focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                      />
                    </div>

                    <div className="flex items-end sm:col-span-2 lg:col-span-1">
                      <button
                        type="submit"
                        disabled={actionLocked}
                        className="kcis-btn-primary flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#69056E] px-6 text-sm font-semibold text-white shadow-xs hover:bg-[#4E0352] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#69056E]/40 disabled:cursor-wait disabled:opacity-65 lg:w-auto"
                      >
                        <Search className="h-4 w-4" />
                        <span>{tx('搜尋', 'Search')}</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </section>

            {/* Dynamic Layered Teal + Gold Ocean Wave Transition */}
            <DynamicOceanWaveDivider />

            {/* List Section (列表) with subtle 4% Logo 3 Background Watermark */}
            <section
              id="catalog"
              className="relative mx-auto max-w-5xl overflow-hidden px-4 py-7 pb-24 sm:px-8 sm:py-9 lg:pb-12"
            >
              {/* Subtle 4% opacity Logo 3 architectural watermark */}
              <KcisLogo3MinimalistSymbol
                decorative
                className="pointer-events-none absolute -right-12 top-6 h-64 w-64 opacity-[0.04]"
              />

              {/* Section Header paired with Logo 3 Minimalist Symbol */}
              <ScrollReveal className="relative z-10 mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFEB] pb-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <KcisLogo3MinimalistSymbol interactive className="h-7 w-7 shrink-0" />
                  <h2 className="font-display text-xl font-bold tracking-tight text-[#151C50] sm:text-2xl">
                    {tx('失物列表', 'Lost Items')}
                  </h2>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#00868B]">
                    {lang === 'en' ? (
                      <>
                        <AnimatedCounter value={filteredItems.length} /> items
                      </>
                    ) : (
                      <>
                        共 <AnimatedCounter value={filteredItems.length} /> 件
                      </>
                    )}
                  </span>
                  {!hasActiveFilter && delistedItemCount > 0 && (
                    <span className="text-xs font-medium text-[#69056E]">
                      {tx(
                        `· 已隱藏 ${delistedItemCount} 件下架物品（可由上方搜尋查閱）`,
                        `· ${delistedItemCount} delisted item(s) hidden (searchable above)`
                      )}
                    </span>
                  )}
                  {hasActiveFilter && (
                    <button
                      type="button"
                      disabled={actionLocked}
                      onClick={handleResetFilters}
                      className="ml-1 flex items-center gap-1 text-xs font-semibold text-[#00868B] transition-colors hover:text-[#69056E] hover:underline disabled:cursor-wait disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{tx('清除篩選', 'Reset Filters')}</span>
                    </button>
                  )}
                </div>

                <p className="text-xs text-[#575C74]">
                  {tx(
                    '點選任一失物卡片即可放大檢視並預約領取',
                    'Select any item card to inspect details and reserve pickup'
                  )}
                </p>
              </ScrollReveal>

              {/* Interactive Category Quick-Filter Bar (KCIS Purple & Teal) */}
              <div
                role="group"
                aria-label={tx('快速總分類篩選', 'Quick category filters')}
                className="relative z-10 mb-5 flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E2DFEB] bg-white p-1.5 shadow-2xs"
              >
                <button
                  type="button"
                  disabled={actionLocked}
                  onClick={() => handleMainChange('all')}
                  aria-pressed={appliedMain === 'all'}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-200 disabled:cursor-wait disabled:opacity-65 ${
                    appliedMain === 'all'
                      ? 'bg-[#69056E] text-white shadow-xs'
                      : 'text-[#393D56] hover:bg-[#F6EDF7] hover:text-[#69056E]'
                  }`}
                >
                  {tx('全部失物', 'All Items')}
                </button>
                {MAIN_CATEGORIES.map((cat, idx) => {
                  const isActive = appliedMain === cat;
                  const activeBg =
                    idx % 2 === 0
                      ? 'bg-[#69056E] text-white shadow-xs'
                      : 'bg-[#00868B] text-white shadow-xs';
                  return (
                    <button
                      key={cat}
                      type="button"
                      disabled={actionLocked}
                      onClick={() => handleMainChange(cat)}
                      aria-pressed={isActive}
                      className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-200 disabled:cursor-wait disabled:opacity-65 ${
                        isActive
                          ? activeBg
                          : 'text-[#393D56] hover:bg-[#E6F4F4] hover:text-[#00868B]'
                      }`}
                    >
                      {translateMainCategory(cat, lang)}
                    </button>
                  );
                })}
              </div>

              {filteredItems.length === 0 ? (
                <div className="relative z-10 flex flex-col items-center rounded-2xl border border-dashed border-[#C7C2DA] bg-white px-6 py-12 text-center shadow-2xs">
                  <OrcaMascotSvg variant="swimming" className="mb-3 h-16 w-28" />
                  <p className="text-base font-bold text-[#151C50]">
                    {!hasActiveFilter && delistedItemCount > 0
                      ? tx('目前公開列表中的物品皆已下架', 'All items are currently delisted from the public list')
                      : tx('目前找不到符合條件的失物', 'No matching lost items found')}
                  </p>
                  <p className="mt-1.5 text-sm text-[#575C74]">
                    {!hasActiveFilter && delistedItemCount > 0
                      ? tx(
                          '你仍可在上方輸入編號、選擇分類，或向「AI 辦公室」查詢已下架物品。',
                          'You can still enter an item code above, filter by category, or ask AI Office.'
                        )
                      : tx(
                          '可以清除條件重新瀏覽，或打開「AI 辦公室」問處長 Brady 與康橋虎鯨。',
                          'Clear your filters to browse all items, or ask Director Brady & KCIS Orca in AI Office.'
                        )}
                  </p>
                  {hasActiveFilter ? (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="mt-5 rounded-lg bg-[#00868B] px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#00666A]"
                    >
                      {tx('顯示全部', 'Show All Items')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleOpenAiOffice}
                      className="mt-5 rounded-lg bg-[#69056E] px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#4E0352]"
                    >
                      {tx('開啟 AI 辦公室協尋', 'Ask AI Office')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="relative z-10">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {paginatedItems.map((item, idx) => (
                      <ScrollReveal
                        key={item.id}
                        delayMs={(idx % 6) * 55}
                        variant="fade-up"
                      >
                        <ItemCard
                          item={item}
                          isHighlighted={highlightedIds.includes(item.id)}
                          delistStatus={delistStatusById.get(item.id)}
                          reservationCount={reservationsByItemId.get(item.id)?.length ?? 0}
                          onSelect={handleSelectItem}
                        />
                      </ScrollReveal>
                    ))}
                  </div>

                  {totalCatalogPages > 1 && (
                    <div className="mt-6 flex items-center justify-center gap-3 text-xs">
                      <button
                        type="button"
                        disabled={actionLocked || safeCatalogPage <= 1}
                        onClick={() => handleCatalogPageStep(-1)}
                        className="rounded-lg border border-[#D6D2E4] bg-white px-3.5 py-1.5 font-semibold text-[#151C50] transition-colors duration-200 hover:border-[#69056E] hover:bg-[#F6EDF7] disabled:opacity-40"
                      >
                        {tx('上一頁', 'Previous')}
                      </button>
                      <span className="font-mono font-semibold tabular-nums text-[#69056E]">
                        {tx(
                          `第 ${safeCatalogPage} / ${totalCatalogPages} 頁`,
                          `Page ${safeCatalogPage} / ${totalCatalogPages}`
                        )}
                      </span>
                      <button
                        type="button"
                        disabled={actionLocked || safeCatalogPage >= totalCatalogPages}
                        onClick={() => handleCatalogPageStep(1)}
                        className="rounded-lg border border-[#D6D2E4] bg-white px-3.5 py-1.5 font-semibold text-[#151C50] transition-colors duration-200 hover:border-[#69056E] hover:bg-[#F6EDF7] disabled:opacity-40"
                      >
                        {tx('下一頁', 'Next')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          </main>
          )}

          {/* Delicate Gold Divider Line above Footer */}
          <div aria-hidden="true" className="kcis-gold-rule kcis-gold-rule-draw h-[2px] w-full" />

          {/* Formal Site-Wide Deep Navy Footer featuring Logo 1 (Golden Circular Emblem: 54px mobile / 76px desktop) */}
          <footer className="bg-[#151C50] px-4 py-6 text-xs text-[#E4E3EE] sm:px-8 sm:py-7">
            <ScrollReveal className="mx-auto flex max-w-5xl flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <KcisLogo1GoldenEmblem className="h-[54px] w-[54px] shrink-0 sm:h-[76px] sm:w-[76px]" />
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold tracking-tight text-white sm:text-base">
                    {tx('康橋國際學校 · 康橋失物招領處', 'Kang Chiao International School · Lost & Found')}
                  </p>
                  <p className="font-display text-[11px] font-medium tracking-[0.08em] text-[#EAD17C] uppercase">
                    Kang Chiao International School
                  </p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#C7C9DD]">
                    {tx(
                      '校園失物協尋與線上預約領取平台',
                      'Campus Lost & Found Search & Pickup Reservation Platform'
                    )}
                  </p>
                  <p className="mt-1 text-[11px] text-[#C7C9DD]">
                    {tx('聯絡信箱：', 'Contact Email: ')}
                    <a
                      href="mailto:chuxunqiu@gmail.com"
                      className="font-mono text-[#5EEAD4] underline-offset-2 transition-colors hover:text-[#EAD17C] hover:underline"
                    >
                      chuxunqiu@gmail.com
                    </a>
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-start gap-2.5 sm:items-end">
                <nav
                  aria-label={tx('頁尾導覽', 'Footer Navigation')}
                  className="flex flex-wrap items-center gap-3.5 text-xs text-white/85"
                >
                  <button
                    type="button"
                    onClick={handleNavigateToCatalog}
                    className="kcis-nav-link pb-0.5 hover:text-[#EAD17C]"
                  >
                    {tx('失物列表', 'Lost Items')}
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenAiOffice}
                    className="kcis-nav-link pb-0.5 hover:text-[#EAD17C]"
                  >
                    {tx('AI 辦公室', 'AI Office')}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchViewMode('about')}
                    className="kcis-nav-link pb-0.5 hover:text-[#EAD17C]"
                  >
                    {tx('操作說明', 'User Guide')}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchViewMode('admin', 'sheets')}
                    className="kcis-nav-link pb-0.5 text-[#EAD17C] hover:text-white"
                  >
                    {tx('管理員介面', 'Admin Portal')}
                  </button>
                </nav>

                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <OrcaMascotSvg variant="emblem" className="h-6 w-6 shrink-0" animated={false} />
                  <span className="font-mono tabular-nums text-[#C7C9DD]">
                    {lang === 'en' ? (
                      <>
                        Views: <AnimatedCounter value={viewCount} />
                      </>
                    ) : (
                      <>
                        瀏覽：<AnimatedCounter value={viewCount} /> 次
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    aria-pressed={reducedMotion}
                    onClick={toggleReducedMotion}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${
                      reducedMotion
                        ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#EAD17C]'
                        : 'border-white/20 bg-white/5 text-[#C7C9DD] hover:border-white/40 hover:text-white'
                    }`}
                  >
                    {reducedMotion
                      ? tx('減少動畫：已開啟', 'Reduce Motion: On')
                      : tx('減少動畫', 'Reduce Motion')}
                  </button>
                </div>
              </div>
            </ScrollReveal>
          </footer>
        </div>

        {/* Right Kang Chiao AI Office Sidebar */}
        <AiOfficeSidebar
          collapsed={officeCollapsed}
          onToggleCollapse={() => setOfficeCollapsed((c) => !c)}
          mobileOpen={mobileOfficeOpen}
          onOpenMobile={() => setMobileOfficeOpen(true)}
          onCloseMobile={() => setMobileOfficeOpen(false)}
          currentSpeech={currentSpeech}
          currentMatchedIds={currentMatchedIds}
          currentIsSensitive={currentIsSensitive}
          currentIsError={currentIsError}
          history={bradyHistory}
          onClearHistory={() => {
            setBradyHistory([]);
            showToast(tx('已清除歷史對話紀錄', 'Chat history cleared'));
          }}
          loading={aiLoading}
          onSendMessage={handleSendAiMessage}
          itemsById={itemsById}
          onJumpToItem={(picked) => {
            handleResetFilters();
            setHighlightedIds([picked.id]);
            handleSelectItem(picked);
          }}
          bradyProp={bradyProp}
          dropletProp={dropletProp}
          mascotOutfit={mascotOutfit}
          isAdmin={Boolean(adminSession && Date.now() < adminSession.expiresAt)}
        />
      </div>

      {/* Student Item Detail & Reservation Modal (clean user view — no admin sheet links) */}
      <ItemDetailModal
        key={selectedItem?.id ?? 'closed'}
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        appsScriptUrl={sheetsConfig.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL}
        sheetUrl={sheetsConfig.csvUrl || DEFAULT_GOOGLE_SHEET_URL}
        teacherEmail={sheetsConfig.teacherEmail || DEFAULT_TEACHER_EMAIL}
        unavailableRules={sheetsConfig.unavailableRules ?? []}
        delistStatus={selectedItem ? delistStatusById.get(selectedItem.id) : undefined}
        existingReservations={
          selectedItem ? reservationsByItemId.get(selectedItem.id) ?? [] : []
        }
        onReservationCreated={handleReservationCreated}
        canRename={Boolean(adminSession && Date.now() < adminSession.expiresAt)}
        onRenameItem={handleRenameCatalogItem}
      />

      {toastMessage && (
        <div
          role="status"
          className="kcis-toast-enter fixed bottom-20 left-1/2 z-[60] max-w-[calc(100vw-2rem)] -translate-x-1/2 truncate rounded-full bg-[#151C50] px-4 py-2 text-xs font-medium text-white shadow-lg ring-1 ring-[#D4AF37]/60 lg:bottom-5"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
