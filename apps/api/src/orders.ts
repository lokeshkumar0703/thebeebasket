import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { createOrderInputSchema, paymentMethodSchema, shippingAddressSchema } from '@thebeebasket/validation';
import type { OrderStatus, PackSize, PaymentMethod, PaymentStatus } from '@thebeebasket/types';
import type {
  OrderStatus as PrismaOrderStatus,
  PackSize as PrismaPackSize,
  PaymentMethod as PrismaPaymentMethod,
  PaymentStatus as PrismaPaymentStatus,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { z } from 'zod';
import { requireAdmin, requireCustomer } from './auth.js';
import type { CustomerRecord } from './customer-record.js';
import { hiddenProductIds, StockConflict } from './database.js';
import { getPrismaClient } from './prisma.js';
import { paise, PaymentError, cancellationPolicy, refundTimeline, refundableBalance } from './payment-rules.js';
import { razorpay, testCredentials, type ProviderPayment } from './razorpay.js';
import { serial, recordCapture, reconcileOrder, reserveRefund, processRefund, processPaymentWork } from './payment-lifecycle.js';

export const ordersRouter = Router();
const orderStatuses = ['order-placed', 'confirmed', 'packed', 'shipped', 'out-for-delivery', 'delivered', 'cancelled'] as const;
const razorpayHoldLifetimeMs = 20 * 60 * 1000;
const statusUpdateSchema = z.object({
  status: z.enum(orderStatuses),
  note: z.string().trim().max(240).optional(),
  courierName: z.string().trim().max(100).optional(),
  trackingNumber: z.string().trim().max(100).optional(),
  trackingUrl: z.union([z.url({ protocol: /^https?$/ }).max(500), z.literal('')]).optional(),
});
const customerOrderSchema = z.object({
  lines: createOrderInputSchema.shape.lines,
  phone: z
    .string()
    .trim()
    .min(8)
    .max(18)
    .refine(
      (value) => value.replace(/\D/g, '').length >= 8,
      'Enter a valid phone number.',
    )
    .optional(),
  recipientName: z.string().trim().min(2).max(100).optional(),
  addressId: z.string().trim().min(1).max(100).optional(),
  shippingAddress: shippingAddressSchema.optional(),
  expectedSubtotalPaise: z.number().int().positive().max(999999999999).optional(),
  paymentMethod: paymentMethodSchema.optional().default('razorpay'),
});
const razorpayVerifySchema = z.object({
  razorpayOrderId: z.string().trim().min(5).max(100),
  razorpayPaymentId: z.string().trim().min(5).max(100),
  razorpaySignature: z.string().trim().min(16).max(200),
});
const razorpayCancelSchema = z.object({
  razorpayOrderId: z.string().trim().min(5).max(100),
});
const orderStatusToPrisma: Record<OrderStatus, PrismaOrderStatus> = {
  'order-placed': 'orderPlaced',
  confirmed: 'confirmed',
  packed: 'packed',
  shipped: 'shipped',
  'out-for-delivery': 'outForDelivery',
  delivered: 'delivered',
  cancelled: 'cancelled',
};
const orderStatusFromPrisma: Record<PrismaOrderStatus, OrderStatus> = {
  orderPlaced: 'order-placed',
  confirmed: 'confirmed',
  packed: 'packed',
  shipped: 'shipped',
  outForDelivery: 'out-for-delivery',
  delivered: 'delivered',
  cancelled: 'cancelled',
};
function toPaymentMethod(value: PrismaPaymentMethod): PaymentMethod {
  return value === 'cod' ? 'cod' : 'razorpay';
}
function toPaymentStatus(value: PrismaPaymentStatus): PaymentStatus {
  switch (value) {
    case 'codPending': return 'cod-pending';
    case 'notConfigured':
      return 'not-configured';
    case 'pending':
      return 'pending';
    case 'paid':
      return 'paid';
    case 'failed':
      return 'failed';
    case 'refunded':
      return 'refunded';
    default:
      return 'pending';
  }
}
const packSizeFromPrisma: Record<PrismaPackSize, PackSize> = {
  g250: '250g',
  g500: '500g',
  kg1: '1kg',
};
const orderInclude = {
  lines: { orderBy: { position: 'asc' as const } },
  statusHistory: { orderBy: { position: 'asc' as const } },
} as const;

function mapShipment(order: {
  courierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
}) {
  if (!order.courierName && !order.trackingNumber && !order.trackingUrl) {
    return undefined;
  }
  return {
    courierName: order.courierName ?? undefined,
    trackingNumber: order.trackingNumber ?? undefined,
    trackingUrl: order.trackingUrl ?? undefined,
  };
}

function mapOrderLine(line: {
  productId: string;
  variantId: string;
  productName: string;
  sku: string;
  packSize: PrismaPackSize;
  quantity: number;
  unitPrice: { toNumber(): number };
}) {
  return {
    productId: line.productId,
    variantId: line.variantId,
    productName: line.productName,
    sku: line.sku,
    packSize: packSizeFromPrisma[line.packSize],
    quantity: line.quantity,
    unitPrice: line.unitPrice.toNumber(),
  };
}

function mapStatusEvent(event: {
  status: PrismaOrderStatus;
  occurredAt: Date;
  note: string | null;
}) {
  return {
    status: orderStatusFromPrisma[event.status],
    occurredAt: event.occurredAt.toISOString(),
    note: event.note ?? undefined,
  };
}

function mapAdminOrder(order: {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string;
  shippingRecipientName: string | null;
  shippingLine1: string;
  shippingLine2: string | null;
  shippingLandmark: string | null;
  shippingCity: string;
  shippingState: string;
  shippingPostalCode: string;
  shippingCountryCode: string;
  subtotal: { toNumber(): number };
  currency: string;
  paymentMethod: PrismaPaymentMethod;
  paymentStatus: PrismaPaymentStatus;
  status: PrismaOrderStatus;
  courierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
  lines: Parameters<typeof mapOrderLine>[0][];
  statusHistory: Parameters<typeof mapStatusEvent>[0][];
}) {
  const shipment = mapShipment(order);
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    customer: {
      name: order.customerName,
      email: order.customerEmail ?? undefined,
      phone: order.customerPhone,
    },
    shippingAddress: {
      ...(order.shippingRecipientName ? { recipientName: order.shippingRecipientName } : {}),
      line1: order.shippingLine1,
      line2: order.shippingLine2 ?? undefined,
      ...(order.shippingLandmark ? { landmark: order.shippingLandmark } : {}),
      city: order.shippingCity,
      state: order.shippingState,
      postalCode: order.shippingPostalCode,
      countryCode: order.shippingCountryCode.trim(),
    },
    lines: order.lines.map(mapOrderLine),
    subtotal: order.subtotal.toNumber(),
    currency: order.currency.trim(),
    paymentMethod: toPaymentMethod(order.paymentMethod),
    paymentStatus: toPaymentStatus(order.paymentStatus),
    status: orderStatusFromPrisma[order.status],
    statusHistory: order.statusHistory.map(mapStatusEvent),
    ...(shipment ? { shipment } : {}),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

function mapCustomerOrder(order: {
  orderNumber: string;
  trackingToken: string;
  status: PrismaOrderStatus;
  paymentMethod: PrismaPaymentMethod;
  paymentStatus: PrismaPaymentStatus;
  subtotal: { toNumber(): number };
  currency: string;
  createdAt: Date;
  updatedAt: Date;
  courierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  shippingRecipientName: string | null;
  shippingLine1: string;
  shippingLine2: string | null;
  shippingLandmark: string | null;
  shippingCity: string;
  shippingState: string;
  shippingPostalCode: string;
  shippingCountryCode: string;
  lines: Parameters<typeof mapOrderLine>[0][];
  statusHistory: Parameters<typeof mapStatusEvent>[0][];
}) {
  const shipment = mapShipment(order);
  return {
    orderNumber: order.orderNumber,
    trackingToken: order.trackingToken,
    status: orderStatusFromPrisma[order.status],
    paymentMethod: toPaymentMethod(order.paymentMethod),
    paymentStatus: toPaymentStatus(order.paymentStatus),
    ...(order.razorpayOrderId ? { razorpayOrderId: order.razorpayOrderId } : {}),
    ...(order.razorpayPaymentId ? { razorpayPaymentId: order.razorpayPaymentId } : {}),
    subtotal: order.subtotal.toNumber(),
    currency: order.currency.trim(),
    shippingAddress: {
      ...(order.shippingRecipientName ? { recipientName: order.shippingRecipientName } : {}),
      line1: order.shippingLine1,
      ...(order.shippingLine2 ? { line2: order.shippingLine2 } : {}),
      ...(order.shippingLandmark ? { landmark: order.shippingLandmark } : {}),
      city: order.shippingCity,
      state: order.shippingState,
      postalCode: order.shippingPostalCode,
      countryCode: order.shippingCountryCode.trim(),
    },
    lines: order.lines.map(mapOrderLine),
    statusHistory: order.statusHistory.map(mapStatusEvent),
    ...(shipment ? { shipment } : {}),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

type SaveOrderResult =
  | {
      error: { status: number; code: string; message: string };
    }
  | {
      data: {
        id: string;
        orderNumber: string;
        trackingToken: string;
        status: OrderStatus;
        paymentMethod: PaymentMethod;
        paymentStatus: PaymentStatus;
        subtotal: number;
        subtotalPaise: number;
        currency: 'INR';
        customer: { name: string; email?: string; phone: string };
        lines: ReturnType<typeof mapOrderLine>[];
        statusHistory: ReturnType<typeof mapStatusEvent>[];
        expiresAt?: string;
      };
    };

function verifySignature(payload: string | Buffer, signature: string, secret: string) {
  const expected = createHmac('sha256', secret).update(payload).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signature, 'utf8');
  return expectedBuf.length === actualBuf.length && timingSafeEqual(expectedBuf, actualBuf);
}

type ReservedOrder = {
  id: string;
  orderNumber: string;
  paymentStatus: PrismaPaymentStatus;
  lines: { productId: string; variantId: string; quantity: number }[];
};

async function reservedLines(transaction: Prisma.TransactionClient, order: ReservedOrder) {
  const movements = await transaction.inventoryMovement.findMany({
    where: { orderId: order.id, type: { in: ['reservation', 'reservationRelease', 'stockOut'] } },
    select: { type: true, variantId: true, quantity: true },
  });
  // Migrated preview orders predate inventory reservations.
  if (!movements.length && order.paymentStatus === 'notConfigured') return [];

  const quantities = new Map<string, number>();
  for (const line of order.lines) {
    quantities.set(line.variantId, (quantities.get(line.variantId) ?? 0) + line.quantity);
  }
  for (const movement of movements) {
    if (movement.type !== 'reservation') {
      throw new StockConflict('This reservation has already been released or shipped.');
    }
    quantities.set(movement.variantId, (quantities.get(movement.variantId) ?? 0) + movement.quantity);
  }
  if (!order.lines.length || [...quantities.values()].some((quantity) => quantity !== 0)) {
    throw new StockConflict('Order lines and stock reservations disagree. Review inventory before continuing.');
  }
  return order.lines;
}

async function releaseOrderReservationsInTx(
  transaction: Prisma.TransactionClient,
  order: ReservedOrder,
  actorId: string,
  reason: string,
) {
  const lines = await reservedLines(transaction, order);
  const now = new Date();
  for (const line of lines) {
    const variant = await transaction.productVariant.findUnique({
      where: { id: line.variantId },
    });
    if (!variant || variant.productId !== line.productId || variant.stockReserved < line.quantity) {
      throw new StockConflict('The reserved stock does not match this order. Review inventory before cancellation.');
    }
    const releaseQty = line.quantity;
    const previousAvailable = variant.stockAvailable;
    const nextReserved = variant.stockReserved - releaseQty;
    const nextAvailable = variant.stockOnHand - nextReserved;
    await transaction.productVariant.update({
      where: { id: variant.id },
      data: { stockReserved: nextReserved, stockAvailable: nextAvailable },
    });
    await transaction.inventoryMovement.create({
      data: {
        id: randomUUID(),
        productId: line.productId,
        variantId: line.variantId,
        type: 'reservationRelease',
        quantity: releaseQty,
        previousStock: previousAvailable,
        newStock: nextAvailable,
        reason: `${reason} (${order.orderNumber})`,
        actorId,
        orderId: order.id,
        createdAt: now,
      },
    });
  }
}

async function consumeOrderReservationsOnShipInTx(
  transaction: Prisma.TransactionClient,
  order: ReservedOrder,
) {
  const lines = await reservedLines(transaction, order);
  const now = new Date();
  for (const line of lines) {
    const variant = await transaction.productVariant.findUnique({
      where: { id: line.variantId },
    });
    if (!variant || variant.productId !== line.productId || variant.stockReserved < line.quantity) {
      throw new StockConflict('The reserved stock does not match this order. Review inventory before shipping.');
    }
    const deductQty = line.quantity;
    const nextOnHand = variant.stockOnHand - deductQty;
    const nextReserved = variant.stockReserved - deductQty;
    const nextAvailable = nextOnHand - nextReserved;
    await transaction.productVariant.update({
      where: { id: variant.id },
      data: {
        stockOnHand: nextOnHand,
        stockReserved: nextReserved,
        stockAvailable: nextAvailable,
      },
    });
    await transaction.inventoryMovement.create({
      data: {
        id: randomUUID(),
        productId: line.productId,
        variantId: line.variantId,
        type: 'stockOut',
        quantity: -deductQty,
        previousStock: variant.stockOnHand,
        newStock: nextOnHand,
        reason: `Dispatched order ${order.orderNumber}`,
        actorId: 'local-admin',
        orderId: order.id,
        createdAt: now,
      },
    });
  }
}

export async function releaseExpiredRazorpayOrders() {
  const prisma = getPrismaClient();
  const expired = await prisma.order.findMany({
    where: {
      paymentMethod: 'razorpay',
      paymentStatus: 'pending',
      status: 'orderPlaced',
      paymentExpiresAt: { lte: new Date() },
    },
    select: { id: true },
  });
  for (const order of expired) {
    try {
      const candidate = await prisma.order.findUnique({ where: { id: order.id } });
      if (candidate?.razorpayOrderId) await reconcileOrder(order.id);
      await serial(async (transaction) => {
        const fresh = await transaction.order.findUnique({
          where: { id: order.id },
          include: {
            lines: { orderBy: { position: 'asc' }, select: { productId: true, variantId: true, quantity: true } },
            statusHistory: { select: { id: true } },
          },
        });
        if (!fresh || fresh.paymentStatus !== 'pending' || fresh.status !== 'orderPlaced') return;
        await releaseOrderReservationsInTx(transaction, fresh, 'system', 'Razorpay payment window expired');
        await transaction.order.update({
          where: { id: fresh.id },
          data: {
            status: 'cancelled',
            paymentStatus: 'failed',
            paymentExpiresAt: null,
            statusHistory: {
              create: {
                status: 'cancelled',
                occurredAt: new Date(),
                note: 'Online payment hold expired before completion.',
                position: fresh.statusHistory.length,
              },
            },
          },
        });
      });
    } catch (error) {
      console.error('Skipped releasing expired Razorpay order', order.id, error instanceof Error ? error.name : 'Unknown error');
    }
  }
}

async function saveOrder(
  input: z.infer<typeof customerOrderSchema>,
  registeredCustomer: CustomerRecord,
  orderId: string = randomUUID(),
): Promise<SaveOrderResult> {
  await releaseExpiredRazorpayOrders();
  return serial<SaveOrderResult>(
    async (transaction) => {
      const requestedIds = input.lines.map((line) => line.variantId);
      const variants = await transaction.productVariant.findMany({
        where: {
          id: { in: requestedIds },
          product: { visibility: 'published', id: { notIn: hiddenProductIds } },
        },
        include: { product: { select: { name: true } } },
      });
      const variantsById = new Map(variants.map((variant) => [variant.id, variant]));
      const lines = [];
      for (const requested of input.lines) {
        const variant = variantsById.get(requested.variantId);
        if (!variant) {
          return { error: { status: 409, code: 'ITEM_UNAVAILABLE', message: 'A selected product is no longer available. Refresh the shop and try again.' } };
        }
        if (variant.stockAvailable < requested.quantity) {
          return { error: { status: 409, code: 'INSUFFICIENT_STOCK', message: `${variant.product.name} (${packSizeFromPrisma[variant.packSize]}) has only ${variant.stockAvailable} available.` } };
        }
        lines.push({
          productId: variant.productId,
          variantId: variant.id,
          productName: variant.product.name,
          sku: variant.sku,
          packSize: variant.packSize,
          quantity: requested.quantity,
          unitPrice: Number(variant.price),
          unitPricePaise: paise(variant.price),
        });
      }

      const now = new Date();
      const customer = await transaction.customer.findFirst({
        where: { id: registeredCustomer.id, accountType: 'registered' },
      });
      if (!customer) {
        return { error: { status: 401, code: 'CUSTOMER_AUTH_REQUIRED', message: 'Sign in again before placing the order.' } };
      }

      let resolvedRecipientName = input.recipientName?.trim() || customer.name;
      let resolvedPhone = input.phone?.replace(/[^\d+]/g, '') ?? '';
      let resolvedAddress = input.shippingAddress;

      if (input.addressId) {
        const saved = await transaction.customerAddress.findFirst({
          where: { id: input.addressId, customerId: customer.id },
        });
        if (!saved) {
          return { error: { status: 404, code: 'ADDRESS_NOT_FOUND', message: 'The selected delivery address was not found. Choose or add an address and try again.' } };
        }
        resolvedRecipientName = saved.fullName;
        resolvedPhone = saved.phone;
        resolvedAddress = {
          line1: saved.line1,
          line2: saved.line2 ?? undefined,
          landmark: saved.landmark ?? undefined,
          city: saved.city,
          state: saved.state,
          postalCode: saved.postalCode,
          countryCode: 'IN',
        };
      }

      if (!resolvedAddress || resolvedPhone.replace(/\D/g, '').length < 8) {
        return { error: { status: 400, code: 'INVALID_ADDRESS', message: 'Provide a complete delivery address and mobile number before paying.' } };
      }

      const phone = resolvedPhone;
      const trackingToken = randomUUID();
      const orderNumber = `TB-${now.toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 6).toUpperCase()}`;
      const subtotalCents = lines.reduce(
        (sum, line) => sum + line.unitPricePaise * line.quantity,
        0,
      );
      if (subtotalCents > 999999999999) {
        return { error: { status: 400, code: 'ORDER_TOO_LARGE', message: 'Reduce the order total and try again.' } };
      }
      if (input.expectedSubtotalPaise !== undefined && input.expectedSubtotalPaise !== subtotalCents) {
        return {
          error: {
            status: 409,
            code: 'PRICE_CHANGED',
            message: `Product prices updated since your basket loaded. The current total is ₹${(subtotalCents / 100).toLocaleString('en-IN')}. Review your order summary and try again.`,
          },
        };
      }
      const subtotal = subtotalCents / 100;
      const expiresAt = new Date(now.getTime() + razorpayHoldLifetimeMs);

      const order = await transaction.order.create({
        data: {
          id: orderId,
          orderNumber,
          trackingToken,
          customerId: customer.id,
          customerName: customer.name,
          customerEmail: customer.email ?? null,
          customerPhone: phone,
          shippingRecipientName: resolvedRecipientName,
          shippingLine1: resolvedAddress.line1,
          shippingLine2: resolvedAddress.line2 ?? null,
          shippingLandmark: resolvedAddress.landmark ?? null,
          shippingCity: resolvedAddress.city,
          shippingState: resolvedAddress.state,
          shippingPostalCode: resolvedAddress.postalCode,
          shippingCountryCode: resolvedAddress.countryCode,
          subtotal,
          currency: 'INR',
          paymentMethod: 'razorpay',
          paymentStatus: 'pending',
          paymentExpiresAt: expiresAt,
          status: orderStatusToPrisma['order-placed'],
          createdAt: now,
          lines: {
            create: lines.map((line, position) => ({
              productId: line.productId,
              variantId: line.variantId,
              productName: line.productName,
              sku: line.sku,
              packSize: line.packSize,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              position,
            })),
          },
          statusHistory: {
            create: [{
              status: orderStatusToPrisma['order-placed'],
              occurredAt: now,
              note: 'Razorpay checkout started; stock held for 20 minutes.',
              position: 0,
            }],
          },
        },
        include: orderInclude,
      });

      for (const { variantId, quantity: qty } of input.lines) {
        const variant = variantsById.get(variantId)!;
        const nextReserved = variant.stockReserved + qty;
        const nextAvailable = variant.stockOnHand - nextReserved;
        const updated = await transaction.productVariant.updateMany({
          where: {
            id: variant.id,
            stockOnHand: variant.stockOnHand,
            stockReserved: variant.stockReserved,
            stockAvailable: { gte: qty },
          },
          data: {
            stockReserved: nextReserved,
            stockAvailable: nextAvailable,
          },
        });
        if (updated.count === 0) {
          throw new StockConflict('Stock changed while reserving your order. Please try again.');
        }
        await transaction.inventoryMovement.create({
          data: {
            id: randomUUID(),
            productId: variant.productId,
            variantId: variant.id,
            type: 'reservation',
            quantity: -qty,
            previousStock: variant.stockAvailable,
            newStock: nextAvailable,
            reason: `Reserved for order ${orderNumber}`,
            actorId: customer.id,
            orderId: order.id,
            createdAt: now,
          },
        });
      }

      return {
        data: {
          id: order.id,
          orderNumber: order.orderNumber,
          trackingToken: order.trackingToken,
          status: orderStatusFromPrisma[order.status],
          paymentMethod: toPaymentMethod(order.paymentMethod),
          paymentStatus: toPaymentStatus(order.paymentStatus),
          subtotal: order.subtotal.toNumber(),
          subtotalPaise: subtotalCents,
          currency: 'INR',
          customer: { name: customer.name, email: customer.email ?? undefined, phone },
          lines: order.lines.map(mapOrderLine),
          statusHistory: order.statusHistory.map(mapStatusEvent),
          ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}),
        },
      };
    },
  );
}

const razorpayCreateAttempts = new Map<string, { count: number; resetAt: number }>();
ordersRouter.post('/customer/razorpay', requireCustomer, async (request, response) => {
  const { key: keyId, secret: keySecret } = testCredentials();
  if (!keyId || !keySecret) {
    return response.status(503).json({
      error: {
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Online payments via Razorpay are not configured yet. Configure Razorpay keys and try again.',
      },
    });
  }
  const parsed = customerOrderSchema.safeParse({ ...request.body, paymentMethod: 'razorpay' });
  if (!parsed.success) {
    return response.status(400).json({ error: { code: 'INVALID_ORDER', message: parsed.error.issues[0]?.message ?? 'Check the order details.' } });
  }
  const customer = response.locals.customer as CustomerRecord;
  const rateKey = `${customer.id}:${request.ip || 'local'}`;
  const nowMs = Date.now();
  const attempt = razorpayCreateAttempts.get(rateKey);
  if (attempt && attempt.resetAt > nowMs && attempt.count >= 15) {
    return response.status(429).json({
      error: { code: 'ORDER_RATE_LIMITED', message: 'Too many checkout attempts. Please wait a few minutes and try again.' },
    });
  }
  razorpayCreateAttempts.set(
    rateKey,
    attempt && attempt.resetAt > nowMs
      ? { count: attempt.count + 1, resetAt: attempt.resetAt }
      : { count: 1, resetAt: nowMs + 15 * 60 * 1000 },
  );
  const fingerprint = createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex');
  const idempotencyKey = request.header('Idempotency-Key');
  if (idempotencyKey === undefined || !/^[a-zA-Z0-9_-]{1,128}$/.test(idempotencyKey)) {
    return response.status(400).json({ error: { code: 'INVALID_CHECKOUT_KEY', message: 'Invalid checkout identifier.' } });
  }
  const orderId = idempotencyKey
    ? createHash('sha256').update(JSON.stringify(['razorpay', customer.id, idempotencyKey])).digest('hex')
    : randomUUID();
  if (idempotencyKey) {
    const existing = await getPrismaClient().order.findUnique({ where: { id: orderId } });
    if (existing) {
      if (existing.checkoutFingerprint !== fingerprint || existing.customerId !== customer.id) {
        return response.status(409).json({ error: { code: 'CHECKOUT_CONFLICT', message: 'This checkout attempt is already in progress.' } });
      }
      if (existing.paymentStatus === 'pending' && existing.razorpayOrderId && (!existing.paymentExpiresAt || existing.paymentExpiresAt > new Date())) {
        return response.status(200).json({
          data: {
            orderNumber: existing.orderNumber,
            trackingToken: existing.trackingToken,
            razorpayOrderId: existing.razorpayOrderId,
            amountPaise: paise(existing.subtotal),
            currency: 'INR',
            keyId,
            expiresAt: existing.paymentExpiresAt?.toISOString(),
            customer: { name: existing.customerName, email: existing.customerEmail ?? undefined, phone: existing.customerPhone },
          },
        });
      }
      if (existing.status === 'cancelled' && existing.paymentStatus === 'failed') return response.status(409).json({ error: { code: 'PAYMENT_HOLD_EXPIRED', message: 'This unpaid checkout expired. Review your basket and try again.' } });
      return response.status(409).json({ error: { code: 'DUPLICATE_ORDER', message: 'This order attempt was already submitted. Check your order history or refresh to try again.' } });
    }
  }
  const activePendingCount = await getPrismaClient().order.count({
    where: {
      customerId: customer.id,
      paymentMethod: 'razorpay',
      paymentStatus: 'pending',
      status: 'orderPlaced',
      paymentExpiresAt: { gt: new Date() },
    },
  });
  if (activePendingCount >= 2) {
    return response.status(429).json({
      error: {
        code: 'TOO_MANY_PENDING_ORDERS',
        message: 'You already have pending unpaid checkouts. Complete or cancel them before starting another.',
      },
    });
  }
  const result = await saveOrder(parsed.data, customer, orderId);

  if ('error' in result) {
    return response.status(result.error.status).json({ error: { code: result.error.code, message: result.error.message } });
  }

  const orderData = result.data;
  await getPrismaClient().order.update({ where: { id: orderData.id }, data: { checkoutFingerprint: fingerprint } });
  try {
    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: orderData.subtotalPaise,
        currency: 'INR',
        receipt: orderData.orderNumber,
        notes: {
          orderNumber: orderData.orderNumber,
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const rzpBody = await rzpResponse.json() as { id?: string; error?: { description?: string } };
    if (!rzpResponse.ok || !rzpBody.id) {
      throw new Error(rzpBody.error?.description ?? 'Razorpay order creation failed.');
    }

    await getPrismaClient().order.update({
      where: { id: orderData.id },
      data: { razorpayOrderId: rzpBody.id },
    });

    return response.status(201).json({
      data: {
        orderNumber: orderData.orderNumber,
        trackingToken: orderData.trackingToken,
        razorpayOrderId: rzpBody.id,
        amountPaise: orderData.subtotalPaise,
        currency: 'INR',
        keyId,
        expiresAt: orderData.expiresAt,
        customer: orderData.customer,
      },
    });
  } catch {
    try {
      await serial(async (transaction) => {
        const fresh = await transaction.order.findUnique({
          where: { id: orderData.id },
          include: {
            lines: { orderBy: { position: 'asc' }, select: { productId: true, variantId: true, quantity: true } },
            statusHistory: { select: { id: true } },
          },
        });
        if (!fresh || fresh.status === 'cancelled') return;
        await releaseOrderReservationsInTx(transaction, fresh, 'system', 'Razorpay order creation failed');
        await transaction.order.update({
          where: { id: fresh.id },
          data: {
            status: 'cancelled',
            paymentStatus: 'failed',
            paymentExpiresAt: null,
            statusHistory: {
              create: {
                status: 'cancelled',
                occurredAt: new Date(),
                note: 'Payment gateway could not initialize.',
                position: fresh.statusHistory.length,
              },
            },
          },
        });
      });
    } catch (rollbackError) {
      console.error('Failed rolling back uninitialized Razorpay order', orderData.id, rollbackError instanceof Error ? rollbackError.name : 'Unknown error');
    }

    return response.status(502).json({
      error: {
        code: 'RAZORPAY_UNAVAILABLE',
        message: 'Could not start online payment. Please try again shortly.',
      },
    });
  }
});

ordersRouter.post('/customer/razorpay/verify', requireCustomer, async (request, response) => {
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) {
    return response.status(503).json({
      error: { code: 'RAZORPAY_NOT_CONFIGURED', message: 'Razorpay is not configured.' },
    });
  }
  const parsed = razorpayVerifySchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: { code: 'INVALID_PAYMENT_PROOF', message: 'Missing or invalid payment verification details.' },
    });
  }
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = parsed.data;
  if (!verifySignature(`${razorpayOrderId}|${razorpayPaymentId}`, razorpaySignature, keySecret)) {
    return response.status(400).json({
      error: { code: 'INVALID_PAYMENT_SIGNATURE', message: 'Payment signature could not be verified.' },
    });
  }
  const customer = response.locals.customer as CustomerRecord;
  const owned = await getPrismaClient().order.findFirst({ where: { razorpayOrderId, customerId: customer.id } });
  if (!owned) throw new PaymentError(404, 'ORDER_NOT_FOUND', 'Matching order not found.');
  const payment = await razorpay<ProviderPayment>(`/payments/${encodeURIComponent(razorpayPaymentId)}`);
  if (payment.id !== razorpayPaymentId) throw new PaymentError(409, 'PAYMENT_MISMATCH', 'Payment reference mismatch.');
  await recordCapture(payment);
  const confirmedOrder = await getPrismaClient().order.findUniqueOrThrow({ where: { id: owned.id }, include: orderInclude });
  return response.json({
    data: {
      orderNumber: confirmedOrder.orderNumber,
      trackingToken: confirmedOrder.trackingToken,
      status: orderStatusFromPrisma[confirmedOrder.status],
      paymentMethod: toPaymentMethod(confirmedOrder.paymentMethod),
      paymentStatus: toPaymentStatus(confirmedOrder.paymentStatus),
      subtotal: confirmedOrder.subtotal.toNumber(),
      currency: 'INR',
      customer: { name: confirmedOrder.customerName },
      shippingAddress: {
        ...(confirmedOrder.shippingRecipientName ? { recipientName: confirmedOrder.shippingRecipientName } : {}),
        line1: confirmedOrder.shippingLine1,
        ...(confirmedOrder.shippingLine2 ? { line2: confirmedOrder.shippingLine2 } : {}),
        ...(confirmedOrder.shippingLandmark ? { landmark: confirmedOrder.shippingLandmark } : {}),
        city: confirmedOrder.shippingCity,
        state: confirmedOrder.shippingState,
        postalCode: confirmedOrder.shippingPostalCode,
        countryCode: confirmedOrder.shippingCountryCode.trim(),
      },
      lines: confirmedOrder.lines.map(mapOrderLine),
      statusHistory: confirmedOrder.statusHistory.map(mapStatusEvent),
    },
  });
});

