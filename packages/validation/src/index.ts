import { z } from 'zod';

export const honeyCategorySchema = z.enum([
  'raw-honey',
  'hill-honey',
  'multifloral-honey',
  'kombu-honey',
]);
export const packSizeSchema = z.enum(['250g', '500g', '1kg']);
export const productVisibilitySchema = z.enum([
  'draft',
  'published',
  'archived',
]);

export const catalogProductInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  subtitle: z.string().trim().max(180),
  category: honeyCategorySchema,
  story: z.string().trim().max(3000),
  visibility: productVisibilitySchema.default('draft'),
});

export const productVariantInputSchema = z
  .object({
    packSize: packSizeSchema,
    sku: z.string().trim().min(2).max(60),
    price: z.number().nonnegative(),
    mrp: z.number().nonnegative(),
    lowStockThreshold: z.number().int().nonnegative().default(10),
  })
  .refine((variant) => variant.mrp >= variant.price, {
    message: 'MRP must be greater than or equal to price',
    path: ['mrp'],
  });

export const catalogProductUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  subtitle: z.string().trim().max(180),
  category: honeyCategorySchema,
  story: z.string().trim().max(3000),
  visibility: productVisibilitySchema,
  variants: z
    .array(
      z
        .object({
          id: z.string().trim().min(1),
          packSize: packSizeSchema,
          sku: z.string().trim().min(2).max(60),
          price: z.number().nonnegative(),
          mrp: z.number().nonnegative(),
          onHand: z.number().int().nonnegative(),
          lowStockThreshold: z.number().int().nonnegative(),
        })
        .refine((variant) => variant.mrp >= variant.price, {
          message: 'MRP must be greater than or equal to price',
          path: ['mrp'],
        }),
    )
    .max(20),
});

export const inventoryAdjustmentInputSchema = z
  .object({
    variantId: z.string().trim().min(1),
    type: z.enum(['stock-in', 'stock-out', 'adjustment']),
    quantity: z.number().int().nonnegative(),
    reason: z.string().trim().min(3).max(240),
  })
  .superRefine((input, context) => {
    if (input.type !== 'adjustment' && input.quantity === 0) {
      context.addIssue({
        code: 'custom',
        message: 'Quantity must be greater than zero.',
        path: ['quantity'],
      });
    }
  });

export const createOrderInputSchema = z.object({
  lines: z
    .array(
      z.object({
        variantId: z.string().trim().min(1),
        quantity: z.number().int().positive().max(25),
      }),
    )
    .min(1)
    .max(30),
  customer: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.email().optional(),
    phone: z.string().trim().min(8).max(18),
  }),
  shippingAddress: z.object({
    line1: z.string().trim().min(3).max(180),
    line2: z.string().trim().max(180).optional(),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
    postalCode: z.string().trim().min(5).max(10),
    countryCode: z.literal('IN'),
  }),
});

export type CatalogProductInput = z.infer<typeof catalogProductInputSchema>;
export type ProductVariantInput = z.infer<typeof productVariantInputSchema>;
export type CatalogProductUpdateInput = z.infer<
  typeof catalogProductUpdateSchema
>;
export type InventoryAdjustmentInput = z.infer<
  typeof inventoryAdjustmentInputSchema
>;
export type CreateOrderInput = z.infer<typeof createOrderInputSchema>;
