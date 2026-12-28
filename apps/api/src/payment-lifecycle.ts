import { randomUUID } from "node:crypto";
import type { Prisma } from "../generated/prisma/client.js";
import { getPrismaClient } from "./prisma.js";
import {
  assertCaptured,
  paise,
  PaymentError,
  refundableBalance,
  validateRefundAmount,
} from "./payment-rules.js";
import {
  providerRefunds,
  razorpay,
  type ProviderPayment,
  type ProviderRefund,
} from "./razorpay.js";

export async function serial<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await getPrismaClient().$transaction(work, {
        isolationLevel: "Serializable",
      });
    } catch (error) {
      if (attempt >= 3 || (error as { code?: string }).code !== "P2034")
        throw error;
      await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
}

export async function recordCapture(payment: ProviderPayment) {
  return serial(async (tx) => {
    const order = await tx.order.findUnique({
      where: { razorpayOrderId: payment.order_id },
      include: { statusHistory: true },
    });
    if (!order)
      throw new PaymentError(404, "ORDER_NOT_FOUND", "Order not found.");
    assertCaptured(payment, order);
    if (order.razorpayPaymentId && order.razorpayPaymentId !== payment.id)
      throw new PaymentError(
        409,
        "PAYMENT_CONFLICT",
        "Another payment is attached to this order.",
      );
    const confirming = order.status === "orderPlaced";
    return tx.order.update({
      where: { id: order.id },
      data: {
        razorpayPaymentId: payment.id,
        paymentExpiresAt: null,
        paymentStatus: order.paymentStatus === "refunded" ? "refunded" : "paid",
        ...(order.status === "cancelled"
          ? {
              paymentReview:
                "Captured after cancellation. Admin refund review required.",
            }
          : {}),
        ...(confirming
          ? {
              status: "confirmed",
              statusHistory: {
                create: {
                  status: "confirmed",
                  occurredAt: new Date(),
                  note: "Capture verified with Razorpay.",
                  position: order.statusHistory.length,
                },
              },
            }
          : {}),
      },
    });
  });
}

export async function reconcileOrder(orderId: string) {
  const order = await getPrismaClient().order.findUniqueOrThrow({
    where: { id: orderId },
  });
  if (!order.razorpayOrderId)
    throw new PaymentError(
      409,
      "ORDER_NOT_INITIALIZED",
      "Payment initialization needs review.",
    );
  const result = await razorpay<{ items: ProviderPayment[] }>(
    `/orders/${encodeURIComponent(order.razorpayOrderId)}/payments`,
  );
  if (!Array.isArray(result.items))
    throw new Error("Invalid payments response");
  const captured = result.items.filter((p) =>
    ["captured", "refunded"].includes(p.status),
  );
  if (captured.length > 1)
    throw new PaymentError(
      409,
      "MULTIPLE_CAPTURES",
      "Multiple captures need manual review.",
    );
  if (captured[0]) await recordCapture(captured[0]);
  const updated = await getPrismaClient().order.findUniqueOrThrow({
    where: { id: orderId },
  });
  if (updated.razorpayPaymentId)
    await reconcileRefunds(updated.id, updated.razorpayPaymentId);
  return updated;
}

