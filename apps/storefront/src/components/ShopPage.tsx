import { useState } from 'react';
import { type Product, type Variant } from '../catalog';
import CatalogNotice from './CatalogNotice';
import ShopGrid, { preferredPack } from './ShopGrid';
import './CheckoutPage.css';
import './ShopPage.css';

export const defaultShopOptions = {
  category: '',
  sort: 'featured',
  price: 'any',
  size: '',
  inStock: false,
  selected: {} as Record<string, string>,
};
type Options = typeof defaultShopOptions;
type ShopProps = {
  options: Options;
  setOptions: (options: Options) => void;
  products: Product[];
  cart: Record<string, number>;
  onAdd: (product: Product, variant: Variant) => void;
  openBasket: () => void;
  catalogUnavailable: boolean;
  purchaseBlocked: boolean;
  catalogRetrying: boolean;
  onRetryCatalog: () => void;
  sampleMode: boolean;
};
const prices = {
  any: 'All prices',
  under500: 'Under ₹500',
  '500to999': '₹500–₹999',
  '1000plus': '₹1,000+',
};

function matchesPriceBand(price: number, band: string) {
  if (band === 'under500') return price < 500;
  if (band === '500to999') return price >= 500 && price < 1000;
  if (band === '1000plus') return price >= 1000;
  return true;
}

export default function ShopPage({
  options,
  setOptions,
  products,
  cart,
  onAdd,
  openBasket,
  catalogUnavailable,
  purchaseBlocked,
  catalogRetrying,
  onRetryCatalog,
  sampleMode,
}: ShopProps) {
  const [expanded, setExpanded] = useState(false);
  const { category, sort, price, size, inStock, selected } = options;
  const update = (changes: Partial<Options>) => setOptions({ ...options, ...changes });
  const reset = () => setOptions({ ...defaultShopOptions, sort, selected });
  const sizes = new Map(products.flatMap((p) => p.variants.map((v) => [v.id, v.label] as const)));
  const results = products.flatMap((product) => {
    if (category && product.id !== category) return [];
    const variants = product.variants.filter(
      (v) =>
        (!inStock || v.stock > 0) && (!size || v.id === size) && matchesPriceBand(v.price, price),
    );
    if (!variants.length) return [];
    const pack = preferredPack(variants, selected[product.id]);
    return [{ product, variants, pack }];
  });
  if (sort === 'name') results.sort((a, b) => a.product.name.localeCompare(b.product.name));
  if (sort === 'price' || sort === 'high')
    results.sort((a, b) => (sort === 'price' ? 1 : -1) * (a.pack.price - b.pack.price));
  function choosePack(input: HTMLInputElement, productId: string) {
    const top = input.getBoundingClientRect().top;
    update({ selected: { ...selected, [productId]: input.value } });
    if (sort !== 'price' && sort !== 'high') return;
    // Keep the selected pack under the shopper's finger when the grid reorders.
    requestAnimationFrame(() => {
      if (!input.isConnected) return;
      const shift = input.getBoundingClientRect().top - top;
      if (shift) window.scrollBy({ top: shift, behavior: 'instant' });
    });
  }
  const filterCount = Number(price !== 'any') + Number(Boolean(size)) + Number(inStock);
  const varieties = [{ id: '', name: 'All honey' }, ...products];
  return (
    <main className="page-shell co-page shop-page">
      <header className="co-header">
        <div>
          <p className="co-eyebrow">THE HONEY COLLECTION</p>
          <h1 className="co-title">
            Shop the <em>hive</em>
          </h1>
        </div>
        <div className="shop-tools">
          <span role="status">
            {results.length} {results.length === 1 ? 'variety' : 'varieties'}
          </span>
          <label>
            Sort by
            <select value={sort} onChange={(e) => update({ sort: e.target.value })}>
              <option value="featured">Featured</option>
              <option value="price">Price low to high</option>
              <option value="high">Price high to low</option>
              <option value="name">Name A–Z</option>
            </select>
          </label>
        </div>
      </header>
      {catalogUnavailable && (
        <CatalogNotice
          retrying={catalogRetrying}
          onRetry={onRetryCatalog}
          sampleMode={sampleMode}
        />
      )}
      <div className="shop-controls">
        <div className="shop-varieties" role="group" aria-label="Honey variety">
          {varieties.map((v) => (
            <button
              key={v.id}
              aria-pressed={category === v.id}
              onClick={() => update({ category: v.id })}
            >
              {v.name}
            </button>
          ))}
        </div>
        <select
          className="shop-variety-select"
          aria-label="Honey variety"
          value={category}
          onChange={(e) => update({ category: e.target.value })}
        >
          {varieties.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <button
          className="shop-toggle"
          aria-expanded={expanded}
          aria-controls="shop-options"
          onClick={() => setExpanded(!expanded)}
        >
          <span className="material-icons" aria-hidden="true">
            tune
          </span>
          Filters{filterCount > 0 && ` (${filterCount})`}
        </button>
      </div>
      <div className="shop-options" id="shop-options" hidden={!expanded}>
        <label>
          Price per jar
          <select value={price} onChange={(e) => update({ price: e.target.value })}>
            {Object.entries(prices).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Pack size
          <select value={size} onChange={(e) => update({ size: e.target.value })}>
            <option value="">All sizes</option>
            {Array.from(sizes, ([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={inStock}
            onChange={(e) => update({ inStock: e.target.checked })}
          />
          In stock only
        </label>
        <button className="shop-reset" onClick={reset}>
          Clear filters
        </button>
      </div>
      {!expanded && filterCount > 0 && (
        <div className="shop-active">
          <span>
            {[
              price !== 'any' && prices[price as keyof typeof prices],
              sizes.get(size),
              inStock && 'In stock only',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <button className="shop-reset" onClick={reset}>
            Clear filters
          </button>
        </div>
      )}
      {results.length ? (
        <ShopGrid
          results={results}
          cart={cart}
          purchaseBlocked={purchaseBlocked}
          onAdd={onAdd}
          openBasket={openBasket}
          choosePack={choosePack}
        />
      ) : (
        <section className="co-empty">
          <span className="material-icons" aria-hidden="true">
            filter_alt_off
          </span>
          <h2>No matching honey</h2>
          <p>Try another pack size or price range.</p>
          <button className="button co-gold-button" onClick={reset}>
            Show all honey
          </button>
        </section>
      )}
    </main>
  );
}