ordersRouter.post('/customer/razorpay/cancel', requireCustomer, async (request, response) => {
  const parsed = razorpayCancelSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ error: { code: 'INVALID_ORDER', message: 'Provide a valid Razorpay order ID.' } });
  }
  const customer = response.locals.customer as CustomerRecord;
  const owned = await getPrismaClient().order.findFirst({ where: { razorpayOrderId: parsed.data.razorpayOrderId, customerId: customer.id } });
  if (!owned) throw new PaymentError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  await reconcileOrder(owned.id);
  await serial(async (transaction) => {
    const order = await transaction.order.findFirst({
      where: {
        razorpayOrderId: parsed.data.razorpayOrderId,
        customerId: customer.id,
        paymentStatus: 'pending',
      },
      include: {
        lines: { orderBy: { position: 'asc' }, select: { productId: true, variantId: true, quantity: true } },
        statusHistory: { select: { id: true } },
      },
    });
    if (!order) throw new PaymentError(409, 'POLICY_REVIEW_REQUIRED', cancellationPolicy);
    await releaseOrderReservationsInTx(transaction, order, customer.id, 'Customer cancelled online payment');
    await transaction.order.update({
      where: { id: order.id },
      data: {
        status: 'cancelled',
        paymentStatus: 'failed',
        paymentExpiresAt: null,
        statusHistory: {
          create: {
            status: 'cancelled',
            occurredAt: new Date(),
            note: 'Payment was cancelled before completion.',
            position: order.statusHistory.length,
          },
        },
      },
    });
  });
  return response.json({ data: { cancelled: true } });
});

