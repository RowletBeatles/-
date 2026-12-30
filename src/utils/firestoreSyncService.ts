import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  DelistPolicyConfig,
  LostItem,
  PickupSlot,
  ReservationEntry,
  SearchLogEntry,
} from '../types';
import {
  DEFAULT_DELIST_POLICY,
  deriveStudentCampusEmail,
  normalizeItemIdKey,
  normalizeStudentId,
  resolveItemDisplayName,
} from './lostFoundLogic';

export interface PublicReservationLockDoc {
  itemId: string;
  pickupDate: string;
  pickupSlot: PickupSlot;
  pickupTimeLabel: string;
  active: boolean;
  updatedAt: string;
}

export interface PublicCloudStateSnapshot {
  delistPolicy: DelistPolicyConfig | null;
  deletedItemIds: string[] | null;
  catalogItems: LostItem[];
  reservationLocks: PublicReservationLockDoc[];
}

export function toSafeFirestoreDocId(raw: string, prefix = 'doc'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^#/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 100);
  return cleaned ? `${prefix}_${cleaned}` : `${prefix}_${Date.now()}`;
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

function formatTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Loads non-PII public cloud state from Firestore (delistPolicy, deletedItemIds,
 * admin-managed catalog items/overrides, and active non-PII reservation locks).
 */
export async function fetchPublicCloudState(): Promise<PublicCloudStateSnapshot> {
  let delistPolicy: DelistPolicyConfig | null = null;
  let deletedItemIds: string[] | null = null;
  const catalogItems: LostItem[] = [];
  const reservationLocks: PublicReservationLockDoc[] = [];

  try {
    const policySnap = await getDoc(doc(db, 'appSettings', 'delistPolicy'));
    if (policySnap.exists()) {
      const d = policySnap.data();
      delistPolicy = {
        scheduledEnabled: Boolean(d.scheduledEnabled),
        scheduledDays:
          typeof d.scheduledDays === 'number' && d.scheduledDays >= 1
            ? Math.min(365, Math.floor(d.scheduledDays))
            : DEFAULT_DELIST_POLICY.scheduledDays,
        reservationDelistEnabled: d.reservationDelistEnabled !== false,
        reservationDelistTiming:
          d.reservationDelistTiming === 'after-pickup' ? 'after-pickup' : 'immediate',
      };
    }
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, 'appSettings/delistPolicy');
    } catch {
      // Fall back to local cache gracefully
    }
  }

  try {
    const deletedSnap = await getDoc(doc(db, 'appSettings', 'deletedItems'));
    if (deletedSnap.exists()) {
      const ids = deletedSnap.data().ids;
      if (Array.isArray(ids)) {
        deletedItemIds = ids
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => normalizeItemIdKey(x));
      }
    }
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, 'appSettings/deletedItems');
    } catch {
      // Non-blocking fallback
    }
  }

  try {
    const itemsQuery = query(
      collection(db, 'catalogItems'),
      where('source', 'in', ['admin', 'override']),
      limit(200)
    );
    const itemsSnap = await getDocs(itemsQuery);
    itemsSnap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.itemId !== 'string' || !d.itemId.trim()) return;
      const mainCategory = typeof d.mainCategory === 'string' ? d.mainCategory : '未分類';
      const subCategory = typeof d.subCategory === 'string' ? d.subCategory : '未細分';
      const rawName = typeof d.name === 'string' ? d.name : '';
      catalogItems.push({
        id: d.itemId,
        name: resolveItemDisplayName({
          id: d.itemId,
          name: rawName,
          mainCategory,
          subCategory,
        }),
        mainCategoryCode: typeof d.mainCategoryCode === 'number' ? d.mainCategoryCode : 0,
        subCategoryCode: typeof d.subCategoryCode === 'number' ? d.subCategoryCode : 0,
        itemSeq: typeof d.itemSeq === 'number' ? d.itemSeq : 1,
        mainCategory,
        subCategory,
        imageUrl: typeof d.imageUrl === 'string' && d.imageUrl.trim() ? d.imageUrl : undefined,
        notes: typeof d.notes === 'string' && d.notes.trim() ? d.notes : undefined,
        listedAt: typeof d.listedAt === 'string' ? d.listedAt : timestampToIso(d.updatedAt),
        updatedAt: timestampToIso(d.updatedAt),
        delist:
          d.manualDelisted || d.scheduledDelistAt || d.delistedAt || d.delistReason
            ? {
                manualDelisted: Boolean(d.manualDelisted),
                scheduledDelistAt:
                  typeof d.scheduledDelistAt === 'string' && d.scheduledDelistAt.trim()
                    ? d.scheduledDelistAt
                    : undefined,
                delistedAt:
                  typeof d.delistedAt === 'string' && d.delistedAt.trim()
                    ? d.delistedAt
                    : undefined,
                delistReason:
                  typeof d.delistReason === 'string' && d.delistReason.trim()
                    ? d.delistReason
                    : undefined,
              }
            : undefined,
      });
    });
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, 'catalogItems');
    } catch {
      // Non-blocking fallback
    }
  }

  try {
    const locksQuery = query(
      collection(db, 'publicReservationLocks'),
      where('active', '==', true),
      limit(200)
    );
    const locksSnap = await getDocs(locksQuery);
    locksSnap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.itemId !== 'string' || typeof d.pickupDate !== 'string') return;
      reservationLocks.push({
        itemId: d.itemId,
        pickupDate: d.pickupDate,
        pickupSlot: d.pickupSlot === '下午大下課' ? '下午大下課' : '上午大下課',
        pickupTimeLabel:
          typeof d.pickupTimeLabel === 'string'
            ? d.pickupTimeLabel
            : `${d.pickupDate} ${d.pickupSlot || '上午大下課'}`,
        active: true,
        updatedAt: timestampToIso(d.updatedAt),
      });
    });
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, 'publicReservationLocks');
    } catch {
      // Non-blocking fallback
    }
  }

  return { delistPolicy, deletedItemIds, catalogItems, reservationLocks };
}

