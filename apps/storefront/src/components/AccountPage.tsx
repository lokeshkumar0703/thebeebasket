import { useEffect, useState } from 'react';
import { currency } from '../catalog';
import { productImage } from '../productImages';
import type { OrderConfirmationViewData } from './OrderConfirmationPage';
import PaymentPanel from './PaymentPanel';
import AccountSettings from './AccountSettings';
import './CheckoutPage.css';
import './AccountPage.css';

export type CustomerSession = {
  id: string;
  name: string;
  email?: string;
  phone: string;
  hasPassword?: boolean;
};
type Order = Pick<
  OrderConfirmationViewData,
  'orderNumber' | 'status' | 'paymentMethod' | 'paymentStatus' | 'subtotal' | 'shippingAddress' | 'shipment'
> & {
  trackingToken: string;
  createdAt: string;
  lines: Array<OrderConfirmationViewData['lines'][number] & { productId?: string }>;
};
type Props = {
  customer: CustomerSession | null;
  loading: boolean;
  apiBaseUrl: string;
  itemCount: number;
  onCustomerChange: (value: CustomerSession | null) => void;
  onSignOut: () => Promise<void>;
};
const panels = [
  { id: 'orders', label: 'Orders', icon: 'inventory_2' },
  { id: 'profile', label: 'Profile', icon: 'person_outline' },
  { id: 'password', label: 'Password', icon: 'lock_outline' },
] as const;
type Panel = (typeof panels)[number]['id'];
const statusText = (value: string) =>
  value.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase());
const dateFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function GuestAccount() {
  return (
    <section className="member-guest co-card">
      <div className="member-art">
        <img src="/brand/honey-basket-hero.png" alt="" />
      </div>
      <div className="member-invite">
        <h2>
          Welcome to <em>the hive</em>
        </h2>
        <p>
          Sign in to track deliveries, look up past orders and keep your details ready for checkout.
        </p>
        <a className="button co-gold-button co-submit-btn" href="#/auth?next=account&mode=signin">
          Sign in{' '}
          <span className="material-icons" aria-hidden="true">
            arrow_forward
          </span>
        </a>
        <a className="member-outline" href="#/auth?next=account&mode=signup">
          Create an account
        </a>
        <a className="member-link" href="#/shop">
          Browse the honey collection{' '}
          <span className="material-icons" aria-hidden="true">
            arrow_forward
          </span>
        </a>
      </div>
    </section>
  );
}

