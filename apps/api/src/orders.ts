import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { createOrderInputSchema } from '@thebeebasket/validation';
import type { OrderStatus, PackSize } from '@thebeebasket/types';
import type {
  OrderStatus as PrismaOrderStatus,
  PackSize as PrismaPackSize,
} from '../generated/prisma/enums.js';
import { z } from 'zod';
import { requireAdmin, requireCustomer } from './auth.js';
import type { CustomerRecord } from './customer-record.js';
import { getPrismaClient } from './prisma.js';

export const ordersRouter = Router();
const orderStatuses = ['order-placed', 'confirmed', 'packed', 'shipped', 'out-for-delivery', 'delivered'] as const;
const statusUpdateSchema = z.object({
  status: z.enum(orderStatuses),
  note: z.string().trim().max(240).optional(),
  courierName: z.string().trim().max(100).optional(),
  trackingNumber: z.string().trim().max(100).optional(),
  trackingUrl: z.union([z.url().max(500), z.literal('')]).optional(),
});
const customerOrderSchema = z.object({
  lines: createOrderInputSchema.shape.lines,
  phone: z.string().trim().min(8).max(18),
  shippingAddress: createOrderInputSchema.shape.shippingAddress,
});
const orderStatusToPrisma: Record<OrderStatus, PrismaOrderStatus> = {
  'order-placed': 'orderPlaced',
  confirmed: 'confirmed',
  packed: 'packed',
  shipped: 'shipped',
  'out-for-delivery': 'outForDelivery',
  delivered: 'delivered',
};
const orderStatusFromPrisma: Record<PrismaOrderStatus, OrderStatus> = {
  orderPlaced: 'order-placed',
  confirmed: 'confirmed',
  packed: 'packed',
  shipped: 'shipped',
  outForDelivery: 'out-for-delivery',
  delivered: 'delivered',
};
const packSizeToPrisma: Record<PackSize, PrismaPackSize> = {
  '250g': 'g250',
  '500g': 'g500',
  '1kg': 'kg1',
};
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
  shippingLine1: string;
  shippingLine2: string | null;
  shippingCity: string;
  shippingState: string;
  shippingPostalCode: string;
  shippingCountryCode: string;
  subtotal: { toNumber(): number };
  currency: string;
  paymentStatus: string;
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
      line1: order.shippingLine1,
      line2: order.shippingLine2 ?? undefined,
      city: order.shippingCity,
      state: order.shippingState,
      postalCode: order.shippingPostalCode,
      countryCode: order.shippingCountryCode.trim(),
    },
    lines: order.lines.map(mapOrderLine),
    subtotal: order.subtotal.toNumber(),
    currency: order.currency.trim(),
    paymentStatus: order.paymentStatus === 'notConfigured' ? 'not-configured' : order.paymentStatus,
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
  subtotal: { toNumber(): number };
  currency: string;
  createdAt: Date;
  updatedAt: Date;
  courierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  lines: Parameters<typeof mapOrderLine>[0][];
  statusHistory: Parameters<typeof mapStatusEvent>[0][];
}) {
  const shipment = mapShipment(order);
  return {
    orderNumber: order.orderNumber,
    trackingToken: order.trackingToken,
    status: orderStatusFromPrisma[order.status],
    subtotal: order.subtotal.toNumber(),
    currency: order.currency.trim(),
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
        orderNumber: string;
        trackingToken: string;
        status: OrderStatus;
        subtotal: number;
        currency: 'INR';
        customer: { name: string };
        lines: ReturnType<typeof mapOrderLine>[];
        statusHistory: ReturnType<typeof mapStatusEvent>[];
      };
    };

async function saveOrder(
  input: z.infer<typeof createOrderInputSchema>,
  registeredCustomer?: CustomerRecord,
): Promise<SaveOrderResult> {
  const prisma = getPrismaClient();
  return prisma.$transaction(
    async (transaction) => {
      const requestedIds = [...new Set(input.lines.map((line) => line.variantId))];
      const variants = await transaction.productVariant.findMany({
        where: {
          id: { in: requestedIds },
          product: { visibility: 'published' },
        },
        include: { product: true },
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
        });
      }

      const now = new Date();
      const email = input.customer.email?.trim().toLowerCase();
      const phone = input.customer.phone.replace(/[^\d+]/g, '');
      const customerKey = email ? `email:${email}` : `phone:${phone}`;
      let customer;
      if (registeredCustomer) {
        const updated = await transaction.customer.updateMany({
          where: { id: registeredCustomer.id, accountType: 'registered' },
          data: {
            name: input.customer.name,
            email: email ?? null,
            phone,
          },
        });
        if (updated.count === 0) {
          return { error: { status: 401, code: 'CUSTOMER_AUTH_REQUIRED', message: 'Sign in again before placing the order.' } };
        }
        customer = await transaction.customer.findUniqueOrThrow({
          where: { id: registeredCustomer.id },
        });
      } else {
        customer = await transaction.customer.upsert({
          where: { customerKey },
          create: {
            id: randomUUID(),
            customerKey,
            name: input.customer.name,
            email: email ?? null,
            phone,
            accountType: 'guest',
            createdAt: now,
          },
          update: {
            name: input.customer.name,
            email: email ?? null,
            phone,
          },
        });
      }

      const orderId = randomUUID();
      const trackingToken = randomUUID();
      const orderNumber = `TB-${now.toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 6).toUpperCase()}`;
      const subtotalCents = lines.reduce(
        (sum, line) => sum + Math.round(line.unitPrice * 100) * line.quantity,
        0,
      );
      const subtotal = subtotalCents / 100;
      const order = await transaction.order.create({
        data: {
          id: orderId,
          orderNumber,
          trackingToken,
          customerId: customer.id,
          customerName: input.customer.name,
          customerEmail: email ?? null,
          customerPhone: phone,
          shippingLine1: input.shippingAddress.line1,
          shippingLine2: input.shippingAddress.line2 ?? null,
          shippingCity: input.shippingAddress.city,
          shippingState: input.shippingAddress.state,
          shippingPostalCode: input.shippingAddress.postalCode,
          shippingCountryCode: input.shippingAddress.countryCode,
          subtotal,
          currency: 'INR',
          paymentStatus: 'notConfigured',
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
              note: 'Placed in local preview; payment is not configured.',
              position: 0,
            }],
          },
        },
        include: orderInclude,
      });

      return {
        data: {
          orderNumber: order.orderNumber,
          trackingToken: order.trackingToken,
          status: orderStatusFromPrisma[order.status],
          subtotal: order.subtotal.toNumber(),
          currency: 'INR',
          customer: { name: input.customer.name },
          lines: order.lines.map(mapOrderLine),
          statusHistory: order.statusHistory.map(mapStatusEvent),
        },
      };
    },
    { isolationLevel: 'Serializable' },
  );
}

