import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { auth } from '../firebase';
import { LanguageToggleButton, useI18n } from './I18nContext';
import { KcisLogo1GoldenEmblem, KcisLogo3MinimalistSymbol } from './KcisLogos';
import { OrcaMascotSvg } from './OrcaMascot';
import type { VerifiedAdminIdentity } from '../utils/firebaseAdminLogic';
import {
  signInWithGooglePopup,
  signOutFirebaseAdmin,
  verifyFirebaseAdminAccess,
} from '../utils/firebaseAdminService';

export interface AdminAuthSession {
  token: string;
  expiresAt: number;
  mode: 'firebase';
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
  const [googleBusy, setGoogleBusy] = useState(false);
  const [unauthorizedAccount, setUnauthorizedAccount] = useState<{
    email: string;
    displayName: string;
    reason: 'UNVERIFIED_EMAIL' | 'NOT_ALLOWLISTED';
  } | null>(null);
  const [signedInUser, setSignedInUser] = useState<User | null>(null);
  const [errorBanner, setErrorBanner] = useState<{ zh: string; en: string } | null>(null);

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
                '請以授權的 Google 帳號登入核對名單，通過驗證後即可進入後台管理試算表連動、失物命名、下架與預約紀錄。',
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
                            '請先驗證您的 Google 信箱，或改用已通過驗證的管理員帳號。',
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
                    '本後台已關閉備用密碼登入，僅限授權名單內的 Google 帳號透過雲端與伺服器雙重驗證後進入。',
                    'Backup passcode login is disabled. Only authorized Google accounts verified against the cloud allowlist and server may access this portal.'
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