function OrderRow({ order, apiBaseUrl, onChange }: { order: Order; apiBaseUrl: string; onChange: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);
  const { lines, shippingAddress: address, paymentStatus, status } = order;
  const first = lines[0];
  const photo = first?.productId && productImage(first.productId, first.packSize, 150);
  const count = lines.reduce((n, line) => n + line.quantity, 0);
  const track = order.trackingToken && !['delivered', 'cancelled'].includes(status);
  const detailsId = 'details-' + order.orderNumber;
  return (
    <article className="member-order">
      <div className="member-order-head">
        <div>
          <h3>{order.orderNumber}</h3>
          <time dateTime={order.createdAt}>{dateFormat.format(new Date(order.createdAt))}</time>
        </div>
        <span className="member-status" data-state={status}>
          {statusText(status)}
        </span>
      </div>
      <div className="member-order-main">
        <div className="member-thumb" aria-hidden="true">
          {photo && !failed ? (
            <img src={photo.toURL()} alt="" onError={() => setFailed(true)} />
          ) : (
            <span className="material-icons">inventory_2</span>
          )}
        </div>
        <div>
          <strong>
            {first?.productName ?? 'Honey order'}
            {lines.length > 1 && ` + ${lines.length - 1} more`}
          </strong>
          <small>
            {lines.length === 1 && `${first.packSize} · `}
            {count} {count === 1 ? 'jar' : 'jars'}
          </small>
        </div>
        <div className="member-price">
          <strong>{currency(order.subtotal)}</strong>
          {paymentStatus && (
            <small>
              {paymentStatus === 'pending'
                ? 'Payment pending'
                : paymentStatus === 'failed'
                  ? 'Payment failed'
                  : statusText(paymentStatus)}
            </small>
          )}
        </div>
      </div>
      <div id={detailsId} hidden={!expanded} className="member-receipt">
        <h4>Order items</h4>
        {lines.map((line, i) => (
          <div key={i}>
            <span>
              {line.productName} · {line.packSize} × {line.quantity}
            </span>
            <strong>{currency(line.unitPrice * line.quantity)}</strong>
          </div>
        ))}
        {address && (
          <>
            <h4>Delivery address</h4>
            <address>
              {address.recipientName && (
                <>
                  {address.recipientName}
                  <br />
                </>
              )}
              {[
                address.line1,
                address.line2,
                address.landmark && `Near ${address.landmark}`,
                address.city,
                address.state,
              ]
                .filter(Boolean)
                .join(', ')}{' '}
              – {address.postalCode}
            </address>
          </>
        )}
        {order.shipment?.trackingNumber && (
          <p>
            {order.shipment.courierName || 'Tracking number'} · {order.shipment.trackingNumber}
          </p>
        )}
        <p>{order.paymentMethod === 'cod' ? 'Cash on delivery (legacy)' : 'Razorpay'}{paymentStatus && ` · ${statusText(paymentStatus)}`}</p>
      </div>
      {expanded && <PaymentPanel base={`${apiBaseUrl}/orders/customer/${encodeURIComponent(order.orderNumber)}`} onChange={onChange} />}
      <div className="member-order-actions">
        <button
          aria-expanded={expanded}
          aria-controls={detailsId}
          aria-label={`${expanded ? 'Hide' : 'View'} details for ${order.orderNumber}`}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Hide details' : 'View details'}
          <span className="material-icons" aria-hidden="true">
            {expanded ? 'expand_less' : 'expand_more'}
          </span>
        </button>
        {order.trackingToken && (
          <a
            className="member-link"
            href={`#/order/${encodeURIComponent(order.trackingToken)}`}
            aria-label={`${track ? 'Track' : 'View'} order ${order.orderNumber}`}
          >
            {track ? 'Track order' : 'View order'}{' '}
            <span className="material-icons" aria-hidden="true">
              arrow_forward
            </span>
          </a>
        )}
      </div>
    </article>
  );
}

