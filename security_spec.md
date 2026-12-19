# Security Specification — Samara IA Marketing (Firestore Rules)

## 1. Data Invariants & Relationship Mapping
- **Master Source of Truth for User Profile (`/users/{userId}`)**:
  - Each user document is keyed strictly by Firebase Auth `uid` (`userId == request.auth.uid`).
  - Contains PII (`email`), so reads (`get`) are strictly restricted to `isOwner(userId)` or `isAdmin()`, and `list` is restricted strictly to `isAdmin()`.
  - Billing plans, payment statuses, expiration timestamps, and RBAC roles are NEVER stored as client-writable fields in Firestore; they are validated and enforced authoritatively by the backend server + Mercado Pago webhooks.
  - Only verified email users (`request.auth.token.email_verified == true`) may create or update documents.
- **Master Gate for Saved Generations (`/users/{userId}/savedGenerations/{generationId}`)**:
  - A saved marketing generation cannot exist without an existing parent `/users/{userId}` document (`exists(/databases/$(database)/documents/users/$(userId))`).
  - `ownerId` must strictly equal both `userId` and `request.auth.uid`, and `id` must match `generationId`.
  - Saved generations are immutable once created (`allow update: if isAdmin() && ...`), and may only be read, listed (`resource.data.ownerId == request.auth.uid`), created, or deleted by their owner or verified admin.
- **Admin Registry (`/admins/{adminUid}`)**:
  - Strictly immutable from clients (`allow write: if false`).
  - Admin privilege requires `request.auth.token.email_verified == true` and either the bootstrapped owner email (`samarabrebda18@icloud.com`) or an existing `/admins/{uid}` record.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)

1. **Unauthenticated Profile Read**: Anonymous client attempts `get /users/user_abc`.
2. **Cross-User PII Leak**: Authenticated `user_attacker` attempts `get /users/user_victim`.
3. **Blanket User List Scraping**: Non-admin `user_attacker` attempts `list /users`.
4. **Shadow Field / Privilege Escalation on Profile Create**: `user_attacker` attempts `create /users/user_attacker` with extra fields `{ "role": "admin", "planId": "avancado" }`.
5. **Email Spoofing Attack**: User with `email: "samarabrebda18@icloud.com"` and `email_verified: false` attempts `list /users` or `create /users/{uid}`.
6. **Immutable `createdAt` Tampering on Update**: Owner attempts `update /users/user_a` modifying `createdAt` or `uid`.
7. **Client-Spoofed Timestamp on Create**: Owner attempts `create /users/user_a` with a backdated client timestamp instead of `request.time`.
8. **ID Poisoning / Resource Exhaustion**: Owner attempts `create /users/user_a/savedGenerations/<200-char-junk-id!@#>` or injects a 50KB `resultText` (> 12,000 chars).
9. **Orphaned Subcollection Write (Master Gate Bypass)**: Authenticated user with NO parent `/users/{uid}` document attempts `create /users/{uid}/savedGenerations/gen_1`.
10. **Identity Spoofing on Subcollection Create**: `user_a` attempts `create /users/user_a/savedGenerations/gen_2` with `ownerId: "user_victim"`.
11. **Value Poisoning on Whitelisted Update Field**: Owner attempts `update /users/user_a` setting `preferredVoiceStyle: "hacked_voice"` or a boolean `displayName: true`.
12. **Client Admin Registry Tampering**: Authenticated user attempts `create /admins/user_attacker` to self-promote to admin.
