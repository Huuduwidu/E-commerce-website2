# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Catalog Integrity**: Only verified admins may create, edit, price, archive, or restock `/products/{productId}`. Verified customers may only decrement `stock` during checkout (`incoming.stock >= 0 && incoming.stock < existing.stock`) with `affectedKeys().hasOnly(['stock', 'updatedAt'])`.
2. **PII Isolation**: Shopper emails, phone numbers, and street addresses live under `/users/{userId}/private/profile` (and order shipping info under `/orders/{orderId}`). Neither can be read or listed by other shoppers.
3. **Role Protection**: A shopper creating `/users/{userId}` may only assign `role == 'customer'` unless `isAdmin()`. Users cannot update their own `role` field.
4. **Order Ownership & Terminal Locking**: Orders must belong to `request.auth.uid` on creation, reference a valid `paymentSignature` and `paymentIntentId`, and once `status` reaches `'delivered'` or `'cancelled'`, non-admins cannot modify the order.
5. **Line Item Subcollection Master Gate**: `/orders/{orderId}/items/{itemId}` inherits ownership strictly via `get(/databases/$(database)/documents/orders/$(orderId))` and verifies the referenced `productId` exists.
6. **Inventory Ledger Immutability**: `/inventory_logs/{logId}` records are append-only (`update` and `delete` denied), require `actorId == request.auth.uid`, and verify `exists(/databases/$(database)/documents/products/$(incoming().productId))`.
7. **Temporal & ID Integrity**: All document IDs are validated with `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and all `createdAt`/`updatedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Role Escalation**: Authenticated shopper writes `/users/{uid}` with `{ role: 'admin' }`.
2. **Shadow Field Injection on Product**: User updates `/products/{id}` with `{ stock: 4, updatedAt: time, isFeatured: true }`.
3. **Price Tampering**: Shopper attempts to update `/products/{id}` changing `priceCents` to `1`.
4. **Negative or Inflated Stock Hack**: Shopper attempts to update `/products/{id}` setting `stock: 999` or `stock: -5`.
5. **Cross-User Order Spoofing**: Shopper A creates `/orders/{id}` with `userId: 'shopper_b'`.
6. **Cross-User Order Read / List Scraping**: Shopper A queries `/orders` without `userId == request.auth.uid`.
7. **PII Cross-Read**: Shopper A reads `/users/shopper_b/private/profile`.
8. **Orphaned Order Item**: Shopper creates `/orders/{orderId}/items/{itemId}` pointing to a non-existent `orderId` or `productId`.
9. **Client Timestamp Forgery**: Shopper creates `/orders/{id}` with backdated `createdAt: '2020-01-01T00:00:00Z'`.
10. **Terminal Order Reopen**: Shopper updates `/orders/{id}` from `status: 'delivered'` back to `'confirmed'`.
11. **Inventory Log Tampering**: Shopper updates or deletes an existing `/inventory_logs/{logId}` entry.
12. **Path Variable ID Poisoning**: Attacker writes `/products/` with a 500-character ID containing invalid symbols (`../admin`).
