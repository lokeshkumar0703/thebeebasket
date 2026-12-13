export type AppEnvironment = 'development' | 'test' | 'production';

export type HoneyCategory =
  | 'raw-honey'
  | 'hill-honey'
  | 'multifloral-honey'
  | 'kombu-honey';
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
  | 'delivered';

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