ordersRouter.post('/customer/razorpay/webhook', async (request, response) => {
  testCredentials();
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return response.status(503).json({ error: { code: 'WEBHOOK_NOT_CONFIGURED', message: 'Webhook secret is not configured.' } });
  }
  const signature = request.header('x-razorpay-signature') ?? '';
  const rawBody = (request as Request & { rawBody?: Buffer }).rawBody;
  const previousSecret = process.env.RAZORPAY_WEBHOOK_PREVIOUS_SECRET?.trim();
  if (!signature || !rawBody || !(verifySignature(rawBody, signature, webhookSecret) || (previousSecret && verifySignature(rawBody, signature, previousSecret)))) {
    return response.status(400).json({ error: { code: 'INVALID_WEBHOOK_SIGNATURE', message: 'Invalid signature.' } });
  }
  const body = request.body as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string } }; order?: { entity?: { id?: string } }; refund?: { entity?: { id?: string } } } };
  if (typeof body.event !== 'string' || body.event.length > 80) throw new PaymentError(400, 'INVALID_WEBHOOK', 'Invalid event.');
  if (!['payment.captured', 'order.paid', 'payment.authorized', 'payment.failed', 'refund.created', 'refund.processed', 'refund.failed'].includes(body.event)) return response.json({ received: true });
  const digest = createHash('sha256').update(rawBody).digest('hex');
  const id = request.header('x-razorpay-event-id') || digest;
  if (id.length > 200) throw new PaymentError(400, 'INVALID_EVENT_ID', 'Invalid event identifier.');
  const paymentId = body.payload?.payment?.entity?.id;
  const orderId = body.payload?.order?.entity?.id ?? body.payload?.payment?.entity?.order_id;
  const refundId = body.payload?.refund?.entity?.id;
  for (const value of [paymentId, orderId, refundId]) if (value !== undefined && (typeof value !== 'string' || !/^[a-zA-Z0-9_]{1,100}$/.test(value))) throw new PaymentError(400, 'INVALID_WEBHOOK', 'Invalid entity reference.');
  if (!paymentId && !orderId && !refundId) throw new PaymentError(400, 'INVALID_WEBHOOK', 'Missing entity reference.');
  const saved = await getPrismaClient().paymentWebhook.upsert({ where: { id }, create: { id, digest, event: body.event, paymentId, orderId, refundId }, update: {} });
  if (saved.digest !== digest) throw new PaymentError(409, 'EVENT_CONFLICT', 'Event identifier reused with different content.');
  void processPaymentWork().catch(() => undefined);
  return response.json({ received: true });
});

