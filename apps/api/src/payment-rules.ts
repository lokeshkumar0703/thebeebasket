export class PaymentError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export function paise(value: { toString(): string } | string | number): number {
  const text = String(value);
  if (!/^\d+(\.\d{1,2})?$/.test(text))
    throw new PaymentError(409, "INVALID_MONEY", "Stored amount is invalid.");
  const [whole, fraction = ""] = text.split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(result))
    throw new PaymentError(409, "INVALID_MONEY", "Stored amount is too large.");
  return result;
}

export function refundableBalance(
  total: number,
  refunds: { amountPaise: number; status: string }[],
) {
  return Math.max(
    0,
    total -
      refunds
        .filter((r) => r.status !== "failed")
        .reduce((sum, r) => sum + r.amountPaise, 0),
  );
}

export function validateRefundAmount(amount: number, remaining: number) {
  if (!Number.isSafeInteger(amount) || amount < 100)
    throw new PaymentError(
      400,
      "INVALID_REFUND_AMOUNT",
      "Enter at least INR 1.00 in whole paise.",
    );
  if (amount > remaining)
    throw new PaymentError(
      409,
      "REFUND_BALANCE_EXCEEDED",
      "Amount exceeds the balance after completed and pending refunds.",
    );
}

export function assertCaptured(
  payment: {
    id: string;
    order_id: string;
    amount: number;
    currency: string;
    status: string;
    captured?: boolean;
  },
  order: {
    razorpayOrderId: string | null;
    subtotal: { toString(): string };
    currency: string;
  },
) {
  if (
    payment.order_id !== order.razorpayOrderId ||
    payment.amount !== paise(order.subtotal) ||
    payment.currency !== order.currency.trim()
  ) {
    throw new PaymentError(
      409,
      "PAYMENT_MISMATCH",
      "Payment does not match the stored order.",
    );
  }
  if (
    !["captured", "refunded"].includes(payment.status) ||
    payment.captured === false
  ) {
    throw new PaymentError(
      409,
      "PAYMENT_PENDING",
      "Payment is not captured yet. Check payment status before paying again.",
    );
  }
}

export const refundTimeline =
  "No refund credit timeline is published. Provider processing does not confirm bank credit. Contact support for the applicable estimate.";
export const cancellationPolicy =
  "Paid customer cancellations and partial item cancellations are not defined in the published policy. Contact support for review. Eligible transit damage claims follow the replacement policy.";