/**
 * Admin-only write: persists global delist policy to Firestore.
 */
export async function saveCloudDelistPolicy(policy: DelistPolicyConfig): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = 'appSettings/delistPolicy';
  try {
    await setDoc(doc(db, 'appSettings', 'delistPolicy'), {
      scheduledEnabled: Boolean(policy.scheduledEnabled),
      scheduledDays: Math.max(1, Math.min(365, Math.floor(policy.scheduledDays || 30))),
      reservationDelistEnabled: Boolean(policy.reservationDelistEnabled),
      reservationDelistTiming:
        policy.reservationDelistTiming === 'after-pickup' ? 'after-pickup' : 'immediate',
      updatedAt: serverTimestamp(),
      updatedByUid: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Admin-only write: persists permanently deleted item IDs to Firestore.
 */
export async function saveCloudDeletedItemIds(ids: string[]): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = 'appSettings/deletedItems';
  const normalized = Array.from(
    new Set(ids.map((id) => normalizeItemIdKey(id)).filter(Boolean))
  ).slice(0, 500);
  try {
    await setDoc(doc(db, 'appSettings', 'deletedItems'), {
      ids: normalized,
      updatedAt: serverTimestamp(),
      updatedByUid: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Admin-only write: upserts an admin-created/edited lost item or delist override to Firestore.
 */
export async function upsertCloudCatalogItem(
  item: LostItem,
  source: 'admin' | 'override' = 'admin'
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docId = toSafeFirestoreDocId(item.id, 'item');
  const path = `catalogItems/${docId}`;
  const payload: Record<string, unknown> = {
    itemId: normalizeItemIdKey(item.id).slice(0, 40),
    name: (item.name || item.id).trim().slice(0, 80),
    mainCategoryCode: Math.max(0, Math.min(6, Math.floor(item.mainCategoryCode || 0))),
    subCategoryCode: Math.max(0, Math.min(40, Math.floor(item.subCategoryCode || 0))),
    itemSeq: Math.max(0, Math.min(99999, Math.floor(item.itemSeq || 1))),
    mainCategory: (item.mainCategory || '未分類').trim().slice(0, 40),
    subCategory: (item.subCategory || '未細分').trim().slice(0, 60),
    manualDelisted: Boolean(item.delist?.manualDelisted),
    source,
    listedAt: (item.listedAt || new Date().toISOString()).slice(0, 40),
    updatedAt: serverTimestamp(),
    updatedByUid: uid,
  };
  if (item.imageUrl && item.imageUrl.trim().length <= 250000) {
    payload.imageUrl = item.imageUrl.trim();
  }
  if (item.notes && item.notes.trim()) {
    payload.notes = item.notes.trim().slice(0, 500);
  }
  if (item.delist?.scheduledDelistAt && item.delist.scheduledDelistAt.trim()) {
    payload.scheduledDelistAt = item.delist.scheduledDelistAt.trim().slice(0, 30);
  }
  if (item.delist?.delistedAt && item.delist.delistedAt.trim()) {
    payload.delistedAt = item.delist.delistedAt.trim().slice(0, 40);
  }
  if (item.delist?.delistReason && item.delist.delistReason.trim()) {
    payload.delistReason = item.delist.delistReason.trim().slice(0, 120);
  }

  try {
    await setDoc(doc(db, 'catalogItems', docId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudCatalogItem(itemId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docId = toSafeFirestoreDocId(itemId, 'item');
  try {
    await deleteDoc(doc(db, 'catalogItems', docId));
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, `catalogItems/${docId}`);
    } catch {
      // Non-blocking if doc didn't exist in Firestore
    }
  }
}

/**
 * Student/Public dropbox write after campus email OTP verification:
 * 1. Writes PII-isolated reservation document to /reservations/{id} (admin-readable only).
 * 2. Writes non-PII active lock to /publicReservationLocks/{lockId} for instant cross-device sync.
 */
export async function submitCloudReservation(entry: ReservationEntry): Promise<void> {
  const normalizedSid = normalizeStudentId(entry.studentId);
  const studentEmail =
    entry.studentEmail || deriveStudentCampusEmail(normalizedSid);
  if (!studentEmail) return;

  const resDocId = toSafeFirestoreDocId(entry.id, 'res');
  const payload: Record<string, unknown> = {
    itemId: normalizeItemIdKey(entry.itemId).slice(0, 40),
    itemName: (entry.itemName || entry.itemId).trim().slice(0, 80),
    mainCategory: (entry.mainCategory || '').trim().slice(0, 40),
    subCategory: (entry.subCategory || '').trim().slice(0, 60),
    studentName: entry.studentName.trim().slice(0, 40),
    studentId: normalizedSid,
    studentEmail,
    emailVerified: true,
    pickupDate: entry.pickupDate.slice(0, 10),
    pickupSlot: entry.pickupSlot,
    pickupTimeLabel: entry.pickupTimeLabel.slice(0, 60),
    teacherEmail: entry.teacherEmail.trim().slice(0, 120),
    syncStatus: entry.syncStatus,
    calendarSynced: Boolean(entry.calendarSynced),
    reminderScheduled: Boolean(entry.reminderScheduled),
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (entry.syncMessage && entry.syncMessage.trim()) {
    payload.syncMessage = entry.syncMessage.trim().slice(0, 400);
  }
  if (entry.calendarEventId && entry.calendarEventId.trim()) {
    payload.calendarEventId = entry.calendarEventId.trim().slice(0, 160);
  }
  if (entry.reminderStatusText && entry.reminderStatusText.trim()) {
    payload.reminderStatusText = entry.reminderStatusText.trim().slice(0, 160);
  }

  try {
    await setDoc(doc(db, 'reservations', resDocId), payload);
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, `reservations/${resDocId}`);
    } catch {
      // Non-blocking fallback
    }
  }

  const lockDocId = toSafeFirestoreDocId(entry.itemId, 'lock');
  try {
    await setDoc(doc(db, 'publicReservationLocks', lockDocId), {
      itemId: normalizeItemIdKey(entry.itemId).slice(0, 40),
      pickupDate: entry.pickupDate.slice(0, 10),
      pickupSlot: entry.pickupSlot,
      pickupTimeLabel: entry.pickupTimeLabel.slice(0, 60),
      active: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    try {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `publicReservationLocks/${lockDocId}`
      );
    } catch {
      // Non-blocking fallback
    }
  }
}

/**
 * Admin-only: live subscription to shared cloud reservations (bounded to 200).
 */
export function subscribeCloudReservations(
  onData: (entries: ReservationEntry[]) => void
): Unsubscribe | null {
  if (!auth.currentUser) return null;
  const q = query(
    collection(db, 'reservations'),
    where('status', 'in', ['active', 'withdrawn', 'completed']),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ReservationEntry[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          itemId: String(d.itemId || ''),
          itemName: String(d.itemName || d.itemId || ''),
          mainCategory: String(d.mainCategory || ''),
          subCategory: String(d.subCategory || ''),
          studentName: String(d.studentName || ''),
          studentId: String(d.studentId || ''),
          studentEmail: typeof d.studentEmail === 'string' ? d.studentEmail : undefined,
          emailVerified: Boolean(d.emailVerified),
          pickupDate: String(d.pickupDate || ''),
          pickupSlot: d.pickupSlot === '下午大下課' ? '下午大下課' : '上午大下課',
          pickupTimeLabel: String(d.pickupTimeLabel || ''),
          teacherEmail: String(d.teacherEmail || ''),
          createdAt: timestampToIso(d.createdAt),
          syncStatus:
            d.syncStatus === 'synced' || d.syncStatus === 'sheet-only'
              ? d.syncStatus
              : 'pending',
          syncMessage: typeof d.syncMessage === 'string' ? d.syncMessage : undefined,
          calendarSynced: Boolean(d.calendarSynced),
          calendarEventId:
            typeof d.calendarEventId === 'string' ? d.calendarEventId : undefined,
          reminderScheduled: Boolean(d.reminderScheduled),
          reminderStatusText:
            typeof d.reminderStatusText === 'string' ? d.reminderStatusText : undefined,
          status:
            d.status === 'withdrawn' || d.status === 'completed' ? d.status : 'active',
          withdrawnAt: typeof d.withdrawnAt === 'string' ? d.withdrawnAt : undefined,
          completedAt: typeof d.completedAt === 'string' ? d.completedAt : undefined,
        });
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'reservations');
      } catch {
        // Logged structured FirestoreErrorInfo
      }
    }
  );
}

/**
 * Admin-only: updates reservation status/sync fields in Firestore & clears public lock if needed.
 */
export async function updateCloudReservation(
  reservationId: string,
  itemId: string,
  patch: Partial<
    Pick<
      ReservationEntry,
      | 'syncStatus'
      | 'syncMessage'
      | 'calendarSynced'
      | 'calendarEventId'
      | 'reminderScheduled'
      | 'reminderStatusText'
      | 'status'
      | 'withdrawnAt'
      | 'completedAt'
    >
  >,
  releasePublicLock = false
): Promise<void> {
  if (!auth.currentUser) return;
  const docId = reservationId.startsWith('res_')
    ? reservationId
    : toSafeFirestoreDocId(reservationId, 'res');
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.syncStatus) updatePayload.syncStatus = patch.syncStatus;
  if (typeof patch.syncMessage === 'string') {
    updatePayload.syncMessage = patch.syncMessage.slice(0, 400);
  }
  if (typeof patch.calendarSynced === 'boolean') {
    updatePayload.calendarSynced = patch.calendarSynced;
  }
  if (typeof patch.calendarEventId === 'string' && patch.calendarEventId.trim()) {
    updatePayload.calendarEventId = patch.calendarEventId.slice(0, 160);
  }
  if (typeof patch.reminderScheduled === 'boolean') {
    updatePayload.reminderScheduled = patch.reminderScheduled;
  }
  if (typeof patch.reminderStatusText === 'string') {
    updatePayload.reminderStatusText = patch.reminderStatusText.slice(0, 160);
  }
  if (patch.status) updatePayload.status = patch.status;
  if (typeof patch.withdrawnAt === 'string') updatePayload.withdrawnAt = patch.withdrawnAt.slice(0, 40);
  if (typeof patch.completedAt === 'string') updatePayload.completedAt = patch.completedAt.slice(0, 40);

  try {
    await updateDoc(doc(db, 'reservations', docId), updatePayload);
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, `reservations/${docId}`);
    } catch {
      // Reservation may only exist in local cache prior to cloud sync
    }
  }

  if (releasePublicLock) {
    const lockDocId = toSafeFirestoreDocId(itemId, 'lock');
    try {
      await deleteDoc(doc(db, 'publicReservationLocks', lockDocId));
    } catch {
      // Lock may already be deleted
    }
  }
}

export async function deleteCloudReservation(
  reservationId: string,
  itemId?: string
): Promise<void> {
  if (!auth.currentUser) return;
  const docId = reservationId.startsWith('res_')
    ? reservationId
    : toSafeFirestoreDocId(reservationId, 'res');
  try {
    await deleteDoc(doc(db, 'reservations', docId));
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, `reservations/${docId}`);
    } catch {
      // Non-blocking
    }
  }
  if (itemId) {
    try {
      await deleteDoc(doc(db, 'publicReservationLocks', toSafeFirestoreDocId(itemId, 'lock')));
    } catch {
      // Optional cleanup
    }
  }
}

