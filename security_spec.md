# SAYAN NEXUS — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: All unspecified paths are denied read and write access (`allow read, write: if false`).
2. **Super Admin Exclusivity**: Only `shikhagain1992@gmail.com` with `request.auth.token.email_verified == true` is bootstrapped as Super Admin. Unverified emails are always denied.
3. **Zero Privilege Escalation**: Users cannot write to `/userAuthorizations/{uid}` or `/emailWhitelist/{id}` unless they are verified Super Admin.
4. **Private Business Isolation**: Unauthorized authenticated users cannot read, list, create, update, or delete `/projects`, `/tasks`, `/clients`, `/proposals`, `/transactions`, `/accounts`, `/invoices`, `/folders`, `/documentGroups`, `/documents`, `/calendarEvents`, `/messages`, `/activityLogs`, `/backups`, or `/automationRules`.
5. **PII Isolation**: `/users/{uid}` and `/userPreferences/{uid}` are readable/writable only by their owner or Admin.
6. **Public Surface Constraints**: Public visitors may only read `/websiteContent/{docId}` and published `/blogPosts/{postId}`, and may only create validated `/contactMessages` (with `status == 'unread'`) and `/newsletterSubscribers`.
7. **Temporal & Schema Integrity**: Every write is guarded by a standalone `isValid[Entity]()` helper enforcing strict keys (`hasAll`/`hasOnly`), field types, string `.size()` limits, bounded arrays, immutable `ownerId`/`createdAt`, and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unverified Admin Spoof**: Sign in with `email: 'shikhagain1992@gmail.com'` and `email_verified: false` -> read `/projects` -> DENIED.
2. **Self-Authorization Escalation**: Normal user writes `{ uid: self, role: 'super_admin', status: 'authorized' }` to `/userAuthorizations/{self}` -> DENIED.
3. **Shadow Field Injection**: Authorized user creates project with extra ghost key `isAdminApproved: true` -> DENIED by `hasOnly()`.
4. **ID Poisoning**: Write to `/projects/` with a 200-char ID or special characters `../admin` -> DENIED by `isValidId()`.
5. **Client Timestamp Tampering**: Create project with `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> DENIED.
6. **Owner Impersonation**: Authorized user creates task with `ownerId: 'other-uid'` -> DENIED.
7. **PII Blanket Scrape**: Non-admin user attempts `get` on `/users/otherUid` -> DENIED.
8. **Draft Blog Leak**: Unauthenticated user attempts `get` on `/blogPosts/draft-1` where `status == 'draft'` -> DENIED.
9. **Public Contact Status Forgery**: Anonymous user creates `/contactMessages/m1` with `status: 'replied'` -> DENIED.
10. **Oversized Payload DoW**: Create contact message with 10,000-char string -> DENIED by `.size() <= 2500`.
11. **Financial Delete by Non-Admin**: Authorized member (non-admin) attempts to delete `/transactions/tx1` -> DENIED.
12. **Terminal Proposal Mutation**: Non-admin attempts to edit an `accepted` proposal -> DENIED by terminal state lock.
