# CartScout Firestore Security Specification (Phase 0 TDD — Hardened Audit)

## 1. Data Invariants
1. **Owner-Only Verified PII Vault**: `/users/{userId}` contains `streetAddress` and personal shopping history. Only the authenticated user with `request.auth.uid == userId` AND `request.auth.token.email_verified == true` may read or write their own vault. Blanket listing is strictly forbidden.
2. **Strict Nested Settings Schema**: `UserVault.settings` only permits the 8 explicit allowlisted preference keys (`useLoyaltyCards`, `useStoreBrands`, `includeGasEstimate`, `maxBudget`, `foodTaxOverride`, `nonFoodTaxOverride`, `minSplitSavingsDollars`, `selectedStoreIds`), blocking nested shadow-field injection.
3. **Atomic Household Creation & Deletion**:
   - Creating `/households/{householdId}` MUST atomically create `/households/{householdId}/members/{request.auth.uid}` with `role == 'owner'` in the same batch (`existsAfter`).
   - Deleting `/households/{householdId}` MUST atomically delete the owner's membership document (`!existsAfter`) in the same batch, and an owner cannot delete their membership document while the household still exists.
4. **Master Gate Membership & PII Isolation**:
   - Reading or updating `/households/{householdId}` requires verified email (`email_verified == true`) and an existing membership document at `/households/{householdId}/members/{request.auth.uid}`.
   - `members/{memberId}` `displayName` must never contain an email address (`!name.matches('.*@.*\\..*')`), and `get` on another member's document is restricted to the household owner or the member themselves.
5. **High-Entropy Join Code Verification**: A non-owner can only create their own `/households/{householdId}/members/{request.auth.uid}` document with `role == 'member'` if `suppliedJoinCode` strictly matches the parent household's CSPRNG `joinCode`. Self-promoting to `role == 'owner'` is impossible.
6. **Action-Based Tiered Household Updates**:
   - Action 1 (Owner — Rotate Invite Code): `affectedKeys().hasOnly(['joinCode', 'updatedAt'])` with a new distinct `joinCode`.
   - Action 2 (Owner — Update Metadata/Stores/Cart): `affectedKeys().hasOnly(['name', 'zipCode', 'selectedStoreIds', 'cartItems', 'updatedAt'])`.
   - Action 3 (Member — Sync Shared Cart Only): `affectedKeys().hasOnly(['cartItems', 'updatedAt'])`.
7. **Immutable Ownership & Server Timestamps**: `ownerId`, `householdId`, `memberUid`, `role`, `suppliedJoinCode`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must strictly equal `request.time`.
8. **Strict Bounded Schemas**: Every string enforces `.size()` limits, every ID matches `^[a-zA-Z0-9_\-]+$`, every list is bounded (`cartItems <= 200` with `item` map + `qty` 1..999 check, `savedLists <= 50`, `pricebookEntries <= 400`, `selectedStoreIds <= 10` with valid ID check), and no shadow/unknown fields are allowed.

## 2. Adversarial Security Payloads (Must Return PERMISSION_DENIED)
1. **Cross-User Vault Read (PII Leak)**: User B reads `/users/userA`.
2. **Shadow Field Injection on Vault Create**: User A creates `/users/userA` with extra field `isAdmin: true`.
3. **Unverified Email Read/Write Spoof**: User A with `email_verified: false` attempts to read or write `/users/userA`.
4. **Client Timestamp Forgery**: User A creates `/users/userA` with client-supplied `createdAt` instead of `request.time`.
5. **Path ID Poisoning**: User A writes `/households/invalid..id!with$1500chars`.
6. **Orphaned Household Without Owner Membership**: User A creates `/households/hh1` outside a batch without creating `/households/hh1/members/userA`.
7. **Unauthorized Join Code Mismatch**: User B creates `/households/hh1/members/userB` with wrong `suppliedJoinCode: "00000000"`.
8. **Privilege Escalation on Join**: User B creates `/households/hh1/members/userB` with valid `suppliedJoinCode` but `role: "owner"`.
9. **Tier-2 Member Tampering With Household Metadata**: Member User B updates `/households/hh1` changing `joinCode` or `ownerId`.
10. **Value Poisoning on Allowed Update Field**: Member User B updates `/households/hh1` setting `cartItems: "not-a-list"` or `cartItems: [{ qty: -5 }]`.
11. **Immutable Field Mutation**: Owner User A updates `/households/hh1` trying to change `ownerId` or `createdAt`.
12. **Blanket Collection Scraping**: Any signed-in user tries `list` on `/users` or `/households`.
13. **Nested Settings Shadow Field Injection**: User A writes `/users/userA` with `settings: { isAdmin: true }`.
14. **PII Email Leak in Shared Member Document**: User B joins `/households/hh1/members/userB` with `displayName: "bob@example.com"`.
15. **Owner Self-Delete Orphan Attack**: Owner User A deletes `/households/hh1/members/userA` while `/households/hh1` still exists.
16. **Peer Member Document Scraping**: Tier-2 Member User B tries `get` on `/households/hh1/members/userC`.
