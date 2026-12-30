import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { LanguageToggleButton, useI18n } from './I18nContext';
import { KcisLogo1GoldenEmblem, KcisLogo3MinimalistSymbol } from './KcisLogos';
import { OrcaMascotSvg } from './OrcaMascot';

export type VaultCredentialMode = 'env' | 'claimed';

export interface AdminAuthSession {
  token: string;
  expiresAt: number;
  mode: VaultCredentialMode;
}

interface AdminAuthGateProps {
  onAuthenticated: (session: AdminAuthSession) => void;
  onReturnToUser: () => void;
}

interface AuthStatusResponse {
  ok?: boolean;
  mode?: 'env' | 'claimed' | 'setup-required';
  googleLoginEnabled?: boolean;
  passcodeEnabled?: boolean;
  authenticated?: boolean;
  expiresAt?: number | null;
}

interface AuthActionResponse {
  ok?: boolean;
  token?: string;
  expiresAt?: number;
  mode?: VaultCredentialMode;
  code?: string;
  error?: string;
  remainingAttempts?: number;
  retryAfterSec?: number;
}

async function fetchJsonWithColdStartRetry<T>(
  url: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; nonJson?: boolean; data?: T }> {
  const attempt = async () => {
    const res = await fetch(url, init);
    const rawText = await res.text();
    try {
      const parsed = JSON.parse(rawText) as T;
      return { ok: res.ok, status: res.status, data: parsed };
    } catch {
      return { ok: false, status: res.status, nonJson: true };
    }
  };

  const first = await attempt();
  if (!first.ok && (first.status === 502 || first.status === 503 || first.status === 504)) {
    await new Promise((r) => window.setTimeout(r, 2000));
    return attempt();
  }
  return first;
}

