import crypto from 'node:crypto';

export type AdminCredentialMode = 'env' | 'claimed' | 'setup-required';

export interface AdminTokenPayload {
  sub: 'admin';
  jti: string;
  iat: number;
  exp: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remainingAttempts: number;
  retryAfterSeconds: number;
}

export const MIN_ADMIN_PASSCODE_LENGTH = 6;
export const MAX_ADMIN_PASSCODE_LENGTH = 128;
export const DEFAULT_SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
export const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const MAX_LOGIN_FAILURES_PER_WINDOW = 5;

const SCRYPT_KEY_LENGTH = 64;

/**
 * Validates a newly chosen admin passcode during first-run claim or password rotation.
 */
export function validateNewPasscode(
  passcode: unknown,
  confirmPasscode?: unknown
): { ok: true; value: string } | { ok: false; code: string; error: string } {
  if (typeof passcode !== 'string') {
    return { ok: false, code: 'INVALID_PASSCODE', error: '請輸入有效的管理員密碼。' };
  }
  const trimmed = passcode.trim();
  if (trimmed.length < MIN_ADMIN_PASSCODE_LENGTH) {
    return {
      ok: false,
      code: 'PASSCODE_TOO_SHORT',
      error: `管理員密碼長度至少需 ${MIN_ADMIN_PASSCODE_LENGTH} 個字元。`,
    };
  }
  if (trimmed.length > MAX_ADMIN_PASSCODE_LENGTH) {
    return {
      ok: false,
      code: 'PASSCODE_TOO_LONG',
      error: `管理員密碼長度不可超過 ${MAX_ADMIN_PASSCODE_LENGTH} 個字元。`,
    };
  }
  if (confirmPasscode !== undefined) {
    if (typeof confirmPasscode !== 'string' || confirmPasscode.trim() !== trimmed) {
      return {
        ok: false,
        code: 'PASSCODE_MISMATCH',
        error: '兩次輸入的管理員密碼不一致，請重新確認。',
      };
    }
  }
  return { ok: true, value: trimmed };
}

/**
 * Hashes a passcode with a random 16-byte salt using Node's built-in scrypt.
 * Format: scrypt$<saltHex>$<derivedKeyHex>
 */
export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Constant-time verification of a passcode against a stored scrypt hash.
 */
export function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[a-f0-9]+$/i.test(expectedHex)) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, SCRYPT_KEY_LENGTH);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Constant-time comparison of two UTF-8 secrets via SHA-256 digests so lengths never leak.
 */