export async function applyProviderRefund(
  orderId: string,
  paymentId: string,
  remote: ProviderRefund,
) {
  if (
    !remote.id?.startsWith("rfnd_") ||
    remote.payment_id !== paymentId ||
    remote.currency !== "INR" ||
    !Number.isSafeInteger(remote.amount) ||
    remote.amount < 1 ||
    !["pending", "processed", "failed"].includes(remote.status)
  )
    throw new Error("Invalid provider refund");
  await serial(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (
      order.razorpayPaymentId !== paymentId ||
      remote.amount > paise(order.subtotal)
    )
      throw new Error("Refund payment mismatch");
    const existing = await tx.paymentRefund.findFirst({
      where: {
        OR: [
          { providerId: remote.id },
          ...(remote.receipt ? [{ id: remote.receipt, orderId }] : []),
        ],
      },
    });
    if (
      existing &&
      (existing.orderId !== orderId ||
        existing.paymentId !== paymentId ||
        existing.amountPaise !== remote.amount ||
        (existing.providerId && existing.providerId !== remote.id))
    )
      throw new Error("Refund identity mismatch");
    const bankReference =
      Object.values(remote.acquirer_data ?? {}).find(
        (v) => typeof v === "string" && v.length > 0,
      ) ?? null;
    if (existing) {
      // Delayed pending events must never regress a terminal state.
      const status =
        existing.status === "processed" ||
        (existing.status === "failed" && remote.status === "pending")
          ? existing.status
          : remote.status;
      await tx.paymentRefund.update({
        where: { id: existing.id },
        data: { providerId: remote.id, status, bankReference, lastError: null },
      });
    } else {
      await tx.paymentRefund.create({
        data: {
          id: randomUUID(),
          orderId,
          paymentId,
          amountPaise: remote.amount,
          providerId: remote.id,
          requestKey: "provider:" + remote.id,
          reason: "Refund created outside this application",
          actor: "provider",
          status: remote.status,
          bankReference,
        },
      });
    }
    const processed = await tx.paymentRefund.aggregate({
      where: { orderId, status: "processed" },
      _sum: { amountPaise: true },
    });
    if ((processed._sum.amountPaise ?? 0) >= paise(order.subtotal))
      await tx.order.update({
        where: { id: orderId },
        data: { paymentStatus: "refunded", paymentReview: null },
      });
  });
}

export async function reconcileRefunds(orderId: string, paymentId: string) {
  for (const refund of await providerRefunds(paymentId))
    await applyProviderRefund(orderId, paymentId, refund);
}

export async function reserveRefund(
  tx: Prisma.TransactionClient,
  orderId: string,
  amount: number | "remaining",
  key: string,
  reason: string,
  actor: string,
) {
  const existing = await tx.paymentRefund.findUnique({
    where: { requestKey: key },
  });
  if (existing) {
    if (
      existing.orderId !== orderId ||
      (amount !== "remaining" && existing.amountPaise !== amount) ||
      existing.reason !== reason
    )
      throw new PaymentError(
        409,
        "IDEMPOTENCY_CONFLICT",
        "This request key was used with different details.",
      );
    return existing;
  }
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { refunds: true },
  });
  if (
    !order.razorpayPaymentId ||
    !["paid", "refunded"].includes(order.paymentStatus)
  )
    throw new PaymentError(
      409,
      "CAPTURE_REQUIRED",
      "Only captured payments can be refunded.",
    );
  const remaining = refundableBalance(paise(order.subtotal), order.refunds);
  const amountPaise = amount === "remaining" ? remaining : amount;
  validateRefundAmount(amountPaise, remaining);
  // A write to the shared order makes concurrent reservations and fulfillment conflict.
  await tx.order.update({
    where: { id: orderId },
    data: { updatedAt: new Date() },
  });
  return tx.paymentRefund.create({
    data: {
      id: randomUUID(),
      orderId,
      paymentId: order.razorpayPaymentId,
      amountPaise,
      requestKey: key,
      reason,
      actor,
    },
  });
}

