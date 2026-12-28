import { useState } from 'react';
import { productImage } from '../productImages';
import CatalogNotice from './CatalogNotice';
import './CheckoutPage.css';
import './CartPage.css';
import './CartDrawer.css';

type BasketLine = {
  key: string;
  product: { id: string; name: string; icon: string };
  variant: { id: string; label: string; price: number; stock: number };
  quantity: number;
};

type CartProps = {
  lines: BasketLine[];
  itemCount: number;
  subtotal: number;
  formatCurrency: (amount: number) => string;
  changeQuantity: (key: string, delta: number) => void;
  signedIn: boolean;
  closeDrawer?: () => void;
  catalogUnavailable?: boolean;
  purchaseBlocked?: boolean;
  catalogRetrying?: boolean;
  onRetryCatalog?: () => void;
  sampleMode?: boolean;
};

function BasketPhoto({ product, variant }: Pick<BasketLine, 'product' | 'variant'>) {
  const [failed, setFailed] = useState(false);
  const photo = productImage(product.id, variant.id, 220);
  return (
    <span className="basket-photo" aria-hidden="true">
      {photo && !failed ? (
        <img src={photo.toURL()} alt="" onError={() => setFailed(true)} />
      ) : (
        product.icon
      )}
    </span>
  );
}

export default function CartPage({
  lines,
  itemCount,
  subtotal,
  formatCurrency,
  changeQuantity,
  signedIn,
  closeDrawer,
  catalogUnavailable = false,
  purchaseBlocked = false,
  catalogRetrying = false,
  onRetryCatalog,
  sampleMode = false,
}: CartProps) {
  const [removed, setRemoved] = useState<BasketLine | null>(null);
  const blocked = lines.some(({ variant, quantity }) => quantity > variant.stock);
  const count = `${itemCount} ${itemCount === 1 ? 'jar' : 'jars'}`;
  function adjust(line: BasketLine, delta: number) {
    if (delta === -line.quantity) setRemoved(line);
    changeQuantity(line.key, delta);
  }

  const undo = (
    <div role="status">
      {removed && !lines.some((line) => line.key === removed.key) && (
        <div className="basket-undo">
          <span>
            Removed {removed.product.name} ({removed.variant.label}) × {removed.quantity}.
          </span>
          {removed.variant.stock > 0 && (
            <button
              disabled={purchaseBlocked}
              onClick={() => {
                changeQuantity(removed.key, removed.quantity);
                setRemoved(null);
              }}
            >
              {removed.quantity > removed.variant.stock ? 'Restore available jars' : 'Undo'}
            </button>
          )}
        </div>
      )}
    </div>
  );
  const empty = (
    <section className="co-empty">
      <span className="material-icons" aria-hidden="true">
        shopping_basket
      </span>
      <h2>Your basket is empty</h2>
      <p>Choose a jar of honey to get started.</p>
      <a className="button co-gold-button" href="#/shop" onClick={closeDrawer}>
        Explore honey{' '}
        <span className="material-icons" aria-hidden="true">
          arrow_forward
        </span>
      </a>
    </section>
  );
  const items = (
    <ul className="basket-lines">
      {lines.map((line) => {
        const { key, product, variant, quantity } = line;
        const label = `${product.name}, ${variant.label}`;
        const limit = Math.min(25, variant.stock);
        return (
          <li key={key} className="basket-product">
            <a
              className="basket-product-link"
              onClick={closeDrawer}
              href={`#/product/${product.id}?pack=${encodeURIComponent(variant.id)}`}
            >
              <BasketPhoto product={product} variant={variant} />
              <span className="basket-description">
                <strong>{product.name}</strong>
                <small>
                  {variant.label} · {formatCurrency(variant.price)} each
                </small>
              </span>
            </a>
            <div className="basket-counter" role="group" aria-label={`Quantity for ${label}`}>
              <button
                disabled={!limit}
                aria-label={`Decrease quantity for ${label}`}
                onClick={() => adjust(line, -1)}
              >
                −
              </button>
              <span>{quantity}</span>
              <button
                disabled={purchaseBlocked || quantity >= limit}
                aria-label={`Increase quantity for ${label}`}
                onClick={() => adjust(line, 1)}
              >
                +
              </button>
            </div>
            <strong className="basket-price">{formatCurrency(variant.price * quantity)}</strong>
            <button
              className="basket-delete"
              aria-label={`Remove ${label} from basket`}
              onClick={() => adjust(line, -quantity)}
            >
              <span className="material-icons" aria-hidden="true">
                delete_outline
              </span>
              Remove
            </button>
            {quantity >= limit && (
              <div className="basket-limit" role="status">
                {!limit ? (
                  'Out of stock. Remove this jar to continue.'
                ) : quantity > limit ? (
                  <>
                    Only {limit} available.{' '}
                    <button onClick={() => adjust(line, limit - quantity)}>
                      Update quantity to {limit}
                    </button>
                  </>
                ) : limit === 25 ? (
                  'Maximum 25 per order.'
                ) : (
                  'All available jars are in your basket.'
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
  const actions = (
    <>
      {purchaseBlocked ? (
        <>
          <p className="basket-warning" role="alert">
            Checkout and quantity increases are disabled until live prices and stock reconnect.
          </p>
          <button className="button co-gold-button co-submit-btn" disabled>
            {signedIn ? 'Continue to checkout' : 'Sign in to checkout'}
          </button>
        </>
      ) : blocked ? (
        <>
          <p className="basket-warning" role="alert">
            Update unavailable items to continue.
          </p>
          <button className="button co-gold-button co-submit-btn" disabled>
            Continue to checkout
          </button>
        </>
      ) : (
        <a
          className="button co-gold-button co-submit-btn"
          onClick={closeDrawer}
          href={signedIn ? '#/checkout' : '#/auth?next=checkout'}
        >
          {signedIn ? 'Continue to checkout' : 'Sign in to checkout'}
          <span className="material-icons" aria-hidden="true">
            arrow_forward
          </span>
        </a>
      )}
      <p className="basket-security">
        <span className="material-icons" aria-hidden="true">
          lock
        </span>
        Secure payment via Razorpay
      </p>
    </>
  );

  if (closeDrawer) {
    return (
      <div className="page-shell co-page basket-page basket-panel">
        <div className="basket-panel-head">
          <h2 className="co-title" id="basket-heading">
            Your <em>basket</em>
          </h2>
          <span className="basket-panel-count">{count}</span>
          <button type="button" aria-label="Close basket" onClick={closeDrawer}>
            <span className="material-icons" aria-hidden="true">
              close
            </span>
          </button>
        </div>
        {catalogUnavailable && onRetryCatalog && (
          <div className="basket-notice-wrap">
            <CatalogNotice
              variant="compact"
              retrying={catalogRetrying}
              onRetry={onRetryCatalog}
              sampleMode={sampleMode}
            />
          </div>
        )}
        {undo}
        <div className="basket-panel-body basket-products">{lines.length ? items : empty}</div>
        {lines.length > 0 && (
          <div className="basket-panel-foot basket-summary">
            <div className="basket-panel-total" aria-live="polite" aria-atomic="true">
              <span>Subtotal</span>
              <strong>{formatCurrency(subtotal)}</strong>
            </div>
            <div className="basket-panel-actions">
              {actions}
              <a className="basket-full-link" href="#/cart" onClick={closeDrawer}>
                View full basket
              </a>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <main className="page-shell co-page basket-page">
      <div className="co-topbar">
        <a className="co-back-link" href="#/shop">
          <span className="material-icons" aria-hidden="true">
            arrow_back
          </span>
          Continue shopping
        </a>
      </div>
      <header className="co-header">
        <h1 className="co-title">
          Your <em>basket</em>
        </h1>
        {lines.length > 0 && (
          <ol className="basket-path" aria-label="Order progress">
            <li aria-current="step">
              <span className="material-icons" aria-hidden="true">
                shopping_bag
              </span>
              Basket
            </li>
            <li>
              <span className="material-icons" aria-hidden="true">
                chevron_right
              </span>
              Delivery
            </li>
            <li>
              <span className="material-icons" aria-hidden="true">
                chevron_right
              </span>
              Payment
            </li>
          </ol>
        )}
      </header>
      {catalogUnavailable && onRetryCatalog && (
        <CatalogNotice
          retrying={catalogRetrying}
          onRetry={onRetryCatalog}
          sampleMode={sampleMode}
        />
      )}
      {undo}
      {lines.length === 0 ? (
        empty
      ) : (
        <div className="co-layout">
          <section className="co-card basket-products" aria-labelledby="basket-items">
            <div className="co-summary-head">
              <h2 id="basket-items">Your items</h2>
              <span>{count}</span>
            </div>
            {items}
          </section>
          <aside className="co-summary basket-summary" aria-label="Order summary">
            <div className="co-summary-card">
              <div className="co-summary-head">
                <h2>Order summary</h2>
              </div>
              <dl className="co-totals">
                <div>
                  <dt>Item subtotal</dt>
                  <dd>{formatCurrency(subtotal)}</dd>
                </div>
                <div>
                  <dt>Shipping</dt>
                  <dd className="is-muted">Confirmed before dispatch</dd>
                </div>
                <div>
                  <dt>Taxes</dt>
                  <dd className="is-muted">Shown on invoice if applicable</dd>
                </div>
                <div className="co-total-final" aria-live="polite" aria-atomic="true">
                  <dt>Total ({count})</dt>
                  <dd>{formatCurrency(subtotal)}</dd>
                </div>
              </dl>
              {actions}
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