const refundRequestSchema = z.object({ amountPaise: z.union([z.number().int().min(100).max(2147483647), z.literal('remaining')]), reason: z.string().trim().min(10).max(240), requestKey: z.string().regex(/^[a-zA-Z0-9_-]{10,100}$/) });

ordersRouter.get('/:audience/:reference/payments', async (request, response, next) => {
  const guard = request.params.audience === 'admin' ? requireAdmin : request.params.audience === 'customer' ? requireCustomer : null;
  if (!guard) return next();
  return guard(request, response, async () => {
    try {
      const order = await getPrismaClient().order.findFirst({ where: request.params.audience === 'admin' ? { id: String(request.params.reference) } : { orderNumber: String(request.params.reference), customerId: (response.locals.customer as CustomerRecord).id }, include: { refunds: { orderBy: { createdAt: 'asc' } } } });
      if (!order) throw new PaymentError(404, 'ORDER_NOT_FOUND', 'Order not found.');
      const admin = request.params.audience === 'admin';
      return response.json({ data: { status: order.status, paymentStatus: order.paymentStatus, totalPaise: paise(order.subtotal), remainingPaise: refundableBalance(paise(order.subtotal), order.refunds), paymentReview: order.paymentReview, canCancel: order.status === 'orderPlaced' && order.paymentStatus === 'pending', policy: cancellationPolicy, timeline: refundTimeline, refunds: order.refunds.map(r => ({ id: r.id, amountPaise: r.amountPaise, status: r.status, providerId: r.providerId, bankReference: r.bankReference, createdAt: r.createdAt, ...(admin ? { reason: r.reason, actor: r.actor, lastError: r.lastError } : {}) })) } });
    } catch (error) { next(error); }
  });
});

