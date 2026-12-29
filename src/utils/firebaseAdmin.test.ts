import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildAllowlistDocId,
  buildAuditLogDocId,
  isRootOwnerEmail,
  isValidAdminEmail,
  isValidFirestoreDocId,
  normalizeAdminEmail,
  ROOT_OWNER_EMAIL,
  sanitizeAdminDisplayName,
  sanitizeAllowlistNote,
  validateNewAllowlistInput,
} from './firebaseAdminLogic.ts';
import {
  verifyFirebaseAdminToken,
  verifyFirebaseIdTokenSignature,
} from './firebaseTokenVerifier.ts';

function signTestJwt(
  payload: Record<string, unknown>,
  privateKeyPem: string,
  header: Record<string, unknown> = { alg: 'RS256', typ: 'JWT', kid: 'test-kid-1' }
): string {
  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(privateKeyPem).toString('base64url');
  return `${h}.${p}.${sig}`;
}

test('firebaseAdminLogic normalizes emails and validates Firestore doc IDs', () => {
  assert.equal(normalizeAdminEmail('  LS15086@STU.KCISLK.NTPC.EDU.TW '), ROOT_OWNER_EMAIL);
  assert.equal(isRootOwnerEmail('LS15086@STU.KCISLK.NTPC.EDU.TW'), true);
  assert.equal(isRootOwnerEmail('student@kcis.ntpc.edu.tw'), false);
  assert.equal(isValidAdminEmail('teacher@kcis.ntpc.edu.tw'), true);
  assert.equal(isValidAdminEmail('not-an-email'), false);
  assert.equal(isValidFirestoreDocId('allow_teacher_1234abcd'), true);
  assert.equal(isValidFirestoreDocId('../etc/passwd'), false);
  assert.equal(isValidFirestoreDocId('a'.repeat(129)), false);
});

test('buildAllowlistDocId produces deterministic rule-compliant IDs', () => {
  const id1 = buildAllowlistDocId('Teacher.Lin+1@kcis.ntpc.edu.tw');
  const id2 = buildAllowlistDocId('teacher.lin+1@kcis.ntpc.edu.tw');
  assert.equal(id1, id2);
  assert.equal(isValidFirestoreDocId(id1), true);
  assert.ok(id1.startsWith('allow_'));
  assert.equal(isValidFirestoreDocId(buildAuditLogDocId(1700000000000, 'abcd1234')), true);
});

test('validateNewAllowlistInput blocks invalid, root owner, and duplicate emails', () => {
  const badEmail = validateNewAllowlistInput('invalid', '', []);
  assert.equal(badEmail.ok, false);
  assert.equal(badEmail.code, 'INVALID_EMAIL');

  const ownerDup = validateNewAllowlistInput('LS15086@stu.kcislk.ntpc.edu.tw', 'Owner', []);
  assert.equal(ownerDup.ok, false);
  assert.equal(ownerDup.code, 'ALREADY_OWNER');

  const dup = validateNewAllowlistInput('teacher@kcis.ntpc.edu.tw', 'Staff', [
    'TEACHER@kcis.ntpc.edu.tw',
  ]);
  assert.equal(dup.ok, false);
  assert.equal(dup.code, 'DUPLICATE_EMAIL');

  const valid = validateNewAllowlistInput('  new.staff@kcis.ntpc.edu.tw ', '  學務處生輔組  ', []);
  assert.equal(valid.ok, true);
  assert.equal(valid.email, 'new.staff@kcis.ntpc.edu.tw');
  assert.equal(valid.note, '學務處生輔組');
  assert.equal(isValidFirestoreDocId(valid.docId), true);
});

test('sanitize helpers enforce Firestore rules length caps', () => {
  assert.equal(sanitizeAdminDisplayName('', 'lin.teacher@kcis.ntpc.edu.tw'), 'lin.teacher');
  assert.equal(sanitizeAdminDisplayName('x'.repeat(200), 'a@b.co').length, 80);
  assert.equal(sanitizeAllowlistNote('y'.repeat(300)).length, 120);
});

