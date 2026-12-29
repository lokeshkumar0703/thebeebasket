import { z } from 'zod';

export const honeyCategorySchema = z.enum([
  'raw-honey',
  'hill-honey',
  'multifloral-honey',
  'kombu-honey',
  'natural-honey',
  'forest-honey',
  'honey-comb',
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

const money = z.number().min(1, 'Price must be at least ₹1.').max(9999999999.99).multipleOf(0.01);
const stockCount = z.number().int().nonnegative().max(2147483647);

export const productVariantInputSchema = z
  .object({
    packSize: packSizeSchema,
    sku: z.string().trim().min(2).max(60),
    price: money,
    mrp: money,
    lowStockThreshold: stockCount.default(10),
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
          id: z.string().trim().min(1).max(100),
          packSize: packSizeSchema,
          sku: z.string().trim().min(2).max(60),
          price: money,
          mrp: money,
          onHand: stockCount,
          lowStockThreshold: stockCount,
        })
        .refine((variant) => variant.mrp >= variant.price, {
          message: 'MRP must be greater than or equal to price',
          path: ['mrp'],
        }),
    )
    .max(3)
    .refine((variants) => (['id', 'packSize', 'sku'] as const).every((key) =>
      new Set(variants.map((item) => item[key])).size === variants.length
    ), 'Variant IDs, pack sizes and SKUs must be unique.'),
}).refine((product) => product.visibility !== 'published' || product.variants.length > 0, {
  message: 'Published products require a pack size.',
  path: ['variants'],
});

export const inventoryAdjustmentInputSchema = z
  .object({
    variantId: z.string().trim().min(1).max(100),
    type: z.enum(['stock-in', 'stock-out', 'adjustment']),
    quantity: stockCount,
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
        variantId: z.string().trim().min(1).max(100),
        quantity: z.number().int().positive().max(25),
      }),
    )
    .min(1)
    .max(30)
    .refine((lines) => new Set(lines.map((line) => line.variantId)).size === lines.length,
      'Include each pack size once and set its quantity.'),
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

export const indianPostalCodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian PIN code.');

export const shippingAddressSchema = z.object({
  line1: z.string().trim().min(3, 'Enter your house or building address.').max(180),
  line2: z.string().trim().max(180).optional(),
  landmark: z.string().trim().max(180).optional(),
  city: z.string().trim().min(2, 'Enter your city.').max(100),
  state: z.string().trim().min(2, 'Enter your state.').max(100),
  postalCode: indianPostalCodeSchema,
  countryCode: z.literal('IN').default('IN'),
});

export const customerAddressInputSchema = z.object({
  label: z.string().trim().max(40).optional().default('Home'),
  fullName: z.string().trim().min(2, 'Enter the recipient name.').max(100),
  phone: z
    .string()
    .trim()
    .min(10, 'Enter a valid 10-digit Indian mobile number.')
    .max(18)
    .refine((value) => {
      const digits = value.replace(/\D/g, '');
      const normalized = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
      return /^[6-9]\d{9}$/.test(normalized);
    }, 'Enter a valid 10-digit Indian mobile number.'),
  line1: z.string().trim().min(3, 'Enter your house or building name.').max(180),
  line2: z.string().trim().max(180).optional().default(''),
  landmark: z.string().trim().max(180).optional().default(''),
  city: z.string().trim().min(2, 'Enter your city.').max(100),
  state: z.string().trim().min(2, 'Select or enter your state.').max(100),
  postalCode: indianPostalCodeSchema,
  countryCode: z.literal('IN').default('IN'),
  isDefault: z.boolean().optional().default(false),
});

export type CustomerAddressInput = z.infer<typeof customerAddressInputSchema>;

export const paymentMethodSchema = z.enum(['razorpay']);

export const contactEnquiryInputSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(100),
  email: z.string().trim().pipe(z.email('Enter a valid email address.').max(254)).transform((email) => email.toLowerCase()),
  message: z.string().trim().min(5, 'Enter a short message (at least 5 characters).').max(3000),
});

export const contactEnquiryUpdateSchema = z.object({
  status: z.enum(['new', 'in-progress', 'resolved']),
  adminNote: z.string().trim().max(500).optional(),
});

export const newsletterEmailSchema = z
  .string()
  .trim()
  .pipe(z.email('Enter a valid email address, such as you@example.com.').max(254))
  .refine((value) => {
    const [local, domain] = value.split('@');
    if (!local || !domain || local.length > 64 || value.includes('..')) return false;
    const labels = domain.split('.');
    return labels.length >= 2 && labels.every((label) => label.length > 0 && !label.startsWith('-') && !label.endsWith('-')) && labels[labels.length - 1].length >= 2;
  }, 'Enter a valid email address, such as you@example.com.')
  .transform((email) => email.toLowerCase());

export const newsletterSubscribeInputSchema = z.object({
  email: newsletterEmailSchema,
  source: z.enum(['home', 'footer', 'home_notes_from_hive']).default('home_notes_from_hive'),
  website: z.string().max(200).optional(),
});

export const newsletterBroadcastInputSchema = z.object({
  subject: z.string().trim().min(3, 'Enter an email subject (at least 3 characters).').max(140),
  headline: z.string().trim().min(3, 'Enter an email headline.').max(140),
  body: z.string().trim().min(10, 'Write at least 10 characters for your message.').max(4000),
  highlightTitle: z.string().trim().max(120).optional().default(''),
  highlightBody: z.string().trim().max(600).optional().default(''),
  offerCode: z.string().trim().max(40).optional().default(''),
  ctaLabel: z.string().trim().max(60).optional().default('Shop The Bee Basket'),
  ctaUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .default('')
    .refine(
      (value) => !value || /^https?:\/\//i.test(value),
      'CTA URL must start with http:// or https://',
    ),
  testEmail: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine(
      (value) => !value || newsletterEmailSchema.safeParse(value).success,
      'Enter a valid test email address.',
    ),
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
export type ContactEnquiryInput = z.infer<typeof contactEnquiryInputSchema>;
export type ContactEnquiryUpdateInput = z.infer<typeof contactEnquiryUpdateSchema>;
export type NewsletterSubscribeInput = z.infer<typeof newsletterSubscribeInputSchema>;
export type NewsletterBroadcastInput = z.infer<typeof newsletterBroadcastInputSchema>;