ordersRouter.post('/customer/:orderNumber/reconcile', requireCustomer, async (request, response) => {
  const order = await getPrismaClient().order.findFirst({ where: { orderNumber: String(request.params.orderNumber), customerId: (response.locals.customer as CustomerRecord).id } });
  if (!order) throw new PaymentError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  await reconcileOrder(order.id);
  return response.json({ data: { reconciled: true } });
});

ordersRouter.post('/customer/:orderNumber/cancel', requireCustomer, async (request, response) => {
  const reason = z.string().trim().min(3).max(200).parse(request.body.reason);
  const customerId = (response.locals.customer as CustomerRecord).id;
  const owned = await getPrismaClient().order.findFirst({ where: { orderNumber: String(request.params.orderNumber), customerId } });
  if (!owned) throw new PaymentError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  if (owned.status === 'cancelled') return response.json({ data: { cancelled: true } });
  if (owned.razorpayOrderId) await reconcileOrder(owned.id);
  await serial(async tx => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: owned.id }, include: orderInclude });
    if (order.status === 'cancelled') return;
    if (order.paymentStatus !== 'pending' || order.status !== 'orderPlaced') throw new PaymentError(409, 'POLICY_REVIEW_REQUIRED', cancellationPolicy);
    await releaseOrderReservationsInTx(tx, order, customerId, 'Unpaid checkout cancelled');
    await tx.order.update({ where: { id: order.id }, data: { status: 'cancelled', paymentStatus: 'failed', paymentExpiresAt: null, statusHistory: { create: { status: 'cancelled', occurredAt: new Date(), position: order.statusHistory.length, note: reason } } } });
  });
  return response.json({ data: { cancelled: true } });
});