ordersRouter.post('/guest', async (request, response) => {
  const parsed = createOrderInputSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: { code: 'INVALID_ORDER', message: parsed.error.issues[0]?.message ?? 'Check the order details.' } });
  const result = await saveOrder(parsed.data);
  if ('error' in result && result.error) return response.status(result.error.status).json({ error: { code: result.error.code, message: result.error.message } });
  return response.status(201).json(result);
});

ordersRouter.post('/customer', requireCustomer, async (request, response) => {
  const parsed = customerOrderSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: { code: 'INVALID_ORDER', message: parsed.error.issues[0]?.message ?? 'Check the order details.' } });
  const customer = response.locals.customer as CustomerRecord;
  const result = await saveOrder({ ...parsed.data, customer: { name: customer.name, email: customer.email, phone: parsed.data.phone } }, customer);
  if ('error' in result && result.error) return response.status(result.error.status).json({ error: { code: result.error.code, message: result.error.message } });
  return response.status(201).json(result);
});

ordersRouter.get('/customer', requireCustomer, async (_request, response) => {
  const customer = response.locals.customer as CustomerRecord;
  const orders = await getPrismaClient().order.findMany({
    where: { customerId: customer.id },
    include: orderInclude,
    orderBy: { createdAt: 'desc' },
  });
  return response.json({ data: orders.map(mapCustomerOrder), source: 'customer-account' });
});

ordersRouter.get('/admin', requireAdmin, async (_request, response) => {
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
        select: { orderNumber: true, status: true, subtotal: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });
  return response.json({
    data: customers.map((customer) => ({
      id: customer.id,
      name: customer.name,
      email: customer.email ?? undefined,
      phone: customer.phone ?? '',
      accountType: customer.accountType,
      createdAt: customer.createdAt.toISOString(),
      orderCount: customer.orders.length,
      totalSpend: customer.orders.reduce((sum, order) => sum + Number(order.subtotal), 0),
      latestOrder: customer.orders[0]
        ? {
            orderNumber: customer.orders[0].orderNumber,
            status: orderStatusFromPrisma[customer.orders[0].status],
            createdAt: customer.orders[0].createdAt.toISOString(),
          }
        : undefined,
    })),
    source: 'local-database',
  });
});

ordersRouter.patch('/admin/:id/status', requireAdmin, async (request, response) => {
  const parsed = statusUpdateSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Choose a valid order status.' } });

  const result = await getPrismaClient().$transaction(async (transaction) => {
    const order = await transaction.order.findUnique({
      where: { id: String(request.params.id) },
      include: { statusHistory: { orderBy: { position: 'asc' } } },
    });
    if (!order) return { error: { status: 404, code: 'ORDER_NOT_FOUND', message: 'Order not found.' } } as const;

    const currentStatus = orderStatusFromPrisma[order.status];
    const currentIndex = orderStatuses.indexOf(currentStatus);
    const nextIndex = orderStatuses.indexOf(parsed.data.status);
    if (nextIndex < currentIndex) return { error: { status: 409, code: 'STATUS_CANNOT_MOVE_BACK', message: 'Order status cannot move backward.' } } as const;

    const shipmentUpdate = {
      courierName: parsed.data.courierName || order.courierName || undefined,
      trackingNumber: parsed.data.trackingNumber || order.trackingNumber || undefined,
      trackingUrl: parsed.data.trackingUrl || order.trackingUrl || undefined,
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
    const updated = await transaction.order.update({
      where: { id: order.id },
      data: {
        status: orderStatusToPrisma[parsed.data.status],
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
  }, { isolationLevel: 'Serializable' });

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
      subtotal: fullOrder.subtotal,
      currency: fullOrder.currency,
      customer: fullOrder.customer,
      lines: fullOrder.lines,
      statusHistory: fullOrder.statusHistory,
      ...(fullOrder.shipment ? { shipment: fullOrder.shipment } : {}),
      createdAt: fullOrder.createdAt,
      updatedAt: fullOrder.updatedAt,
    },
  });
});