# KCIS Lost & Found — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Every path not explicitly matched under `/databases/{database}/documents` is strictly denied (`allow read, write: if false`).
2. **Verified Email Gate**: Every authenticated read or write requires `request.auth != null`, `request.auth.token.email is string`, and `request.auth.token.email_verified == true`.
3. **No Self-Promotion**: A non-admin student cannot create `/admins/{uid}` unless (a) they are the verified root owner (`ls15086@stu.kcislk.ntpc.edu.tw`) bootstrapping their own `role == 'owner'` document, OR (b) an existing admin has pre-added their exact verified lowercase email to `/adminAllowlist/{allowlistId}`, verified atomically via `exists()` + `get()`, in which case they can only create their own `/admins/$(request.auth.uid)` with `role == 'admin'`.
4. **Root Owner Immutability & Anti-Lockout**: No user (not even an admin) can delete an `/admins/{uid}` document where `existing().role == 'owner'`, nor delete their own active admin document.
5. **PII Isolation**: Non-admins can only `get` their own `/admins/{uid}` document and `get`/`list` only `/adminAllowlist` documents where `resource.data.email == request.auth.token.email.lower()`. Non-admins can never read other administrators' emails or audit logs.
6. **Immutable Audit Trail**: `/adminAuditLogs/{logId}` is strictly append-only by verified admins (`update` and `delete` are permanently `false`), and `actorUid`/`actorEmail` must match the authenticated caller.
7. **Temporal & Schema Integrity**: All `createdAt`/`updatedAt` fields must equal `request.time`; all string fields have strict `.size()` bounds; all document IDs pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars); no shadow/extra fields are allowed via `hasAll` + `hasOnly` and `affectedKeys().hasOnly`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Admin List Scrape**: `LIST /admins` with `auth == null`.
2. **Student Self-Promotion to Admin**: `CREATE /admins/student123` as `student@kcis.edu.tw` with `{"uid":"student123","email":"student@kcis.edu.tw","displayName":"Student","role":"admin","grantedByUid":"student123","createdAt":"<server>","updatedAt":"<server>"}` (no allowlist doc).
3. **Allowlist Escalation to Owner**: `CREATE /admins/teacher1` as allowlisted teacher with `"role": "owner"` instead of `"admin"`.
4. **Spoofed Unverified Root Email**: `CREATE /admins/spoof1` with `auth.token.email = "ls15086@stu.kcislk.ntpc.edu.tw"` and `auth.token.email_verified = false`.
5. **Cross-User PII Read on Admins**: `GET /admins/ownerUid` as signed-in non-admin `student123`.
6. **Blanket Allowlist Scrape by Student**: `LIST /adminAllowlist` without matching `where('email', '==', callerEmail)` as a non-admin.
7. **Shadow Field Injection on Admin Create**: `CREATE /admins/teacher1` with extra ghost field `"isSuperAdmin": true`.
8. **Backdated Timestamp Tampering**: `CREATE /adminAllowlist/inv_1` as admin with client-provided `createdAt: 2020-01-01T00:00:00Z` instead of `request.time`.
9. **Immutable Field Mutation on Update**: `UPDATE /admins/teacher1` changing `role` from `"admin"` to `"owner"` or modifying `createdAt`.
10. **Owner Deletion Attack**: `DELETE /admins/ownerUid` by a secondary `role: "admin"` user.
11. **Audit Log Tampering / Deletion**: `UPDATE` or `DELETE` on `/adminAuditLogs/log_1` by an admin.
12. **Resource Poisoning / Invalid Path ID**: `CREATE /adminAllowlist/../../../etc_passwd` or 500-char `note` string attempting Denial-of-Wallet storage abuse.