ordersRouter.post('/admin/:id/refunds', requireAdmin, async (request, response) => {
  testCredentials();
  const parsed = refundRequestSchema.safeParse(request.body);
  if (!parsed.success) throw new PaymentError(400, 'INVALID_REFUND', 'Provide a valid amount, request key and documented exception reason (10-240 characters).');
  const id = String(request.params.id);
  await reconcileOrder(id);
  const input = parsed.data;
  const refund = await serial(tx => reserveRefund(tx, id, input.amountPaise, input.requestKey, input.reason, String(response.locals.adminEmail)));
  const data = await processRefund(refund.id);
  return response.status(data.status === 'processed' ? 200 : 202).json({ data });
});

ordersRouter.post('/admin/:id/reconcile', requireAdmin, async (request, response) => {
  await reconcileOrder(String(request.params.id));
  const refunds = await getPrismaClient().paymentRefund.findMany({ where: { orderId: String(request.params.id), status: 'queued' } });
  for (const refund of refunds) await processRefund(refund.id);
  return response.json({ data: { reconciled: true } });
});

ordersRouter.get('/customer', requireCustomer, async (_request, response) => {
  await releaseExpiredRazorpayOrders();
  const customer = response.locals.customer as CustomerRecord;
  const orders = await getPrismaClient().order.findMany({
    where: { customerId: customer.id },
    include: orderInclude,
    orderBy: { createdAt: 'desc' },
  });
  return response.json({ data: orders.map(mapCustomerOrder), source: 'customer-account' });
});