test('verifyFirebaseIdTokenSignature and verifyFirebaseAdminToken verify RS256 tokens and enforce RBAC', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const projectId = 'gen-lang-client-test';
  const config = { projectId, firestoreDatabaseId: 'test-db' };
  const nowMs = 1_800_000_000_000;
  const nowSec = Math.floor(nowMs / 1000);
  const getCerts = async () => ({ 'test-kid-1': publicKey });

  // 1. Valid Root Owner token -> authorized immediately as owner
  const ownerToken = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_owner_01',
      iat: nowSec - 60,
      exp: nowSec + 3600,
      email: ROOT_OWNER_EMAIL,
      email_verified: true,
      name: 'KCIS Owner',
    },
    privateKey
  );
  const ownerRes = await verifyFirebaseAdminToken(ownerToken, config, {
    nowMs,
    getCerts,
    lookupRole: async () => null,
  });
  assert.equal(ownerRes.ok, true);
  if (ownerRes.ok) {
    assert.equal(ownerRes.role, 'owner');
    assert.equal(ownerRes.email, ROOT_OWNER_EMAIL);
  }

  // 2. Spoofed unverified root email -> MUST be rejected (Dirty Dozen #4)
  const unverifiedToken = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_spoof_01',
      iat: nowSec - 60,
      exp: nowSec + 3600,
      email: ROOT_OWNER_EMAIL,
      email_verified: false,
    },
    privateKey
  );
  const unverifiedRes = await verifyFirebaseAdminToken(unverifiedToken, config, {
    nowMs,
    getCerts,
  });
  assert.equal(unverifiedRes.ok, false);
  if (!unverifiedRes.ok) {
    assert.equal(unverifiedRes.code, 'EMAIL_NOT_VERIFIED');
  }

  // 3. Valid non-admin student token -> rejected with 403 NOT_AN_ADMIN
  const studentToken = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_student_99',
      iat: nowSec - 60,
      exp: nowSec + 3600,
      email: 'student@kcis.ntpc.edu.tw',
      email_verified: true,
    },
    privateKey
  );
  const studentRes = await verifyFirebaseAdminToken(studentToken, config, {
    nowMs,
    getCerts,
    lookupRole: async () => null,
  });
  assert.equal(studentRes.ok, false);
  if (!studentRes.ok) {
    assert.equal(studentRes.status, 403);
    assert.equal(studentRes.code, 'NOT_AN_ADMIN');
  }

  // 4. Valid allowlisted teacher present in Firestore /admins/{uid} -> authorized as admin
  const teacherRes = await verifyFirebaseAdminToken(studentToken, config, {
    nowMs,
    getCerts,
    lookupRole: async (uid) => (uid === 'uid_student_99' ? 'admin' : null),
  });
  assert.equal(teacherRes.ok, true);
  if (teacherRes.ok) {
    assert.equal(teacherRes.role, 'admin');
  }

  // 5. Tampered signature -> rejected with 401 INVALID_SIGNATURE
  const tamperedToken = `${ownerToken.slice(0, -4)}AAAA`;
  const tamperedRes = await verifyFirebaseIdTokenSignature(tamperedToken, projectId, {
    nowMs,
    getCerts,
  });
  assert.equal(tamperedRes.ok, false);
  if (!tamperedRes.ok) {
    assert.equal(tamperedRes.status, 401);
  }

  // 6. Expired token -> rejected with 401 TOKEN_EXPIRED
  const expiredToken = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_owner_01',
      iat: nowSec - 7200,
      exp: nowSec - 10,
      email: ROOT_OWNER_EMAIL,
      email_verified: true,
    },
    privateKey
  );
  const expiredRes = await verifyFirebaseIdTokenSignature(expiredToken, projectId, {
    nowMs,
    getCerts,
  });
  assert.equal(expiredRes.ok, false);
  if (!expiredRes.ok) {
    assert.equal(expiredRes.code, 'TOKEN_EXPIRED');
  }
});
