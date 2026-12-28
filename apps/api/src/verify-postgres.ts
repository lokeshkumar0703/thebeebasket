import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectPostgres, disconnectPostgres } from './prisma.js';

config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env'),
});

const expectedTables = [
  'ContactEnquiry',
  'Customer',
  'CustomerAddress',
  'InventoryMovement',
  'NewsletterSubscriber',
  'Order',
  'OrderLine',
  'OrderStatusEvent',
  'Product',
  'ProductVariant',
];
let stage = 'PostgreSQL connection';

try {
  const prisma = await connectPostgres();
  stage = 'database metadata query';
  const [database] = await prisma.$queryRaw<
    { name: string; serverVersion: string }[]
  >`SELECT current_database() AS name, split_part(version(), ' ', 2) AS "serverVersion"`;
  stage = 'table inventory query';
  const tables = await prisma.$queryRaw<{ name: string }[]>`
    SELECT table_name AS name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name <> '_prisma_migrations'
    ORDER BY table_name
  `;
  stage = 'index inventory query';
  const indexes = await prisma.$queryRaw<{ count: number; required: number }[]>`
    SELECT count(*)::int AS count,
      count(*) FILTER (WHERE indexname IN (
        'Customer_passwordResetTokenHash_key', 'Order_paymentStatus_paymentExpiresAt_idx',
        'Order_razorpayOrderId_key', 'Order_razorpayPaymentId_key', 'NewsletterSubscriber_email_key',
        'ProductVariant_sku_key', 'Customer_registered_email_key'
      ))::int AS required
    FROM pg_indexes
    WHERE schemaname = 'public'
  `;
  stage = 'foreign key inventory query';
  const foreignKeyRows = await prisma.$queryRaw<{ count: number }[]>`
    SELECT count(*)::int AS count
    FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND constraint_type = 'FOREIGN KEY'
  `;
  stage = 'custom check inventory query';
  const customCheckRows = await prisma.$queryRaw<{ count: number }[]>`
    SELECT count(*)::int AS count
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND constraint_type = 'CHECK'
      AND constraint_name IN (
        'ProductVariant_price_nonnegative_check',
        'ProductVariant_mrp_at_least_price_check',
        'ProductVariant_stock_nonnegative_check',
        'ProductVariant_reserved_within_on_hand_check',
        'ProductVariant_available_stock_consistency_check',
        'ProductVariant_currency_check',
        'InventoryMovement_stock_values_nonnegative_check',
        'Order_subtotal_nonnegative_check',
        'Order_shipping_country_check',
        'OrderLine_quantity_range_check',
        'OrderLine_unit_price_nonnegative_check'
      )
  `;

  const actualTables = tables.map((table) => table.name);
  const indexCount = indexes[0]?.count ?? 0;
  const foreignKeys = foreignKeyRows[0]?.count ?? 0;
  const customChecks = customCheckRows[0]?.count ?? 0;

  console.log(`Observed database: ${database?.name}, server ${database?.serverVersion}.`);
  console.log(`Observed application tables: ${actualTables.join(', ')}.`);
  console.log(
    `Observed indexes: ${indexCount}; foreign keys: ${foreignKeys}; custom checks: ${customChecks}.`,
  );

  stage = 'expected structure comparison';
  if (
    !expectedTables.every((table) => actualTables.includes(table)) ||
    indexes[0]?.required !== 7 ||
    foreignKeys < 6 ||
    customChecks !== 11
  ) {
    throw new Error('The migrated database structure did not match expectations.');
  }

  console.log(`Migration structure verified: ${actualTables.length} tables, ${indexCount} indexes, ${foreignKeys} foreign keys, and 11 custom checks.`);
} catch (error) {
  const kind = error instanceof Error ? error.name : 'unknown error';
  console.error(`PostgreSQL verification failed during ${stage} (${kind}).`);
  process.exitCode = 1;
} finally {
  await disconnectPostgres();
}
