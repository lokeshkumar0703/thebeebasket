import 'dotenv/config';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';

const rootEnv = resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env');
const dotenv = await import('dotenv');
dotenv.config({ path: rootEnv });

const mongoUri = process.env.MONGODB_URI;
const postgresUrl = process.env.DATABASE_URL;
if (!mongoUri || !postgresUrl) throw new Error('MONGODB_URI and DATABASE_URL must be configured.');

const legacyProductIds = new Set(['natural-honey', 'forest-honey', 'honey-comb']);
const categoryMap = {
  'raw-honey': 'rawHoney',
  'hill-honey': 'hillHoney',
  'multifloral-honey': 'multifloralHoney',
  'kombu-honey': 'kombuHoney',
  'natural-honey': 'naturalHoney',
  'forest-honey': 'forestHoney',
  'honey-comb': 'honeyComb',
};
const packSizeMap = { '250g': 'g250', '500g': 'g500', '1kg': 'kg1' };
const orderStatusMap = {
  'order-placed': 'orderPlaced',
  confirmed: 'confirmed',
  packed: 'packed',
  shipped: 'shipped',
  'out-for-delivery': 'outForDelivery',
  delivered: 'delivered',
};
const movementTypeMap = {
  'stock-in': 'stockIn',
  'stock-out': 'stockOut',
  adjustment: 'adjustment',
  reservation: 'reservation',
  'reservation-release': 'reservationRelease',
};
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: postgresUrl }),
});

function requireDate(value, field) {
  const parsed = new Date(value);
  if (!value || Number.isNaN(parsed.getTime())) throw new Error('Invalid date in ' + field + '.');
  return parsed;
}
function requireUnique(records, field, label) {
  const values = records.map((record) => record[field]);
  if (values.some((value) => !value) || new Set(values).size !== values.length) {
    throw new Error('Missing or duplicate ' + label + '.');
  }
}
function requireLength(value, max, field, allowNull = false) {
  if (value == null && allowNull) return;
  if (typeof value !== 'string' || value.length > max) throw new Error('Invalid text length in ' + field + '.');
}
function enumValue(map, value, field) {
  const result = map[value];
  if (!result) throw new Error('Unsupported ' + field + ' value.');
  return result;
}
function checkSafeCounts(source, target) {
  if (Object.values(target).some((count) => count !== 0)) {
    throw new Error('PostgreSQL target already has application rows; refusing to merge or overwrite.');
  }
  if (!source.customers.length || !source.products.length || !source.orders.length) {
    throw new Error('Expected customer, product, and order records were not found; refusing to continue.');
  }
}