export function timingSafeSecretEqual(candidate: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

/**
 * Self-contained server-side admin authentication manager.
 * - `process.env.ADMIN_PASSCODE` always overrides any runtime-claimed hash.
 * - Signing key reads `process.env.ADMIN_SESSION_SECRET` or falls back to an in-memory 32-byte random key.
 * - Supports one-time first-run claim when no env passcode is configured, Bearer token verification,
 *   server-side logout revocation, passcode rotation, and per-IP brute-force rate limiting.
 */
export class AdminAuthManager {
  private readonly getEnvPasscode: () => string;
  private readonly signingSecret: Buffer;
  private readonly sessionTtlMs: number;
  private claimedHash: string | null = null;
  private readonly revokedJtis = new Map<string, number>(); // jti -> expMs
  private readonly failedAttempts = new Map<string, number[]>(); // clientKey -> timestamps

  constructor(options?: {
    getEnvPasscode?: () => string;
    signingSecret?: string | Buffer;
    sessionTtlMs?: number;
  }) {
    this.getEnvPasscode =
      options?.getEnvPasscode ?? (() => (process.env.ADMIN_PASSCODE || '').trim());
    const rawSecret = options?.signingSecret ?? (process.env.ADMIN_SESSION_SECRET || '').trim();
    this.signingSecret =
      rawSecret && rawSecret.length > 0
        ? Buffer.isBuffer(rawSecret)
          ? rawSecret
          : crypto.createHash('sha256').update(rawSecret, 'utf8').digest()
        : crypto.randomBytes(32);
    this.sessionTtlMs = options?.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
  }

  getCredentialMode(): AdminCredentialMode {
    if (this.getEnvPasscode().length > 0) return 'env';
    if (this.claimedHash) return 'claimed';
    return 'setup-required';
  }

  /**
   * Atomically claims the first-run admin password when neither env passcode nor claimed hash exists.
   */
  claimInitialPasscode(
    passcode: unknown,
    confirmPasscode: unknown,
    nowMs: number = Date.now()
  ):
    | { ok: true; token: string; expiresAt: number; mode: AdminCredentialMode }
    | { ok: false; status: number; code: string; error: string } {
    const mode = this.getCredentialMode();
    if (mode !== 'setup-required') {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_CONFIGURED',
        error: '管理員密碼已設定完成，請直接使用登入驗證。',
      };
    }
    const validated = validateNewPasscode(passcode, confirmPasscode);
    if (!validated.ok) {
      return { ok: false, status: 400, code: validated.code, error: validated.error };
    }
    this.claimedHash = hashPasscode(validated.value);
    const issued = this.issueToken(nowMs);
    return {
      ok: true,
      token: issued.token,
      expiresAt: issued.expiresAt,
      mode: this.getCredentialMode(),
    };
  }

  checkRateLimit(clientKey: string, nowMs: number = Date.now()): RateLimitDecision {
    const key = clientKey || 'unknown';
    const recent = (this.failedAttempts.get(key) ?? []).filter(
      (ts) => nowMs - ts < LOGIN_WINDOW_MS
    );
    if (recent.length > 0) {
      this.failedAttempts.set(key, recent);
    } else {
      this.failedAttempts.delete(key);
    }
    if (recent.length >= MAX_LOGIN_FAILURES_PER_WINDOW) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + LOGIN_WINDOW_MS - nowMs) / 1000)
      );
      return { allowed: false, remainingAttempts: 0, retryAfterSeconds };
    }
    return {
      allowed: true,
      remainingAttempts: MAX_LOGIN_FAILURES_PER_WINDOW - recent.length,
      retryAfterSeconds: 0,
    };
  }

  private recordFailure(clientKey: string, nowMs: number): RateLimitDecision {
    const key = clientKey || 'unknown';
    const recent = (this.failedAttempts.get(key) ?? []).filter(
      (ts) => nowMs - ts < LOGIN_WINDOW_MS
    );
    recent.push(nowMs);
    this.failedAttempts.set(key, recent);
    return this.checkRateLimit(key, nowMs);
  }

  private clearFailures(clientKey: string): void {
    this.failedAttempts.delete(clientKey || 'unknown');
  }

  verifyCredentials(candidate: unknown): boolean {
    if (typeof candidate !== 'string') return false;
    const trimmed = candidate.trim();
    if (!trimmed) return false;
    const envPass = this.getEnvPasscode();
    if (envPass.length > 0) {
      return timingSafeSecretEqual(trimmed, envPass);
    }
    if (this.claimedHash) {
      return verifyPasscodeHash(trimmed, this.claimedHash);
    }
    return false;
  }

  login(
    passcode: unknown,
    clientKey: string,
    nowMs: number = Date.now()
  ):
    | { ok: true; token: string; expiresAt: number; mode: AdminCredentialMode }
    | {
        ok: false;
        status: number;
        code: string;
        error: string;
        remainingAttempts?: number;
        retryAfterSeconds?: number;
      } {
    const mode = this.getCredentialMode();
    if (mode === 'setup-required') {
      return {
        ok: false,
        status: 409,
        code: 'SETUP_REQUIRED',
        error: '尚未設定管理員密碼，請先完成首次啟用設定。',
      };
    }

    const rate = this.checkRateLimit(clientKey, nowMs);
    if (!rate.allowed) {
      return {
        ok: false,
        status: 429,
        code: 'RATE_LIMITED',
        error: `驗證失敗次數過多，請於 ${Math.ceil(rate.retryAfterSeconds / 60)} 分鐘後再試。`,
        remainingAttempts: 0,
        retryAfterSeconds: rate.retryAfterSeconds,
      };
    }

    if (!this.verifyCredentials(passcode)) {
      const afterFail = this.recordFailure(clientKey, nowMs);
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CREDENTIALS',
        error:
          afterFail.remainingAttempts > 0
            ? `管理員密碼錯誤（尚餘 ${afterFail.remainingAttempts} 次嘗試機會）。`
            : `管理員密碼錯誤，已暫時鎖定，請於 ${Math.ceil(afterFail.retryAfterSeconds / 60)} 分鐘後再試。`,
        remainingAttempts: afterFail.remainingAttempts,
        retryAfterSeconds: afterFail.retryAfterSeconds,
      };
    }

    this.clearFailures(clientKey);
    const issued = this.issueToken(nowMs);
    return {
      ok: true,
      token: issued.token,
      expiresAt: issued.expiresAt,
      mode,
    };
  }

  changeClaimedPasscode(
    currentPasscode: unknown,
    newPasscode: unknown,
    confirmPasscode: unknown,
    nowMs: number = Date.now()
  ):
    | { ok: true; token: string; expiresAt: number }
    | { ok: false; status: number; code: string; error: string } {
    const mode = this.getCredentialMode();
    if (mode === 'env') {
      return {
        ok: false,
        status: 403,
        code: 'ENV_MANAGED',
        error: '目前管理員密碼由環境變數 ADMIN_PASSCODE 控制，請於系統設定（Secrets）更新。',
      };
    }
    if (mode !== 'claimed') {
      return {
        ok: false,
        status: 409,
        code: 'SETUP_REQUIRED',
        error: '尚未設定管理員密碼。',
      };
    }
    if (!this.verifyCredentials(currentPasscode)) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CURRENT_PASSCODE',
        error: '目前密碼不正確，請重新輸入。',
      };
    }
    const validated = validateNewPasscode(newPasscode, confirmPasscode);
    if (!validated.ok) {
      return { ok: false, status: 400, code: validated.code, error: validated.error };
    }
    this.claimedHash = hashPasscode(validated.value);
    const issued = this.issueToken(nowMs);
    return { ok: true, token: issued.token, expiresAt: issued.expiresAt };
  }

  issueToken(nowMs: number = Date.now()): { token: string; expiresAt: number; payload: AdminTokenPayload } {
    this.pruneRevoked(nowMs);
    const payload: AdminTokenPayload = {
      sub: 'admin',
      jti: crypto.randomBytes(16).toString('hex'),
      iat: nowMs,
      exp: nowMs + this.sessionTtlMs,
    };
    const encodedPayload = base64UrlEncode(JSON.stringify(payload));
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encodedPayload)
      .digest('base64url');
    return {
      token: `${encodedPayload}.${sig}`,
      expiresAt: payload.exp,
      payload,
    };
  }

  verifyToken(token: unknown, nowMs: number = Date.now()): AdminTokenPayload | null {
    if (typeof token !== 'string') return null;
    const trimmed = token.trim();
    const dotIdx = trimmed.indexOf('.');
    if (dotIdx <= 0 || dotIdx === trimmed.length - 1) return null;
    const encodedPayload = trimmed.slice(0, dotIdx);
    const receivedSig = trimmed.slice(dotIdx + 1);
    if (receivedSig.includes('.')) return null;

    const expectedSig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encodedPayload)
      .digest('base64url');

    const a = Buffer.from(receivedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as Partial<AdminTokenPayload>;
      if (
        parsed.sub !== 'admin' ||
        typeof parsed.jti !== 'string' ||
        typeof parsed.exp !== 'number' ||
        typeof parsed.iat !== 'number'
      ) {
        return null;
      }
      if (nowMs >= parsed.exp) return null;
      if (this.revokedJtis.has(parsed.jti)) return null;
      return parsed as AdminTokenPayload;
    } catch {
      return null;
    }
  }

  revokeToken(token: unknown, nowMs: number = Date.now()): boolean {
    const payload = this.verifyToken(token, nowMs);
    if (!payload) return false;
    this.revokedJtis.set(payload.jti, payload.exp);
    this.pruneRevoked(nowMs);
    return true;
  }

  private pruneRevoked(nowMs: number): void {
    for (const [jti, exp] of this.revokedJtis.entries()) {
      if (nowMs >= exp) this.revokedJtis.delete(jti);
    }
  }
}

export function extractBearerToken(authorizationHeader: unknown): string | null {
  if (typeof authorizationHeader !== 'string') return null;
  const match = /^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/i.exec(
    authorizationHeader.trim()
  );
  return match ? match[1] : null;
}
