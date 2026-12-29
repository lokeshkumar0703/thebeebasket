export type AppEnvironment = 'development' | 'test' | 'production';

export type HoneyCategory =
  | 'raw-honey'
  | 'hill-honey'
  | 'multifloral-honey'
  | 'kombu-honey'
  | 'natural-honey'
  | 'forest-honey'
  | 'honey-comb';
export type PackSize = '250g' | '500g' | '1kg';
export type ProductVisibility = 'draft' | 'published' | 'archived';

export interface InventorySummary {
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
}

export interface ProductVariantSummary {
  id: string;
  sku: string;
  packSize: PackSize;
  price: number;
  mrp: number;
  currency: 'INR';
  stock: InventorySummary;
}

export interface CatalogProduct {
  id: string;
  name: string;
  subtitle: string;
  category: HoneyCategory;
  story: string;
  visibility: ProductVisibility;
  variants: ProductVariantSummary[];
  updatedAt: string;
}

export type InventoryMovementType =
  | 'stock-in'
  | 'stock-out'
  | 'adjustment'
  | 'reservation'
  | 'reservation-release';

export interface InventoryMovement {
  id: string;
  variantId: string;
  type: InventoryMovementType;
  /** Signed number of units changed; for `adjustment`, the difference from the previous count. */
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  actorId: string;
  orderId?: string;
  createdAt: string;
}

export type OrderStatus =
  | 'order-placed'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'out-for-delivery'
  | 'delivered'
  | 'cancelled';

// COD is retained for historical records, not new checkout requests.
export type PaymentMethod = 'razorpay' | 'cod';

export type PaymentStatus =
  | 'cod-pending'
  | 'not-configured'
  | 'pending'
  | 'paid'
  | 'failed'
  | 'refunded';

export type ContactEnquiryStatus = 'new' | 'in-progress' | 'resolved';

export interface ContactEnquirySummary {
  id: string;
  name: string;
  email: string;
  message: string;
  status: ContactEnquiryStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NewsletterSubscriberSummary {
  id: string;
  email: string;
  source: 'home' | 'footer';
  status: 'subscribed' | 'unsubscribed';
  createdAt: string;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  occurredAt: string;
  note?: string;
}

export interface OrderLineSummary {
  productId: string;
  variantId: string;
  productName: string;
  sku: string;
  packSize: PackSize;
  quantity: number;
  unitPrice: number;
}

export interface ShipmentSummary {
  courierName?: string;
  trackingNumber?: string;
  trackingUrl?: string;
}

export interface ShippingAddressSnapshot {
  recipientName?: string;
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  postalCode: string;
  countryCode: string;
}

export interface CustomerAddress {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  postalCode: string;
  countryCode: 'IN';
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}
