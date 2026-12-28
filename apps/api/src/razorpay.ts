import { PaymentError } from "./payment-rules.js";

export type ProviderPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  captured?: boolean;
};
export type ProviderRefund = {
  id: string;
  payment_id: string;
  amount: number;
  currency: string;
  status: "pending" | "processed" | "failed";
  receipt?: string | null;
  acquirer_data?: Record<string, string | null>;
};

export function testCredentials() {
  const key = process.env.RAZORPAY_KEY_ID?.trim();
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!key || !secret)
    throw new PaymentError(
      503,
      "RAZORPAY_NOT_CONFIGURED",
      "Razorpay Test Mode credentials are required.",
    );
  if (!/^rzp_test_[a-zA-Z0-9]+$/.test(key))
    throw new PaymentError(
      503,
      "TEST_MODE_REQUIRED",
      "This payment implementation accepts only Razorpay Test Mode credentials.",
    );
  return { key, secret };
}

export async function razorpay<T>(
  path: string,
  body?: unknown,
  idempotency?: string,
): Promise<T> {
  const { key, secret } = testCredentials();
  const response = await fetch("https://api.razorpay.com/v1" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization:
        "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
      "Content-Type": "application/json",
      ...(idempotency ? { "X-Refund-Idempotency": idempotency } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new PaymentError(
      502,
      "PROVIDER_UNAVAILABLE",
      "Provider request did not complete. Reconcile before retrying.",
    );
  return (await response.json()) as T;
}

export async function providerRefunds(paymentId: string) {
  const all: ProviderRefund[] = [];
  for (let skip = 0; skip < 10000; skip += 100) {
    const page = await razorpay<{ items: ProviderRefund[] }>(
      `/payments/${encodeURIComponent(paymentId)}/refunds?count=100&skip=${skip}`,
    );
    if (!Array.isArray(page.items))
      throw new Error("Invalid refund collection");
    all.push(...page.items);
    if (page.items.length < 100) return all;
  }
  throw new PaymentError(
    409,
    "RECONCILIATION_LIMIT",
    "Refund history needs manual review.",
  );
}
