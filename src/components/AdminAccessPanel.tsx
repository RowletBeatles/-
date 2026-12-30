import {
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  Server,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { useI18n } from './I18nContext';
import { formatDateTime } from '../utils/lostFoundLogic';
import type { VaultCredentialMode } from './AdminAuthGate';

interface AdminAccessPanelProps {
  credentialMode?: VaultCredentialMode;
  expiresAt?: number | null;
  onOpenChangePasscode?: () => void;
}

export function AdminAccessPanel({
  credentialMode = 'env',
  expiresAt = null,
  onOpenChangePasscode,
}: AdminAccessPanelProps) {
  const { tx } = useI18n();
  const isEnvManaged = credentialMode === 'env';

  return (
    <div className="space-y-5">
      {/* Active Key Vault Identity Card */}
      <section className="rounded-2xl border border-[#D6D1E4] bg-gradient-to-r from-[#F6EDF7] via-white to-[#E6F4F4] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#D4AF37] bg-[#151C50] text-[#EAD17C]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-sm font-bold text-[#151C50]">
                  {tx('鑰匙金庫管理員驗證', 'Key Vault Administrator Session')}
                </h3>
                <span className="inline-flex items-center gap-1 rounded-md border border-[#B2D9DA] bg-[#E6F4F4] px-2 py-0.5 text-[11px] font-semibold text-[#00666A]">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>
                    {isEnvManaged
                      ? tx('環境機密保護中', 'Server Secret Managed')
                      : tx('伺服器加密金庫保護中', 'Encrypted Vault Active')}
                  </span>
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#575C74]">
                {expiresAt
                  ? `${tx('本次工作階段有效至：', 'Session valid until: ')}${formatDateTime(
                      new Date(expiresAt).toISOString()
                    )}`
                  : tx(
                      '工作階段憑證僅保存於瀏覽器記憶體，關閉分頁即自動登出。',
                      'Session token stays strictly in memory and clears when the tab closes.'
                    )}
              </p>
            </div>
          </div>

          {!isEnvManaged && onOpenChangePasscode && (
            <button
              type="button"
              onClick={onOpenChangePasscode}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#69056E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4E0352]"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{tx('變更金庫密碼', 'Change Vault Passcode')}</span>
            </button>
          )}
        </div>
      </section>

      {/* Security Safeguards Grid */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E2DFEB] bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#151C50]">
            <ShieldOff className="h-4 w-4 text-[#800D40]" />
            <span>{tx('Google 帳號登入：已關閉', 'Google Sign-In: Disabled')}</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#575C74]">
            {tx(
              '後台前端與後端均已全面停用管理員 Google OAuth 登入，徹底避免外部網域白名單與跳轉失敗問題。',
              'Admin Google Sign-In is disabled on both client and server, eliminating domain allowlist and popup issues.'
            )}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2DFEB] bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#151C50]">
            <Lock className="h-4 w-4 text-[#00868B]" />
            <span>{tx('防暴力破解保護', 'Brute-Force Protection')}</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#575C74]">
            {tx(
              '同一來源連續輸入錯誤達 5 次將自動鎖定 15 分鐘，且所有密碼驗證均採用恆定時間安全比對。',
              'Repeated wrong attempts (5 failures) lock out that source for 15 minutes, with constant-time server verification.'
            )}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2DFEB] bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#151C50]">
            <Clock className="h-4 w-4 text-[#69056E]" />
            <span>{tx('短期記憶體憑證', 'Memory-Only Token')}</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[#575C74]">
            {tx(
              '登入憑證僅存於本次頁面記憶體中（4 小時自動逾時），不寫入 localStorage 或 Cookie，點擊登出立即失效。',
              'Signed Bearer tokens stay strictly in memory (4h expiry), never saved to browser storage, and revoke immediately on sign-out.'
            )}
          </p>
        </div>
      </div>

      {/* Render / Deployment Vault Configuration Guide */}
      <section className="rounded-2xl border border-[#E2DFEB] bg-[#F8F7FA] p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-[#151C50]" />
          <h3 className="text-sm font-bold text-[#151C50]">
            {tx(
              '如何在 Render 與 AI Studio 永久保管鑰匙金庫密碼',
              'Managing Key Vault Passcode on Render & AI Studio'
            )}
          </h3>
        </div>
        <div className="mt-2.5 space-y-2 text-xs leading-relaxed text-[#4A4E64]">
          <p>
            {tx(
              '為確保安全且不將密碼暴露於公開程式碼或資料庫，鑰匙金庫密碼存放於伺服器端的「機密環境變數（ADMIN_PASSCODE）」：',
              'To keep your passcode out of public source code and client-readable databases, store it in the server environment variable ADMIN_PASSCODE:'
            )}
          </p>
          <ol className="list-decimal space-y-1.5 pl-4 text-[11px] leading-relaxed text-[#393D56]">
            <li>
              <strong>{tx('Render 正式網站：', 'Render Deployment: ')}</strong>
              {tx(
                '進入 Render 後台 → 選擇本專案服務 → 左側「Environment」→「Add Environment Variable」→ Key 填寫 ',
                'Open Render Dashboard → select this Web Service → Environment → Add Environment Variable → set Key to '
              )}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold text-[#69056E] ring-1 ring-[#E2DFEB]">
                ADMIN_PASSCODE
              </code>
              {tx(
                '，Value 填入您指定的金庫密碼，點擊 Save Changes 重新部署即可永久生效。',
                ', set Value to your chosen passcode, and click Save Changes to redeploy.'
              )}
            </li>
            <li>
              <strong>{tx('AI Studio 預覽環境：', 'AI Studio Preview: ')}</strong>
              {tx(
                '可於 Settings → Secrets 新增 ',
                'Add '
              )}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold text-[#69056E] ring-1 ring-[#E2DFEB]">
                ADMIN_PASSCODE
              </code>
              {tx(
                '；若尚未設定，首次進入管理員介面時可直接透過「首次啟用鑰匙金庫」建立加密密碼，並於上方隨時變更。',
                ' in Settings → Secrets, or initialize an encrypted vault passcode directly on first visit.'
              )}
            </li>
          </ol>
          <div className="mt-2 flex items-start gap-2 rounded-xl border border-[#B2D9DA] bg-[#E6F4F4]/70 px-3 py-2 text-[11px] text-[#00575B]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {tx(
                '所有敏感操作（Google Sheets 回寫、失物命名與下架、預約核銷）都會由伺服器核驗鑰匙金庫憑證後才執行。',
                'All privileged actions (Google Sheets write-back, item renaming, delisting, and pickup completion) are verified server-side against your Key Vault token.'
              )}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
