import { useEffect, useState, type FormEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { LanguageToggleButton, useI18n } from './I18nContext';
import { KcisLogo1GoldenEmblem, KcisLogo3MinimalistSymbol } from './KcisLogos';
import { OrcaMascotSvg } from './OrcaMascot';
import type { AdminCredentialMode } from '../utils/adminAuth';
import type { VerifiedAdminIdentity } from '../utils/firebaseAdminLogic';
import {
  signInWithGooglePopup,
  signOutFirebaseAdmin,
  verifyFirebaseAdminAccess,
} from '../utils/firebaseAdminService';

export interface AdminAuthSession {
  token: string;
  expiresAt: number;
  mode: AdminCredentialMode | 'firebase';
  admin: VerifiedAdminIdentity;
}

interface AdminAuthGateProps {
  onAuthenticated: (session: AdminAuthSession) => void;
  onReturnToUser: () => void;
}

function GoogleBrandMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.2-4.8 9.2-7.3 0-.5-.1-.9-.1-1.3H12z"
      />
      <path
        fill="#34A853"
        d="M3.5 7.4l3.2 2.3C7.6 7.4 9.6 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4c-3.7 0-6.9 2.1-8.5 5z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.6c2.6 0 4.8-.9 6.4-2.3l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.9-1.8-5.7-4.2l-3.2 2.4c1.6 3.3 5 5.6 8.9 5.6z"
      />
      <path
        fill="#4285F4"
        d="M21.2 14.3c0-.5-.1-.9-.1-1.3H12v3.9h5.4c-.3 1.2-1 2.2-2 2.9l3 2.5c1.8-1.6 2.8-4.1 2.8-8z"
      />
    </svg>
  );
}

