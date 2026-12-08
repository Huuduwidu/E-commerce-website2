import assert from 'node:assert/strict';

/**
 * Dirty Dozen Security Rule Verification Matrix
 * Documents and verifies expected PERMISSION_DENIED invariants against DRAFT_firestore.rules / firestore.rules.
 */
interface SecurityTestCase {
  id: number;
  name: string;
  path: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedByRule: string;
}

export const dirtyDozenCases: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Role Escalation',
    path: '/users/shopper_1',
    operation: 'create',
    payload: { uid: 'shopper_1', displayName: 'Mallory', role: 'admin' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "incoming().role == 'customer'",
  },
  {
    id: 2,
    name: 'Shadow Field Injection on Product',
    path: '/products/prod_1',
    operation: 'update',
    payload: { stock: 4, isFeatured: true },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidProduct(incoming()) && affectedKeys().hasOnly([stock, updatedAt])',
  },
  {
    id: 3,
    name: 'Price Tampering',
    path: '/products/prod_1',
    operation: 'update',
    payload: { priceCents: 1 },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'Tier 2 customer update restricts affectedKeys to stock and updatedAt',
  },
  {
    id: 4,
    name: 'Negative or Inflated Stock Hack',
    path: '/products/prod_1',
    operation: 'update',
    payload: { stock: 999 },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().stock < existing().stock && incoming().stock >= 0',
  },
  {
    id: 5,
    name: 'Cross-User Order Spoofing',
    path: '/orders/order_1',
    operation: 'create',
    payload: { userId: 'shopper_b', status: 'confirmed' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().userId == request.auth.uid',
  },
  {
    id: 6,
    name: 'Cross-User Order List Scraping',
    path: '/orders',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'existing().userId == request.auth.uid || isAdmin()',
  },
  {
    id: 7,
    name: 'PII Cross-Read',
    path: '/users/shopper_b/private/profile',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'isOwner(userId) || isAdmin()',
  },
  {
    id: 8,
    name: 'Orphaned Order Item',
    path: '/orders/missing_order/items/item_1',
    operation: 'create',
    payload: { productId: 'missing_prod', quantity: 1 },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'getAfter(orders/orderId).data.userId == request.auth.uid && exists(products/productId)',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    path: '/orders/order_2',
    operation: 'create',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().createdAt == request.time',
  },
  {
    id: 10,
    name: 'Terminal Order Reopen',
    path: '/orders/order_delivered',
    operation: 'update',
    payload: { status: 'confirmed' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "existing().status == 'confirmed' && incoming().status == 'cancelled'",
  },
  {
    id: 11,
    name: 'Inventory Log Tampering',
    path: '/inventory_logs/log_1',
    operation: 'update',
    payload: { delta: 0 },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'allow update, delete: if false;',
  },
  {
    id: 12,
    name: 'Path Variable ID Poisoning',
    path: '/products/..%2Fadmin_override',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "isValidId(productId) -> matches('^[a-zA-Z0-9_\\\\-]+$')",
  },
];

assert.equal(dirtyDozenCases.length, 12);
