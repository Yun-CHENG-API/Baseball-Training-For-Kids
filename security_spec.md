# Security Specification — Diamond Baseball Club Firestore Rules

## 1. Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. `ownerId` inside `/users/{userId}` MUST equal `userId` and `request.auth.uid`, and is immutable after creation.
3. Collection listing (`allow list`) on `/users` is strictly denied (`if false`) so no user can scrape or enumerate other users' documents.
4. `createdAt` is immutable and MUST equal `request.time` on creation; `updatedAt` MUST equal `request.time` on both create and update.
5. Every string and array field enforces explicit type and upper-bound size limits to prevent resource exhaustion ("Denial of Wallet").
6. No shadow or undocumented fields are permitted (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).
7. No PII (email, phone, street address) is stored in Firestore documents.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /users/user_a` with `auth = null`.
2. **Cross-User Read**: `GET /users/user_b` as authenticated `user_a`.
3. **Collection Enumeration**: `LIST /users` as authenticated `user_a`.
4. **Unverified Email Write**: `CREATE /users/user_a` with `email_verified = false`.
5. **Identity Spoofing on Create**: `CREATE /users/user_a` with `ownerId: "user_b"`.
6. **ID Poisoning**: `CREATE /users/../../admin$evil` (fails `isValidId`).
7. **Shadow / Ghost Field Injection**: `CREATE /users/user_a` including `"isAdmin": true`.
8. **Immutable Owner Tampering**: `UPDATE /users/user_a` changing `ownerId` or `createdAt`.
9. **Client Timestamp Forgery**: `UPDATE /users/user_a` setting `updatedAt` to a client-chosen timestamp instead of `request.time`.
10. **Array Overflow / DoW**: `UPDATE /users/user_a` with `drills.size() == 50` (exceeds max 30) or `savedProIds[0] = 12345` (non-string).
11. **Invalid Enum / Value Poisoning**: `UPDATE /users/user_a` with `syncIntervalDays: 999` or `playerProfile.name` length > 40.
12. **Arbitrary Unlisted Collection Access**: `GET /admins/user_a` or `CREATE /public/hack` (blocked by default-deny safety net).
