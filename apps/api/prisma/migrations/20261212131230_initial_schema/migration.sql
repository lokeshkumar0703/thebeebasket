-- CreateEnum
CREATE TYPE "HoneyCategory" AS ENUM ('raw-honey', 'hill-honey', 'multifloral-honey', 'kombu-honey');

-- CreateEnum
CREATE TYPE "ProductVisibility" AS ENUM ('draft', 'published', 'archived');

-- CreateEnum
CREATE TYPE "PackSize" AS ENUM ('250g', '500g', '1kg');

-- CreateEnum
CREATE TYPE "InventoryMovementType" AS ENUM ('stock-in', 'stock-out', 'adjustment', 'reservation', 'reservation-release');

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('guest', 'registered');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('order-placed', 'confirmed', 'packed', 'shipped', 'out-for-delivery', 'delivered');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('not-configured');

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "subtitle" VARCHAR(180) NOT NULL,
    "category" "HoneyCategory" NOT NULL,
    "story" VARCHAR(3000) NOT NULL,
    "visibility" "ProductVisibility" NOT NULL DEFAULT 'draft',
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sku" VARCHAR(60) NOT NULL,
    "packSize" "PackSize" NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "mrp" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "stockOnHand" INTEGER NOT NULL,
    "stockReserved" INTEGER NOT NULL,
    "stockAvailable" INTEGER NOT NULL,
    "lowStockThreshold" INTEGER NOT NULL,

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryMovement" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "type" "InventoryMovementType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "previousStock" INTEGER NOT NULL,
    "newStock" INTEGER NOT NULL,
    "reason" VARCHAR(240) NOT NULL,
    "actorId" TEXT NOT NULL,
    "orderId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "InventoryMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "customerKey" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "email" TEXT,
    "phone" VARCHAR(18),
    "accountType" "AccountType" NOT NULL DEFAULT 'guest',
    "passwordHash" TEXT,
    "googleSubject" TEXT,
    "sessionTokenHash" TEXT,
    "sessionExpiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "trackingToken" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "customerName" VARCHAR(100) NOT NULL,
    "customerEmail" TEXT,
    "customerPhone" VARCHAR(18) NOT NULL,
    "shippingLine1" VARCHAR(180) NOT NULL,
    "shippingLine2" VARCHAR(180),
    "shippingCity" VARCHAR(100) NOT NULL,
    "shippingState" VARCHAR(100) NOT NULL,
    "shippingPostalCode" VARCHAR(10) NOT NULL,
    "shippingCountryCode" CHAR(2) NOT NULL DEFAULT 'IN',
    "subtotal" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'not-configured',
    "status" "OrderStatus" NOT NULL,
    "courierName" VARCHAR(100),
    "trackingNumber" VARCHAR(100),
    "trackingUrl" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderLine" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "productName" VARCHAR(120) NOT NULL,
    "sku" VARCHAR(60) NOT NULL,
    "packSize" "PackSize" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "OrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderStatusEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "note" VARCHAR(240),
    "position" INTEGER NOT NULL,

    CONSTRAINT "OrderStatusEvent_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ProductVariant"
    ADD CONSTRAINT "ProductVariant_price_nonnegative_check" CHECK ("price" >= 0 AND "mrp" >= 0),
    ADD CONSTRAINT "ProductVariant_mrp_at_least_price_check" CHECK ("mrp" >= "price"),
    ADD CONSTRAINT "ProductVariant_stock_nonnegative_check" CHECK ("stockOnHand" >= 0 AND "stockReserved" >= 0 AND "stockAvailable" >= 0 AND "lowStockThreshold" >= 0),
    ADD CONSTRAINT "ProductVariant_reserved_within_on_hand_check" CHECK ("stockReserved" <= "stockOnHand"),
    ADD CONSTRAINT "ProductVariant_available_stock_consistency_check" CHECK ("stockAvailable" = "stockOnHand" - "stockReserved"),
    ADD CONSTRAINT "ProductVariant_currency_check" CHECK ("currency" = 'INR');

ALTER TABLE "InventoryMovement"
    ADD CONSTRAINT "InventoryMovement_stock_values_nonnegative_check" CHECK ("previousStock" >= 0 AND "newStock" >= 0);

ALTER TABLE "Order"
    ADD CONSTRAINT "Order_subtotal_nonnegative_check" CHECK ("subtotal" >= 0),
    ADD CONSTRAINT "Order_shipping_country_check" CHECK ("shippingCountryCode" = 'IN');

ALTER TABLE "OrderLine"
    ADD CONSTRAINT "OrderLine_quantity_range_check" CHECK ("quantity" BETWEEN 1 AND 25),
    ADD CONSTRAINT "OrderLine_unit_price_nonnegative_check" CHECK ("unitPrice" >= 0);

-- CreateIndex
CREATE INDEX "Product_category_visibility_idx" ON "Product"("category", "visibility");

-- CreateIndex
CREATE INDEX "Product_visibility_name_idx" ON "Product"("visibility", "name");

-- CreateIndex
CREATE INDEX "ProductVariant_productId_idx" ON "ProductVariant"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_productId_packSize_key" ON "ProductVariant"("productId", "packSize");

-- CreateIndex
CREATE INDEX "InventoryMovement_productId_createdAt_idx" ON "InventoryMovement"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "InventoryMovement_variantId_idx" ON "InventoryMovement"("variantId");

-- CreateIndex
CREATE INDEX "InventoryMovement_orderId_idx" ON "InventoryMovement"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_customerKey_key" ON "Customer"("customerKey");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_googleSubject_key" ON "Customer"("googleSubject");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_sessionTokenHash_key" ON "Customer"("sessionTokenHash");

-- CreateIndex
CREATE INDEX "Customer_email_idx" ON "Customer"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderNumber_key" ON "Order"("orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Order_trackingToken_key" ON "Order"("trackingToken");

-- CreateIndex
CREATE INDEX "Order_customerId_createdAt_idx" ON "Order"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_createdAt_idx" ON "Order"("createdAt");

-- CreateIndex
CREATE INDEX "OrderLine_productId_variantId_idx" ON "OrderLine"("productId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderLine_orderId_position_key" ON "OrderLine"("orderId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "OrderStatusEvent_orderId_position_key" ON "OrderStatusEvent"("orderId", "position");

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderStatusEvent" ADD CONSTRAINT "OrderStatusEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