export async function processRefund(id: string) {
  const db = getPrismaClient();
  let refund = await db.paymentRefund.findUniqueOrThrow({ where: { id } });
  if (["processed", "failed"].includes(refund.status)) return refund;
  if (refund.status !== "queued") {
    await reconcileRefunds(refund.orderId, refund.paymentId);
    return db.paymentRefund.findUniqueOrThrow({ where: { id } });
  }
  // Reconcile first, including dashboard refunds. Only one worker can submit this intent.
  await reconcileRefunds(refund.orderId, refund.paymentId);
  const claimed = await serial(async (tx) => {
    const fresh = await tx.paymentRefund.findUniqueOrThrow({ where: { id } });
    if (fresh.status !== "queued") return { count: 0 };
    const order = await tx.order.findUniqueOrThrow({
      where: { id: fresh.orderId },
      include: { refunds: true },
    });
    const reserved = order.refunds
      .filter((r) => r.status !== "failed")
      .reduce((sum, r) => sum + r.amountPaise, 0);
    await tx.order.update({
      where: { id: order.id },
      data: { updatedAt: new Date() },
    });
    if (reserved > paise(order.subtotal)) {
      await tx.paymentRefund.update({
        where: { id },
        data: {
          status: "failed",
          lastError:
            "Balance changed before submission. Review provider refunds before creating a new request.",
        },
      });
      return { count: 0 };
    }
    return tx.paymentRefund.updateMany({
      where: { id, status: "queued" },
      data: { status: "submitting" },
    });
  });
  if (!claimed.count)
    return db.paymentRefund.findUniqueOrThrow({ where: { id } });
  try {
    const payment = await razorpay<ProviderPayment>(
      `/payments/${encodeURIComponent(refund.paymentId)}`,
    );
    const order = await db.order.findUniqueOrThrow({
      where: { id: refund.orderId },
    });
    assertCaptured(payment, order);
    const remote = await razorpay<ProviderRefund>(
      `/payments/${encodeURIComponent(refund.paymentId)}/refund`,
      { amount: refund.amountPaise, speed: "normal", receipt: refund.id },
      refund.id,
    );
    await applyProviderRefund(refund.orderId, refund.paymentId, remote);
  } catch {
    // Includes timeout, ambiguous HTTP errors and DB failure after acceptance. Never resubmit blindly.
    await db.paymentRefund.updateMany({
      where: { id, status: "submitting" },
      data: {
        status: "unknown",
        lastError:
          "Submission uncertain. Reconciliation required; amount remains reserved.",
      },
    });
  }
  refund = await db.paymentRefund.findUniqueOrThrow({ where: { id } });
  return refund;
}

let processing = false;
export async function processPaymentWork() {
  if (processing || !process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_"))
    return;
  processing = true;
  try {
    const db = getPrismaClient();
    const events = await db.paymentWebhook.findMany({
      where: { status: "pending" },
      orderBy: { updatedAt: "asc" },
      take: 20,
    });
    for (const event of events) {
      try {
        if (event.refundId) {
          const remote = await razorpay<ProviderRefund>(
            `/refunds/${encodeURIComponent(event.refundId)}`,
          );
          const order = await db.order.findUnique({
            where: { razorpayPaymentId: remote.payment_id },
          });
          if (!order) throw new Error("Payment not reconciled yet");
          await applyProviderRefund(order.id, remote.payment_id, remote);
        } else if (event.paymentId) {
          const remote = await razorpay<ProviderPayment>(
            `/payments/${encodeURIComponent(event.paymentId)}`,
          );
          if (["captured", "refunded"].includes(remote.status))
            await recordCapture(remote);
        } else if (event.orderId) {
          const order = await db.order.findUnique({
            where: { razorpayOrderId: event.orderId },
          });
          if (!order) throw new Error("Order not persisted yet");
          await reconcileOrder(order.id);
        }
        await db.paymentWebhook.update({
          where: { id: event.id },
          data: { status: "processed", attempts: { increment: 1 } },
        });
      } catch {
        await db.paymentWebhook.update({
          where: { id: event.id },
          data: { attempts: { increment: 1 } },
        });
      }
    }
    const refunds = await db.paymentRefund.findMany({
      where: { status: { in: ["queued", "submitting", "unknown", "pending"] } },
      orderBy: { updatedAt: "asc" },
      take: 20,
    });
    for (const refund of refunds) {
      try {
        await processRefund(refund.id);
      } catch {
        /* reservation remains durable */
      }
    }
    const orders = await db.order.findMany({
      where: {
        razorpayOrderId: { not: null },
        OR: [
          { paymentStatus: "pending" },
          {
            status: "cancelled",
            paymentStatus: "failed",
            createdAt: { gte: new Date(Date.now() - 7 * 86400000) },
          },
        ],
      },
      orderBy: { updatedAt: "asc" },
      take: 20,
    });
    for (const order of orders) {
      try {
        await reconcileOrder(order.id);
        await db.order.update({
          where: { id: order.id },
          data: { updatedAt: new Date() },
        });
      } catch {
        /* provider unavailable; retry on next sweep */
      }
    }
  } finally {
    processing = false;
  }
}