function OrderHistory({
  apiBaseUrl,
  onExpire,
}: {
  apiBaseUrl: string;
  onExpire: (customer: null) => void;
}) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(5);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`${apiBaseUrl}/orders/customer`, {
          credentials: 'include',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          onExpire(null);
          return;
        }
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.data)) throw new Error();
        setOrders(result.data);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [apiBaseUrl, reload, onExpire]);
  const term = query.trim().toLowerCase();
  const matches =
    orders?.filter((order) =>
      [order.orderNumber, ...order.lines.map((line) => line.productName)].some((value) =>
        value.toLowerCase().includes(term),
      ),
    ) ?? [];
  return (
    <>
      <div className="co-summary-head">
        <h2>Order history</h2>
        {orders && (
          <span role="status">
            {matches.length} {matches.length === 1 ? 'order' : 'orders'}
          </span>
        )}
      </div>
      {error ? (
        <div className="member-state" role="alert">
          <h3>We couldn’t load your orders</h3>
          <p>Check your connection and try again.</p>
          <button
            className="member-outline"
            onClick={() => {
              setError(false);
              setReload((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : !orders ? (
        <p role="status">Loading your orders…</p>
      ) : !orders.length ? (
        <div className="member-state">
          <span className="material-icons" aria-hidden="true">
            shopping_basket
          </span>
          <h3>No orders yet</h3>
          <p>Once you place an order, you can check its progress here.</p>
          <a className="button co-gold-button" href="#/shop">
            Explore honey{' '}
            <span className="material-icons" aria-hidden="true">
              arrow_forward
            </span>
          </a>
        </div>
      ) : (
        <>
          <label className="member-search">
            <span className="material-icons" aria-hidden="true">
              search
            </span>
            <input
              aria-label="Search orders"
              type="search"
              value={query}
              placeholder="Search by order number or honey"
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(5);
              }}
            />
          </label>
          {!matches.length && (
            <div className="member-state">
              <h3>No matching orders</h3>
              <button className="member-link" onClick={() => setQuery('')}>
                Clear search
              </button>
            </div>
          )}
          {matches.slice(0, limit).map((order) => (
            <OrderRow key={order.orderNumber} order={order} apiBaseUrl={apiBaseUrl} onChange={() => setReload(n => n + 1)} />
          ))}
          {matches.length > limit && (
            <button className="member-outline member-more" onClick={() => setLimit((n) => n + 5)}>
              Show more orders
            </button>
          )}
        </>
      )}
    </>
  );
}

export default function AccountPage({
  customer,
  loading,
  itemCount,
  apiBaseUrl,
  onCustomerChange,
  onSignOut,
}: Props) {
  const [panel, setPanel] = useState<Panel>('orders');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  async function signOut() {
    if (itemCount && !confirm) {
      setConfirm(true);
      return;
    }
    setBusy(true);
    try {
      await onSignOut();
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }
  return (
    <main className="page-shell co-page member-page">
      <header className="co-header">
        <div>
          <p className="co-eyebrow">THEBEEBASKET</p>
          <h1 className="co-title">
            Your <em>account</em>
          </h1>
        </div>
        <a className="member-link" href="#/cart">
          <span className="material-icons" aria-hidden="true">
            shopping_bag
          </span>
          View basket ({itemCount})
        </a>
      </header>
      {loading ? (
        <div className="co-card" role="status">
          Opening your account…
        </div>
      ) : !customer ? (
        <GuestAccount />
      ) : (
        <div className="member-layout">
          <aside className="co-summary-card member-menu" aria-label="Account settings">
            <div className="member-identity">
              <span aria-hidden="true">{customer.name.trim().charAt(0).toUpperCase()}</span>
              <div>
                <h2>{customer.name}</h2>
                {customer.email && <small>{customer.email}</small>}
                {customer.phone && <small>{customer.phone}</small>}
              </div>
            </div>
            <div className="member-switch" role="group" aria-label="Account sections">
              {panels.map((tab) => (
                <button
                  type="button"
                  key={tab.id}
                  disabled={busy}
                  aria-pressed={panel === tab.id}
                  onClick={(event) => {
                    const layout = event.currentTarget.closest('.member-layout');
                    if (layout && layout.getBoundingClientRect().top < 0) {
                      layout.scrollIntoView({ block: 'start', behavior: 'instant' });
                    }
                    setPanel(tab.id);
                    setConfirm(false);
                  }}
                >
                  <span className="material-icons" aria-hidden="true">
                    {tab.icon}
                  </span>
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="member-support">
              <a href="#/contact">
                <span className="material-icons" aria-hidden="true">
                  help_outline
                </span>
                Get help
              </a>
              <button disabled={busy} onClick={signOut}>
                <span className="material-icons" aria-hidden="true">
                  logout
                </span>
                Sign out
              </button>
            </div>
            {confirm && (
              <div className="member-confirm">
                <p role="alert">Signing out will clear your basket on this device.</p>
                <button className="member-outline" disabled={busy} onClick={signOut}>
                  Sign out and clear basket
                </button>
                <button disabled={busy} className="member-link" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
              </div>
            )}
          </aside>
          <section
            className="co-card member-panel"
            aria-label={
              panel === 'orders'
                ? 'Order history'
                : panel === 'profile'
                  ? 'Edit profile'
                  : 'Change password'
            }
          >
            {panel === 'orders' ? (
              <OrderHistory apiBaseUrl={apiBaseUrl} onExpire={onCustomerChange} />
            ) : (
              <AccountSettings
                key={panel}
                mode={panel}
                customer={customer}
                apiBaseUrl={apiBaseUrl}
                onCustomerChange={onCustomerChange}
                onBusy={setBusy}
              />
            )}
          </section>
        </div>
      )}
    </main>
  );
}