export function AdminAuthGate({
  onAuthenticated,
  onReturnToUser,
}: AdminAuthGateProps) {
  const { tx } = useI18n();
  const [statusLoading, setStatusLoading] = useState(true);
  const [vaultMode, setVaultMode] = useState<'env' | 'claimed' | 'setup-required'>('env');
  const [statusError, setStatusError] = useState<{ zh: string; en: string } | null>(null);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<{ zh: string; en: string } | null>(null);

  const loadVaultStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const res = await fetchJsonWithColdStartRetry<AuthStatusResponse>(
        '/api/admin/auth/status'
      );
      if (res.nonJson) {
        if (res.status === 502 || res.status === 503 || res.status === 504) {
          setStatusError({
            zh: '伺服器正在喚醒啟動中（Render 免費方案休眠喚醒約需 15～30 秒），請稍候幾秒後點擊「重新連線」。',
            en: 'Server is waking up (Render cold start takes ~15–30s). Wait a few seconds and click Retry.',
          });
        } else {
          setStatusError({
            zh: '找不到後端鑰匙金庫伺服器（/api/admin/auth/status 回傳非 JSON）。請確認網站以 Node Web Service 模式啟動。',
            en: 'Key Vault backend endpoint returned non-JSON. Ensure the app is deployed as a Web Service.',
          });
        }
        return;
      }
      if (!res.ok || !res.data?.ok || !res.data.mode) {
        setStatusError({
          zh: `無法讀取鑰匙金庫狀態（HTTP ${res.status}），請點擊「重新連線」。`,
          en: `Could not load Key Vault status (HTTP ${res.status}). Please retry.`,
        });
        return;
      }
      setVaultMode(res.data.mode);
    } catch {
      setStatusError({
        zh: '無法連線至鑰匙金庫驗證服務，請確認網路連線後重試。',
        en: 'Unable to reach Key Vault verification service. Check your connection and retry.',
      });
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVaultStatus();
  }, [loadVaultStatus]);

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);

    const trimmed = passcode.trim();
    const trimmedConfirm = confirmPasscode.trim();
    if (trimmed.length < 6) {
      setErrorBanner({
        zh: '鑰匙金庫密碼至少需要 6 個字元。',
        en: 'Key Vault passcode must be at least 6 characters.',
      });
      return;
    }
    if (trimmed !== trimmedConfirm) {
      setErrorBanner({
        zh: '兩次輸入的金庫密碼不一致，請重新確認。',
        en: 'Passcodes do not match. Please re-enter.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetchJsonWithColdStartRetry<AuthActionResponse>(
        '/api/admin/auth/setup',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            passcode: trimmed,
            confirmPasscode: trimmedConfirm,
          }),
        }
      );

      if (res.nonJson) {
        setErrorBanner({
          zh: '伺服器回應異常，請稍後再試或重新整理頁面。',
          en: 'Unexpected server response. Please try again shortly.',
        });
        return;
      }

      const data = res.data ?? {};
      if (!res.ok || !data.ok || !data.token) {
        if (data.code === 'ALREADY_CONFIGURED') {
          setVaultMode('claimed');
          setConfirmPasscode('');
          setErrorBanner({
            zh: '鑰匙金庫已完成啟用，請改用下方密碼登入。',
            en: 'Key Vault is already initialized. Please sign in with your passcode.',
          });
          return;
        }
        setErrorBanner({
          zh: data.error || `啟用鑰匙金庫失敗（HTTP ${res.status}）。`,
          en: data.error || `Failed to initialize Key Vault (HTTP ${res.status}).`,
        });
        return;
      }

      setPasscode('');
      setConfirmPasscode('');
      onAuthenticated({
        token: data.token,
        expiresAt: data.expiresAt ?? Date.now() + 4 * 60 * 60 * 1000,
        mode: data.mode === 'env' ? 'env' : 'claimed',
      });
    } catch {
      setErrorBanner({
        zh: '網路連線異常，無法送出啟用請求，請重試。',
        en: 'Network error while initializing Key Vault. Please retry.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);

    const trimmed = passcode.trim();
    if (!trimmed) {
      setErrorBanner({
        zh: '請輸入鑰匙金庫管理員密碼。',
        en: 'Please enter the Key Vault administrator passcode.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetchJsonWithColdStartRetry<AuthActionResponse>(
        '/api/admin/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: trimmed }),
        }
      );

      if (res.nonJson) {
        setErrorBanner({
          zh: '伺服器正在喚醒或暫時無法回應，請稍候幾秒後再試。',
          en: 'Server is waking up or temporarily unavailable. Please retry shortly.',
        });
        return;
      }

      const data = res.data ?? {};
      if (!res.ok || !data.ok || !data.token) {
        if (data.code === 'SETUP_REQUIRED') {
          setVaultMode('setup-required');
          setErrorBanner({
            zh: '鑰匙金庫尚未設定初始密碼，請先完成首次啟用。',
            en: 'Key Vault is not initialized yet. Complete first-run setup below.',
          });
          return;
        }
        if (data.code === 'RATE_LIMITED') {
          const waitMin = Math.max(1, Math.ceil((data.retryAfterSec ?? 60) / 60));
          setErrorBanner({
            zh: data.error || `密碼錯誤次數過多，請於約 ${waitMin} 分鐘後再試。`,
            en: `Too many failed attempts. Please wait ~${waitMin} minute(s) before trying again.`,
          });
          return;
        }
        const rem = typeof data.remainingAttempts === 'number' ? data.remainingAttempts : null;
        setErrorBanner({
          zh:
            data.error ||
            (rem !== null
              ? `鑰匙金庫密碼不正確（尚餘 ${rem} 次嘗試機會）。`
              : '鑰匙金庫密碼不正確，請重新輸入。'),
          en:
            rem !== null
              ? `Incorrect Key Vault passcode (${rem} attempt(s) remaining).`
              : 'Incorrect Key Vault passcode. Please try again.',
        });
        return;
      }

      setPasscode('');
      onAuthenticated({
        token: data.token,
        expiresAt: data.expiresAt ?? Date.now() + 4 * 60 * 60 * 1000,
        mode: data.mode === 'env' ? 'env' : 'claimed',
      });
    } catch {
      setErrorBanner({
        zh: '無法連線至鑰匙金庫驗證伺服器，請稍後重試。',
        en: 'Network error reaching Key Vault verification server. Please retry.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const isSetupMode = vaultMode === 'setup-required';

  return (
    <div className="kcis-page-canvas flex min-h-screen flex-col text-[#202331]">
      {/* KCIS Deep Navy Admin Verification Header */}
      <div className="sticky top-0 z-30">
        <header className="kcis-navy-bar relative flex items-center justify-between gap-2 px-4 py-3 text-white shadow-sm sm:gap-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <KcisLogo3MinimalistSymbol interactive className="h-9 w-9 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-display text-sm font-bold tracking-tight text-white sm:hidden">
                  {tx('鑰匙金庫驗證', 'KCIS Key Vault')}
                </span>
                <span className="hidden truncate font-display text-base font-bold tracking-tight text-white sm:inline">
                  {tx('康橋失物管理員 · 鑰匙金庫驗證', 'KCIS Admin · Key Vault Gate')}
                </span>
                <span className="hidden items-center gap-1 rounded-md border border-[#D4AF37]/60 bg-[#69056E]/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#EAD17C] sm:inline-flex">
                  <KeyRound className="h-3 w-3" />
                  <span>KEY VAULT</span>
                </span>
              </div>
              <p className="hidden truncate text-[11px] text-[#C7C9DD] sm:block">
                {tx(
                  'Kang Chiao International School · 學務處生輔組鑰匙金庫密碼登入',
                  'Kang Chiao International School · Student Affairs Key Vault Passcode Gate'
                )}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <LanguageToggleButton />
            <button
              type="button"
              onClick={onReturnToUser}
              className="kcis-btn-primary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D4AF37]/65 bg-[#00868B] px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#006F73] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{tx('返回使用者介面', 'User View')}</span>
            </button>
          </div>
        </header>
        <div aria-hidden="true" className="kcis-gold-rule h-[2px] w-full" />
      </div>

      {/* Main Centered Key Vault Card */}
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 sm:px-6 sm:py-10">
        <div className="overflow-hidden rounded-2xl border border-[#D6D1E4] bg-white shadow-lg">
          {/* Ceremonial Banner */}
          <div className="relative overflow-hidden bg-gradient-to-br from-[#151C50] via-[#271854] to-[#5A045F] px-6 py-6 text-center text-white">
            <div className="mx-auto inline-flex items-center justify-center rounded-full bg-white/10 p-1.5 ring-2 ring-[#D4AF37]/75">
              <KcisLogo1GoldenEmblem className="h-14 w-14 shrink-0" />
            </div>
            <p className="mt-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#EAD17C]">
              {isSetupMode
                ? tx('首次啟用鑰匙金庫', 'First-Run Key Vault Setup')
                : tx('鑰匙金庫密碼驗證', 'Key Vault Passcode Verification')}
            </p>
            <h1 className="mt-1 font-display text-xl font-bold text-white">
              {isSetupMode
                ? tx('設定管理員金庫密碼', 'Initialize Admin Key Vault')
                : tx('輸入鑰匙金庫密碼', 'Unlock Admin Key Vault')}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[#E3E5F2]">
              {isSetupMode
                ? tx(
                    '本系統已關閉 Google 帳號登入。請設定初始管理員金庫密碼（至少 6 碼），伺服器將以加鹽加密金庫保護，啟用後即可進入管理員後台。',
                    'Google Sign-In is disabled. Set the initial Key Vault passcode (min. 6 characters) to unlock the Admin Portal.'
                  )
                : tx(
                    '管理員 Google 帳號登入已關閉，請輸入鑰匙金庫密碼解鎖後台，管理試算表連動、失物命名、下架與預約紀錄。',
                    'Google Sign-In is disabled. Enter the Key Vault passcode to manage Sheets sync, item naming, delisting, and reservations.'
                  )}
            </p>
          </div>
          <div aria-hidden="true" className="kcis-gold-rule h-[2px] w-full" />

          {/* Verification Body */}
          <div className="space-y-4 p-6">
            {statusLoading ? (
              <div className="flex flex-col items-center justify-center gap-2.5 py-6 text-center">
                <RefreshCw className="h-5 w-5 animate-spin text-[#69056E]" />
                <p className="text-xs font-medium text-[#575C74]">
                  {tx('正在連線至伺服器鑰匙金庫…', 'Connecting to server Key Vault…')}
                </p>
              </div>
            ) : statusError ? (
              <div className="space-y-3">
                <div
                  role="alert"
                  className="rounded-xl border border-[#F2C6D6] bg-[#FDF2F6] p-3.5 text-xs leading-relaxed font-medium text-[#800D40]"
                >
                  {tx(statusError.zh, statusError.en)}
                </div>
                <button
                  type="button"
                  onClick={() => void loadVaultStatus()}
                  className="kcis-btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#69056E] px-4 text-sm font-bold text-white shadow-xs hover:bg-[#4E0352]"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>{tx('重新連線鑰匙金庫', 'Reconnect to Key Vault')}</span>
                </button>
              </div>
            ) : isSetupMode ? (
              <form onSubmit={handleSetupSubmit} className="space-y-4">
                <div className="rounded-xl border border-[#D4AF37]/60 bg-[#FFFDF5] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#4A4E64]">
                  <p className="font-semibold text-[#151C50]">
                    {tx('首次啟用提示', 'First-Run Initialization')}
                  </p>
                  <p className="mt-0.5">
                    {tx(
                      '此伺服器尚未設定 ADMIN_PASSCODE 環境機密。立即在下方設定並確認金庫密碼即可啟用；若部署於 Render，建議同時在 Render Environment 設定 ADMIN_PASSCODE 以永久保留。',
                      'ADMIN_PASSCODE is not set in server secrets yet. Set and confirm your passcode below to unlock immediately, or configure ADMIN_PASSCODE in Render Environment for persistence across restarts.'
                    )}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="vault-setup-passcode"
                    className="mb-1.5 block text-xs font-semibold text-[#151C50]"
                  >
                    {tx('設定鑰匙金庫密碼（至少 6 字元）', 'Set Key Vault Passcode (min. 6 chars)')}
                  </label>
                  <div className="relative">
                    <input
                      id="vault-setup-passcode"
                      type={showPasscode ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={128}
                      autoFocus
                      autoComplete="new-password"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder={tx('請輸入管理員金庫密碼', 'Enter administrator passcode')}
                      className="h-11 w-full rounded-xl border border-[#D6D2E4] bg-white pl-3.5 pr-11 text-sm text-[#151C50] placeholder-[#868BA3] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((prev) => !prev)}
                      aria-label={
                        showPasscode
                          ? tx('隱藏密碼', 'Hide passcode')
                          : tx('顯示密碼', 'Show passcode')
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#6F748C] hover:bg-[#F3F1F8] hover:text-[#151C50]"
                    >
                      {showPasscode ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="vault-setup-confirm"
                    className="mb-1.5 block text-xs font-semibold text-[#151C50]"
                  >
                    {tx('再次確認金庫密碼', 'Confirm Key Vault Passcode')}
                  </label>
                  <input
                    id="vault-setup-confirm"
                    type={showPasscode ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={128}
                    autoComplete="new-password"
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder={tx('請再次輸入相同密碼', 'Re-enter passcode to confirm')}
                    className="h-11 w-full rounded-xl border border-[#D6D2E4] bg-white px-3.5 text-sm text-[#151C50] placeholder-[#868BA3] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="kcis-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#69056E] px-4 text-sm font-bold text-white shadow-xs transition-all hover:bg-[#4E0352] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#69056E]/40 disabled:opacity-50"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>
                    {submitting
                      ? tx('正在加密啟用鑰匙金庫…', 'Initializing encrypted Key Vault…')
                      : tx('啟用鑰匙金庫並登入後台', 'Initialize Vault & Enter Admin')}
                  </span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="vault-login-passcode"
                    className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[#151C50]"
                  >
                    <span>{tx('鑰匙金庫管理員密碼', 'Key Vault Administrator Passcode')}</span>
                    <span className="font-mono text-[10px] font-medium text-[#00666A]">
                      {vaultMode === 'env'
                        ? tx('環境機密模式', 'ENV VAULT')
                        : tx('伺服器加密金庫', 'ENCRYPTED VAULT')}
                    </span>
                  </label>
                  <div className="relative">
                    <input
                      id="vault-login-passcode"
                      type={showPasscode ? 'text' : 'password'}
                      required
                      autoFocus
                      autoComplete="current-password"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder={tx('請輸入管理員鑰匙金庫密碼', 'Enter Key Vault passcode')}
                      className="h-11 w-full rounded-xl border border-[#D6D2E4] bg-white pl-3.5 pr-11 text-sm text-[#151C50] placeholder-[#868BA3] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((prev) => !prev)}
                      aria-label={
                        showPasscode
                          ? tx('隱藏密碼', 'Hide passcode')
                          : tx('顯示密碼', 'Show passcode')
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#6F748C] hover:bg-[#F3F1F8] hover:text-[#151C50]"
                    >
                      {showPasscode ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="kcis-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#69056E] px-4 text-sm font-bold text-white shadow-xs transition-all hover:bg-[#4E0352] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#69056E]/40 disabled:opacity-50"
                >
                  <Lock className="h-4 w-4" />
                  <span>
                    {submitting
                      ? tx('正在驗證金庫密碼…', 'Verifying Key Vault passcode…')
                      : tx('解鎖並進入管理員介面', 'Unlock Admin Portal')}
                  </span>
                </button>
              </form>
            )}

            {errorBanner && (
              <div
                role="alert"
                className="rounded-xl border border-[#F2C6D6] bg-[#FDF2F6] px-3.5 py-2.5 text-xs leading-relaxed font-medium text-[#800D40]"
              >
                {tx(errorBanner.zh, errorBanner.en)}
              </div>
            )}

            <div className="flex items-start gap-2 rounded-xl border border-[#E6E2F0] bg-[#F8F7FA] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#575C74]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#00868B]" />
              <span>
                {tx(
                  '管理員 Google 帳號登入已完全關閉。密碼由後端鑰匙金庫進行安全比對，並附帶防暴力嘗試鎖定與記憶體短期憑證保護。',
                  'Google Sign-In is disabled. Passcodes are verified strictly server-side with brute-force lockout protection and short-lived memory tokens.'
                )}
              </span>
            </div>
          </div>
        </div>
      </main>

      {/* Clean Deep Navy Footer */}
      <div aria-hidden="true" className="kcis-gold-rule h-[2px] w-full" />
      <footer className="bg-[#151C50] px-4 py-4 text-xs text-[#E4E3EE] sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <OrcaMascotSvg variant="emblem" className="h-6 w-6 shrink-0" animated={false} />
            <span className="font-display font-semibold text-white">
              {tx('康橋國際學校 · 康橋失物招領處', 'Kang Chiao International School · KCIS Lost & Found')}
            </span>
          </div>
          <button
            type="button"
            onClick={onReturnToUser}
            className="text-[11px] font-semibold text-[#5EEAD4] underline-offset-2 hover:text-[#EAD17C] hover:underline"
          >
            {tx('返回使用者介面', 'User View')}
          </button>
        </div>
      </footer>
    </div>
  );
}

interface AdminChangePasscodeModalProps {
  open: boolean;
  adminToken: string;
  onClose: () => void;
  onTokenRotated: (token: string, expiresAt: number) => void;
  onUnauthorized?: () => void;
}

export function AdminChangePasscodeModal({
  open,
  adminToken,
  onClose,
  onTokenRotated,
  onUnauthorized,
}: AdminChangePasscodeModalProps) {
  const { tx } = useI18n();
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscodes, setShowPasscodes] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) {
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      setErrorMsg('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (newPasscode.trim().length < 6) {
      setErrorMsg(tx('新金庫密碼至少需要 6 個字元。', 'New passcode must be at least 6 characters.'));
      return;
    }
    if (newPasscode.trim() !== confirmPasscode.trim()) {
      setErrorMsg(tx('兩次輸入的新密碼不一致。', 'New passcodes do not match.'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetchJsonWithColdStartRetry<AuthActionResponse>(
        '/api/admin/auth/change-passcode',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            currentPasscode: currentPasscode.trim(),
            newPasscode: newPasscode.trim(),
            confirmPasscode: confirmPasscode.trim(),
          }),
        }
      );

      if (res.status === 401) {
        onUnauthorized?.();
        onClose();
        return;
      }

      const data = res.data ?? {};
      if (!res.ok || !data.ok || !data.token) {
        setErrorMsg(
          data.error ||
            tx(`變更金庫密碼失敗（HTTP ${res.status}）。`, `Failed to update passcode (HTTP ${res.status}).`)
        );
        return;
      }

      onTokenRotated(data.token, data.expiresAt ?? Date.now() + 4 * 60 * 60 * 1000);
      onClose();
    } catch {
      setErrorMsg(tx('網路連線異常，請稍後再試。', 'Network error. Please retry.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-change-passcode-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#151C50]/60 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#D6D1E4] bg-white shadow-xl">
        <div className="kcis-navy-bar flex items-center justify-between gap-2 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#EAD17C]" />
            <h2 id="vault-change-passcode-title" className="font-display text-sm font-bold">
              {tx('變更鑰匙金庫密碼', 'Change Key Vault Passcode')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('關閉視窗', 'Close')}
            className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div aria-hidden="true" className="kcis-gold-rule h-[2px] w-full" />

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5">
          <div>
            <label
              htmlFor="vault-current-passcode"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx('目前金庫密碼', 'Current Passcode')}
            </label>
            <input
              id="vault-current-passcode"
              type={showPasscodes ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={currentPasscode}
              onChange={(e) => setCurrentPasscode(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#D6D2E4] bg-white px-3 text-sm text-[#151C50] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
            />
          </div>

          <div>
            <label
              htmlFor="vault-new-passcode"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx('新金庫密碼（至少 6 字元）', 'New Passcode (min. 6 chars)')}
            </label>
            <input
              id="vault-new-passcode"
              type={showPasscodes ? 'text' : 'password'}
              required
              minLength={6}
              maxLength={128}
              autoComplete="new-password"
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#D6D2E4] bg-white px-3 text-sm text-[#151C50] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
            />
          </div>

          <div>
            <label
              htmlFor="vault-confirm-new-passcode"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx('確認新金庫密碼', 'Confirm New Passcode')}
            </label>
            <input
              id="vault-confirm-new-passcode"
              type={showPasscodes ? 'text' : 'password'}
              required
              minLength={6}
              maxLength={128}
              autoComplete="new-password"
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#D6D2E4] bg-white px-3 text-sm text-[#151C50] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#575C74]">
            <input
              type="checkbox"
              checked={showPasscodes}
              onChange={(e) => setShowPasscodes(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#D6D2E4] text-[#69056E] focus:ring-[#69056E]"
            />
            <span>{tx('顯示密碼文字', 'Show passcodes')}</span>
          </label>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-[#F2C6D6] bg-[#FDF2F6] px-3 py-2 text-xs font-medium text-[#800D40]"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#D6D1E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#575C74] hover:bg-[#F8F7FA]"
            >
              {tx('取消', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#69056E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4E0352] disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>
                {submitting
                  ? tx('更新中…', 'Updating…')
                  : tx('確認更新密碼', 'Update Passcode')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
