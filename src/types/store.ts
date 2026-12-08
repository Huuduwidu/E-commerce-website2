import type { Timestamp } from 'firebase/firestore';

export type ProductCategory = 'Lighting' | 'Ceramics' | 'Furniture' | 'Objects';
export type ProductStatus = 'active' | 'archived';
export type OrderStatus = 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
export type InventoryLogReason =
  | 'order_fulfilled'
  | 'admin_restock'
  | 'admin_adjustment'
  | 'initial_seed';

export const ADMIN_BOOTSTRAP_EMAIL = 'angelovongavasan03@gmail.com';

// Verbatim validation constants synchronized with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  skuPattern: /^[A-Z0-9-]+$/,
  skuMin: 2,
  skuMax: 32,
  nameMin: 2,
  nameMax: 120,
  editionMax: 40,
  descriptionMin: 4,
  descriptionMax: 1000,
  dimensionsMin: 2,
  dimensionsMax: 120,
  materialMin: 2,
  materialMax: 120,
  addressMin: 3,
  addressMax: 240,
  cityMin: 1,
  cityMax: 80,
  postalMin: 2,
  postalMax: 24,
  customerNameMax: 100,
} as const;

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  priceCents: number;
  stock: number;
  lowStockThreshold: number;
  status: ProductStatus;
  editionLabel: string;
  description: string;
  dimensions: string;
  material: string;
  imageUrl: string;
  schematicKey?: string;
  createdAt?: Timestamp | number;
  updatedAt?: Timestamp | number;
}

export interface CartEntry {
  productId: string;
  quantity: number;
  updatedAt?: Timestamp | number;
}

export interface UserPublicProfile {
  uid: string;
  displayName: string;
  role: 'customer' | 'admin';
  createdAt?: Timestamp | number;
  updatedAt?: Timestamp | number;
}

export interface UserPrivateProfile {
  uid: string;
  email: string;
  phone?: string;
  shippingAddress?: string;
  city?: string;
  postalCode?: string;
  country?: string;
  updatedAt?: Timestamp | number;
}

export interface OrderItem {
  id?: string;
  productId: string;
  sku: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
  imageUrl: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPostal: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  itemCount: number;
  status: OrderStatus;
  paymentIntentId: string;
  paymentBrand: string;
  paymentLast4: string;
  paymentSignature: string;
  createdAt?: Timestamp | number;
  updatedAt?: Timestamp | number;
}

export interface InventoryLog {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  delta: number;
  previousStock: number;
  newStock: number;
  reason: InventoryLogReason;
  actorId: string;
  referenceId: string;
  createdAt?: Timestamp | number;
}

export interface PaymentIntentResponse {
  paymentIntentId: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  itemCount: number;
  expiresAt: number;
  intentToken: string;
}

export interface PaymentReceipt {
  verified: boolean;
  paymentIntentId: string;
  brand: string;
  last4: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  verifiedAt: number;
  paymentSignature: string;
}

export function formatCurrency(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

export function formatTimestamp(value: unknown): string {
  if (!value) return 'Just now';
  if (typeof value === 'number') {
    return new Date(value).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const date = (value as { toDate: () => Date }).toDate();
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return 'Just now';
}
