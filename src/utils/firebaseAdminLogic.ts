export const ROOT_OWNER_EMAIL = 'ls15086@stu.kcislk.ntpc.edu.tw';

export type AdminRole = 'owner' | 'admin';

export type AdminAuditAction =
  | 'sign_in'
  | 'bootstrap_owner'
  | 'activate_allowlist'
  | 'add_allowlist'
  | 'remove_allowlist'
  | 'revoke_admin';

export interface VerifiedAdminIdentity {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  photoURL?: string | null;
  authProvider: 'firebase-google' | 'passcode';
}

export interface AdminProfileRecord {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  grantedByUid: string;
  allowlistId?: string;
  createdAtIso: string | null;
  updatedAtIso: string | null;
}

export interface AdminAllowlistRecord {
  id: string;
  email: string;
  note: string;
  addedByUid: string;
  addedByEmail: string;
  createdAtIso: string | null;
}

export interface AdminAuditRecord {
  id: string;
  action: AdminAuditAction;
  actorUid: string;
  actorEmail: string;
  targetEmail: string;
  detail: string;
  createdAtIso: string | null;
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeAdminEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function isValidAdminEmail(raw: unknown): boolean {
  const normalized = normalizeAdminEmail(raw);
  return (
    normalized.length >= 3 &&
    normalized.length <= 254 &&
    VALID_EMAIL_RE.test(normalized)
  );
}

export function isRootOwnerEmail(raw: unknown): boolean {
  return normalizeAdminEmail(raw) === ROOT_OWNER_EMAIL;
}

export function isValidFirestoreDocId(id: unknown): boolean {
  return typeof id === 'string' && VALID_DOC_ID_RE.test(id);
}

export function sanitizeAdminDisplayName(
  raw: string | null | undefined,
  fallbackEmail: string
): string {
  const trimmed = (raw ?? '').trim().replace(/\s+/g, ' ');
  if (trimmed.length >= 1) {
    return trimmed.slice(0, 80);
  }
  const emailLocal = normalizeAdminEmail(fallbackEmail).split('@')[0] || 'Admin';
  return emailLocal.slice(0, 80);
}

export function sanitizeAllowlistNote(raw: string | null | undefined): string {
  return (raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
}

export function sanitizeAuditDetail(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  return (cleaned || 'Admin action').slice(0, 240);
}

/**
 * Generates a deterministic, URL-safe, Firestore-rule-compliant document ID
 * matching `^[a-zA-Z0-9_\-]+$` (max 64 chars) from a normalized email address.
 */
export function buildAllowlistDocId(email: string): string {
  const normalized = normalizeAdminEmail(email);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < normalized.length; i += 1) {
    const c = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  const hex1 = h1.toString(16).padStart(8, '0');
  const hex2 = h2.toString(16).padStart(8, '0');
  const prefix = normalized
    .split('@')[0]
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  return `allow_${prefix || 'staff'}_${hex1}${hex2}`;
}

export function buildAuditLogDocId(nowMs: number = Date.now(), randHex?: string): string {
  const suffix =
    randHex && /^[a-zA-Z0-9_-]{1,16}$/.test(randHex)
      ? randHex
      : Math.floor(Math.random() * 0xffffffff)
          .toString(16)
          .padStart(8, '0');
  return `audit_${Math.max(0, Math.floor(nowMs))}_${suffix}`;
}

/**
 * Validates that a candidate allowlist entry satisfies all blueprint & Firestore rules invariants.
 */
export function validateNewAllowlistInput(
  rawEmail: unknown,
  rawNote: unknown,
  existingEmails: Iterable<string>
):
  | { ok: true; email: string; note: string; docId: string }
  | { ok: false; code: string; errorZh: string; errorEn: string } {
  const email = normalizeAdminEmail(rawEmail);
  if (!isValidAdminEmail(email)) {
    return {
      ok: false,
      code: 'INVALID_EMAIL',
      errorZh: '請輸入有效的 Google 信箱格式（例如 teacher@kcis.ntpc.edu.tw）。',
      errorEn: 'Please enter a valid Google email address (e.g. teacher@kcis.ntpc.edu.tw).',
    };
  }
  if (isRootOwnerEmail(email)) {
    return {
      ok: false,
      code: 'ALREADY_OWNER',
      errorZh: '此信箱已為系統預設最高管理員，無需重複加入核准名單。',
      errorEn: 'This email is already the root administrator and does not need to be allowlisted.',
    };
  }
  const existingSet = new Set(Array.from(existingEmails, (e) => normalizeAdminEmail(e)));
  if (existingSet.has(email)) {
    return {
      ok: false,
      code: 'DUPLICATE_EMAIL',
      errorZh: '此信箱已在管理員名單或待啟用核准名單中。',
      errorEn: 'This email is already authorized or in the pending allowlist.',
    };
  }
  const note = sanitizeAllowlistNote(typeof rawNote === 'string' ? rawNote : '');
  const docId = buildAllowlistDocId(email);
  return { ok: true, email, note, docId };
}
