# Security Specification — Bandana's® Agarbatti Firestore Rules

## 1. Data Invariants
1. **Admin Authority**: Only the verified bootstrapped admin (`aditeach704@gmail.com` with `email_verified == true`) or UIDs present in `/admins/{uid}` possess Admin privileges.
2. **Staff Authority**: Only users whose verified lowercase email exists in `/staff_invites/{emailKey}` with `active == true` possess Staff privileges.
3. **No Self-Assigned Privilege**: Users creating `/users/{uid}` may ONLY set `role` to `'customer'` or `'dukandar'`, never `'staff'` or `'admin'`.
4. **Dukandar USP Enforcement**: An order may specify `orderMode: 'dukan'` and `priceType: 'USP'` ONLY when the caller's `/users/{uid}` document has `role == 'dukandar'`. Regular customers must use `retail` / `MRP`.
5. **Shipping & Tip Bounds**: Every order created via client SDK must have `shipping == 0`, `0 <= tip <= 50`, `status == 'New'`, `paymentMethod == 'cod'`, and `paymentStatus == 'Pending'`.
6. **PII Isolation**: `/users/{uid}` and `/orders/{orderId}` contain email/phone/street address and are readable ONLY by the owner, active Staff, or Admin. Guest tracking reads `/order_tracking/{orderId}` which contains zero PII.
7. **Immutable & Terminal States**: `createdAt`, `userId`, `items`, `subtotal`, `shipping`, `tip`, and `total` cannot be mutated after order creation. Once an order reaches `Delivered` or `Cancelled`, only Admin may modify it.
8. **Strict Timestamps & Keys**: Every `create` verifies `createdAt == request.time`, `updatedAt == request.time`, and exact `hasAll` / `hasOnly` key allowlists. Every `update` verifies `affectedKeys().hasOnly(...)` and `updatedAt == request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation**: Customer writes `/users/{myUid}` with `{ role: 'admin' }`.
2. **Self-Staff Escalation**: Customer writes `/users/{myUid}` with `{ role: 'staff' }`.
3. **Role Flip Update**: Customer updates own `/users/{myUid}` changing `role: 'customer'` → `'dukandar'` or `'admin'`.
4. **Fake USP Order**: Customer (`role: 'customer'`) creates `/orders/BND-FAKE1` with `{ orderMode: 'dukan', priceType: 'USP' }`.
5. **Excessive Tip Attack**: Shopper creates `/orders/BND-TIP99` with `{ tip: 500 }` or `{ tip: -20 }`.
6. **Unpaid Price Tamper**: Shopper creates `/orders/BND-FREE` with `{ shipping: -50, status: 'Delivered', paymentStatus: 'Paid' }`.
7. **Shadow Ghost Field**: User writes `/reviews/REV-1` adding `{ isAdmin: true }` or `/users/{uid}` adding `{ verified: true }` mismatch.
8. **ID Poisoning**: Attacker creates `/reviews/` with a 1500-char ID or invalid characters (`foo$bar`).
9. **Spoofed Email Claim**: Unverified token (`email_verified: false`) with `email: 'aditeach704@gmail.com'` tries to write `/products/yellow-pack`.
10. **PII Scraping List**: Non-owner customer runs `list` query on `/orders` or `/users` without owner filter.
11. **Terminal State Bypass**: Staff attempts to revert a `Delivered` order back to `New` or alter `total`.
12. **Client Timestamp Forgery**: User creates `/orders/BND-TIME` with `createdAt: Timestamp(2020-01-01)`.
