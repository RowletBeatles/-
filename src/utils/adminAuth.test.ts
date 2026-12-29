import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AdminAuthManager,
  extractBearerToken,
  hashPasscode,
  verifyPasscodeHash,
  validateNewPasscode,
  MAX_LOGIN_FAILURES_PER_WINDOW,
} from './adminAuth';

test('scrypt passcode hashing and verification work with random salts', () => {
  const hash1 = hashPasscode('KCIS-Admin-2026');
  const hash2 = hashPasscode('KCIS-Admin-2026');
  assert.notEqual(hash1, hash2);
  assert.equal(verifyPasscodeHash('KCIS-Admin-2026', hash1), true);
  assert.equal(verifyPasscodeHash('KCIS-Admin-2026', hash2), true);
  assert.equal(verifyPasscodeHash('wrong-passcode', hash1), false);
  assert.equal(verifyPasscodeHash('KCIS-Admin-2026', 'invalid-format'), false);
});

test('validateNewPasscode enforces minimum length and confirmation match', () => {
  assert.equal(validateNewPasscode('12345', '12345').ok, false);
  assert.equal(validateNewPasscode('secret123', 'secret456').ok, false);
  const ok = validateNewPasscode('  kcis2026  ', 'kcis2026');
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value, 'kcis2026');
  }
});

test('first-run setup claims once, locks itself, and issues valid revocable Bearer token', () => {
  const mgr = new AdminAuthManager({ getEnvPasscode: () => '' });
  assert.equal(mgr.getCredentialMode(), 'setup-required');

  const claim = mgr.claimInitialPasscode('campus2026', 'campus2026', 1_000_000);
  assert.equal(claim.ok, true);
  if (!claim.ok) return;
  assert.equal(mgr.getCredentialMode(), 'claimed');
  assert.ok(mgr.verifyToken(claim.token, 1_000_500));

  // Second claim must be rejected
  const secondClaim = mgr.claimInitialPasscode('attacker99', 'attacker99', 1_001_000);
  assert.equal(secondClaim.ok, false);
  if (!secondClaim.ok) {
    assert.equal(secondClaim.status, 409);
  }

  // Tampered token fails verification
  assert.equal(mgr.verifyToken(`${claim.token}x`, 1_000_500), null);

  // Revocation immediately invalidates token
  assert.equal(mgr.revokeToken(claim.token, 1_001_000), true);
  assert.equal(mgr.verifyToken(claim.token, 1_001_001), null);
});

test('configured ADMIN_PASSCODE env always overrides claimed hash and locks setup', () => {
  let envPass = '';
  const mgr = new AdminAuthManager({ getEnvPasscode: () => envPass });
  const claim = mgr.claimInitialPasscode('localClaim99', 'localClaim99', 10_000);
  assert.equal(claim.ok, true);

  // Configure env secret dynamically
  envPass = 'SchoolSecret#88';
  assert.equal(mgr.getCredentialMode(), 'env');
  assert.equal(mgr.verifyCredentials('localClaim99'), false);
  assert.equal(mgr.verifyCredentials('SchoolSecret#88'), true);

  // Password rotation is blocked when env-managed
  const rot = mgr.changeClaimedPasscode('SchoolSecret#88', 'newpass123', 'newpass123');
  assert.equal(rot.ok, false);
  if (!rot.ok) {
    assert.equal(rot.status, 403);
  }
});

test('login rate limiter locks after 5 consecutive failures and clears on valid login', () => {
  const mgr = new AdminAuthManager({ getEnvPasscode: () => 'kcis-secret' });
  const now = 5_000_000;
  for (let i = 0; i < MAX_LOGIN_FAILURES_PER_WINDOW; i++) {
    const res = mgr.login('wrong-pass', '10.0.0.5', now + i * 100);
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.status, 401);
  }

  // 6th attempt is rate-limited even with correct password
  const blocked = mgr.login('kcis-secret', '10.0.0.5', now + 1000);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.status, 429);
    assert.ok((blocked.retryAfterSeconds ?? 0) > 0);
  }

  // Different IP can still log in cleanly
  const otherIp = mgr.login('kcis-secret', '10.0.0.9', now + 1000);
  assert.equal(otherIp.ok, true);
});

test('extractBearerToken parses valid Authorization header safely', () => {
  assert.equal(extractBearerToken('Bearer abc_123.def-456'), 'abc_123.def-456');
  assert.equal(extractBearerToken('Basic dXNlcjpwYXNz'), null);
  assert.equal(extractBearerToken('Bearer invalid-no-dot'), null);
  assert.equal(extractBearerToken(undefined), null);
});
