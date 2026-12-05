# Security Specification — Diamond Baseball Club Firestore Rules

## 1. Data Invariants
1. Every document under `/users/{userId}` and `/users/{userId}/assets/{assetId}` belongs strictly to the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. `ownerId` inside `/users/{userId}` and `/users/{userId}/assets/{assetId}` MUST equal `userId` and `request.auth.uid`, and is immutable after creation.
3. Collection listing (`allow list`) on `/users` and `/users/{userId}/assets` is strictly denied (`if false`) so no user can scrape or enumerate documents.
4. Subcollection Master Gate: Every read/write on `/users/{userId}/assets/{assetId}` verifies the parent `/users/{userId}` document exists and its `ownerId == request.auth.uid`, and restricts `assetId == 'avatar'`.
5. `createdAt` on `/users/{userId}` is immutable and MUST equal `request.time` on creation; `updatedAt` MUST equal `request.time` on both create and update.
6. Every string and array field enforces explicit type and upper-bound size limits to prevent resource exhaustion ("Denial of Wallet"), while supporting multi-year U10→U12 retention (`checkIns <= 1200`, `pitchLogs <= 400`, `sessions <= 120`, `statSnapshots <= 60`, `followedStarIds <= 40`, `customMlbStars <= 30`, `avatarUrl <= 150000` with strict `data:image/(jpeg|png|webp);base64,` prefix check blocking SVG/HTML).
7. No shadow or undocumented fields are permitted (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).
8. No PII (email, phone, street address) is stored in Firestore documents.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /users/user_a` or `GET /users/user_a/assets/avatar` with `auth = null`.
2. **Cross-User Read**: `GET /users/user_b` or `GET /users/user_b/assets/avatar` as authenticated `user_a`.
3. **Collection Enumeration**: `LIST /users` or `LIST /users/user_a/assets` as authenticated `user_a`.
4. **Unverified Email Write**: `CREATE /users/user_a` with `email_verified = false`.
5. **Identity Spoofing on Create**: `CREATE /users/user_a` with `ownerId: "user_b"`.
6. **ID Poisoning / Invalid Asset ID**: `CREATE /users/../../admin$evil` or `CREATE /users/user_a/assets/not_avatar`.
7. **Shadow / Ghost Field Injection**: `CREATE /users/user_a` including `"isAdmin": true`.
8. **Immutable Owner Tampering**: `UPDATE /users/user_a` changing `ownerId` or `createdAt`.
9. **Client Timestamp Forgery**: `UPDATE /users/user_a` setting `updatedAt` to a client-chosen timestamp instead of `request.time`.
10. **Array Overflow / DoW**: `UPDATE /users/user_a` with `checkIns.size() == 1500` (exceeds max 1200) or `followedStarIds[0] = 12345` (non-string).
11. **Avatar XSS / Payload Poisoning**: `CREATE /users/user_a/assets/avatar` with `avatarUrl: "data:image/svg+xml;base64,..."` or >150KB string.
12. **Arbitrary Unlisted Collection Access**: `GET /admins/user_a` or `CREATE /public/hack` (blocked by default-deny safety net).
