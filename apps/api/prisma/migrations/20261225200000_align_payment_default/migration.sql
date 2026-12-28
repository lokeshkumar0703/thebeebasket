-- Preserve historical COD records and enum values; only new order defaults change.
ALTER TABLE "Order" ALTER COLUMN "paymentMethod" SET DEFAULT 'razorpay'::"PaymentMethod";
