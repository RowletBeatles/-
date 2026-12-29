import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useI18n } from './I18nContext';
import { formatDateTime } from '../utils/lostFoundLogic';
import {
  ROOT_OWNER_EMAIL,
  type AdminAllowlistRecord,
  type AdminAuditAction,
  type AdminAuditRecord,
  type AdminProfileRecord,
  type VerifiedAdminIdentity,
} from '../utils/firebaseAdminLogic';
import {
  addAdminAllowlistEmail,
  fetchAdminDirectory,
  removeAdminAllowlistEmail,
  revokeAdminAccount,
} from '../utils/firebaseAdminService';

interface AdminAccessPanelProps {
  currentAdmin?: VerifiedAdminIdentity | null;
}

export function AdminAccessPanel({ currentAdmin }: AdminAccessPanelProps) {
  const { tx } = useI18n();
  const isGoogleAuth = currentAdmin?.authProvider === 'firebase-google';

  const [loading, setLoading] = useState(false);
  const [admins, setAdmins] = useState<AdminProfileRecord[]>([]);
  const [allowlist, setAllowlist] = useState<AdminAllowlistRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditRecord[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    zh: string;
    en: string;
  } | null>(null);

  const loadDirectory = useCallback(async () => {
    if (!isGoogleAuth) return;
    setLoading(true);
    try {
      const snapshot = await fetchAdminDirectory();
      setAdmins(snapshot.admins);
      setAllowlist(snapshot.allowlist);
      setAuditLogs(snapshot.auditLogs);
    } catch {
      setFeedback({
        kind: 'error',
        zh: '無法載入管理員名單，請確認網路與登入狀態後重試。',
        en: 'Could not load admin roster from Firestore. Please refresh and try again.',
      });
    } finally {
      setLoading(false);
    }
  }, [isGoogleAuth]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const handleAddAllowlist = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const existingEmails = [
        ...admins.map((a) => a.email),
        ...allowlist.map((a) => a.email),
      ];
      const result = await addAdminAllowlistEmail(emailInput, noteInput, existingEmails);
      if (!result.ok) {
        setFeedback({ kind: 'error', zh: result.errorZh, en: result.errorEn });
        return;
      }
      setEmailInput('');
      setNoteInput('');
      setFeedback({
        kind: 'success',
        zh: `已授權 ${result.record.email}，該老師現在可直接使用 Google 帳號登入管理員介面。`,
        en: `Authorized ${result.record.email}. They can now sign in with Google to access the Admin Portal.`,
      });
      await loadDirectory();
    } catch {
      setFeedback({
        kind: 'error',
        zh: '新增授權信箱失敗，請確認目前帳號具有管理員權限。',
        en: 'Failed to add email to the allowlist. Verify your admin permissions.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveAllowlist = async (entry: AdminAllowlistRecord) => {
    setBusyId(entry.id);
    setFeedback(null);
    try {
      await removeAdminAllowlistEmail(entry.id, entry.email);
      setFeedback({
        kind: 'success',
        zh: `已從待啟用核准名單移除 ${entry.email}。`,
        en: `Removed ${entry.email} from the pre-authorized allowlist.`,
      });
      await loadDirectory();
    } catch {
      setFeedback({
        kind: 'error',
        zh: '移除核准信箱失敗，請稍後再試。',
        en: 'Failed to remove allowlist entry.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeAdmin = async (admin: AdminProfileRecord) => {
    if (admin.role === 'owner' || admin.uid === currentAdmin?.uid) return;
    setBusyId(admin.uid);
    setFeedback(null);
    try {
      await revokeAdminAccount(admin.uid, admin.email);
      setFeedback({
        kind: 'success',
        zh: `已撤銷 ${admin.email} 的管理員權限。`,
        en: `Revoked administrator access for ${admin.email}.`,
      });
      await loadDirectory();
    } catch {
      setFeedback({
        kind: 'error',
        zh: '撤銷管理員權限失敗，請稍後再試。',
        en: 'Failed to revoke administrator access.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const formatAuditAction = (action: AdminAuditAction) => {
    switch (action) {
      case 'sign_in':
        return tx('驗證登入', 'Sign-In');
      case 'bootstrap_owner':
        return tx('啟用最高管理員', 'Owner Init');
      case 'activate_allowlist':
        return tx('核准帳號啟用', 'Activated');
      case 'add_allowlist':
        return tx('新增授權信箱', 'Allowlisted');
      case 'remove_allowlist':
        return tx('移除核准信箱', 'Removed Invite');
      case 'revoke_admin':
        return tx('撤銷管理員', 'Revoked');
      default:
        return action;
    }
  };

  return (
    <div className="space-y-5">
      {/* Current Verified Admin Identity Card */}
      <section className="rounded-2xl border border-[#D6D1E4] bg-gradient-to-r from-[#F6EDF7] via-white to-[#E6F4F4] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {currentAdmin?.photoURL ? (
              <img
                src={currentAdmin.photoURL}
                alt={currentAdmin.displayName}
                referrerPolicy="no-referrer"
                className="h-11 w-11 rounded-full border-2 border-[#D4AF37] object-cover"
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#D4AF37] bg-[#151C50] text-sm font-bold text-[#EAD17C]">
                {(currentAdmin?.displayName || 'AD').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-sm font-bold text-[#151C50]">
                  {currentAdmin?.displayName || tx('管理員', 'Administrator')}
                </h3>
                <span className="inline-flex items-center gap-1 rounded-md border border-[#B2D9DA] bg-[#E6F4F4] px-2 py-0.5 text-[11px] font-semibold text-[#00666A]">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>
                    {currentAdmin?.role === 'owner'
                      ? tx('最高管理員', 'Root Owner')
                      : tx('已驗證管理員', 'Verified Admin')}
                  </span>
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-[#575C74]">
                {isGoogleAuth
                  ? `${currentAdmin.email} · ${tx('Google 帳號雲端名單驗證', 'Verified via Google Sign-In & Firestore')}`
                  : tx('目前以備用管理員密碼登入', 'Signed in with backup passcode')}
              </p>
            </div>
          </div>

          {isGoogleAuth && (
            <button
              type="button"
              onClick={() => void loadDirectory()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D1E4] bg-white px-3 py-1.5 text-xs font-semibold text-[#151C50] transition-colors hover:border-[#69056E] hover:text-[#69056E] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{tx('重新整理名單', 'Refresh Roster')}</span>
            </button>
          )}
        </div>
      </section>

      {!isGoogleAuth ? (
        <div className="rounded-2xl border border-[#E2DFEB] bg-[#F8F7FA] p-5 text-xs leading-relaxed text-[#4A4E64]">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#800D40]" />
            <div className="space-y-1.5">
              <p className="font-semibold text-[#151C50]">
                {tx(
                  '使用 Google 帳號登入後即可管理雲端教師授權名單',
                  'Sign in with Google to manage the cloud administrator allowlist'
                )}
              </p>
              <p>
                {tx(
                  `您目前使用備用管理員密碼登入。若要新增或移除其他老師的 Google 管理員權限、檢視驗證稽核紀錄，請登出後使用 Google 帳號（預設最高管理員：${ROOT_OWNER_EMAIL}）登入。`,
                  `You are currently using the backup passcode. To authorize or revoke teacher Google accounts and inspect verification audit logs, sign out and sign in with Google (root owner: ${ROOT_OWNER_EMAIL}).`
                )}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {feedback && (
            <div
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                feedback.kind === 'error'
                  ? 'border-[#F2C6D6] bg-[#FDF2F6] text-[#800D40]'
                  : 'border-[#B2D9DA] bg-[#E6F4F4] text-[#00575B]'
              }`}
            >
              {tx(feedback.zh, feedback.en)}
            </div>
          )}

          {/* Add Pre-Authorized Teacher/Staff Email Form */}
          <section className="rounded-2xl border border-[#E2DFEB] bg-[#F8F7FA] p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#69056E]" />
              <h3 className="text-sm font-bold text-[#151C50]">
                {tx('授權其他老師或管理人員（Google 信箱白名單）', 'Authorize Teacher / Staff Google Email')}
              </h3>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-[#575C74]">
              {tx(
                '將老師或生輔組同仁的 Google 信箱加入核准名單後，對方只要點擊「使用 Google 帳號驗證管理員身份」即可自動核對並進入後台；未在名單內的學生帳號將被資料庫規則直接攔截。',
                'Add a teacher or staff Google email below. Once added, they can sign in with Google to unlock the Admin Portal; non-allowlisted student accounts are blocked at the database rule level.'
              )}
            </p>
            <form
              onSubmit={handleAddAllowlist}
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1.3fr_1fr_auto]"
            >
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder={tx('例如：teacher@kcis.ntpc.edu.tw', 'e.g. teacher@kcis.ntpc.edu.tw')}
                aria-label={tx('授權管理員 Google 信箱', 'Authorized Admin Google Email')}
                className="h-10 rounded-lg border border-[#D6D2E4] bg-white px-3 text-sm text-[#202331] placeholder-[#868BA3] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
              />
              <input
                type="text"
                maxLength={120}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder={tx('備註（如：學務處生輔組、王老師）', 'Note (e.g. Student Affairs)')}
                aria-label={tx('管理員備註', 'Admin Note')}
                className="h-10 rounded-lg border border-[#D6D2E4] bg-white px-3 text-sm text-[#202331] placeholder-[#868BA3] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#69056E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#4E0352] disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{submitting ? tx('加入中…', 'Adding…') : tx('加入授權名單', 'Authorize Email')}</span>
              </button>
            </form>
          </section>

          {/* Active Verified Admins + Pending Allowlist Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Active Verified Admins */}
            <section className="rounded-2xl border border-[#E2DFEB] bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#151C50]">
                  <ShieldCheck className="h-4 w-4 text-[#00868B]" />
                  <span>{tx('已驗證管理員', 'Active Verified Admins')}</span>
                </h3>
                <span className="font-mono text-xs font-semibold text-[#69056E]">
                  {admins.length}
                </span>
              </div>

              {loading && admins.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6F748C]">
                  {tx('載入管理員資料中…', 'Loading administrators…')}
                </p>
              ) : admins.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6F748C]">
                  {tx('尚無已啟用管理員資料', 'No active admin profiles yet')}
                </p>
              ) : (
                <ul className="divide-y divide-[#EFEBF7]">
                  {admins.map((admin) => {
                    const isSelf = admin.uid === currentAdmin?.uid;
                    const canRevoke = admin.role !== 'owner' && !isSelf;
                    return (
                      <li
                        key={admin.uid}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-[#151C50]">
                              {admin.displayName}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                admin.role === 'owner'
                                  ? 'bg-[#F6EDF7] text-[#69056E]'
                                  : 'bg-[#E6F4F4] text-[#00666A]'
                              }`}
                            >
                              {admin.role === 'owner'
                                ? tx('最高管理員', 'OWNER')
                                : tx('管理員', 'ADMIN')}
                            </span>
                            {isSelf && (
                              <span className="text-[10px] font-medium text-[#6F748C]">
                                ({tx('目前帳號', 'You')})
                              </span>
                            )}
                          </div>
                          <p className="truncate font-mono text-[11px] text-[#575C74]">
                            {admin.email}
                          </p>
                        </div>
                        {canRevoke && (
                          <button
                            type="button"
                            disabled={busyId === admin.uid}
                            onClick={() => void handleRevokeAdmin(admin)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#F2C6D6] bg-[#FDF2F6] px-2 py-1 text-[11px] font-semibold text-[#800D40] hover:bg-[#F9E0EA] disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>{tx('撤銷', 'Revoke')}</span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Pre-Authorized Email Allowlist */}
            <section className="rounded-2xl border border-[#E2DFEB] bg-white p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#151C50]">
                  <Users className="h-4 w-4 text-[#69056E]" />
                  <span>{tx('核准信箱名單（白名單）', 'Pre-Authorized Allowlist')}</span>
                </h3>
                <span className="font-mono text-xs font-semibold text-[#69056E]">
                  {allowlist.length}
                </span>
              </div>

              {loading && allowlist.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6F748C]">
                  {tx('載入核准名單中…', 'Loading allowlist…')}
                </p>
              ) : allowlist.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6F748C]">
                  {tx(
                    '目前尚未新增其他老師信箱（僅預設最高管理員與上方已驗證管理員可進入）',
                    'No additional pre-authorized emails yet.'
                  )}
                </p>
              ) : (
                <ul className="divide-y divide-[#EFEBF7]">
                  {allowlist.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-semibold text-[#151C50]">
                          {entry.email}
                        </p>
                        <p className="truncate text-[11px] text-[#6F748C]">
                          {entry.note
                            ? `${entry.note} · `
                            : ''}
                          {tx('由 ', 'Added by ')}
                          {entry.addedByEmail}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === entry.id}
                        onClick={() => void handleRemoveAllowlist(entry)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E2DFEB] bg-white px-2 py-1 text-[11px] font-semibold text-[#575C74] hover:border-[#F2C6D6] hover:bg-[#FDF2F6] hover:text-[#800D40] disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>{tx('移除', 'Remove')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Immutable Admin Verification Audit Log */}
          <section className="rounded-2xl border border-[#E2DFEB] bg-white p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#151C50]">
                <Clock className="h-4 w-4 text-[#00868B]" />
                <span>{tx('身份驗證與權限異動稽核紀錄', 'Verification & Access Audit Log')}</span>
              </h3>
              <span className="text-[11px] text-[#6F748C]">
                {tx('唯讀不可竄改紀錄', 'Append-only immutable log')}
              </span>
            </div>

            {auditLogs.length === 0 ? (
              <p className="py-5 text-center text-xs text-[#6F748C]">
                {tx('尚無稽核紀錄', 'No audit entries recorded yet')}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DFEB] text-[11px] text-[#6F748C]">
                      <th className="py-2 pr-3 font-semibold">{tx('時間', 'Time')}</th>
                      <th className="py-2 pr-3 font-semibold">{tx('動作', 'Action')}</th>
                      <th className="py-2 pr-3 font-semibold">{tx('操作管理員', 'Actor')}</th>
                      <th className="py-2 font-semibold">{tx('說明', 'Detail')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2EFF8]">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="align-top">
                        <td className="whitespace-nowrap py-2 pr-3 font-mono text-[11px] text-[#575C74]">
                          {log.createdAtIso ? formatDateTime(log.createdAtIso) : '—'}
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3">
                          <span className="inline-flex items-center gap-1 rounded bg-[#F6EDF7] px-1.5 py-0.5 text-[10px] font-semibold text-[#69056E]">
                            <UserCheck className="h-3 w-3" />
                            <span>{formatAuditAction(log.action)}</span>
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-[#151C50]">
                          {log.actorEmail}
                        </td>
                        <td className="py-2 text-[11px] text-[#4A4E64]">{log.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
