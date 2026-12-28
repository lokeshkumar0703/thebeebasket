import { cartKey, currency, type Product, type Variant } from '../catalog';
import ProductVisual from './ProductVisual';
import './ShopPage.css';

export function preferredPack(variants: Variant[], selected?: string) {
  return (
    variants.find((v) => v.id === selected) ?? variants.find((v) => v.stock > 0) ?? variants[0]
  );
}

export type GridProps = {
  results: Array<{ product: Product; variants: Variant[]; pack: Variant }>;
  cart: Record<string, number>;
  choosePack: (input: HTMLInputElement, productId: string) => void;
  onAdd: (product: Product, pack: Variant) => void;
  openBasket: () => void;
  heading?: 'h2' | 'h3';
  purchaseBlocked?: boolean;
};

export default function ShopGrid({
  results,
  cart,
  choosePack,
  onAdd,
  openBasket,
  heading: Heading = 'h2',
  purchaseBlocked = false,
}: GridProps) {
  return (
    <div className="shop-grid">
      {results.map(({ product, variants, pack }) => {
        const href = `#/product/${product.id}?pack=${encodeURIComponent(pack.id)}`;
        const quantity = cart[cartKey(product.id, pack.id)] ?? 0;
        const atLimit = quantity >= Math.min(25, pack.stock);
        const action = purchaseBlocked
          ? 'Add to basket'
          : atLimit
            ? quantity
              ? 'View basket'
              : 'Out of stock'
            : 'Add to basket';
        return (
          <article className="shop-item" key={product.id}>
            <a
              className="shop-photo"
              href={href}
              aria-label={`View ${product.name}, ${pack.label}`}
            >
              <ProductVisual product={product} packSize={pack.id} />
              {pack.mrp > pack.price && pack.stock > 0 && (
                <span>Save {currency(pack.mrp - pack.price)}</span>
              )}
            </a>
            <div className="shop-copy">
              <Heading>
                <a href={href}>{product.name}</a>
              </Heading>
              {product.story?.trim() && <p>{product.story}</p>}
              <div className="shop-price" aria-live="polite">
                <strong>{currency(pack.price)}</strong>
                {pack.mrp > pack.price && <del>{currency(pack.mrp)}</del>}
                <small className={pack.stock ? '' : 'sold-out'}>
                  {!pack.stock
                    ? 'Out of stock'
                    : quantity
                      ? `${quantity} in basket`
                      : `${pack.stock} in stock`}
                </small>
              </div>
              <div className="shop-packs" role="group" aria-label={`${product.name} pack size`}>
                {variants.map((v) => (
                  <label key={v.id}>
                    <input
                      type="radio"
                      name={`size-${product.id}`}
                      value={v.id}
                      checked={pack.id === v.id}
                      onChange={(event) => choosePack(event.currentTarget, product.id)}
                    />
                    <span>
                      {v.label}
                      {!v.stock && <small>Sold out</small>}
                    </span>
                  </label>
                ))}
              </div>
              <button
                className="button co-gold-button"
                aria-label={`${action}, ${product.name}, ${pack.label}`}
                disabled={purchaseBlocked || (!pack.stock && !quantity)}
                onClick={() => (atLimit ? openBasket() : onAdd(product, pack))}
              >
                <span className="material-icons" aria-hidden="true">
                  shopping_bag
                </span>
                {action}
              </button>
              {purchaseBlocked && (
                <p className="catalog-blocked-note">
                  Buying is paused while live prices are unavailable.
                </p>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
