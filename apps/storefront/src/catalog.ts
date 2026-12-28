export type Variant = {
  id: string;
  apiVariantId?: string;
  label: string;
  price: number;
  mrp: number;
  stock: number;
};
export type Product = {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  badge: string;
  story: string;
  icon: string;
  tone: string;
  variants: Variant[];
};

export const currency = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
export const cartKey = (productId: string, variantId: string) => `${productId}::${variantId}`;