let mongoConnection;
try {
  mongoConnection = await mongoose.createConnection(mongoUri, { serverSelectionTimeoutMS: 10000 }).asPromise();
  const mongoDb = mongoConnection.db;
  if (!mongoDb) throw new Error('MongoDB database handle unavailable.');

  const source = {
    customers: await mongoDb.collection('customers').find({}).toArray(),
    products: await mongoDb.collection('products').find({}).toArray(),
    orders: await mongoDb.collection('orders').find({}).toArray(),
  };
  const movements = source.products.flatMap((product) =>
    (product.inventoryMovements || []).map((movement) => ({ ...movement, productId: product.id })),
  );
  const variants = source.products.flatMap((product) =>
    (product.variants || []).map((variant) => ({ ...variant, productId: product.id })),
  );

  const target = {
    customers: await prisma.customer.count(),
    products: await prisma.product.count(),
    variants: await prisma.productVariant.count(),
    movements: await prisma.inventoryMovement.count(),
    orders: await prisma.order.count(),
    lines: await prisma.orderLine.count(),
    statusEvents: await prisma.orderStatusEvent.count(),
  };
  checkSafeCounts(source, target);

  requireUnique(source.customers, 'id', 'customer IDs');
  requireUnique(source.customers, 'customerKey', 'customer keys');
  requireUnique(source.products, 'id', 'product IDs');
  requireUnique(variants, 'id', 'variant IDs');
  requireUnique(movements, 'id', 'inventory movement IDs');
  requireUnique(source.orders, 'id', 'order IDs');
  requireUnique(source.orders, 'orderNumber', 'order numbers');
  requireUnique(source.orders, 'trackingToken', 'tracking tokens');

  const customerIds = new Set(source.customers.map((customer) => customer.id));
  const productIds = new Set(source.products.map((product) => product.id));
  const variantIds = new Set(variants.map((variant) => variant.id));
  const variantPairs = new Set();
  for (const product of source.products) {
    enumValue(categoryMap, product.category, 'product category');
    for (const variant of product.variants || []) {
      const packSize = enumValue(packSizeMap, variant.packSize, 'pack size');
      const pair = product.id + ':' + packSize;
      if (variantPairs.has(pair)) throw new Error('Duplicate product pack size.');
      variantPairs.add(pair);
      const stock = variant.stock;
      if (!stock || !Number.isInteger(stock.onHand) || !Number.isInteger(stock.reserved) ||
          !Number.isInteger(stock.available) || !Number.isInteger(stock.lowStockThreshold) ||
          stock.reserved > stock.onHand || stock.available !== stock.onHand - stock.reserved ||
          stock.onHand < 0 || stock.lowStockThreshold < 0 ||
          !Number.isFinite(Number(variant.price)) || !Number.isFinite(Number(variant.mrp)) ||
          Number(variant.price) < 0 || Number(variant.mrp) < Number(variant.price) ||
          variant.currency !== 'INR') {
        throw new Error('Invalid variant price, currency, or stock values.');
      }
    }
    requireLength(product.name, 120, 'product name');
    requireLength(product.subtitle, 180, 'product subtitle');
    requireLength(product.story, 3000, 'product story');
    requireDate(product.updatedAt, 'product updatedAt');
  }
  for (const customer of source.customers) {
    if (!['guest', 'registered'].includes(customer.accountType)) throw new Error('Unsupported account type.');
    requireLength(customer.name, 100, 'customer name');
    requireLength(customer.phone || null, 18, 'customer phone', true);
    requireDate(customer.createdAt, 'customer createdAt');
    requireDate(customer.updatedAt, 'customer updatedAt');
    if (customer.sessionExpiresAt) requireDate(customer.sessionExpiresAt, 'session expiry');
  }
  for (const order of source.orders) {
    if (!customerIds.has(order.customerId)) throw new Error('Order references a missing customer.');
    enumValue(orderStatusMap, order.status, 'order status');
    if (order.paymentStatus !== 'not-configured') throw new Error('Unsupported payment status.');
    requireDate(order.createdAt, 'order createdAt');
    requireDate(order.updatedAt, 'order updatedAt');
    requireLength(order.customer.name, 100, 'order customer name');
    requireLength(order.customer.phone || '', 18, 'order customer phone');
    requireLength(order.shippingAddress.line1, 180, 'shipping address line1');
    requireLength(order.shippingAddress.line2 || null, 180, 'shipping address line2', true);
    requireLength(order.shippingAddress.city, 100, 'shipping city');
    requireLength(order.shippingAddress.state, 100, 'shipping state');
    requireLength(order.shippingAddress.postalCode, 10, 'shipping postal code');
    if (order.shippingAddress.countryCode !== 'IN' || order.currency !== 'INR' ||
        !Number.isFinite(Number(order.subtotal)) || Number(order.subtotal) < 0) {
      throw new Error('Unsupported order currency, country, or subtotal.');
    }
    for (const line of order.lines || []) {
      enumValue(packSizeMap, line.packSize, 'order line pack size');
      if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 25 ||
          !Number.isFinite(Number(line.unitPrice)) || Number(line.unitPrice) < 0) {
        throw new Error('Invalid order line quantity or price.');
      }
      requireLength(line.productName, 120, 'order line product name');
      requireLength(line.sku, 60, 'order line SKU');
    }
    for (const event of order.statusHistory || []) {
      enumValue(orderStatusMap, event.status, 'status history');
      requireDate(event.occurredAt, 'status event occurredAt');
      requireLength(event.note || null, 240, 'status event note', true);
    }
  }
  for (const movement of movements) {
    if (!productIds.has(movement.productId) || !variantIds.has(movement.variantId)) {
      throw new Error('Inventory movement references a missing product or variant.');
    }
    enumValue(movementTypeMap, movement.type, 'inventory movement type');
    requireDate(movement.createdAt, 'inventory movement createdAt');
    requireLength(movement.reason, 240, 'inventory movement reason');
    if (!Number.isInteger(movement.quantity) || !Number.isInteger(movement.previousStock) ||
        !Number.isInteger(movement.newStock) || movement.previousStock < 0 || movement.newStock < 0) {
      throw new Error('Invalid inventory movement values.');
    }
  }

  const counts = {
    customers: source.customers.length,
    products: source.products.length,
    variants: variants.length,
    movements: movements.length,
    orders: source.orders.length,
    lines: source.orders.reduce((sum, order) => sum + (order.lines || []).length, 0),
    statusEvents: source.orders.reduce((sum, order) => sum + (order.statusHistory || []).length, 0),
  };
  const archivedProducts = source.products.filter((product) => legacyProductIds.has(product.id)).length;

  await prisma.$transaction(async (tx) => {
    await tx.customer.createMany({
      data: source.customers.map((customer) => ({
        id: customer.id,
        customerKey: customer.customerKey,
        name: customer.name,
        email: customer.email || null,
        phone: customer.phone || null,
        accountType: customer.accountType,
        passwordHash: customer.passwordHash || null,
        googleSubject: customer.googleSubject || null,
        sessionTokenHash: customer.sessionTokenHash || null,
        sessionExpiresAt: customer.sessionExpiresAt ? requireDate(customer.sessionExpiresAt, 'session expiry') : null,
        createdAt: requireDate(customer.createdAt, 'customer createdAt'),
        updatedAt: requireDate(customer.updatedAt, 'customer updatedAt'),
      })),
    });
    await tx.product.createMany({
      data: source.products.map((product) => ({
        id: product.id,
        name: product.name,
        subtitle: product.subtitle,
        category: enumValue(categoryMap, product.category, 'product category'),
        story: product.story,
        visibility: legacyProductIds.has(product.id) ? 'archived' : product.visibility,
        updatedAt: requireDate(product.updatedAt, 'product updatedAt'),
      })),
    });
    await tx.productVariant.createMany({
      data: variants.map((variant) => ({
        id: variant.id,
        productId: variant.productId,
        sku: variant.sku,
        packSize: enumValue(packSizeMap, variant.packSize, 'pack size'),
        price: String(variant.price),
        mrp: String(variant.mrp),
        currency: variant.currency,
        stockOnHand: variant.stock.onHand,
        stockReserved: variant.stock.reserved,
        stockAvailable: variant.stock.available,
        lowStockThreshold: variant.stock.lowStockThreshold,
      })),
    });
    for (const order of source.orders) {
      await tx.order.create({
        data: {
          id: order.id,
          orderNumber: order.orderNumber,
          trackingToken: order.trackingToken,
          customerId: order.customerId,
          customerName: order.customer.name,
          customerEmail: order.customer.email || null,
          customerPhone: order.customer.phone || '',
          shippingLine1: order.shippingAddress.line1,
          shippingLine2: order.shippingAddress.line2 || null,
          shippingCity: order.shippingAddress.city,
          shippingState: order.shippingAddress.state,
          shippingPostalCode: order.shippingAddress.postalCode,
          shippingCountryCode: order.shippingAddress.countryCode,
          subtotal: String(order.subtotal),
          currency: order.currency,
          paymentStatus: 'notConfigured',
          status: enumValue(orderStatusMap, order.status, 'order status'),
          courierName: order.shipment?.courierName || null,
          trackingNumber: order.shipment?.trackingNumber || null,
          trackingUrl: order.shipment?.trackingUrl || null,
          createdAt: requireDate(order.createdAt, 'order createdAt'),
          updatedAt: requireDate(order.updatedAt, 'order updatedAt'),
          lines: {
            create: (order.lines || []).map((line, position) => ({
              productId: line.productId,
              variantId: line.variantId,
              productName: line.productName,
              sku: line.sku,
              packSize: enumValue(packSizeMap, line.packSize, 'order line pack size'),
              quantity: line.quantity,
              unitPrice: String(line.unitPrice),
              position,
            })),
          },
          statusHistory: {
            create: (order.statusHistory || []).map((event, position) => ({
              status: enumValue(orderStatusMap, event.status, 'status history'),
              occurredAt: requireDate(event.occurredAt, 'status event occurredAt'),
              note: event.note || null,
              position,
            })),
          },
        },
      });
    }
    await tx.inventoryMovement.createMany({
      data: movements.map((movement) => ({
        id: movement.id,
        productId: movement.productId,
        variantId: movement.variantId,
        type: enumValue(movementTypeMap, movement.type, 'inventory movement type'),
        quantity: movement.quantity,
        previousStock: movement.previousStock,
        newStock: movement.newStock,
        reason: movement.reason,
        actorId: movement.actorId,
        orderId: movement.orderId || null,
        createdAt: requireDate(movement.createdAt, 'inventory movement createdAt'),
      })),
    });
  }, { timeout: 120000 });

  const actual = {
    customers: await prisma.customer.count(),
    products: await prisma.product.count(),
    variants: await prisma.productVariant.count(),
    movements: await prisma.inventoryMovement.count(),
    orders: await prisma.order.count(),
    lines: await prisma.orderLine.count(),
    statusEvents: await prisma.orderStatusEvent.count(),
  };
  if (JSON.stringify(counts) !== JSON.stringify(actual)) {
    throw new Error('Post-migration count reconciliation failed; inspect target counts before further use.');
  }
  console.log(JSON.stringify({ migrated: actual, archivedLegacyProducts: archivedProducts, reconciliation: 'passed' }));
} catch (error) {
  console.error('Migration stopped safely: ' + (error?.code || error?.name || 'unknown error'));
  if (error?.message) console.error(error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect().catch(() => undefined);
  if (mongoConnection) await mongoConnection.close().catch(() => undefined);
}
