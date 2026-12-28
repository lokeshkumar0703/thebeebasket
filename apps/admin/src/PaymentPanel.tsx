import { useEffect, useRef, useState } from "react";
import "./PaymentPanel.css";

type Refund = {
  id: string;
  amountPaise: number;
  status: string;
  providerId?: string;
  bankReference?: string;
  createdAt: string;
  reason?: string;
  lastError?: string;
};
type Payment = {
  status: string;
  paymentStatus: string;
  totalPaise: number;
  remainingPaise: number;
  canCancel: boolean;
  policy: string;
  timeline: string;
  paymentReview?: string;
  refunds: Refund[];
};
const money = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    n / 100,
  );

export default function PaymentPanel({
  base,
  admin = false,
  request = fetch,
  onChange,
}: {
  base: string;
  admin?: boolean;
  request?: (url: string, init?: RequestInit) => Promise<Response>;
  onChange?: () => void;
}) {
  const [data, setData] = useState<Payment | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<"refund" | "cancel">("refund");
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const key = useRef("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  useEffect(() => {
    if (dialogOpen) {
      dialog.current?.showModal();
      dialog.current
        ?.querySelector<HTMLElement>(action === "refund" ? "input" : "textarea")
        ?.focus();
    }
  }, [dialogOpen, action]);
  const mounted = useRef(true);
  async function load(signal?: AbortSignal) {
    const response = await request(base + "/payments", {
      credentials: "include",
      signal: signal ?? AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(
        result.error?.message ?? "Could not load payment history.",
      );
    if (mounted.current) setData(result.data);
  }
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    void load(controller.signal).catch((e) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    // Bounded polling; a manual check remains available after one minute.
    let count = 0;
    const timer = setInterval(() => {
      if (++count >= 6) clearInterval(timer);
      void load(controller.signal).catch(() => undefined);
    }, 10000);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      controller.abort();
    };
    // base identifies this order and its authenticated audience.
  }, [base]);

  async function reconcile() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await request(base + "/reconcile", {
        method: "POST",
        credentials: "include",
        signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error?.message ??
            "Status check unavailable. Try again shortly.",
        );
      await load();
      setNotice("Payment and refund status checked.");
      onChange?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not check status.");
    } finally {
      setBusy(false);
    }
  }
  function open(next: "refund" | "cancel") {
    setAction(next);
    setReason("");
    setAmount(((data?.remainingPaise ?? 0) / 100).toFixed(2));
    key.current = crypto.randomUUID();
    setError("");
    setDialogOpen(true);
  }
  async function submit() {
    setError("");
    if (reason.trim().length < (admin ? 10 : 3)) {
      setError(`Enter a reason of at least ${admin ? 10 : 3} characters.`);
      return;
    }
    if (action === "refund" && !/^\d+(\.\d{1,2})?$/.test(amount)) {
      setError("Enter an INR amount with at most two decimal places.");
      return;
    }
    const [whole, fraction = ""] = amount.split(".");
    const amountPaise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    if (
      action === "refund" &&
      (!Number.isSafeInteger(amountPaise) ||
        amountPaise < 100 ||
        amountPaise > (data?.remainingPaise ?? 0))
    ) {
      setError(
        "Amount must be at least INR 1 and within the remaining balance.",
      );
      return;
    }
    setBusy(true);
    try {
      const response = await request(
        base +
          (action === "refund" ? "/refunds" : admin ? "/status" : "/cancel"),
        {
          method: action === "cancel" && admin ? "PATCH" : "POST",
          credentials: "include",
          signal: AbortSignal.timeout(15000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            action === "refund"
              ? { amountPaise, reason: reason.trim(), requestKey: key.current }
              : admin
                ? { status: "cancelled", note: reason.trim() }
                : { reason: reason.trim() },
          ),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error?.message ??
            "Request not confirmed. Check status before trying again.",
        );
      dialog.current?.close();
      await load();
      onChange?.();
      setNotice(
        action === "refund"
          ? "Refund request recorded. Check its processing status below."
          : "Order cancelled. Any refund is tracked separately below.",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Request not confirmed. Check status before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="payment-panel"
      aria-label="Payment and refunds"
      aria-busy={busy}
    >
      <h4>Payment &amp; refunds</h4>
      {error && !dialog.current?.open && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data ? (
        <p>Loading payment details…</p>
      ) : (
        <>
          <p>
            Payment: <strong>{data.paymentStatus}</strong> · Order:{" "}
            {data.status.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()}
          </p>
          {data.paymentReview && <p role="status">{data.paymentReview}</p>}
          <p>
            {data.policy}{" "}
            <a
              href={
                admin
                  ? "http://127.0.0.1:5173/#/refund-policy"
                  : "#/refund-policy"
              }
            >
              Read policy
            </a>
          </p>
          {admin && (
            <p>
              Paid total {money(data.totalPaise)} · Available after refunds and
              reservations {money(data.remainingPaise)}
            </p>
          )}
          <ul>
            {data.refunds.map((refund) => (
              <li key={refund.id}>
                <strong>
                  {money(refund.amountPaise)} — {refund.status}
                </strong>
                <br />
                <time dateTime={refund.createdAt}>
                  {new Date(refund.createdAt).toLocaleString()}
                </time>
                <br />
                Reference: {refund.providerId ?? refund.id}
                {refund.bankReference && (
                  <>
                    <br />
                    Bank reference: {refund.bankReference}
                  </>
                )}
                {refund.reason && (
                  <>
                    <br />
                    Reason: {refund.reason}
                  </>
                )}
                {refund.lastError && (
                  <>
                    <br />
                    {refund.lastError}
                  </>
                )}
              </li>
            ))}
          </ul>
          {data.refunds.length > 0 && <p>{data.timeline}</p>}
          <div className="payment-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => void reconcile()}
            >
              {busy ? "Checking…" : "Check payment status"}
            </button>
            {(data.canCancel ||
              (admin &&
                ["orderPlaced", "confirmed", "packed"].includes(
                  data.status,
                ))) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => open("cancel")}
              >
                Cancel {data.paymentStatus === "pending" ? "unpaid " : ""}order
              </button>
            )}
            {admin &&
              ["paid", "refunded"].includes(data.paymentStatus) &&
              data.remainingPaise >= 100 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => open("refund")}
                >
                  Issue refund exception
                </button>
              )}
          </div>
        </>
      )}
      <dialog
        ref={dialog}
        onClose={() => setDialogOpen(false)}
        aria-label={
          action === "refund"
            ? "Confirm refund exception"
            : "Confirm cancellation"
        }
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <h3>
            {action === "refund"
              ? "Confirm refund exception"
              : "Confirm cancellation"}
          </h3>
          <p>
            {admin
              ? "Record the approval or exception basis. This does not change the published policy."
              : "Only an unpaid, unfulfilled order can be cancelled here. Payment status will be checked again."}
          </p>
          {action === "refund" ? (
            <label>
              Refund amount (INR)
              <input
                autoFocus
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={busy}
              />
            </label>
          ) : (
            <p>
              Refund requested:{" "}
              {data?.paymentStatus === "paid"
                ? money(data.remainingPaise) + " remaining balance"
                : "INR 0.00 for an unpaid order"}
              . No new fees or deductions are applied.
            </p>
          )}
          <label>
            {admin ? "Approval / exception reason" : "Cancellation reason"}
            <textarea
              autoFocus={action === "cancel"}
              value={reason}
              maxLength={200}
              onChange={(e) => setReason(e.target.value)}
              disabled={busy}
              required
            />
          </label>
          {data && (
            <p>
              Order total {money(data.totalPaise)} · Already refunded or
              reserved {money(data.totalPaise - data.remainingPaise)} ·
              Remaining {money(data.remainingPaise)}
            </p>
          )}
          <p>{data?.timeline}</p>
          {error && <p role="alert">{error}</p>}
          <div className="payment-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              Go back
            </button>
            <button type="submit" disabled={busy}>
              {busy
                ? "Submitting…"
                : "Confirm " +
                  (action === "refund" ? "refund" : "cancellation")}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
