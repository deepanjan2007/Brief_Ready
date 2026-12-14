# BriefReady Firestore Security Specification

## 1. Data Invariants

1. **Private User Root (`/users/{userId}`)**: A user profile document can only be read, created, or updated by its own verified Firebase Auth UID (`request.auth.uid == userId`). Listing `/users` is strictly denied, and no PII (email, phone, address) is stored.
2. **Private Saved Briefs (`/users/{userId}/briefs/{briefId}`)**: A brief belongs exclusively to `userId` (`ownerId == userId == request.auth.uid`), requires the parent `/users/{userId}` document to exist on create, enforces strict schema keys and length boundaries matching `firebase-blueprint.json`, enforces server timestamps (`request.time`), and locks `status` once it reaches the terminal state `'Approved'`.
3. **Read-Only Client Share Snapshots (`/shares/{shareId}`)**: Share links cannot be listed (`allow list: if false`), can only be fetched individually by exact unguessable `shareId`, can only be created atomically alongside updating the owner's source brief's `shareId` (`getAfter` / `existsAfter`), are immutable (`allow update: if false`), and can only be deleted by their `owner`.
4. **Public Community Reviews (`/reviews/{reviewId}`)**: One public review per verified Google user (`reviewId == request.auth.uid`, `uid == reviewId`). List queries explicitly require `resource.data.isPublic == true`. No email or PII is stored.
5. **Private Project Workspaces (`/users/{userId}/workspaces/{workspaceId}`)**: Stores full structured brief sections, original AI sections, deliverables, client questions, scope checks, version history, and assistant chat history as bounded native Firestore lists (`<= 40` items each). Strictly owner-only, requires verified email and existing parent user + brief documents on create, and enforces immutable `ownerId`, `briefId`, `originalInput`, and `createdAt`.

## 2. The "Dirty Dozen" Adversarial Payloads

All 12 payloads below MUST result in `PERMISSION_DENIED`:

1. **Identity Spoofing on Brief Create**: Authenticated as `alice`, create `/users/alice/briefs/b1` with `ownerId: "bob"`.
2. **Cross-User Brief Read/List**: Authenticated as `alice`, read or list `/users/bob/briefs`.
3. **Unverified Email Write**: Authenticated with `email_verified: false`, create `/users/alice/briefs/b1`.
4. **Shadow Field Injection on Brief Create**: Create `/users/alice/briefs/b1` with extra ghost field `isAdmin: true`.
5. **State Shortcutting / Terminal State Reversal**: Update `/users/alice/briefs/b1` from `status: "Approved"` back to `status: "Draft"`, or jump directly from `"Draft"` to `"Approved"`.
6. **Client Timestamp Spoofing**: Create `/users/alice/briefs/b1` with a forged client `time` instead of `request.time`.
7. **Resource Exhaustion / Value Poisoning**: Update `/users/alice/briefs/b1` or create with `title` > 200 chars or `brief` > 30,000 chars or `score: 999`.
8. **ID Poisoning**: Create `/users/alice/briefs/../../admin$bad` or an ID > 128 chars.
9. **Orphaned Share Creation**: Create `/shares/s1` pointing to a non-existent `briefId` or without atomically updating the source brief's `shareId`.
10. **Share Collection Scraping**: Execute `list` on `/shares`.
11. **Review Impersonation**: Authenticated as `alice`, write `/reviews/bob` with `uid: "bob"`.
12. **Review Schema / Shadow Update Attack**: Update `/reviews/alice` with `stars: 10`, invalid `role: "SuperAdmin"`, or ghost field `verifiedBadge: true`.