export function AdminAuthGate({
  onAuthenticated,
  onReturnToUser,
}: AdminAuthGateProps) {
  const { tx } = useI18n();
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [credentialMode, setCredentialMode] =
    useState<AdminCredentialMode>('setup-required');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [unauthorizedAccount, setUnauthorizedAccount] = useState<{
    email: string;
    displayName: string;
    reason: 'UNVERIFIED_EMAIL' | 'NOT_ALLOWLISTED';
  } | null>(null);
  const [signedInUser, setSignedInUser] = useState<User | null>(null);

  // Secondary backup passcode fallback state
  const [showPasscodeSection, setShowPasscodeSection] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submittingPasscode, setSubmittingPasscode] = useState(false);
  const [errorBanner, setErrorBanner] = useState<{ zh: string; en: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/auth/status', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: { ok?: boolean; mode?: AdminCredentialMode }) => {
        if (cancelled) return;
        if (data?.mode === 'env' || data?.mode === 'claimed' || data?.mode === 'setup-required') {
          setCredentialMode(data.mode);
        }
      })
      .catch(() => {
        // Non-blocking status probe
      })
      .finally(() => {
        if (!cancelled) setLoadingStatus(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setSignedInUser(user);
    });
    return unsubscribe;
  }, []);

  const completeFirebaseVerification = async (user: User) => {
    setErrorBanner(null);
    setUnauthorizedAccount(null);
    setGoogleBusy(true);
    try {
      const verification = await verifyFirebaseAdminAccess(user);
      if (!verification.authorized) {
        setUnauthorizedAccount({
          email: verification.email,
          displayName: verification.displayName,
          reason: verification.reason,
        });
        return;
      }

      const exchangeRes = await fetch('/api/admin/auth/firebase-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: verification.idToken }),
      });
      const exchangeData = (await exchangeRes.json()) as {
        ok?: boolean;
        token?: string;
        expiresAt?: number;
        error?: string;
        code?: string;
      };

      if (!exchangeRes.ok || !exchangeData.ok || !exchangeData.token) {
        if (exchangeData.code === 'NOT_AN_ADMIN') {
          setUnauthorizedAccount({
            email: verification.profile.email,
            displayName: verification.profile.displayName,
            reason: 'NOT_ALLOWLISTED',
          });
          return;
        }
        setErrorBanner({
          zh: exchangeData.error || '伺服器確認管理員憑證失敗，請再試一次。',
          en: 'Server could not verify your Google administrator token. Please try again.',
        });
        return;
      }

      onAuthenticated({
        token: exchangeData.token,
        expiresAt: exchangeData.expiresAt ?? Date.now() + 4 * 60 * 60 * 1000,
        mode: 'firebase',
        admin: {
          uid: verification.profile.uid,
          email: verification.profile.email,
          displayName: verification.profile.displayName,
          role: verification.profile.role,
          photoURL: user.photoURL,
          authProvider: 'firebase-google',
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        return;
      }
      if (msg.includes('popup-blocked')) {
        setErrorBanner({
          zh: '瀏覽器封鎖了 Google 登入視窗，請允許彈出視窗後再試一次。',
          en: 'Google Sign-In popup was blocked by your browser. Please allow popups and retry.',
        });
      } else {
        setErrorBanner({
          zh: 'Google 管理員身份驗證過程中發生錯誤，請稍後重試。',
          en: 'An error occurred during Google administrator verification. Please retry.',
        });
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorBanner(null);
    setUnauthorizedAccount(null);
    setGoogleBusy(true);
    try {
      const user = await signInWithGooglePopup();
      await completeFirebaseVerification(user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        setGoogleBusy(false);
        return;
      }
      if (msg.includes('popup-blocked')) {
        setErrorBanner({
          zh: '瀏覽器封鎖了 Google 登入視窗，請允許彈出視窗後再點擊登入。',
          en: 'Browser blocked the Google Sign-In popup. Please allow popups and try again.',
        });
      } else {
        setErrorBanner({
          zh: '無法完成 Google 帳號登入，請確認網路暢通後再試一次。',
          en: 'Could not complete Google Sign-In. Please check your connection and retry.',
        });
      }
      setGoogleBusy(false);
    }
  };

  const handleSwitchGoogleAccount = async () => {
    await signOutFirebaseAdmin();
    setUnauthorizedAccount(null);
    setErrorBanner(null);
    await handleGoogleSignIn();
  };

  const handlePasscodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);

    const trimmed = passcode.trim();
    if (!trimmed) {
      setErrorBanner({
        zh: '請輸入備用管理員密碼。',
        en: 'Please enter the backup administrator passcode.',
      });
      return;
    }

    if (credentialMode === 'setup-required') {
      if (trimmed.length < 6) {
        setErrorBanner({
          zh: '管理員密碼長度至少需 6 個字元。',
          en: 'Administrator passcode must be at least 6 characters.',
        });
        return;
      }
      if (confirmPasscode.trim() !== trimmed) {
        setErrorBanner({
          zh: '兩次輸入的密碼不一致，請重新確認。',
          en: 'Passcodes do not match. Please re-enter to confirm.',
        });
        return;
      }
    }

    setSubmittingPasscode(true);
    try {
      const endpoint =
        credentialMode === 'setup-required'
          ? '/api/admin/auth/setup'
          : '/api/admin/auth/login';
      const body =
        credentialMode === 'setup-required'
          ? { passcode: trimmed, confirmPasscode: confirmPasscode.trim() }
          : { passcode: trimmed };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        expiresAt?: number;
        mode?: AdminCredentialMode;
        code?: string;
        error?: string;
        remainingAttempts?: number;
        retryAfterSeconds?: number;
      };

      if (data.mode && data.mode !== credentialMode) {
        setCredentialMode(data.mode);
      }

      if (!res.ok || !data.ok || !data.token) {
        if (data.code === 'RATE_LIMITED') {
          const mins = Math.max(1, Math.ceil((data.retryAfterSeconds ?? 60) / 60));
          setErrorBanner({
            zh: data.error || `驗證失敗次數過多，請於 ${mins} 分鐘後再試。`,
            en: `Too many failed attempts. Please try again in ${mins} minute(s).`,
          });
        } else if (data.code === 'INVALID_CREDENTIALS') {
          setErrorBanner({
            zh: data.error || '管理員密碼不正確，請重新輸入。',
            en:
              typeof data.remainingAttempts === 'number' && data.remainingAttempts > 0
                ? `Incorrect administrator passcode (${data.remainingAttempts} attempt(s) remaining).`
                : 'Incorrect administrator passcode. Access temporarily locked.',
          });
        } else {
          setErrorBanner({
            zh: data.error || '管理員身份驗證失敗，請再試一次。',
            en: 'Verification failed. Please check your passcode and try again.',
          });
        }
        return;
      }

      setPasscode('');
      setConfirmPasscode('');
      onAuthenticated({
        token: data.token,
        expiresAt: data.expiresAt ?? Date.now() + 4 * 60 * 60 * 1000,
        mode: data.mode ?? (credentialMode === 'setup-required' ? 'claimed' : credentialMode),
        admin: {
          uid: 'passcode-admin',
          email: 'passcode@local',
          displayName: tx('備用密碼管理員', 'Passcode Admin'),
          role: 'admin',
          authProvider: 'passcode',
        },
      });
    } catch {
      setErrorBanner({
        zh: '網路連線異常，無法完成身份驗證。',
        en: 'Network error while verifying administrator credentials.',
      });
    } finally {
      setSubmittingPasscode(false);
    }
  };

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
                  {tx('管理員驗證', 'KCIS Admin')}
                </span>
                <span className="hidden truncate font-display text-base font-bold tracking-tight text-white sm:inline">
                  {tx('康橋失物管理員驗證', 'KCIS Admin Verification')}
                </span>
                <span className="hidden items-center gap-1 rounded-md border border-[#D4AF37]/60 bg-[#69056E]/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#EAD17C] sm:inline-flex">
                  <Lock className="h-3 w-3" />
                  <span>ADMIN</span>
                </span>
              </div>
              <p className="hidden truncate text-[11px] text-[#C7C9DD] sm:block">
                {tx(
                  'Kang Chiao International School · 學務處生輔組管理權限確認',
                  'Kang Chiao International School · Administrator Identity Gate'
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

      {/* Main Centered Verification Card */}
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 sm:px-6 sm:py-10">
        <div className="overflow-hidden rounded-2xl border border-[#D6D1E4] bg-white shadow-lg">
          {/* Ceremonial Banner */}
          <div className="relative overflow-hidden bg-gradient-to-br from-[#151C50] via-[#271854] to-[#5A045F] px-6 py-6 text-center text-white">
            <div className="mx-auto inline-flex items-center justify-center rounded-full bg-white/10 p-1.5 ring-2 ring-[#D4AF37]/75">
              <KcisLogo1GoldenEmblem className="h-14 w-14 shrink-0" />
            </div>
            <p className="mt-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#EAD17C]">
              {tx('管理員身份確認', 'Administrator Verification')}
            </p>
            <h1 className="mt-1 font-display text-xl font-bold text-white">
              {tx('確認管理員身份', 'Verify Administrator Identity')}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[#E3E5F2]">
              {tx(
                '請以授權的 Google 帳號登入核對名單，通過驗證後即可進入後台管理試算表連動、下架與預約紀錄。',
                'Sign in with an authorized Google account to verify your identity against the school admin allowlist.'
              )}
            </p>
          </div>
          <div aria-hidden="true" className="kcis-gold-rule h-[2px] w-full" />

          {/* Verification Body */}
          <div className="space-y-4 p-6">
            {unauthorizedAccount ? (
              <div
                role="alert"
                className="space-y-3 rounded-xl border border-[#F2C6D6] bg-[#FDF2F6] p-4"
              >
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#800D40]" />
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-sm font-bold text-[#800D40]">
                      {unauthorizedAccount.reason === 'UNVERIFIED_EMAIL'
                        ? tx('此 Google 信箱尚未完成驗證', 'Unverified Google Email')
                        : tx('此帳號未在管理員授權名單中', 'Not Authorized as Administrator')}
                    </h2>
                    <p className="truncate font-mono text-xs text-[#5A1030]">
                      {unauthorizedAccount.email}
                    </p>
                    <p className="text-xs leading-relaxed text-[#6E2140]">
                      {unauthorizedAccount.reason === 'UNVERIFIED_EMAIL'
                        ? tx(
                            '請先驗證您的 Google 信箱，或改用已通過驗證的學校／個人管理員帳號。',
                            'Please verify your Google email address or sign in with a verified administrator account.'
                          )
                        : tx(
                            '此後台僅限已核准的教師與管理人員存取。若您是承辦老師，請聯繫主管理員在後台「管理員權限」分頁將此信箱加入白名單。',
                            'This portal is restricted to approved school administrators. Ask an existing admin to add your email in the Admin Access tab.'
                          )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={googleBusy}
                    onClick={() => void handleSwitchGoogleAccount()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#69056E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4E0352] disabled:opacity-50"
                  >
                    <GoogleBrandMark />
                    <span>{tx('切換其他 Google 帳號', 'Switch Google Account')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await signOutFirebaseAdmin();
                      setUnauthorizedAccount(null);
                      onReturnToUser();
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#D6D1E4] bg-white px-3 py-2 text-xs font-semibold text-[#575C74] hover:bg-[#F8F7FA]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{tx('登出返回', 'Sign Out')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Primary Google Sign-In Verification Button */}
                <button
                  type="button"
                  disabled={googleBusy}
                  onClick={() => void handleGoogleSignIn()}
                  className="kcis-btn-primary flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-[#D6D1E4] bg-white px-4 text-sm font-bold text-[#151C50] shadow-xs transition-all hover:border-[#69056E] hover:bg-[#F6EDF7]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#69056E]/40 disabled:opacity-50"
                >
                  <GoogleBrandMark />
                  <span>
                    {googleBusy
                      ? tx('正在核對管理員身份…', 'Verifying administrator identity…')
                      : tx('使用 Google 帳號驗證管理員身份', 'Verify with Google Account')}
                  </span>
                </button>

                {/* Quick Resume Button if already signed into Firebase in this browser */}
                {signedInUser && signedInUser.email && !googleBusy && (
                  <button
                    type="button"
                    onClick={() => void completeFirebaseVerification(signedInUser)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#B2D9DA] bg-[#E6F4F4]/70 px-3.5 py-2.5 text-left text-xs text-[#00575B] transition-colors hover:bg-[#E6F4F4]"
                  >
                    <span className="min-w-0 truncate">
                      {tx('以目前帳號快速驗證：', 'Quick verify as: ')}
                      <strong className="font-mono">{signedInUser.email}</strong>
                    </span>
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#00868B]" />
                  </button>
                )}

                <div className="rounded-xl border border-[#E6E2F0] bg-[#F8F7FA] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#575C74]">
                  {tx(
                    '系統會將您的 Google 驗證憑證與雲端資料庫「管理員名單」交叉比對，確保僅授權老師可進行試算表寫回、下架與預約通知管理。',
                    'Your Google identity token is verified both against the cloud Firestore admin allowlist and the server before unlocking administrative actions.'
                  )}
                </div>
              </div>
            )}

            {errorBanner && (
              <div
                role="alert"
                className="rounded-lg border border-[#F2C6D6] bg-[#FDF2F6] px-3 py-2 text-xs font-medium text-[#800D40]"
              >
                {tx(errorBanner.zh, errorBanner.en)}
              </div>
            )}

            {/* Collapsible Secondary Backup Passcode Option */}
            {!loadingStatus && (
              <div className="border-t border-[#EFEBF7] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowPasscodeSection((v) => !v);
                    setErrorBanner(null);
                  }}
                  aria-expanded={showPasscodeSection}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs font-semibold text-[#575C74] transition-colors hover:bg-[#F8F7FA] hover:text-[#151C50]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-[#69056E]" />
                    <span>
                      {tx('或改用備用管理員密碼登入', 'Or sign in with backup passcode')}
                    </span>
                  </span>
                  {showPasscodeSection ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>

                {showPasscodeSection && (
                  <form onSubmit={handlePasscodeSubmit} className="mt-3 space-y-3">
                    <div>
                      <label
                        htmlFor="admin-passcode-input"
                        className="mb-1 block text-xs font-semibold text-[#151C50]"
                      >
                        {credentialMode === 'setup-required'
                          ? tx('設定備用管理員密碼（至少 6 碼）', 'Create Backup Passcode (min. 6 chars)')
                          : tx('備用管理員密碼', 'Backup Admin Passcode')}
                      </label>
                      <div className="relative">
                        <input
                          id="admin-passcode-input"
                          type={showPasscode ? 'text' : 'password'}
                          autoComplete={
                            credentialMode === 'setup-required'
                              ? 'new-password'
                              : 'current-password'
                          }
                          value={passcode}
                          onChange={(e) => setPasscode(e.target.value)}
                          placeholder={tx('請輸入管理員密碼', 'Enter administrator passcode')}
                          className="h-10 w-full rounded-lg border border-[#D6D2E4] bg-white pl-3 pr-10 text-sm text-[#202331] placeholder-[#868BA3] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPasscode((v) => !v)}
                          aria-label={
                            showPasscode
                              ? tx('隱藏密碼', 'Hide passcode')
                              : tx('顯示密碼', 'Show passcode')
                          }
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#575C74] hover:bg-[#F4F3F8]"
                        >
                          {showPasscode ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {credentialMode === 'setup-required' && (
                      <div>
                        <label
                          htmlFor="admin-passcode-confirm"
                          className="mb-1 block text-xs font-semibold text-[#151C50]"
                        >
                          {tx('再次確認密碼', 'Confirm Passcode')}
                        </label>
                        <input
                          id="admin-passcode-confirm"
                          type={showPasscode ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPasscode}
                          onChange={(e) => setConfirmPasscode(e.target.value)}
                          placeholder={tx('請再次輸入相同密碼', 'Re-enter passcode to confirm')}
                          className="h-10 w-full rounded-lg border border-[#D6D2E4] bg-white px-3 text-sm text-[#202331] placeholder-[#868BA3] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submittingPasscode}
                      className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#69056E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#4E0352] disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      <span>
                        {submittingPasscode
                          ? tx('驗證中…', 'Verifying…')
                          : credentialMode === 'setup-required'
                            ? tx('設定備用密碼並進入後台', 'Create Passcode & Unlock')
                            : tx('以備用密碼進入後台', 'Unlock with Passcode')}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            )}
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
  currentAdmin?: VerifiedAdminIdentity | null;
  onClose: () => void;
  onTokenRotated: (next: AdminAuthSession) => void;
}

export function AdminChangePasscodeModal({
  open,
  adminToken,
  currentAdmin,
  onClose,
  onTokenRotated,
}: AdminChangePasscodeModalProps) {
  const { tx } = useI18n();
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!currentPasscode.trim() || newPasscode.trim().length < 6) {
      setError(
        tx(
          '請輸入目前密碼，並設定至少 6 個字元的新密碼。',
          'Enter your current passcode and a new passcode of at least 6 characters.'
        )
      );
      return;
    }
    if (newPasscode.trim() !== confirmPasscode.trim()) {
      setError(tx('兩次輸入的新密碼不一致。', 'New passcodes do not match.'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/auth/change-passcode', {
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
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        expiresAt?: number;
        mode?: AdminCredentialMode;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.token) {
        setError(data.error || tx('變更密碼失敗。', 'Failed to update passcode.'));
        return;
      }
      onTokenRotated({
        token: data.token,
        expiresAt: data.expiresAt ?? Date.now() + 4 * 60 * 60 * 1000,
        mode: data.mode ?? 'claimed',
        admin: currentAdmin ?? {
          uid: 'passcode-admin',
          email: 'passcode@local',
          displayName: tx('備用密碼管理員', 'Passcode Admin'),
          role: 'admin',
          authProvider: 'passcode',
        },
      });
      setSuccess(true);
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      setTimeout(() => {
        setSuccess(false);
        onClose();
      }, 900);
    } catch {
      setError(tx('連線失敗，請稍後再試。', 'Connection failed. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#151C50]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-passcode-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#D6D1E4] bg-white shadow-xl">
        <div className="kcis-navy-bar flex items-center justify-between px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#EAD17C]" />
            <h2 id="change-passcode-title" className="font-display text-sm font-bold">
              {tx('變更備用管理員密碼', 'Change Backup Passcode')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('關閉', 'Close')}
            className="rounded-md p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5">
          <div>
            <label
              htmlFor="current-admin-pass"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx('目前密碼', 'Current Passcode')}
            </label>
            <input
              id="current-admin-pass"
              type="password"
              value={currentPasscode}
              onChange={(e) => setCurrentPasscode(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#D6D2E4] px-3 text-sm focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
            />
          </div>
          <div>
            <label
              htmlFor="new-admin-pass"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx('新密碼（至少 6 碼）', 'New Passcode (min. 6 chars)')}
            </label>
            <input
              id="new-admin-pass"
              type="password"
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#D6D2E4] px-3 text-sm focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
            />
          </div>
          <div>
            <label
              htmlFor="confirm-new-admin-pass"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx('確認新密碼', 'Confirm New Passcode')}
            </label>
            <input
              id="confirm-new-admin-pass"
              type="password"
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#D6D2E4] px-3 text-sm focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#F2C6D6] bg-[#FDF2F6] px-3 py-2 text-xs text-[#800D40]"
            >
              {error}
            </div>
          )}
          {success && (
            <div
              role="status"
              className="flex items-center gap-1.5 rounded-lg border border-[#B2D9DA] bg-[#E6F4F4] px-3 py-2 text-xs font-semibold text-[#00666A]"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{tx('管理員密碼已更新', 'Passcode updated')}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#D6D1E4] px-3.5 py-2 text-xs font-semibold text-[#575C74] hover:bg-[#F8F7FA]"
            >
              {tx('取消', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#69056E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4E0352] disabled:opacity-50"
            >
              {submitting ? tx('更新中…', 'Updating…') : tx('儲存新密碼', 'Save Passcode')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
