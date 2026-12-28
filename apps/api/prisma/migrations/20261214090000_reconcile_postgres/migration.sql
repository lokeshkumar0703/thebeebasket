BEGIN;

ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'cancelled';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'pending';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'cod-pending';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'paid';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'failed';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'refunded';

DO $$
BEGIN
  IF to_regtype('"PaymentMethod"') IS NULL THEN
    CREATE TYPE "PaymentMethod" AS ENUM ('razorpay', 'cod');
  END IF;
  IF to_regtype('"ContactEnquiryStatus"') IS NULL THEN
    CREATE TYPE "ContactEnquiryStatus" AS ENUM ('new', 'in-progress', 'resolved');
  END IF;
  IF to_regtype('"NewsletterSource"') IS NULL THEN
    CREATE TYPE "NewsletterSource" AS ENUM ('home', 'footer');
  END IF;
  IF to_regtype('"NewsletterStatus"') IS NULL THEN
    CREATE TYPE "NewsletterStatus" AS ENUM ('subscribed', 'unsubscribed');
  END IF;
END $$;

ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'cod',
  ADD COLUMN IF NOT EXISTS "paymentExpiresAt" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "razorpayOrderId" TEXT,
  ADD COLUMN IF NOT EXISTS "razorpayPaymentId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Order_razorpayOrderId_key" ON "Order" ("razorpayOrderId");
CREATE UNIQUE INDEX IF NOT EXISTS "Order_razorpayPaymentId_key" ON "Order" ("razorpayPaymentId");
CREATE INDEX IF NOT EXISTS "Order_paymentStatus_paymentExpiresAt_idx" ON "Order" ("paymentStatus", "paymentExpiresAt");

ALTER TABLE "Customer"
  ADD COLUMN IF NOT EXISTS "passwordResetTokenHash" TEXT,
  ADD COLUMN IF NOT EXISTS "passwordResetExpiresAt" TIMESTAMPTZ(3);
CREATE UNIQUE INDEX IF NOT EXISTS "Customer_passwordResetTokenHash_key" ON "Customer" ("passwordResetTokenHash");
CREATE UNIQUE INDEX IF NOT EXISTS "Customer_registered_email_key"
  ON "Customer" (lower(btrim(email))) WHERE "accountType" = 'registered';
CREATE UNIQUE INDEX IF NOT EXISTS "ProductVariant_sku_key" ON "ProductVariant" (sku);

CREATE TABLE IF NOT EXISTS "ContactEnquiry" (
  id TEXT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(254) NOT NULL,
  message VARCHAR(3000) NOT NULL,
  status "ContactEnquiryStatus" NOT NULL DEFAULT 'new',
  "adminNote" VARCHAR(500),
  "createdAt" TIMESTAMPTZ(3) NOT NULL,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS "ContactEnquiry_status_createdAt_idx" ON "ContactEnquiry" (status, "createdAt");

CREATE TABLE IF NOT EXISTS "NewsletterSubscriber" (
  id TEXT PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  source "NewsletterSource" NOT NULL DEFAULT 'home',
  status "NewsletterStatus" NOT NULL DEFAULT 'subscribed',
  "createdAt" TIMESTAMPTZ(3) NOT NULL,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "NewsletterSubscriber_email_key" ON "NewsletterSubscriber" (email);
CREATE INDEX IF NOT EXISTS "NewsletterSubscriber_status_createdAt_idx" ON "NewsletterSubscriber" (status, "createdAt");

COMMIT;
