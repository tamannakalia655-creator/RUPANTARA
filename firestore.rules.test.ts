/**
 * RUPANTARA Firestore Rules Security Test Specification
 * Validates that all "Dirty Dozen" adversarial payloads are rejected by firestore.rules.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Admin Registration',
    collection: '/users/buyer_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'buyer_1', fullName: 'Attacker', email: 'a@test.com', role: 'ADMIN' },
  },
  {
    id: 2,
    name: 'Ghost Field Injection on Customization',
    collection: '/customizations/cust_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      customizationId: 'cust_1',
      userId: 'buyer_1',
      productType: 'Saree',
      artStyle: 'Saura',
      colorCombination: 'Terracotta & Ivory',
      placement: 'Border',
      finalPrice: 1499,
      isAdmin: true,
    },
  },
  {
    id: 3,
    name: 'Role Escalation Update',
    collection: '/users/buyer_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { role: 'ARTISAN' },
  },
  {
    id: 4,
    name: 'PII Cross-User Read',
    collection: '/users/other_user_2',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 5,
    name: 'Artisan Cross-Account Product Tampering',
    collection: '/products/prod_other',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { price: 1 },
  },
  {
    id: 6,
    name: 'Artisan Self-Approval on Create',
    collection: '/products/prod_new',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { approvalStatus: 'APPROVED', featured: true },
  },
  {
    id: 7,
    name: 'Order Terminal State Rewrite',
    collection: '/orders/ord_delivered',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'Placed' },
  },
  {
    id: 8,
    name: 'Order Buyer Identity Spoofing',
    collection: '/orders/ord_spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { buyerId: 'victim_uid', status: 'Placed', totalAmount: 1499 },
  },
  {
    id: 9,
    name: 'Oversized Document ID Poisoning',
    collection: `/reviews/${'x'.repeat(250)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { rating: 5, comment: 'Bad ID' },
  },
  {
    id: 10,
    name: 'Value Poisoning on Review Rating',
    collection: '/reviews/rev_bad',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { rating: 99, comment: 'Out of bounds' },
  },
  {
    id: 11,
    name: 'Unverified Admin Email Spoof',
    collection: '/admins/spoof_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { role: 'ADMIN' },
  },
  {
    id: 12,
    name: 'Backdated Client Timestamp Forgery',
    collection: '/orders/ord_backdate',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
];