ordersRouter.get('/admin', requireAdmin, async (_request, response) => {
  await releaseExpiredRazorpayOrders();
  const orders = await getPrismaClient().order.findMany({
    include: orderInclude,
    orderBy: { createdAt: 'desc' },
  });
  return response.json({
    data: orders.map(mapAdminOrder),
    source: 'local-database',
  });
});

ordersRouter.get('/admin/customers', requireAdmin, async (_request, response) => {
  const customers = await getPrismaClient().customer.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      accountType: true,
      createdAt: true,
      updatedAt: true,
      orders: {
        select: { orderNumber: true, status: true, paymentStatus: true, subtotal: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });
  return response.json({
    data: customers.map((customer) => {
      const activeOrders = customer.orders.filter(
        (order) => order.status !== 'cancelled' && order.paymentStatus !== 'failed',
      );
      return {
        id: customer.id,
        name: customer.name,
        email: customer.email ?? undefined,
        phone: customer.phone ?? '',
        accountType: customer.accountType,
        createdAt: customer.createdAt.toISOString(),
        orderCount: activeOrders.length,
        totalSpend: activeOrders.reduce((sum, order) => sum + Number(order.subtotal), 0),
        latestOrder: customer.orders[0]
          ? {
              orderNumber: customer.orders[0].orderNumber,
              status: orderStatusFromPrisma[customer.orders[0].status],
              createdAt: customer.orders[0].createdAt.toISOString(),
            }
          : undefined,
      };
    }),
    source: 'local-database',
  });
});

