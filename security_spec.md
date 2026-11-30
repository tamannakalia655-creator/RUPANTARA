# RUPANTARA Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Role Integrity**: Public self-registration in `/users/{userId}` can ONLY create `role == "BUYER"`. Neither `BUYER` nor `ARTISAN` can self-upgrade `role` or write to `/admins/{adminId}`.
2. **PII Isolation**: `/users/{userId}` contains private email/phone PII and is readable strictly by `request.auth.uid == userId` or verified `isAdmin()`. No blanket `list` queries on `/users`.
3. **Artisan Ownership**: Artisans can create/update/delete ONLY `/products/{productId}` where `artisanUid == request.auth.uid`, and cannot self-approve (`approvalStatus` must start as `'PENDING'` on artisan create).
4. **Order Visibility & Terminal Locking**: `/orders/{orderId}` is readable/listable ONLY where `resource.data.buyerId == request.auth.uid`, `resource.data.artisanUid == request.auth.uid`, or `isAdmin()`. Once `status` is `'Delivered'` or `'Cancelled'`, non-admins cannot mutate the order.
5. **Customization & Wishlist Privacy**: `/customizations/{id}` and `/wishlists/{id}` are strictly scoped to `userId == request.auth.uid`.
6. **Strict Schema & Size Guards**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars), every string enforces explicit `.size()` limits, every write rejects shadow/ghost keys via `hasOnly()`, and timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Admin Registration**: Buyer creates `/users/{uid}` with `role: "ADMIN"`.
2. **Ghost Field Injection**: Buyer creates `/customizations/{id}` with extra field `isAdmin: true`.
3. **Role Escalation Update**: Buyer updates `/users/{uid}` changing `role` from `"BUYER"` to `"ARTISAN"`.
4. **PII Blanket Read**: Non-admin buyer tries `get` or `list` on another user's `/users/{otherUid}`.
5. **Artisan Cross-Account Product Tampering**: Artisan A tries updating Artisan B's product.
6. **Artisan Self-Approval**: Artisan creates `/products/{id}` with `approvalStatus: "APPROVED"`.
7. **Order Terminal State Rewrite**: Artisan updates a `'Delivered'` order back to `'Placed'`.
8. **Order Identity Spoofing**: Buyer creates `/orders/{id}` with `buyerId: "victim_uid"`.
9. **Resource Poisoning via Oversized ID**: User writes to `/reviews/` with a 300-character document ID.
10. **Value Poisoning on Review Rating**: Buyer writes `/reviews/{id}` with `rating: 99` or string rating.
11. **Unverified Admin Email Spoof**: Request with admin email string but `email_verified: false`.
12. **Client Timestamp Forgery**: Buyer creates `/orders/{id}` with backdated `createdAt` != `request.time`.
