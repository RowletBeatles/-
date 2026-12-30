import {
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  buildAuditLogDocId,
  isRootOwnerEmail,
  isValidAdminEmail,
  isValidFirestoreDocId,
  normalizeAdminEmail,
  sanitizeAdminDisplayName,
  sanitizeAuditDetail,
  validateNewAllowlistInput,
  type AdminAllowlistRecord,
  type AdminAuditAction,
  type AdminAuditRecord,
  type AdminProfileRecord,
  type AdminRole,
} from './firebaseAdminLogic';

function toIsoString(val: unknown): string | null {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

export async function signInWithGooglePopup(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await signInWithRedirect(auth, googleProvider);
}

export async function consumeGoogleRedirectResult(): Promise<User | null> {
  const result = await getRedirectResult(auth);
  return result?.user ?? null;
}

export async function signOutFirebaseAdmin(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // Ignore sign-out errors when already signed out
  }
}

export async function recordAdminAuditLog(
  actor: User,
  action: AdminAuditAction,
  targetEmail: string,
  detail: string
): Promise<void> {
  const actorEmail = normalizeAdminEmail(actor.email);
  if (!actor.uid || !isValidFirestoreDocId(actor.uid) || !isValidAdminEmail(actorEmail)) {
    return;
  }
  const logId = buildAuditLogDocId();
  const path = `adminAuditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'adminAuditLogs', logId), {
      action,
      actorUid: actor.uid,
      actorEmail,
      targetEmail: normalizeAdminEmail(targetEmail).slice(0, 254),
      detail: sanitizeAuditDetail(detail),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export type FirebaseAdminVerificationResult =
  | {
      authorized: true;
      profile: AdminProfileRecord;
      idToken: string;
    }
  | {
      authorized: false;
      email: string;
      displayName: string;
      reason: 'UNVERIFIED_EMAIL' | 'NOT_ALLOWLISTED';
    };

/**
 * Verifies whether the signed-in Google account is an authorized KCIS administrator:
 * 1. Checks active `/admins/{uid}` document.
 * 2. If root owner (`chuxunqiu@gmail.com`) without doc yet, bootstraps `/admins/{uid}` with `role: 'owner'`.
 * 3. Checks `/adminAllowlist` scoped strictly to the caller's verified email; if pre-authorized, activates `/admins/{uid}`.
 * 4. Otherwise returns `authorized: false` (non-admin students are blocked cleanly).
 */
export async function verifyFirebaseAdminAccess(
  user: User
): Promise<FirebaseAdminVerificationResult> {
  const email = normalizeAdminEmail(user.email);
  const displayName = sanitizeAdminDisplayName(user.displayName, email);

  if (!user.emailVerified || !isValidAdminEmail(email) || !isValidFirestoreDocId(user.uid)) {
    return {
      authorized: false,
      email,
      displayName,
      reason: 'UNVERIFIED_EMAIL',
    };
  }

  const adminPath = `admins/${user.uid}`;
  const adminRef = doc(db, 'admins', user.uid);
  let existingSnap;
  try {
    existingSnap = await getDoc(adminRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminPath);
  }

  if (existingSnap.exists()) {
    const data = existingSnap.data();
    const role: AdminRole = data.role === 'owner' ? 'owner' : 'admin';
    if (data.displayName !== displayName) {
      try {
        await updateDoc(adminRef, {
          displayName,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, adminPath);
      }
    }
    const idToken = await user.getIdToken(true);
    try {
      await recordAdminAuditLog(user, 'sign_in', email, `Verified Google admin sign-in (${role})`);
    } catch {
      // Audit logging should not block an already verified sign-in
    }
    return {
      authorized: true,
      idToken,
      profile: {
        uid: user.uid,
        email: typeof data.email === 'string' ? data.email : email,
        displayName,
        role,
        grantedByUid: typeof data.grantedByUid === 'string' ? data.grantedByUid : user.uid,
        allowlistId: typeof data.allowlistId === 'string' ? data.allowlistId : undefined,
        createdAtIso: toIsoString(data.createdAt),
        updatedAtIso: new Date().toISOString(),
      },
    };
  }

  // Path A: Root Owner automatic bootstrap on first sign-in
  if (isRootOwnerEmail(email)) {
    try {
      await setDoc(adminRef, {
        uid: user.uid,
        email,
        displayName,
        role: 'owner',
        grantedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, adminPath);
    }
    const idToken = await user.getIdToken(true);
    try {
      await recordAdminAuditLog(
        user,
        'bootstrap_owner',
        email,
        'Root owner verified and bootstrapped admin profile'
      );
    } catch {
      // Best-effort audit log
    }
    return {
      authorized: true,
      idToken,
      profile: {
        uid: user.uid,
        email,
        displayName,
        role: 'owner',
        grantedByUid: user.uid,
        createdAtIso: new Date().toISOString(),
        updatedAtIso: new Date().toISOString(),
      },
    };
  }

  // Path B: Scoped allowlist check (query matches Firestore rule: resource.data.email == callerEmail())
  let allowSnap;
  try {
    const q = query(
      collection(db, 'adminAllowlist'),
      where('email', '==', email),
      limit(1)
    );
    allowSnap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'adminAllowlist');
  }

  if (!allowSnap.empty) {
    const inviteDoc = allowSnap.docs[0];
    const inviteData = inviteDoc.data();
    const grantedByUid =
      typeof inviteData.addedByUid === 'string' && isValidFirestoreDocId(inviteData.addedByUid)
        ? inviteData.addedByUid
        : user.uid;

    try {
      await setDoc(adminRef, {
        uid: user.uid,
        email,
        displayName,
        role: 'admin',
        grantedByUid,
        allowlistId: inviteDoc.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, adminPath);
    }

    const idToken = await user.getIdToken(true);
    try {
      await recordAdminAuditLog(
        user,
        'activate_allowlist',
        email,
        `Activated pre-authorized admin account (invite ${inviteDoc.id})`
      );
    } catch {
      // Best-effort audit log
    }

    return {
      authorized: true,
      idToken,
      profile: {
        uid: user.uid,
        email,
        displayName,
        role: 'admin',
        grantedByUid,
        allowlistId: inviteDoc.id,
        createdAtIso: new Date().toISOString(),
        updatedAtIso: new Date().toISOString(),
      },
    };
  }

  return {
    authorized: false,
    email,
    displayName,
    reason: 'NOT_ALLOWLISTED',
  };
}

export interface AdminDirectorySnapshot {
  admins: AdminProfileRecord[];
  allowlist: AdminAllowlistRecord[];
  auditLogs: AdminAuditRecord[];
}

export async function fetchAdminDirectory(): Promise<AdminDirectorySnapshot> {
  if (!auth.currentUser) {
    return { admins: [], allowlist: [], auditLogs: [] };
  }

  let adminsSnap;
  try {
    adminsSnap = await getDocs(query(collection(db, 'admins'), limit(100)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }

  let allowlistSnap;
  try {
    allowlistSnap = await getDocs(query(collection(db, 'adminAllowlist'), limit(100)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'adminAllowlist');
  }

  let auditSnap;
  try {
    auditSnap = await getDocs(
      query(collection(db, 'adminAuditLogs'), orderBy('createdAt', 'desc'), limit(25))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'adminAuditLogs');
  }

  const admins: AdminProfileRecord[] = adminsSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        email: typeof data.email === 'string' ? data.email : '',
        displayName: typeof data.displayName === 'string' ? data.displayName : d.id,
        role: (data.role === 'owner' ? 'owner' : 'admin') as AdminRole,
        grantedByUid: typeof data.grantedByUid === 'string' ? data.grantedByUid : '',
        allowlistId: typeof data.allowlistId === 'string' ? data.allowlistId : undefined,
        createdAtIso: toIsoString(data.createdAt),
        updatedAtIso: toIsoString(data.updatedAt),
      };
    })
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === 'owner' ? -1 : 1;
      return a.email.localeCompare(b.email);
    });

  const allowlist: AdminAllowlistRecord[] = allowlistSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        email: typeof data.email === 'string' ? data.email : '',
        note: typeof data.note === 'string' ? data.note : '',
        addedByUid: typeof data.addedByUid === 'string' ? data.addedByUid : '',
        addedByEmail: typeof data.addedByEmail === 'string' ? data.addedByEmail : '',
        createdAtIso: toIsoString(data.createdAt),
      };
    })
    .sort((a, b) => a.email.localeCompare(b.email));

  const auditLogs: AdminAuditRecord[] = auditSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      action: data.action as AdminAuditAction,
      actorUid: typeof data.actorUid === 'string' ? data.actorUid : '',
      actorEmail: typeof data.actorEmail === 'string' ? data.actorEmail : '',
      targetEmail: typeof data.targetEmail === 'string' ? data.targetEmail : '',
      detail: typeof data.detail === 'string' ? data.detail : '',
      createdAtIso: toIsoString(data.createdAt),
    };
  });

  return { admins, allowlist, auditLogs };
}

export async function addAdminAllowlistEmail(
  rawEmail: string,
  rawNote: string,
  existingEmails: string[]
): Promise<
  | { ok: true; record: AdminAllowlistRecord }
  | { ok: false; errorZh: string; errorEn: string }
> {
  const actor = auth.currentUser;
  if (!actor || !actor.emailVerified || !actor.email) {
    return {
      ok: false,
      errorZh: '請先使用已授權的 Google 管理員帳號登入。',
      errorEn: 'Please sign in with an authorized Google administrator account first.',
    };
  }

  const validated = validateNewAllowlistInput(rawEmail, rawNote, existingEmails);
  if (!validated.ok) {
    return { ok: false, errorZh: validated.errorZh, errorEn: validated.errorEn };
  }

  const actorEmail = normalizeAdminEmail(actor.email);
  const path = `adminAllowlist/${validated.docId}`;
  try {
    await setDoc(doc(db, 'adminAllowlist', validated.docId), {
      email: validated.email,
      note: validated.note,
      addedByUid: actor.uid,
      addedByEmail: actorEmail,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  try {
    await recordAdminAuditLog(
      actor,
      'add_allowlist',
      validated.email,
      validated.note
        ? `Added ${validated.email} to admin allowlist (${validated.note})`
        : `Added ${validated.email} to admin allowlist`
    );
  } catch {
    // Non-blocking audit log
  }

  return {
    ok: true,
    record: {
      id: validated.docId,
      email: validated.email,
      note: validated.note,
      addedByUid: actor.uid,
      addedByEmail: actorEmail,
      createdAtIso: new Date().toISOString(),
    },
  };
}

export async function removeAdminAllowlistEmail(
  entryId: string,
  targetEmail: string
): Promise<void> {
  const actor = auth.currentUser;
  if (!actor || !isValidFirestoreDocId(entryId)) return;
  const path = `adminAllowlist/${entryId}`;
  try {
    await deleteDoc(doc(db, 'adminAllowlist', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  try {
    await recordAdminAuditLog(
      actor,
      'remove_allowlist',
      targetEmail,
      `Removed ${targetEmail} from admin allowlist`
    );
  } catch {
    // Non-blocking audit log
  }
}

export async function revokeAdminAccount(
  targetUid: string,
  targetEmail: string
): Promise<void> {
  const actor = auth.currentUser;
  if (!actor || !isValidFirestoreDocId(targetUid) || actor.uid === targetUid) return;
  const path = `admins/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  try {
    await recordAdminAuditLog(
      actor,
      'revoke_admin',
      targetEmail,
      `Revoked administrator access for ${targetEmail}`
    );
  } catch {
    // Non-blocking audit log
  }
}