/**
 * Records an anonymized non-PII usage trace (page view, filter, AI search, reservation count)
 * to Firestore so admin statistical reports reflect cross-device activity.
 */
export async function recordCloudAnalyticsEvent(entry: {
  source: 'view' | 'filter' | 'ai' | 'reservation';
  mainCategory: string;
  subCategory: string;
  keyword: string;
  resultCount: number;
}): Promise<void> {
  const eventId = `evt_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
  try {
    await setDoc(doc(db, 'analyticsEvents', eventId), {
      source: entry.source,
      mainCategory: (entry.mainCategory || 'all').trim().slice(0, 40),
      subCategory: (entry.subCategory || 'all').trim().slice(0, 60),
      keyword: (entry.keyword || '').trim().slice(0, 80),
      resultCount: Math.max(0, Math.min(10000, Math.floor(entry.resultCount || 0))),
      dayKey: formatTodayKey(),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking background analytics write
  }
}

/**
 * Admin-only: loads recent anonymized usage events (bounded to 300) for Statistical Reports.
 */
export async function fetchCloudAnalyticsEvents(): Promise<SearchLogEntry[]> {
  if (!auth.currentUser) return [];
  const path = 'analyticsEvents';
  try {
    const q = query(
      collection(db, path),
      where('source', 'in', ['view', 'filter', 'ai', 'reservation']),
      limit(300)
    );
    const snap = await getDocs(q);
    const rows: SearchLogEntry[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      rows.push({
        id: docSnap.id,
        timestamp: timestampToIso(d.createdAt),
        source:
          d.source === 'ai' || d.source === 'view' || d.source === 'reservation'
            ? d.source
            : 'filter',
        mainCategory: String(d.mainCategory || 'all'),
        subCategory: String(d.subCategory || 'all'),
        keyword: String(d.keyword || ''),
        resultCount: typeof d.resultCount === 'number' ? d.resultCount : 0,
      });
    });
    rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return rows;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch {
      // Non-blocking fallback
    }
    return [];
  }
}
