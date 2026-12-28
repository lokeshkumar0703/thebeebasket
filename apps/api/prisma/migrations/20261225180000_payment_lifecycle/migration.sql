ALTER TABLE "Order" ADD COLUMN "checkoutFingerprint" TEXT, ADD COLUMN "paymentReview" TEXT;
CREATE TABLE "PaymentRefund" (
  "id" TEXT PRIMARY KEY, "orderId" TEXT NOT NULL REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "paymentId" TEXT NOT NULL, "amountPaise" INTEGER NOT NULL CHECK ("amountPaise" > 0),
  "status" TEXT NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued','submitting','unknown','pending','processed','failed')),
  "providerId" TEXT UNIQUE, "requestKey" TEXT NOT NULL UNIQUE,
  "reason" TEXT NOT NULL, "actor" TEXT NOT NULL, "bankReference" TEXT, "lastError" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "PaymentRefund_status_updatedAt_idx" ON "PaymentRefund"("status", "updatedAt");
CREATE INDEX "PaymentRefund_orderId_idx" ON "PaymentRefund"("orderId");
CREATE TABLE "PaymentWebhook" (
  "id" TEXT PRIMARY KEY, "digest" TEXT NOT NULL, "event" TEXT NOT NULL,
  "paymentId" TEXT, "orderId" TEXT, "refundId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending', "attempts" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "PaymentWebhook_status_updatedAt_idx" ON "PaymentWebhook"("status", "updatedAt");
