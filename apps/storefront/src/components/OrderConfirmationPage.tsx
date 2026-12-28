import { useEffect, useState } from 'react';
import type { ShippingAddressSnapshot } from '@thebeebasket/types';
import './OrderConfirmationPage.css';

export type OrderConfirmationViewData = {
  orderNumber: string;
  status: string;
  paymentMethod?: 'razorpay' | 'cod';
  paymentStatus?: string;
  subtotal: number;
  customer: { name: string };
  shippingAddress?: ShippingAddressSnapshot;
  deliveryLocation?: { city: string; state: string };
  lines: { productName: string; packSize: string; quantity: number; unitPrice: number }[];
  statusHistory: { status: string; occurredAt: string; note?: string }[];
  shipment?: { courierName?: string; trackingNumber?: string; trackingUrl?: string };
  trackingToken?: string;
};

type Props = {
  apiBaseUrl: string;
  token: string;
  initialOrder: OrderConfirmationViewData | null;
  formatCurrency: (amount: number) => string;
};

const ORDER_STEPS = [
  'order-placed',
  'confirmed',
  'packed',
  'shipped',
  'out-for-delivery',
  'delivered',
] as const;

const STEP_LABELS: Record<string, string> = {
  'order-placed': 'Order Placed',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
  'out-for-delivery': 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

function TrackingHeader() {
  return (
    <header className="co-header">
      <div>
        <p className="co-eyebrow">THEBEEBASKET</p>
        <h1 className="co-title">Track your <em>order</em></h1>
      </div>
      <a className="co-back-link" href="#/account">My orders
        <span className="material-icons" aria-hidden="true">arrow_forward</span>
      </a>
    </header>
  );
}

export function OrderTrackingPage() {
  const [error, setError] = useState('');
  return (
    <main className="page-shell co-page oc-page">
      <TrackingHeader />
      <div className="oc-lookup-grid">
        <form className="co-card oc-lookup" onSubmit={(event) => {
          event.preventDefault();
          const input = event.currentTarget.elements.namedItem('tracking') as HTMLInputElement;
          const raw = input.value.trim();
          const token = raw.includes('#/order/') ? raw.split('#/order/').pop() : raw;
          if (!token || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(token)) {
            setError('Enter the tracking link or tracking code for your order.');
            input.focus();
            return;
          }
          window.location.hash = `#/order/${token}`;
        }}>
          <h2>Find your order</h2>
          <label htmlFor="tracking-input">Tracking link or code</label>
          <input id="tracking-input" name="tracking" type="text" autoCapitalize="none"
            spellCheck={false} aria-invalid={Boolean(error)}
            aria-describedby={error ? 'tracking-error' : 'tracking-hint'}
            onChange={() => setError('')} />
          {error ? <p id="tracking-error" role="alert">{error}</p> :
            <p id="tracking-hint">Paste the link from your order confirmation or the code at its end.</p>}
          <button className="button co-gold-button" type="submit">Track order
            <span className="material-icons" aria-hidden="true">arrow_forward</span>
          </button>
        </form>
        <aside className="co-summary-card oc-help">
          <h2>Looking for your link?</h2>
          <p>Open an order in your account to see its delivery progress.</p>
          <a className="co-back-link" href="#/account">View my orders</a>
          <a className="co-back-link" href="#/contact">Contact support</a>
        </aside>
      </div>
    </main>
  );
}

export default function OrderConfirmationPage({
  apiBaseUrl,
  token,
  initialOrder,
  formatCurrency,
}: Props) {
  const [order, setOrder] = useState<OrderConfirmationViewData | null>(initialOrder);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (refreshTick === 0 && initialOrder?.trackingToken === token) {
      setOrder(initialOrder);
      setError('');
      return;
    }
    if (refreshTick === 0) {
      setOrder(null);
      setError('');
    }
    setRefreshing(true);
    const controller = new AbortController();
    fetch(`${apiBaseUrl}/orders/track/${encodeURIComponent(token)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json()) as {
          data?: OrderConfirmationViewData;
          error?: { message?: string };
        };
        if (!response.ok || !body.data) {
          throw new Error(body.error?.message ?? 'Order not found.');
        }
        return body.data;
      })
      .then((data) => {
        setOrder((prev) => ({
          ...data,
          shippingAddress:
            data.shippingAddress ??
            (prev?.orderNumber === data.orderNumber ? prev.shippingAddress : undefined),
        }));
        setError('');
      })
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
          setError(reason instanceof Error ? reason.message : 'Could not load this order.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setRefreshing(false); });
    return () => controller.abort();
  }, [apiBaseUrl, token, initialOrder, refreshTick]);

  if (!order) {
    return (
      <main className="page-shell co-page oc-page">
        <TrackingHeader />
        <section className="co-card oc-help" aria-busy={refreshing}>
          {error && !refreshing ? <>
            <h2>Order details unavailable</h2>
            <p role="alert">{error}</p>
            <button type="button" className="button co-gold-button" onClick={() => setRefreshTick(tick => tick + 1)}>Try again</button>
            <a className="co-back-link" href="#/track">Enter another link</a>
          </> : <p role="status">Loading your order details…</p>}
        </section>
      </main>
    );
  }

  const isCancelled = order.status === 'cancelled';
  const currentIndex = ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]);
  const payment = order.paymentStatus || 'pending';
  const paymentLabel = payment.charAt(0).toUpperCase() + payment.slice(1);
  const badgeClass = payment === 'paid' ? 'is-paid' : payment === 'failed' ? 'is-failed' : 'is-pending';

  return (
    <main className="page-shell co-page oc-page">
      <TrackingHeader />
      <section className="oc-card oc-overview">
        <h2>{STEP_LABELS[order.status] || order.status}</h2>
        <div className="oc-meta-strip">
          <div>
            <span>Order number</span>
            <strong>{order.orderNumber}</strong>
          </div>
          <div>
            <span>Payment status</span>
            <strong className={`oc-pill ${badgeClass}`}>{paymentLabel}</strong>
          </div>
          <div>
            <span>Total amount</span>
            <strong>{formatCurrency(order.subtotal)}</strong>
          </div>
        </div>

        <div className="oc-actions">
          <button type="button" className="button co-gold-button" disabled={refreshing}
            onClick={() => setRefreshTick(tick => tick + 1)}>
            {refreshing ? 'Refreshing…' : 'Refresh status'}
          </button>
          <a className="co-back-link" href={isCancelled || payment === 'failed' ? '#/cart' : '#/shop'}>
            {isCancelled || payment === 'failed' ? 'Return to basket' : 'Continue shopping'}
          </a>
        </div>
        {error && <p role="alert">Could not refresh this order. Showing the last available details.</p>}
      </section>

      <section className="oc-card oc-journey">
        <h2>Order journey</h2>
        {isCancelled ? (
          <ol className="oc-steps">
            <li className="is-cancelled">
              <span>✕</span>
              <b>Cancelled</b>
              {order.statusHistory.at(-1)?.occurredAt && (
                <small>{new Date(order.statusHistory.at(-1)!.occurredAt).toLocaleString()}</small>
              )}
            </li>
          </ol>
        ) : (
          <ol className="oc-steps">
            {ORDER_STEPS.map((step, index) => (
              <li
                key={step}
                aria-current={index === currentIndex ? 'step' : undefined}
                className={index <= currentIndex ? 'is-complete' : ''}
              >
                <span>{index <= currentIndex ? '✓' : String(index + 1).padStart(2, '0')}</span>
                <b>{STEP_LABELS[step]}</b>
                {index === currentIndex && order.statusHistory.at(-1)?.occurredAt && (
                  <small>{new Date(order.statusHistory.at(-1)!.occurredAt).toLocaleString()}</small>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
      <div className="oc-details-grid">
        <section className="oc-card">
          <h2>Order summary</h2>
          <ul className="oc-items">
            {order.lines.map((line, index) => (
              <li key={`${line.productName}-${index}`}>
                <div>
                  <strong>{line.productName}</strong>
                  <small>
                    {line.packSize} × {line.quantity} · {formatCurrency(line.unitPrice)} each
                  </small>
                </div>
                <b>{formatCurrency(line.unitPrice * line.quantity)}</b>
              </li>
            ))}
          </ul>
          <dl className="oc-totals">
            <div>
              <dt>Payment method</dt>
              <dd>{order.paymentMethod === 'cod' ? 'Cash on delivery (legacy)' : 'Razorpay'}</dd>
            </div>
            <div className="is-final">
              <dt>Total</dt>
              <dd>{formatCurrency(order.subtotal)}</dd>
            </div>
          </dl>
        </section>

        <div className="oc-side">
          {(order.shippingAddress || order.deliveryLocation) && (
            <section className="oc-card">
              <h2>Delivery address</h2>
              {order.shippingAddress ? (
                <div className="oc-address">
                  {order.shippingAddress.recipientName && (
                    <strong>{order.shippingAddress.recipientName}</strong>
                  )}
                  <p>
                    {order.shippingAddress.line1}
                    {order.shippingAddress.line2 ? `, ${order.shippingAddress.line2}` : ''}
                    {order.shippingAddress.landmark
                      ? `, Near ${order.shippingAddress.landmark}`
                      : ''}
                  </p>
                  <p>
                    {order.shippingAddress.city}, {order.shippingAddress.state} –{' '}
                    {order.shippingAddress.postalCode}
                  </p>
                </div>
              ) : (
                <p className="oc-muted">
                  Delivering to {order.deliveryLocation?.city}, {order.deliveryLocation?.state}.
                  Sign in to view the full address snapshot in My Orders.
                </p>
              )}
            </section>
          )}

          {order.shipment && (
            <section className="oc-card">
              <h2>Shipment tracking</h2>
              <dl className="oc-totals">
                {order.shipment.courierName && (
                  <div>
                    <dt>Courier</dt>
                    <dd>{order.shipment.courierName}</dd>
                  </div>
                )}
                {order.shipment.trackingNumber && (
                  <div>
                    <dt>Tracking number</dt>
                    <dd>{order.shipment.trackingNumber}</dd>
                  </div>
                )}
              </dl>
              {order.shipment.trackingUrl && (
                <a
                  className="oc-track-link"
                  href={order.shipment.trackingUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Track with courier ↗
                </a>
              )}
            </section>
          )}
        </div>
      </div>

    </main>
  );
}
