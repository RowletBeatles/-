import crypto from 'node:crypto';
import {
  isRootOwnerEmail,
  isValidAdminEmail,
  isValidFirestoreDocId,
  normalizeAdminEmail,
  sanitizeAdminDisplayName,
  type AdminRole,
} from './firebaseAdminLogic.ts';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface FirebaseProjectConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

export interface VerifiedFirebaseJwtClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  picture?: string;
}

export interface VerifiedFirebaseAdminResult {
  ok: true;
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  picture?: string;
}

export interface RejectedFirebaseAdminResult {
  ok: false;
  status: number;
  code: string;
  error: string;
}

interface CertCacheEntry {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCacheEntry | null = null;

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return 3600;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 60 ? Math.min(parsed, 86400) : 3600;
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL, {
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (HTTP ${res.status})`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const maxAgeSec = parseMaxAgeSeconds(res.headers.get('cache-control'));
  certCache = {
    certs,
    expiresAt: now + maxAgeSec * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

/**
 * Cryptographically verifies a Firebase Auth RS256 ID token against Google's official
 * x509 certificates without requiring IAM / Service Account privileges.
 */
export async function verifyFirebaseIdTokenSignature(
  idToken: unknown,
  projectId: string,
  options?: {
    nowMs?: number;
    getCerts?: () => Promise<Record<string, string>>;
  }
): Promise<
  | { ok: true; claims: VerifiedFirebaseJwtClaims }
  | { ok: false; status: number; code: string; error: string }
> {
  if (typeof idToken !== 'string') {
    return { ok: false, status: 400, code: 'MISSING_ID_TOKEN', error: '缺少 Google 驗證權杖。' };
  }
  const trimmed = idToken.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts.some((p) => p.length === 0)) {
    return { ok: false, status: 401, code: 'MALFORMED_TOKEN', error: 'Google 驗證權杖格式無效。' };
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  }>(payloadB64);

  if (!header || !payload) {
    return { ok: false, status: 401, code: 'MALFORMED_TOKEN', error: '無法解析驗證權杖。' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { ok: false, status: 401, code: 'UNSUPPORTED_ALG', error: '驗證權杖演算法不符。' };
  }

  const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  if (
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    return { ok: false, status: 401, code: 'TOKEN_EXPIRED', error: 'Google 登入權杖已過期，請重新驗證。' };
  }

  const expectedIss = `https://securetoken.google.com/${projectId}`;
  if (payload.aud !== projectId || payload.iss !== expectedIss) {
    return { ok: false, status: 401, code: 'INVALID_AUDIENCE', error: '驗證權杖專案不符。' };
  }

  if (typeof payload.sub !== 'string' || !isValidFirestoreDocId(payload.sub)) {
    return { ok: false, status: 401, code: 'INVALID_SUBJECT', error: '無效的使用者識別碼。' };
  }

  const email = normalizeAdminEmail(payload.email);
  if (!payload.email_verified || !isValidAdminEmail(email)) {
    return {
      ok: false,
      status: 403,
      code: 'EMAIL_NOT_VERIFIED',
      error: '此 Google 帳號信箱尚未通過驗證，無法存取管理員介面。',
    };
  }

  let certs: Record<string, string>;
  try {
    certs = await (options?.getCerts ?? fetchGooglePublicCerts)();
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'CERT_FETCH_FAILED',
      error: '無法連線取得 Google 驗證憑證，請稍後再試。',
    };
  }

  const pem = certs[header.kid];
  if (!pem) {
    return {
      ok: false,
      status: 401,
      code: 'UNKNOWN_KID',
      error: '驗證憑證金鑰不符，請重新登入 Google。',
    };
  }

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signature = Buffer.from(signatureB64, 'base64url');
    const valid = verifier.verify(pem, signature);
    if (!valid) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_SIGNATURE',
        error: 'Google 驗證權杖簽章無效。',
      };
    }
  } catch {
    return {
      ok: false,
      status: 401,
      code: 'SIGNATURE_VERIFY_ERROR',
      error: '無法驗證 Google 簽章。',
    };
  }

  return {
    ok: true,
    claims: {
      uid: payload.sub,
      email,
      emailVerified: true,
      displayName: sanitizeAdminDisplayName(payload.name, email),
      picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    },
  };
}

/**
 * Checks Firestore REST API `/admins/{uid}` using the caller's own verified ID token
 * so security rules remain the single source of truth with zero IAM requirements.
 */
async function lookupFirestoreAdminRole(
  config: FirebaseProjectConfig,
  uid: string,
  idToken: string
): Promise<AdminRole | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    config.projectId
  )}/databases/${encodeURIComponent(
    config.firestoreDatabaseId
  )}/documents/admins/${encodeURIComponent(uid)}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) return null;
  const body = (await res.json()) as {
    fields?: {
      role?: { stringValue?: string };
      email?: { stringValue?: string };
    };
  };
  const roleVal = body?.fields?.role?.stringValue;
  if (roleVal === 'owner' || roleVal === 'admin') {
    return roleVal;
  }
  return null;
}

/**
 * Full server-side verification for Google Sign-In administrators:
 * 1. Cryptographically validates the Firebase ID token signature, audience, issuer, expiry, and email_verified.
 * 2. Authorizes either the verified Root Owner or an active `/admins/{uid}` record in Firestore.
 */
export async function verifyFirebaseAdminToken(
  idToken: unknown,
  config: FirebaseProjectConfig,
  options?: {
    nowMs?: number;
    getCerts?: () => Promise<Record<string, string>>;
    lookupRole?: (uid: string, token: string) => Promise<AdminRole | null>;
  }
): Promise<VerifiedFirebaseAdminResult | RejectedFirebaseAdminResult> {
  const sigCheck = await verifyFirebaseIdTokenSignature(idToken, config.projectId, {
    nowMs: options?.nowMs,
    getCerts: options?.getCerts,
  });
  if (!sigCheck.ok) {
    return sigCheck;
  }

  const { claims } = sigCheck;
  if (isRootOwnerEmail(claims.email)) {
    return {
      ok: true,
      uid: claims.uid,
      email: claims.email,
      displayName: claims.displayName,
      role: 'owner',
      picture: claims.picture,
    };
  }

  try {
    const role = await (options?.lookupRole
      ? options.lookupRole(claims.uid, String(idToken).trim())
      : lookupFirestoreAdminRole(config, claims.uid, String(idToken).trim()));

    if (!role) {
      return {
        ok: false,
        status: 403,
        code: 'NOT_AN_ADMIN',
        error: '此 Google 帳號未在管理員授權名單中，無法進入管理員後台。',
      };
    }

    return {
      ok: true,
      uid: claims.uid,
      email: claims.email,
      displayName: claims.displayName,
      role,
      picture: claims.picture,
    };
  } catch {
    return {
      ok: false,
      status: 502,
      code: 'ADMIN_LOOKUP_FAILED',
      error: '無法確認 Firestore 管理員名單，請稍後再試。',
    };
  }
}