ordersRouter.patch('/admin/:id/status', requireAdmin, async (request, response) => {
  const parsed = statusUpdateSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Choose a valid order status.' } });

  if (parsed.data.status === 'cancelled') {
    const candidate = await getPrismaClient().order.findUnique({ where: { id: String(request.params.id) } });
    if (candidate?.razorpayOrderId) await reconcileOrder(candidate.id);
  }
  const result = await serial(async (transaction) => {
    const order = await transaction.order.findUnique({
      where: { id: String(request.params.id) },
      include: {
        lines: { orderBy: { position: 'asc' }, select: { productId: true, variantId: true, quantity: true } },
        statusHistory: { orderBy: { position: 'asc' } },
      },
    });
    if (!order) return { error: { status: 404, code: 'ORDER_NOT_FOUND', message: 'Order not found.' } } as const;

    if (order.status === 'cancelled' && parsed.data.status === 'cancelled') return { data: { id: order.id, status: 'cancelled', updatedAt: order.updatedAt.toISOString() } } as const;
    const currentStatus = orderStatusFromPrisma[order.status];
    if (currentStatus === 'delivered' || currentStatus === 'cancelled') {
      return { error: { status: 409, code: 'ORDER_FINALIZED', message: `Orders that are ${currentStatus} cannot be changed.` } } as const;
    }
    const currentIndex = orderStatuses.indexOf(currentStatus);
    const nextIndex = orderStatuses.indexOf(parsed.data.status);
    if (parsed.data.status !== 'cancelled' && nextIndex < currentIndex) {
      return { error: { status: 409, code: 'STATUS_CANNOT_MOVE_BACK', message: 'Order status cannot move backward.' } } as const;
    }
    if (parsed.data.status === 'cancelled' && ['shipped', 'out-for-delivery', 'delivered'].includes(currentStatus)) {
      return { error: { status: 409, code: 'ORDER_ALREADY_DISPATCHED', message: 'Dispatched orders cannot be cancelled here.' } } as const;
    }

    if (parsed.data.status !== 'cancelled' && parsed.data.status !== currentStatus) {
      if (order.paymentMethod === 'razorpay' && order.paymentStatus !== 'paid') {
        return { error: { status: 409, code: 'PAYMENT_REQUIRED', message: 'Wait for payment confirmation before fulfillment.' } } as const;
      }
      const dispatch = orderStatuses.indexOf('shipped');
      if (currentIndex < dispatch && nextIndex > dispatch) {
        return { error: { status: 409, code: 'SHIPMENT_REQUIRED', message: 'Mark the order as shipped before delivery.' } } as const;
      }
    }

    const shipmentUpdate = {
      courierName: parsed.data.courierName || order.courierName || undefined,
      trackingNumber: parsed.data.trackingNumber || order.trackingNumber || undefined,
      trackingUrl:
        parsed.data.trackingUrl !== undefined
          ? parsed.data.trackingUrl || undefined
          : order.trackingUrl || undefined,
    };
    const shipmentChanged =
      shipmentUpdate.courierName !== (order.courierName ?? undefined) ||
      shipmentUpdate.trackingNumber !== (order.trackingNumber ?? undefined) ||
      shipmentUpdate.trackingUrl !== (order.trackingUrl ?? undefined);
    if (parsed.data.status === 'shipped' && (!shipmentUpdate.courierName || !shipmentUpdate.trackingNumber)) {
      return { error: { status: 400, code: 'SHIPMENT_DETAILS_REQUIRED', message: 'Add a courier name and tracking number before marking this order as shipped.' } } as const;
    }
    if (nextIndex === currentIndex && !shipmentChanged) {
      return { error: { status: 409, code: 'STATUS_UNCHANGED', message: 'Choose a new status or update shipment details.' } } as const;
    }

    const statusChanged = nextIndex !== currentIndex;
    if (statusChanged && parsed.data.status === 'cancelled') {
      if (!parsed.data.note || parsed.data.note.length < 10) throw new PaymentError(400, 'REASON_REQUIRED', 'Document the cancellation reason (at least 10 characters).');
      if (order.paymentStatus === 'paid') {
        testCredentials();
        const prior = await transaction.paymentRefund.findMany({ where: { orderId: order.id } });
        const remaining = refundableBalance(paise(order.subtotal), prior);
        if (remaining > 0) await reserveRefund(transaction, order.id, remaining, 'cancel:' + order.id, parsed.data.note, String(response.locals.adminEmail));
      }
      await releaseOrderReservationsInTx(transaction, order, 'local-admin', 'Order cancelled by admin');
    } else if (statusChanged && parsed.data.status === 'shipped') {
      await consumeOrderReservationsOnShipInTx(transaction, order);
    }
    const updated = await transaction.order.update({
      where: { id: order.id },
      data: {
        status: orderStatusToPrisma[parsed.data.status],
        ...(parsed.data.status === 'cancelled' && order.paymentStatus === 'pending'
          ? { paymentStatus: 'failed', paymentExpiresAt: null }
          : {}),
        ...(shipmentChanged || parsed.data.status === 'shipped'
          ? {
              courierName: shipmentUpdate.courierName ?? null,
              trackingNumber: shipmentUpdate.trackingNumber ?? null,
              trackingUrl: shipmentUpdate.trackingUrl ?? null,
            }
          : {}),
        ...(statusChanged
          ? {
              statusHistory: {
                create: {
                  status: orderStatusToPrisma[parsed.data.status],
                  occurredAt: new Date(),
                  note: parsed.data.note ?? null,
                  position: await transaction.orderStatusEvent.count({ where: { orderId: order.id } }),
                },
              },
            }
          : {}),
      },
    });
    const shipment = mapShipment(updated);
    return {
      data: {
        id: updated.id,
        status: orderStatusFromPrisma[updated.status],
        ...(shipment ? { shipment } : {}),
        updatedAt: updated.updatedAt.toISOString(),
      },
    } as const;
  });

  if ('error' in result && result.error) return response.status(result.error.status).json({ error: { code: result.error.code, message: result.error.message } });
  return response.json(result);
});

ordersRouter.get('/track/:token', async (request, response) => {
  const order = await getPrismaClient().order.findUnique({
    where: { trackingToken: request.params.token },
    include: orderInclude,
  });
  if (!order) return response.status(404).json({ error: { code: 'ORDER_NOT_FOUND', message: 'We could not find that order. Check the tracking link.' } });
  const fullOrder = mapAdminOrder(order);
  return response.json({
    data: {
      orderNumber: fullOrder.orderNumber,
      status: fullOrder.status,
      paymentMethod: fullOrder.paymentMethod,
      paymentStatus: fullOrder.paymentStatus,
      subtotal: fullOrder.subtotal,
      currency: fullOrder.currency,
      customer: { name: fullOrder.customer.name },
      deliveryLocation: {
        city: fullOrder.shippingAddress.city,
        state: fullOrder.shippingAddress.state,
      },
      lines: fullOrder.lines,
      statusHistory: fullOrder.statusHistory,
      ...(fullOrder.shipment ? { shipment: fullOrder.shipment } : {}),
      createdAt: fullOrder.createdAt,
      updatedAt: fullOrder.updatedAt,
    },
  });
});