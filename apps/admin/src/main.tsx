import PaymentPanel from './PaymentPanel';
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  CatalogProduct,
  ContactEnquiryStatus,
  ContactEnquirySummary,
  HoneyCategory,
  InventoryMovement,
  NewsletterSubscriberSummary,
  PackSize,
} from '@thebeebasket/types';
import './style.css';

type Section =
  | 'Overview'
  | 'Products'
  | 'Inventory'
  | 'Orders'
  | 'Customers'
  | 'Enquiries'
  | 'Reviews'
  | 'Categories'
  | 'Homepage content'
  | 'Settings';
type Variant = {
  id: string;
  packSize: PackSize;
  sku: string;
  size: string;
  price: number;
  mrp: number;
  onHand: number;
  reserved: number;
  available: number;
  threshold: number;
};
type Product = {
  id: string;
  name: string;
  subtitle: string;
  story: string;
  categoryId: HoneyCategory;
  visibility: CatalogProduct['visibility'];
  category: string;
  sku: string;
  price: number;
  stock: number;
  status: 'Published' | 'Draft' | 'Archived';
  sizes: string;
  variants: Variant[];
};
type ProductEditInput = Pick<
  CatalogProduct,
  'name' | 'subtitle' | 'category' | 'story' | 'visibility'
> & {
  variants: {
    id: string;
    packSize: PackSize;
    sku: string;
    price: number;
    mrp: number;
    onHand: number;
    lowStockThreshold: number;
  }[];
};
type InventoryAdjustment = {
  variantId: string;
  type: 'stock-in' | 'stock-out' | 'adjustment';
  quantity: number;
  reason: string;
};
type InventoryMovementRow = InventoryMovement & {
  productId: string;
  productName: string;
};

const initialProducts: Product[] = [
  {
    id: 'raw-honey',
    name: 'Raw Honey',
    subtitle: 'Raw honey from Madurai.',
    story: 'A simple honey selection for your everyday table.',
    categoryId: 'raw-honey',
    visibility: 'published',
    category: 'Raw Honey',
    sku: 'TB-RAW-250',
    price: 269,
    stock: 15,
    status: 'Published',
    sizes: '250 g · 500 g · 1 kg',
    variants: [],
  },
  {
    id: 'hill-honey',
    name: 'Hill Honey',
    subtitle: 'Hill honey gathered around Madurai.',
    story: 'A thoughtful honey selection inspired by the hills.',
    categoryId: 'hill-honey',
    visibility: 'published',
    category: 'Hill Honey',
    sku: 'TB-HIL-250',
    price: 299,
    stock: 13,
    status: 'Published',
    sizes: '250 g · 500 g · 1 kg',
    variants: [],
  },
  {
    id: 'multifloral-honey',
    name: 'Multifloral Honey',
    subtitle: 'Multifloral honey from Madurai.',
    story: 'A honey selection gathered from a variety of blossoms.',
    categoryId: 'multifloral-honey',
    visibility: 'published',
    category: 'Multifloral Honey',
    sku: 'TB-MFL-250',
    price: 249,
    stock: 19,
    status: 'Published',
    sizes: '250 g · 500 g · 1 kg',
    variants: [],
  },
  {
    id: 'kombu-honey',
    name: 'Kombu Honey',
    subtitle: 'Kombu honey from Madurai.',
    story: 'A distinctive honey selection for a little something special.',
    categoryId: 'kombu-honey',
    visibility: 'published',
    category: 'Kombu Honey',
    sku: 'TB-KOM-250',
    price: 299,
    stock: 12,
    status: 'Published',
    sizes: '250 g · 500 g · 1 kg',
    variants: [],
  },
];
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() || 'http://127.0.0.1:5000/api/v1';
const adminTokenKey = 'thebeebasket-admin-session';
function adminFetch(url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const token = sessionStorage.getItem(adminTokenKey);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(url, { ...init, headers }).then((response) => {
    if (response.status === 401 && token) window.dispatchEvent(new Event('thebeebasket:admin-unauthorized'));
    return response;
  });
}
const categoryNames: Record<HoneyCategory, string> = {
  'raw-honey': 'Raw Honey',
  'hill-honey': 'Hill Honey',
  'multifloral-honey': 'Multifloral Honey',
  'kombu-honey': 'Kombu Honey',
  'natural-honey': 'Natural Honey',
  'forest-honey': 'Forest Honey',
  'honey-comb': 'Honey Comb',
};
const packLabels: Record<PackSize, string> = {
  '250g': '250 g',
  '500g': '500 g',
  '1kg': '1 kg',
};
function fromCatalogProduct(item: CatalogProduct): Product {
  const variants = item.variants.map((variant) => ({
    id: variant.id,
    packSize: variant.packSize,
    sku: variant.sku,
    size: packLabels[variant.packSize],
    price: variant.price,
    mrp: variant.mrp,
    onHand: variant.stock.onHand,
    reserved: variant.stock.reserved,
    available: variant.stock.available,
    threshold: variant.stock.lowStockThreshold,
  }));
  return {
    id: item.id,
    name: item.name,
    subtitle: item.subtitle,
    story: item.story,
    categoryId: item.category,
    visibility: item.visibility,
    category: categoryNames[item.category],
    sku: variants[0]?.sku ?? '—',
    price: variants[0]?.price ?? 0,
    stock: variants.reduce((sum, variant) => sum + variant.available, 0),
    status:
      item.visibility === 'published'
        ? 'Published'
        : item.visibility === 'archived'
          ? 'Archived'
          : 'Draft',
    sizes: variants.length
      ? variants.map((variant) => variant.size).join(' · ')
      : 'Variants not set',
    variants,
  };
}
const nav: { name: Section; icon: string }[] = [
  { name: 'Overview', icon: '⌂' },
  { name: 'Products', icon: '▦' },
  { name: 'Inventory', icon: '▤' },
  { name: 'Orders', icon: '♧' },
  { name: 'Customers', icon: '♙' },
  { name: 'Enquiries', icon: '✉' },
  { name: 'Reviews', icon: '☆' },
  { name: 'Categories', icon: '◫' },
  { name: 'Homepage content', icon: '▧' },
  { name: 'Settings', icon: '⚙' },
];
const money = (n: number) => `₹${n.toLocaleString('en-IN')}`;

function App() {
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem(adminTokenKey) ?? '');
  const [section, setSection] = useState<Section>('Overview');
  const [products, setProducts] = useState(initialProducts);
  const [catalogSource, setCatalogSource] = useState<
    'connecting' | 'api' | 'fallback'
  >('connecting');
  const [query, setQuery] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [notice, setNotice] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('Raw Honey');
  const [addingProduct, setAddingProduct] = useState(false);
  const [addProductError, setAddProductError] = useState('');
  const filtered = useMemo(
    () =>
      products.filter((p) =>
        `${p.name} ${p.category} ${p.sku}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [products, query],
  );

  useEffect(() => {
    if (!adminToken) return;
    const controller = new AbortController();
    adminFetch(`${apiBaseUrl}/catalog/products?includeDrafts=true`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error('Catalog request failed');
        return response.json() as Promise<{ data: CatalogProduct[] }>;
      })
      .then((payload) => {
        setProducts(payload.data.map(fromCatalogProduct));
        setCatalogSource('api');
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setCatalogSource('fallback');
          setEditingProduct(null);
        }
      });
    return () => controller.abort();
  }, [adminToken]);

  useEffect(() => {
    const onUnauthorized = () => {
      sessionStorage.removeItem(adminTokenKey);
      setAdminToken('');
    };
    window.addEventListener('thebeebasket:admin-unauthorized', onUnauthorized);
    return () => window.removeEventListener('thebeebasket:admin-unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    if (!mobileNav && !showForm && !editingProduct) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (editingProduct) {
        setEditingProduct(null);
      } else if (showForm) {
        setShowForm(false);
        setAddProductError('');
      } else if (mobileNav) {
        setMobileNav(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNav, showForm, editingProduct]);

  async function addProduct(event: React.FormEvent) {
    event.preventDefault();
    if (addingProduct) return;
    const clean = formName.trim();
    if (!clean) return;
    setAddingProduct(true);
    setAddProductError('');
    const category = (Object.entries(categoryNames).find(
      ([, name]) => name === formCategory,
    )?.[0] ?? 'raw-honey') as HoneyCategory;
    try {
      const response = await adminFetch(`${apiBaseUrl}/catalog/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: clean,
          subtitle: `A new ${formCategory.toLowerCase()} selection.`,
          category,
          story:
            'Draft preview entry. Add verified origin and product details before publishing.',
        }),
      });
      const payload = (await response.json()) as {
        data?: CatalogProduct;
        error?: { message?: string };
      };
      if (!response.ok || !payload.data)
        throw new Error(payload.error?.message ?? 'Could not create product.');
      const created = fromCatalogProduct(payload.data);
      setProducts((rows) => [...rows, created]);
      setEditingProduct(created);
      setShowForm(false);
      setFormName('');
      setNotice('Draft saved. Add pack prices and stock before publishing.');
    } catch (error) {
      setAddProductError(
        error instanceof TypeError
          ? 'Could not reach the local API. Check that it is running, then try again.'
          : error instanceof Error
            ? error.message
            : 'Could not reach the local catalog API. Start the API and try again.',
      );
    } finally {
      setAddingProduct(false);
    }
  }

  async function saveProduct(productId: string, input: ProductEditInput) {
    const response = await adminFetch(
      `${apiBaseUrl}/catalog/products/${encodeURIComponent(productId)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
    const payload = (await response.json()) as {
      data?: CatalogProduct;
      error?: { message?: string };
    };
    if (!response.ok || !payload.data)
      throw new Error(payload.error?.message ?? 'Could not save product.');
    const updated = fromCatalogProduct(payload.data);
    setProducts((rows) =>
      rows.map((row) => (row.id === updated.id ? updated : row)),
    );
    setEditingProduct(null);
    setNotice('Product and pack variants saved to the local database.');
  }

  async function adjustInventory(input: InventoryAdjustment) {
    const response = await adminFetch(`${apiBaseUrl}/inventory/adjustments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const payload = (await response.json()) as {
      product?: CatalogProduct;
      error?: { message?: string };
    };
    if (!response.ok || !payload.product) {
      throw new Error(
        payload.error?.message ?? 'Could not save the stock adjustment.',
      );
    }
    const updated = fromCatalogProduct(payload.product);
    setProducts((rows) =>
      rows.map((row) => (row.id === updated.id ? updated : row)),
    );
    setNotice('Stock adjustment saved to the local database.');
  }

  async function signOut() {
    try { await adminFetch(`${apiBaseUrl}/auth/admin/logout`, { method: 'POST' }); } catch { /* clear local session even if API is offline */ }
    sessionStorage.removeItem(adminTokenKey);
    setAdminToken('');
    setProducts(initialProducts);
    setCatalogSource('connecting');
  }

  if (!adminToken) {
    return <AdminLogin onAuthenticated={(token) => { sessionStorage.setItem(adminTokenKey, token); setAdminToken(token); }} />;
  }

  return (
    <div className="admin-app">
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="sidebar-head">
          <a className="brand" href="/" aria-label="TheBeeBasket admin home">
            <span className="brand-icon">
              <img src="/brand/thebeebasket_logo.svg" alt="" />
            </span>
            <span>
              <b>TheBeeBasket</b>
              <small>ADMIN WORKSPACE</small>
            </span>
          </a>
          <button
            type="button"
            className="sidebar-close"
            aria-label="Close navigation"
            onClick={() => setMobileNav(false)}
          >
            ×
          </button>
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {nav.map((item) => (
            <button
              key={item.name}
              className={`nav-item ${section === item.name ? 'active' : ''}`}
              onClick={() => {
                setSection(item.name);
                setMobileNav(false);
                setNotice('');
              }}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.name}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="avatar">TB</span>
          <div>
            <b>Store preview</b>
            <small>Local only</small>
          </div>
          <span className="dots">···</span>
        </div>
      </aside>
      {mobileNav && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setMobileNav(false)}
        />
      )}
      <main className="main-panel">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu"
              onClick={() => setMobileNav(true)}
              aria-label="Open navigation"
              aria-expanded={mobileNav}
            >
              ☰
            </button>
            <div className="crumb">
              Store <span>/</span> <b>{section}</b>
            </div>
          </div>
          <div className="top-actions">
            <span className="preview-pill" aria-label="Local preview">
              <span aria-hidden="true" /> Local preview
            </span>
            <button type="button" className="top-icon" title="Notifications" aria-label="Notifications (2 unread)">
              ♧<em>2</em>
            </button>
            <button type="button" className="avatar avatar-small admin-signout" title="Sign out" aria-label="Sign out" onClick={() => void signOut()}>LK</button>
          </div>
        </header>
        <div className="page-content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">THE BEE BASKET · MADURAI</p>
              <h1>
                {section === 'Overview' ? 'Good morning, Lokesh' : section}
              </h1>
              <p className="subheading">
                {section === 'Overview'
                  ? 'Here’s what’s happening with your store today.'
                  : descriptions[section]}
              </p>
            </div>
            {section === 'Products' && (
              <button
                className="primary-button"
                disabled={catalogSource !== 'api'}
                onClick={() => setShowForm(true)}
              >
                ＋ Add product
              </button>
            )}
          </div>
          {catalogSource === 'fallback' && (
            <div className="source-note source-warning">
              Local API is unavailable. Showing fallback demo catalog data.
            </div>
          )}
          {section === 'Overview' && catalogSource === 'api' && (
            <div className="source-note">
              Catalog connected to local API · preview data only
            </div>
          )}
          {notice && (
            <div className="notice">
              ✓ {notice}
              <button onClick={() => setNotice('')}>×</button>
            </div>
          )}
          {section === 'Overview' && (
            <Overview products={products} onNavigate={setSection} />
          )}
          {section === 'Products' && (
            <Products
              products={filtered}
              query={query}
              setQuery={setQuery}
              onAdd={() => setShowForm(true)}
              onEdit={setEditingProduct}
              onNotice={setNotice}
              canManage={catalogSource === 'api'}
            />
          )}
          {section === 'Inventory' && (
            <Inventory
              products={products}
              onAdjust={adjustInventory}
              canManage={catalogSource === 'api'}
            />
          )}
          {section === 'Orders' && (
            <Orders canManage={catalogSource === 'api'} />
          )}
          {section === 'Customers' && <Customers />}
          {section === 'Enquiries' && <Enquiries canManage={catalogSource === 'api'} />}
          {section === 'Reviews' && <Reviews onNotice={setNotice} />}
          {section === 'Categories' && <Categories />}
          {section === 'Homepage content' && <Homepage />}
          {section === 'Settings' && <Settings onNotice={setNotice} />}
        </div>
        <footer className="app-footer">
          <span>© 2026 TheBeeBasket</span>
          <span>Local preview · Demo data only</span>
        </footer>
      </main>
      {showForm && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowForm(false);
          }}
        >
          <form className="modal" onSubmit={addProduct}>
            <div className="modal-heading">
              <div>
                <p className="eyebrow">CATALOG</p>
                <h2>Add a product</h2>
              </div>
              <button
                type="button"
                className="close"
                onClick={() => setShowForm(false)}
              >
                ×
              </button>
            </div>
            <p className="muted">
              Creates a draft in the local API. Pack sizes, prices and stock can
              be added in the next catalog stage.
            </p>
            <label>
              Product name
              <input
                autoFocus
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Multifloral Honey"
                required
              />
            </label>
            <label>
              Category
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
              >
                <option>Raw Honey</option>
                <option>Hill Honey</option>
                <option>Multifloral Honey</option>
                <option>Kombu Honey</option>
              </select>
            </label>
            {addProductError && <p className="login-error" role="alert">{addProductError}</p>}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={addingProduct}
                onClick={() => { setShowForm(false); setAddProductError(''); }}
              >
                Cancel
              </button>
              <button className="primary-button" disabled={addingProduct}>
                {addingProduct ? 'Saving…' : 'Save as draft'}
              </button>
            </div>
          </form>
        </div>
      )}
      {editingProduct && (
        <ProductEditor
          product={editingProduct}
          onClose={() => setEditingProduct(null)}
          onSave={saveProduct}
        />
      )}
    </div>
  );
}

const descriptions: Record<Section, string> = {
  Overview: 'Your store at a glance.',
  Products: 'Manage your honey catalog, pack sizes and visibility.',
  Inventory: 'Monitor available stock and recent stock movements.',
  Orders: 'Review orders and their fulfillment progress.',
  Customers: 'Customer accounts, password resets, and order history from local checkouts.',
  Enquiries: 'Customer contact enquiries and newsletter subscribers stored in PostgreSQL.',
  Reviews: 'Moderate customer feedback before it appears on the storefront.',
  Categories: 'Organize the products in your basket.',
  'Homepage content': 'Manage the stories and sections customers see first.',
  Settings: 'Store preferences for this local preview.',
};

function Overview({
  products,
  onNavigate,
}: {
  products: Product[];
  onNavigate: (s: Section) => void;
}) {
  const stats = [
    {
      title: 'Today’s orders',
      value: '12',
      delta: '+2 from yesterday',
      icon: '♧',
      tone: 'gold',
    },
    {
      title: 'Gross sales',
      value: '₹8,450',
      delta: 'Demo preview data',
      icon: '↗',
      tone: 'green',
    },
    {
      title: 'Products',
      value: String(products.length),
      delta: 'Across 4 honey selections',
      icon: '▦',
      tone: 'brown',
    },
    {
      title: 'Low stock',
      value: String(products.filter((p) => p.stock < 10).length),
      delta: 'Needs a quick look',
      icon: '⚑',
      tone: 'rose',
    },
  ];
  return (
    <>
      <div className="stat-grid">
        {stats.map((s) => (
          <article className="stat-card" key={s.title}>
            <div className={`stat-icon ${s.tone}`}>{s.icon}</div>
            <span>{s.title}</span>
            <strong>{s.value}</strong>
            <small>{s.delta}</small>
          </article>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="panel sales-panel">
          <div className="panel-head">
            <div>
              <h2>Sales overview</h2>
              <p>Sample activity · This week</p>
            </div>
            <button className="select-like">This week⌄</button>
          </div>
          <div className="chart-summary">
            <b>₹32,480</b>
            <span className="positive">↗ 8.2%</span>
            <small>compared to last week</small>
          </div>
          <div className="chart">
            <div className="chart-y">
              <span>₹10k</span>
              <span>₹7.5k</span>
              <span>₹5k</span>
              <span>₹2.5k</span>
              <span>₹0</span>
            </div>
            <div className="chart-lines">
              <svg
                viewBox="0 0 600 180"
                preserveAspectRatio="none"
                aria-label="Illustrative sales chart"
              >
                <defs>
                  <linearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="#f4b942" stopOpacity=".3" />
                    <stop offset="1" stopColor="#f4b942" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[0, 45, 90, 135, 180].map((y) => (
                  <line
                    key={y}
                    x1="0"
                    y1={y}
                    x2="600"
                    y2={y}
                    stroke="#e3d2b1"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                <path
                  d="M0 137 C42 129 49 106 92 112 S151 145 185 106 S247 85 277 99 S336 65 370 79 S424 47 461 64 S520 72 553 35 S581 48 600 20 L600 180 L0 180Z"
                  fill="url(#fill)"
                />
                <path
                  d="M0 137 C42 129 49 106 92 112 S151 145 185 106 S247 85 277 99 S336 65 370 79 S424 47 461 64 S520 72 553 35 S581 48 600 20"
                  fill="none"
                  stroke="#c9831d"
                  strokeWidth="3"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <div className="chart-line">
                <span>Mon</span>
                <span>Tue</span>
                <span>Wed</span>
                <span>Thu</span>
                <span>Fri</span>
                <span>Sat</span>
                <span>Sun</span>
              </div>
            </div>
          </div>
        </section>
        <section className="panel stock-panel">
          <div className="panel-head">
            <div>
              <h2>Stock to watch</h2>
              <p>Variants running low</p>
            </div>
            <button
              className="text-button"
              onClick={() => onNavigate('Inventory')}
            >
              View inventory ↗
            </button>
          </div>
          <div className="stock-list">
            {products
              .filter((p) => p.stock < 25)
              .map((p, i) => (
                <div className="stock-row" key={p.id}>
                  <div className={`jar-thumb jar-${i % 3}`}>
                    <span>🍯</span>
                  </div>
                  <div className="stock-info">
                    <b>{p.name}</b>
                    <small>{p.sku} · 250 g</small>
                  </div>
                  <strong className={p.stock < 10 ? 'danger-text' : ''}>
                    {p.stock}
                    <small> units</small>
                  </strong>
                </div>
              ))}
          </div>
        </section>
      </div>
      <section className="panel orders-panel">
        <div className="panel-head">
          <div>
            <h2>Recent orders</h2>
            <p>Latest orders from your store</p>
          </div>
          <button className="text-button" onClick={() => onNavigate('Orders')}>
            All orders ↗
          </button>
        </div>
        <OrderTable compact />
      </section>
    </>
  );
}

function Products({
  products,
  query,
  setQuery,
  onEdit,
  onNotice,
  canManage,
}: {
  products: Product[];
  query: string;
  setQuery: (s: string) => void;
  onAdd: () => void;
  onEdit: (product: Product) => void;
  onNotice: (s: string) => void;
  canManage: boolean;
}) {
  return (
    <section className="panel table-panel">
      <div className="toolbar">
        <div className="searchbox">
          <span>⌕</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products or SKU"
          />
        </div>
        <button
          className="filter-button"
          onClick={() =>
            onNotice(
              'Use the search field to find a product by name, category, or SKU.',
            )
          }
        >
          ☷ Filters
        </button>
        <button
          className="secondary-button export"
          onClick={() =>
            onNotice('Product export is not available in this local preview.')
          }
        >
          ↓ Export
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>
                <input type="checkbox" aria-label="Select all products" />
              </th>
              <th>PRODUCT</th>
              <th>SKU</th>
              <th>CATEGORY</th>
              <th>PRICE</th>
              <th>STOCK</th>
              <th>STATUS</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p, i) => (
              <tr key={p.id}>
                <td>
                  <input type="checkbox" aria-label={`Select ${p.name}`} />
                </td>
                <td>
                  <div className="product-cell">
                    <div className={`product-thumb jar-${i % 3}`}>
                      <span>🍯</span>
                    </div>
                    <div>
                      <b>{p.name}</b>
                      <small>{p.sizes}</small>
                    </div>
                  </div>
                </td>
                <td className="sku">{p.sku}</td>
                <td>{p.category}</td>
                <td>
                  <b>{p.variants.length ? money(p.price) : '—'}</b>
                </td>
                <td>
                  <span className={p.stock < 10 ? 'danger-text' : ''}>
                    {p.variants.length ? `${p.stock} units` : '—'}
                  </span>
                </td>
                <td>
                  <span
                    className={`status ${p.status === 'Published' ? 'status-green' : 'status-gray'}`}
                  >
                    <i />
                    {p.status}
                  </span>
                </td>
                <td>
                  <button
                    className="secondary-button table-action-btn"
                    aria-label={`Edit ${p.name}`}
                    disabled={!canManage}
                    title={
                      canManage
                        ? `Edit ${p.name}`
                        : 'Connect the local API to edit products'
                    }
                    onClick={() => onEdit(p)}
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {products.length === 0 && (
          <div className="empty">No products match “{query}”.</div>
        )}
      </div>
      <div className="table-bottom">
        <span>Showing {products.length} products</span>
        <div>
          <button disabled>←</button>
          <button className="page-current">1</button>
          <button disabled>→</button>
        </div>
      </div>
    </section>
  );
}

function ProductEditor({
  product,
  onClose,
  onSave,
}: {
  product: Product;
  onClose: () => void;
  onSave: (id: string, input: ProductEditInput) => Promise<void>;
}) {
  const packSizes: PackSize[] = ['250g', '500g', '1kg'];
  const [name, setName] = useState(product.name);
  const [subtitle, setSubtitle] = useState(product.subtitle);
  const [story, setStory] = useState(product.story);
  const [category, setCategory] = useState<HoneyCategory>(product.categoryId);
  const [visibility, setVisibility] = useState<CatalogProduct['visibility']>(
    product.visibility,
  );
  const [variants, setVariants] = useState(() =>
    packSizes.map((packSize) => {
      const existing = product.variants.find(
        (variant) => variant.packSize === packSize,
      );
      const prefix = product.id
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .slice(0, 12);
      return {
        id: existing?.id ?? `${product.id}-${packSize}`,
        packSize,
        sku: existing?.sku ?? `${prefix}-${packSize.toUpperCase()}`,
        price: existing?.price ?? 0,
        mrp: existing?.mrp ?? 0,
        onHand: existing?.onHand ?? 0,
        lowStockThreshold: existing?.threshold ?? 10,
      };
    }),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave(product.id, {
        name,
        subtitle,
        story,
        category,
        visibility,
        variants,
      });
    } catch (saveError) {
      setError(
        saveError instanceof TypeError
          ? 'Could not reach the local API. Check that it is running, then try again.'
          : saveError instanceof Error
            ? saveError.message
            : 'Could not save this product.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop editor-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form className="modal product-editor" onSubmit={submit}>
        <div className="modal-heading">
          <div>
            <p className="eyebrow">CATALOG · MONGODB</p>
            <h2>Edit product</h2>
          </div>
          <button type="button" className="close" disabled={saving} onClick={onClose}>
            ×
          </button>
        </div>
        <div className="editor-fields">
          <label>
            Product name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              minLength={2}
              maxLength={120}
            />
          </label>
          <label>
            Category
            <select
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as HoneyCategory)
              }
            >
              {Object.entries(categoryNames).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="editor-wide">
            Short description
            <input
              value={subtitle}
              onChange={(event) => setSubtitle(event.target.value)}
              maxLength={180}
            />
          </label>
          <label className="editor-wide">
            Product story
            <textarea
              value={story}
              onChange={(event) => setStory(event.target.value)}
              rows={3}
              maxLength={3000}
            />
          </label>
          <label>
            Visibility
            <select
              value={visibility}
              onChange={(event) =>
                setVisibility(
                  event.target.value as CatalogProduct['visibility'],
                )
              }
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </label>
        </div>
        <div className="variant-editor">
          <div className="panel-head">
            <div>
              <h2>Pack sizes, prices & stock</h2>
              <p>
                Set SKU, price, MRP, and low-stock threshold. Record stock
                changes from Inventory.
              </p>
            </div>
          </div>
          {variants.map((variant, index) => (
            <div className="variant-edit-row" key={variant.packSize}>
              <strong>{packLabels[variant.packSize]}</strong>
              <label>
                SKU
                <input
                  value={variant.sku}
                  onChange={(event) =>
                    setVariants((rows) =>
                      rows.map((row, i) =>
                        i === index ? { ...row, sku: event.target.value } : row,
                      ),
                    )
                  }
                  required
                  maxLength={60}
                />
              </label>
              <label>
                Price (₹)
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={variant.price}
                  onChange={(event) =>
                    setVariants((rows) =>
                      rows.map((row, i) =>
                        i === index
                          ? { ...row, price: Number(event.target.value) }
                          : row,
                      ),
                    )
                  }
                  required
                />
              </label>
              <label>
                MRP (₹)
                <input
                  type="number"
                  min={variant.price}
                  step="1"
                  value={variant.mrp}
                  onChange={(event) =>
                    setVariants((rows) =>
                      rows.map((row, i) =>
                        i === index
                          ? { ...row, mrp: Number(event.target.value) }
                          : row,
                      ),
                    )
                  }
                  required
                />
              </label>
              <label>
                On hand
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={variant.onHand}
                  readOnly
                  aria-label={`${packLabels[variant.packSize]} on-hand stock; adjust in Inventory`}
                  required
                />
              </label>
              <label>
                Low stock at
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={variant.lowStockThreshold}
                  onChange={(event) =>
                    setVariants((rows) =>
                      rows.map((row, i) =>
                        i === index
                          ? {
                              ...row,
                              lowStockThreshold: Number(event.target.value),
                            }
                          : row,
                      ),
                    )
                  }
                  required
                />
              </label>
            </div>
          ))}
        </div>
        {error && (
          <p className="editor-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button className="primary-button" disabled={saving}>
            {saving ? 'Saving…' : 'Save product'}
          </button>
        </div>
      </form>
    </div>
  );
}

function Inventory({
  products,
  onAdjust,
  canManage,
}: {
  products: Product[];
  onAdjust: (input: InventoryAdjustment) => Promise<void>;
  canManage: boolean;
}) {
  const [movements, setMovements] = useState<InventoryMovementRow[]>([]);
  const [showAdjustment, setShowAdjustment] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const variants = products.flatMap((product) =>
    product.variants.map((variant) => ({
      ...variant,
      productName: product.name,
    })),
  );
  const onHand = variants.reduce((sum, variant) => sum + variant.onHand, 0);
  const available = variants.reduce(
    (sum, variant) => sum + variant.available,
    0,
  );
  const reserved = variants.reduce((sum, variant) => sum + variant.reserved, 0);

  async function refreshMovements() {
    const response = await adminFetch(`${apiBaseUrl}/inventory/movements`);
    const payload = (await response.json()) as {
      data?: InventoryMovementRow[];
      error?: { message?: string };
    };
    if (!response.ok || !payload.data) {
      throw new Error(
        payload.error?.message ?? 'Could not load inventory history.',
      );
    }
    setMovements(payload.data);
  }

  useEffect(() => {
    refreshMovements().catch((error: unknown) => {
      setHistoryError(
        error instanceof Error
          ? error.message
          : 'Could not load inventory history.',
      );
    });
  }, []);

  async function saveAdjustment(input: InventoryAdjustment) {
    await onAdjust(input);
    setShowAdjustment(false);
    void refreshMovements().catch((error: unknown) => {
      setHistoryError(
        error instanceof Error ? error.message : 'Could not refresh inventory history.',
      );
    });
  }

  return (
    <>
      <div className="stat-grid inventory-stats">
        <article className="stat-card">
          <span>Units in stock</span>
          <strong>{onHand}</strong>
          <small>Across listed variants</small>
        </article>
        <article className="stat-card">
          <span>Available to sell</span>
          <strong>{available}</strong>
          <small>From the local database</small>
        </article>
        <article className="stat-card">
          <span>Low stock variants</span>
          <strong>
            {
              variants.filter(
                (variant) => variant.available <= variant.threshold,
              ).length
            }
          </strong>
          <small>Based on variant threshold</small>
        </article>
        <article className="stat-card">
          <span>Reserved</span>
          <strong>{reserved}</strong>
          <small>Current local reservations</small>
        </article>
      </div>
      <section className="panel table-panel">
        <div className="panel-head inventory-head">
          <div>
            <h2>Stock by product</h2>
            <p>Current values from the local MongoDB catalog</p>
          </div>
          <button
            className="primary-button"
            disabled={!canManage || variants.length === 0}
            onClick={() => setShowAdjustment(true)}
          >
            ＋ Adjust stock
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>PRODUCT / VARIANT</th>
                <th>SKU</th>
                <th>ON HAND</th>
                <th>RESERVED</th>
                <th>AVAILABLE</th>
                <th>THRESHOLD</th>
                <th>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((variant, index) => (
                <tr key={variant.id}>
                  <td>
                    <div className="product-cell">
                      <div className={`product-thumb jar-${index % 3}`}>
                        <span>🍯</span>
                      </div>
                      <div>
                        <b>{variant.productName}</b>
                        <small>{variant.size}</small>
                      </div>
                    </div>
                  </td>
                  <td className="sku">{variant.sku}</td>
                  <td>{variant.onHand}</td>
                  <td>{variant.reserved}</td>
                  <td>
                    <b>{variant.available}</b>
                  </td>
                  <td>{variant.threshold}</td>
                  <td>
                    <span
                      className={`status ${variant.available <= variant.threshold ? 'status-amber' : 'status-green'}`}
                    >
                      <i />
                      {variant.available <= variant.threshold
                        ? 'Low stock'
                        : 'In stock'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {variants.length === 0 && (
            <div className="empty">
              Add a product and pack variants to see stock here.
            </div>
          )}
        </div>
        <div className="ledger-note">
          <span>↻</span>
          <div>
            <b>Every stock change is recorded</b>
            <small>
              Stock-in, stock-out, and count corrections include a reason, time,
              and local admin record.
            </small>
          </div>
        </div>
      </section>
      <section className="panel table-panel movement-panel">
        <div className="panel-head inventory-head">
          <div>
            <h2>Inventory movement history</h2>
            <p>Stock changes stored with the local catalog</p>
          </div>
          <span className="muted-chip">{movements.length} movements</span>
        </div>
        {historyError && (
          <div className="source-note source-warning">{historyError}</div>
        )}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>DATE</th>
                <th>PRODUCT / VARIANT</th>
                <th>TYPE</th>
                <th>CHANGE</th>
                <th>STOCK BEFORE → AFTER</th>
                <th>REASON</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((movement) => (
                <tr key={movement.id}>
                  <td>{new Date(movement.createdAt).toLocaleString()}</td>
                  <td>
                    <div className="product-cell">
                      <div className="product-thumb">
                        <span>🍯</span>
                      </div>
                      <div>
                        <b>{movement.productName}</b>
                        <small>
                          {variants.find(
                            (variant) => variant.id === movement.variantId,
                          )?.size ?? movement.variantId}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    {movement.type === 'stock-in'
                      ? 'Stock in'
                      : movement.type === 'stock-out'
                        ? 'Stock out'
                        : movement.type === 'reservation'
                          ? 'Reservation'
                          : movement.type === 'reservation-release'
                            ? 'Reservation release'
                            : 'Adjustment'}
                  </td>
                  <td>
                    <b className={movement.quantity < 0 ? 'danger-text' : ''}>
                      {movement.quantity > 0
                        ? `+${movement.quantity}`
                        : movement.quantity}{' '}
                      units
                    </b>
                  </td>
                  <td>
                    {movement.previousStock} → {movement.newStock}
                  </td>
                  <td className="movement-reason">{movement.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {movements.length === 0 && !historyError && (
            <div className="empty">
              No stock movements yet. Use Adjust stock to record the first one.
            </div>
          )}
        </div>
      </section>
      {showAdjustment && (
        <StockAdjustmentEditor
          variants={variants}
          onClose={() => setShowAdjustment(false)}
          onSubmit={saveAdjustment}
        />
      )}
    </>
  );
}

function StockAdjustmentEditor({
  variants,
  onClose,
  onSubmit,
}: {
  variants: (Variant & { productName: string })[];
  onClose: () => void;
  onSubmit: (input: InventoryAdjustment) => Promise<void>;
}) {
  const [variantId, setVariantId] = useState(variants[0]?.id ?? '');
  const [type, setType] = useState<InventoryAdjustment['type']>('stock-in');
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const selected = variants.find((variant) => variant.id === variantId);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSubmit({ variantId, type, quantity, reason });
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Could not save this adjustment.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form className="modal stock-adjustment-modal" onSubmit={submit}>
        <div className="modal-heading">
          <div>
            <p className="eyebrow">INVENTORY · MONGODB</p>
            <h2>Adjust stock</h2>
          </div>
          <button type="button" className="close" disabled={saving} onClick={onClose}>
            ×
          </button>
        </div>
        <p className="muted">
          Every change is saved with a reason and added to the inventory
          movement history.
        </p>
        <label>
          Product variant
          <select
            value={variantId}
            onChange={(event) => setVariantId(event.target.value)}
            required
          >
            {variants.map((variant) => (
              <option key={variant.id} value={variant.id}>
                {variant.productName} · {variant.size} · {variant.available}{' '}
                available
              </option>
            ))}
          </select>
        </label>
        {selected && (
          <div className="stock-current">
            On hand <b>{selected.onHand}</b>
            <span>Reserved {selected.reserved}</span>
            <span>Available {selected.available}</span>
          </div>
        )}
        <label>
          Adjustment type
          <select
            value={type}
            onChange={(event) => {
              const nextType = event.target
                .value as InventoryAdjustment['type'];
              setType(nextType);
              setQuantity(
                nextType === 'adjustment' ? (selected?.onHand ?? 0) : 1,
              );
            }}
          >
            <option value="stock-in">Stock in · add units</option>
            <option value="stock-out">Stock out · remove units</option>
            <option value="adjustment">
              Count correction · set on-hand total
            </option>
          </select>
        </label>
        <label>
          {type === 'adjustment'
            ? 'New on-hand total'
            : type === 'stock-out'
              ? 'Units to remove'
              : 'Units to add'}
          <input
            type="number"
            min={type === 'adjustment' ? 0 : 1}
            step="1"
            value={quantity}
            onChange={(event) => setQuantity(Number(event.target.value))}
            required
          />
        </label>
        <label>
          Reason
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            minLength={3}
            maxLength={240}
            placeholder="e.g. Received a new batch"
            required
          />
        </label>
        {error && (
          <p className="editor-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button className="primary-button" disabled={saving}>
            {saving ? 'Saving…' : 'Save adjustment'}
          </button>
        </div>
      </form>
    </div>
  );
}

const orderRows = [
  {
    id: '#TB-1048',
    name: 'Ananya R.',
    item: 'Hill Honey · 500 g',
    total: 698,
    status: 'Packed',
    date: 'Today, 10:42 AM',
  },
  {
    id: '#TB-1047',
    name: 'Karthik S.',
    item: 'Wildflower Honey · 250 g',
    total: 299,
    status: 'Order Placed',
    date: 'Today, 9:18 AM',
  },
  {
    id: '#TB-1046',
    name: 'Meera V.',
    item: 'Honeycomb · 250 g',
    total: 499,
    status: 'Shipped',
    date: 'Yesterday',
  },
  {
    id: '#TB-1045',
    name: 'Arun P.',
    item: 'Hill Honey · 1 kg',
    total: 1198,
    status: 'Delivered',
    date: 'Yesterday',
  },
];
function OrderTable({
  compact = false,
  rows = orderRows,
}: {
  compact?: boolean;
  rows?: typeof orderRows;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>ORDER</th>
            <th>CUSTOMER</th>
            <th>ITEM</th>
            <th>DATE</th>
            <th>TOTAL</th>
            <th>STATUS</th>
            {!compact && <th>TRACKING</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id}>
              <td>
                <b className="order-id">{o.id}</b>
              </td>
              <td>{o.name}</td>
              <td>{o.item}</td>
              <td>{o.date}</td>
              <td>
                <b>{money(o.total)}</b>
              </td>
              <td>
                <span
                  className={`status ${o.status === 'Delivered' ? 'status-green' : o.status === 'Shipped' ? 'status-blue' : 'status-amber'}`}
                >
                  <i />
                  {o.status}
                </span>
              </td>
              {!compact && (
                <td>
                  <span className="muted">
                    {o.status === 'Shipped' ? 'Demo tracking' : '—'}
                  </span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
type AdminOrder = {
  id: string;
  orderNumber: string;
  customer: { name: string; email?: string; phone: string };
  lines: { productName: string; packSize: PackSize; quantity: number }[];
  subtotal: number;
  paymentMethod?: 'razorpay' | 'cod';
  paymentStatus?: string;
  shippingAddress?: {
    recipientName?: string;
    line1: string;
    line2?: string;
    landmark?: string;
    city: string;
    state: string;
    postalCode: string;
    countryCode: string;
  };
  status: string;
  createdAt: string;
  shipment?: { courierName?: string; trackingNumber?: string; trackingUrl?: string };
};
const orderStatusOptions = [
  ['order-placed', 'Order Placed'],
  ['confirmed', 'Confirmed'],
  ['packed', 'Packed'],
  ['shipped', 'Shipped'],
  ['out-for-delivery', 'Out for Delivery'],
  ['delivered', 'Delivered'],
  ['cancelled', 'Cancelled'],
] as const;
function Orders({ canManage }: { canManage: boolean }) {
  const [paymentOrderId, setPaymentOrderId] = useState('');
  const [filter, setFilter] = useState('All orders');
  const [query, setQuery] = useState('');
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [draftStatuses, setDraftStatuses] = useState<Record<string, string>>({});
  const [draftShipments, setDraftShipments] = useState<Record<string, { courierName: string; trackingNumber: string; trackingUrl: string }>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState('');
  const [notice, setNotice] = useState('');
  const [editingShipmentId, setEditingShipmentId] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    adminFetch(`${apiBaseUrl}/orders/admin`, { signal: controller.signal })
      .then(async (response) => {
        const payload = (await response.json()) as { data?: AdminOrder[]; error?: { message?: string } };
        if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'Could not load local orders.');
        setOrders(payload.data);
        setDraftStatuses(Object.fromEntries(payload.data.map((order) => [order.id, order.status])));
        setDraftShipments(Object.fromEntries(payload.data.map((order) => [order.id, { courierName: order.shipment?.courierName ?? '', trackingNumber: order.shipment?.trackingNumber ?? '', trackingUrl: order.shipment?.trackingUrl ?? '' }])));
      })
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(reason instanceof Error ? reason.message : 'Could not load local orders.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);
  const statusLabel = (status: string) => orderStatusOptions.find(([value]) => value === status)?.[1] ?? status;
  const rows = orders.filter((order) =>
    (filter === 'All orders' || statusLabel(order.status) === filter) &&
    `${order.orderNumber} ${order.customer.name} ${order.lines.map((line) => line.productName).join(' ')}`.toLowerCase().includes(query.toLowerCase()),
  );
  async function saveStatus(order: AdminOrder) {
    const status = draftStatuses[order.id];
    const shipment = draftShipments[order.id] ?? { courierName: '', trackingNumber: '', trackingUrl: '' };
    const shipmentChanged = shipment.courierName !== (order.shipment?.courierName ?? '') || shipment.trackingNumber !== (order.shipment?.trackingNumber ?? '') || shipment.trackingUrl !== (order.shipment?.trackingUrl ?? '');
    if (!canManage || (status === order.status && !shipmentChanged)) return;
    if (status === 'shipped' && (!shipment.courierName.trim() || !shipment.trackingNumber.trim())) {
      setError('Add the courier name and tracking number before marking an order as shipped.');
      return;
    }
    setSavingId(order.id); setError(''); setNotice('');
    try {
      const response = await adminFetch(`${apiBaseUrl}/orders/admin/${encodeURIComponent(order.id)}/status`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, courierName: shipment.courierName.trim() || undefined, trackingNumber: shipment.trackingNumber.trim() || undefined, trackingUrl: shipmentChanged ? shipment.trackingUrl.trim() : undefined }),
      });
      const payload = (await response.json()) as { data?: { status: string; shipment?: AdminOrder['shipment'] }; error?: { message?: string } };
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'Could not update this order.');
      const fallbackShipment =
        shipment.courierName.trim() || shipment.trackingNumber.trim() || shipment.trackingUrl.trim()
          ? {
              courierName: shipment.courierName.trim() || undefined,
              trackingNumber: shipment.trackingNumber.trim() || undefined,
              trackingUrl: shipment.trackingUrl.trim() || undefined,
            }
          : undefined;
      const savedShipment = payload.data.shipment ?? fallbackShipment;
      setOrders((current) => current.map((item) => item.id === order.id ? { ...item, status: payload.data!.status, shipment: savedShipment } : item));
      setDraftStatuses((current) => ({ ...current, [order.id]: payload.data!.status }));
      setDraftShipments((current) => ({ ...current, [order.id]: { courierName: savedShipment?.courierName ?? '', trackingNumber: savedShipment?.trackingNumber ?? '', trackingUrl: savedShipment?.trackingUrl ?? '' } }));
      setEditingShipmentId((current) => current === order.id ? '' : current);
      setNotice(shipmentChanged && status === order.status ? `${order.orderNumber} shipment details saved.` : `${order.orderNumber} updated to ${statusLabel(status)}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update this order.'); }
    finally { setSavingId(''); }
  }
  return (
    <section className="panel table-panel">
      <div className="toolbar">
        <div className="searchbox">
          <span>⌕</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search order or customer"
          />
        </div>
        <select
          className="filter-select"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option>All orders</option>
          {orderStatusOptions.map(([, label]) => <option key={label}>{label}</option>)}
        </select>
      </div>
      {error && <div className="source-note source-warning">{error}</div>}
      {notice && <div className="source-note">{notice}</div>}
      {!canManage && <div className="source-note source-warning">The local API is unavailable. Start it to load saved orders.</div>}
      {loading ? <div className="empty">Loading orders from the local database…</div> : (
        <div className="table-wrap"><table><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>ITEMS</th><th>DATE</th><th>TOTAL</th><th>STATUS</th><th>UPDATE</th></tr></thead><tbody>
          {rows.map((order) => <tr key={order.id}>
            <td><b className="order-id">{order.orderNumber}</b><button className="text-button" onClick={() => setPaymentOrderId(paymentOrderId === order.id ? '' : order.id)}>Payment details</button>{paymentOrderId === order.id && <PaymentPanel base={`${apiBaseUrl}/orders/admin/${encodeURIComponent(order.id)}`} admin request={adminFetch} onChange={() => { void adminFetch(`${apiBaseUrl}/orders/admin`).then(r => r.json()).then(p => { if (p.data) setOrders(p.data); }); }} />}</td>
            <td className="wrap-cell">{order.customer.name}<small className="order-contact">{order.customer.email ?? order.customer.phone}</small>{order.shippingAddress && <small className="order-contact">{order.shippingAddress.line1}{order.shippingAddress.line2 ? `, ${order.shippingAddress.line2}` : ''}, {order.shippingAddress.city}, {order.shippingAddress.state} {order.shippingAddress.postalCode}</small>}</td>
            <td className="wrap-cell">{order.lines.map((line) => `${line.productName} · ${packLabels[line.packSize]} × ${line.quantity}`).join(', ')}</td>
            <td>{new Date(order.createdAt).toLocaleString()}</td><td><b>{money(order.subtotal)}</b>{order.paymentMethod && <small className="order-contact">{order.paymentMethod === 'cod' ? 'Cash on delivery (legacy)' : 'Razorpay'} · {(order.paymentStatus ?? 'pending').replaceAll('-', ' ')}</small>}</td>
            <td><span className={`status ${order.status === 'delivered' ? 'status-green' : order.status === 'shipped' || order.status === 'out-for-delivery' ? 'status-blue' : order.status === 'cancelled' ? 'status-rose' : 'status-amber'}`}><i />{statusLabel(order.status)}</span></td>
            <td><div className="order-status-control"><select aria-label={`New status for ${order.orderNumber}`} value={draftStatuses[order.id] ?? order.status} onChange={(event) => setDraftStatuses((current) => ({ ...current, [order.id]: event.target.value }))} disabled={!canManage || savingId === order.id || order.status === 'delivered' || order.status === 'cancelled'}>{orderStatusOptions.filter(([value]) => {
              const currentIdx = orderStatusOptions.findIndex(([status]) => status === order.status);
              const candidateIdx = orderStatusOptions.findIndex(([status]) => status === value);
              if (value === 'cancelled') return order.status === 'cancelled';
              return candidateIdx >= currentIdx;
            }).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>{order.shipment && editingShipmentId !== order.id && <div className="shipment-saved"><b>{order.shipment.courierName}</b><span>{order.shipment.trackingNumber}</span><button type="button" onClick={() => setEditingShipmentId(order.id)} disabled={!canManage || savingId === order.id || order.status === 'delivered' || order.status === 'cancelled'}>Edit details</button></div>}{((draftStatuses[order.id] ?? order.status) === 'shipped' && !order.shipment) || editingShipmentId === order.id ? <div className="shipment-fields"><input aria-label="Courier name" placeholder="Courier name" value={draftShipments[order.id]?.courierName ?? ''} onChange={(event) => setDraftShipments((current) => ({ ...current, [order.id]: { ...(current[order.id] ?? { courierName: '', trackingNumber: '', trackingUrl: '' }), courierName: event.target.value } }))} disabled={!canManage || savingId === order.id}/><input aria-label="Tracking number" placeholder="Tracking number" value={draftShipments[order.id]?.trackingNumber ?? ''} onChange={(event) => setDraftShipments((current) => ({ ...current, [order.id]: { ...(current[order.id] ?? { courierName: '', trackingNumber: '', trackingUrl: '' }), trackingNumber: event.target.value } }))} disabled={!canManage || savingId === order.id}/><input aria-label="Tracking URL" placeholder="Tracking URL (optional)" value={draftShipments[order.id]?.trackingUrl ?? ''} onChange={(event) => setDraftShipments((current) => ({ ...current, [order.id]: { ...(current[order.id] ?? { courierName: '', trackingNumber: '', trackingUrl: '' }), trackingUrl: event.target.value } }))} disabled={!canManage || savingId === order.id}/></div> : null}{(draftStatuses[order.id] !== order.status || (draftShipments[order.id]?.courierName ?? '') !== (order.shipment?.courierName ?? '') || (draftShipments[order.id]?.trackingNumber ?? '') !== (order.shipment?.trackingNumber ?? '') || (draftShipments[order.id]?.trackingUrl ?? '') !== (order.shipment?.trackingUrl ?? '')) && <button className="secondary-button" disabled={!canManage || savingId === order.id} onClick={() => void saveStatus(order)}>{savingId === order.id ? 'Saving…' : 'Save'}</button>}</div></td>
          </tr>)}
        </tbody></table>{!rows.length && <div className="empty">No saved orders match this filter yet. New local checkouts will appear here.</div>}</div>
      )}
      <div className="ledger-note">
        <span>↗</span>
        <div>
          <b>Order workflow</b>
          <small>
            Order Placed → Confirmed → Packed → Shipped → Out for Delivery →
            Delivered
          </small>
        </div>
      </div>
    </section>
  );
}
type CustomerRow = {
  id: string;
  name: string;
  email?: string;
  phone: string;
  accountType: 'guest' | 'registered';
  createdAt: string;
  orderCount: number;
  totalSpend: number;
  latestOrder?: { orderNumber: string; status: string; createdAt: string };
};
function Customers() {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resetBusyId, setResetBusyId] = useState('');
  const [resetLinks, setResetLinks] = useState<Record<string, { url: string; expiresAt: string }>>({});
  const [copiedId, setCopiedId] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    adminFetch(`${apiBaseUrl}/orders/admin/customers`, { signal: controller.signal })
      .then(async (response) => {
        const payload = (await response.json()) as { data?: CustomerRow[]; error?: { message?: string } };
        if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'Could not load customer profiles.');
        setCustomers(payload.data);
      })
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(reason instanceof Error ? reason.message : 'Could not load customer profiles.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);
  async function generateResetLink(customerId: string) {
    setResetBusyId(customerId);
    setError('');
    try {
      const response = await adminFetch(`${apiBaseUrl}/auth/admin/customers/${encodeURIComponent(customerId)}/password-reset`, {
        method: 'POST',
      });
      const payload = (await response.json()) as { data?: { resetUrl: string; expiresAt: string }; error?: { message?: string } };
      if (!response.ok || !payload.data?.resetUrl) throw new Error(payload.error?.message ?? 'Could not generate reset link.');
      setResetLinks((current) => ({ ...current, [customerId]: { url: payload.data!.resetUrl, expiresAt: payload.data!.expiresAt } }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not generate reset link.');
    } finally {
      setResetBusyId('');
    }
  }
  const filtered = customers.filter((customer) => `${customer.name} ${customer.email ?? ''} ${customer.phone}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <section className="panel table-panel">
      <div className="panel-head">
        <div><h2>Customer profiles</h2><p>Guest and registered customer profiles</p></div>
        <span className="muted-chip">{customers.length} {customers.length === 1 ? 'customer' : 'customers'}</span>
      </div>
      <div className="toolbar"><div className="searchbox"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, email or phone" /></div></div>
      {error && <div className="source-note source-warning">{error}</div>}
      {loading ? <div className="empty">Loading customers from the local database…</div> : (
        <div className="table-wrap"><table><thead><tr><th>CUSTOMER</th><th>CONTACT</th><th>JOINED</th><th>ORDERS</th><th>SPEND</th><th>LATEST ORDER</th><th>RECOVERY</th></tr></thead><tbody>
          {filtered.map((customer) => {
            const generated = resetLinks[customer.id];
            return <tr key={customer.id}>
              <td><div className="customer-name-cell"><span className="avatar">{customer.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span><div><b>{customer.name}</b><small>{customer.accountType === 'registered' ? 'Registered account' : 'Guest profile'}</small></div></div></td>
              <td>{customer.email ?? '—'}<small className="order-contact">{customer.phone}</small></td>
              <td>{new Date(customer.createdAt).toLocaleDateString()}</td><td><b>{customer.orderCount}</b></td><td><b>{money(customer.totalSpend)}</b></td>
              <td>{customer.latestOrder ? <><b className="order-id">{customer.latestOrder.orderNumber}</b><small className="order-contact">{customer.latestOrder.status.split('-').map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')}</small></> : '—'}</td>
              <td>{customer.accountType === 'registered' ? (
                <div className="reset-cell">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={resetBusyId === customer.id}
                    onClick={() => void generateResetLink(customer.id)}
                  >
                    {resetBusyId === customer.id ? 'Generating…' : 'Reset link'}
                  </button>
                  {generated && (
                    <div className="reset-link-box">
                      <input type="text" readOnly value={generated.url} aria-label={`Reset link for ${customer.name}`} onFocus={(event) => event.currentTarget.select()} />
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(generated.url);
                          setCopiedId(customer.id);
                          window.setTimeout(() => setCopiedId(''), 2500);
                        }}
                      >
                        {copiedId === customer.id ? 'Copied' : 'Copy'}
                      </button>
                      <small>Expires {new Date(generated.expiresAt).toLocaleTimeString()}</small>
                    </div>
                  )}
                </div>
              ) : '—'}</td>
            </tr>;
          })}
        </tbody></table>{!filtered.length && <div className="empty">No customer profiles match your search.</div>}</div>
      )}
      <div className="ledger-note"><span>♙</span><div><b>Customer accounts and password recovery</b><small>Reset links expire after 1 hour and are single-use.</small></div></div>
    </section>
  );
}
function Enquiries({ canManage }: { canManage: boolean }) {
  const [enquiries, setEnquiries] = useState<ContactEnquirySummary[]>([]);
  const [subscribers, setSubscribers] = useState<NewsletterSubscriberSummary[]>([]);
  const [emailProvider, setEmailProvider] = useState('console');
  const [automations, setAutomations] = useState<{
    welcomeEmail: boolean;
    newProductLaunch: boolean;
    priceDropOffer: boolean;
    backInStock: boolean;
  }>({
    welcomeEmail: true,
    newProductLaunch: true,
    priceDropOffer: true,
    backInStock: true,
  });
  const [automationLogs, setAutomationLogs] = useState<
    Array<{
      id: string;
      trigger: string;
      subject: string;
      summary: string;
      recipientCount: number;
      sent: number;
      failed: number;
      provider: string;
      preview: boolean;
      createdAt: string;
    }>
  >([]);
  const [togglingRule, setTogglingRule] = useState('');
  const [previewingRule, setPreviewingRule] = useState('');
  const [automationNotice, setAutomationNotice] = useState('');
  const [automationError, setAutomationError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState('');
  const [draftStatuses, setDraftStatuses] = useState<Record<string, ContactEnquiryStatus>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [campaignSubject, setCampaignSubject] = useState('');
  const [campaignHeadline, setCampaignHeadline] = useState('');
  const [campaignBody, setCampaignBody] = useState('');
  const [campaignHighlightTitle, setCampaignHighlightTitle] = useState('');
  const [campaignHighlightBody, setCampaignHighlightBody] = useState('');
  const [campaignOfferCode, setCampaignOfferCode] = useState('');
  const [campaignCtaLabel, setCampaignCtaLabel] = useState('Shop The Bee Basket');
  const [campaignCtaUrl, setCampaignCtaUrl] = useState('');
  const [campaignTestEmail, setCampaignTestEmail] = useState('');
  const [campaignBusy, setCampaignBusy] = useState(false);
  const [campaignError, setCampaignError] = useState('');
  const [campaignResult, setCampaignResult] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      adminFetch(`${apiBaseUrl}/contact/admin`, { signal: controller.signal }).then(async (res) => {
        const body = (await res.json()) as { data?: ContactEnquirySummary[]; error?: { message?: string } };
        if (!res.ok || !body.data) throw new Error(body.error?.message ?? 'Could not load enquiries.');
        return body.data;
      }),
      adminFetch(`${apiBaseUrl}/newsletter/admin`, { signal: controller.signal }).then(async (res) => {
        const body = (await res.json()) as {
          data?: NewsletterSubscriberSummary[];
          summary?: { emailProvider?: string };
          automations?: {
            config: {
              welcomeEmail: boolean;
              newProductLaunch: boolean;
              priceDropOffer: boolean;
              backInStock: boolean;
            };
            logs: Array<{
              id: string;
              trigger: string;
              subject: string;
              summary: string;
              recipientCount: number;
              sent: number;
              failed: number;
              provider: string;
              preview: boolean;
              createdAt: string;
            }>;
          };
          error?: { message?: string };
        };
        if (!res.ok || !body.data) throw new Error(body.error?.message ?? 'Could not load subscribers.');
        return {
          rows: body.data,
          provider: body.summary?.emailProvider ?? 'console',
          automations: body.automations,
        };
      }),
    ])
      .then(([enquiryRows, newsletterData]) => {
        setEnquiries(enquiryRows);
        setSubscribers(newsletterData.rows);
        setEmailProvider(newsletterData.provider);
        if (newsletterData.automations) {
          setAutomations(newsletterData.automations.config);
          setAutomationLogs(newsletterData.automations.logs);
        }
        setDraftStatuses(Object.fromEntries(enquiryRows.map((row) => [row.id, row.status])));
        setDraftNotes(Object.fromEntries(enquiryRows.map((row) => [row.id, row.adminNote ?? ''])));
      })
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
          setError(reason instanceof Error ? reason.message : 'Could not load enquiries or subscribers.');
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  async function saveEnquiry(enquiry: ContactEnquirySummary) {
    if (!canManage) return;
    setSavingId(enquiry.id);
    setError('');
    try {
      const response = await adminFetch(`${apiBaseUrl}/contact/admin/${encodeURIComponent(enquiry.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: draftStatuses[enquiry.id] ?? enquiry.status,
          adminNote: draftNotes[enquiry.id] ?? '',
        }),
      });
      const payload = (await response.json()) as { data?: ContactEnquirySummary; error?: { message?: string } };
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'Could not update enquiry.');
      setEnquiries((current) => current.map((item) => (item.id === enquiry.id ? payload.data! : item)));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update enquiry.');
    } finally {
      setSavingId('');
    }
  }

  async function toggleAutomationRule(
    key: 'welcomeEmail' | 'newProductLaunch' | 'priceDropOffer' | 'backInStock',
  ) {
    if (!canManage || togglingRule) return;
    setTogglingRule(key);
    setAutomationError('');
    setAutomationNotice('');
    try {
      const nextValue = !automations[key];
      const response = await adminFetch(`${apiBaseUrl}/newsletter/admin/automations`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: nextValue }),
      });
      const payload = (await response.json()) as {
        data?: { config: typeof automations; logs: typeof automationLogs };
        error?: { message?: string };
      };
      if (!response.ok || !payload.data) {
        throw new Error(payload.error?.message ?? 'Could not update automation setting.');
      }
      setAutomations(payload.data.config);
      setAutomationLogs(payload.data.logs);
      setAutomationNotice(`Automation ${nextValue ? 'enabled' : 'paused'} automatically.`);
    } catch (reason) {
      setAutomationError(
        reason instanceof Error ? reason.message : 'Could not update automation setting.',
      );
    } finally {
      setTogglingRule('');
    }
  }

  async function sendRulePreview(
    rule: 'welcomeEmail' | 'newProductLaunch' | 'priceDropOffer' | 'backInStock',
  ) {
    if (!canManage || previewingRule) return;
    setPreviewingRule(rule);
    setAutomationError('');
    setAutomationNotice('');
    const targetEmail =
      campaignTestEmail.trim() || subscribers[0]?.email || 'hello.thebeebasket@gmail.com';
    try {
      const response = await adminFetch(`${apiBaseUrl}/newsletter/admin/automations/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rule, email: targetEmail }),
      });
      const payload = (await response.json()) as {
        data?: {
          provider: string;
          preview: boolean;
          automations?: { logs: typeof automationLogs };
        };
        error?: { message?: string };
      };
      if (!response.ok || !payload.data) {
        throw new Error(payload.error?.message ?? 'Could not run preview.');
      }
      if (payload.data.automations?.logs) {
        setAutomationLogs(payload.data.automations.logs);
      }
      setAutomationNotice(
        `Automated preview triggered for ${targetEmail} via ${payload.data.provider}${payload.data.preview ? ' (console preview mode)' : ''}.`,
      );
    } catch (reason) {
      setAutomationError(
        reason instanceof Error ? reason.message : 'Could not run automation preview.',
      );
    } finally {
      setPreviewingRule('');
    }
  }

  function applyQuickTemplate(preset: 'harvest' | 'offer' | 'restock') {
    if (preset === 'harvest') {
      setCampaignSubject('Fresh Madurai Honey Harvest is Here 🍯');
      setCampaignHeadline('Straight from our local beekeepers.');
      setCampaignBody(
        'Our latest small-batch honey harvest from around Madurai has just been jarred and sealed.\n\nExplore Raw Honey, Hill Honey, Multifloral Honey, and Kombu Honey while this fresh batch lasts.',
      );
      setCampaignHighlightTitle('Fresh Madurai Harvest');
      setCampaignHighlightBody('Available in 250g, 500g, and 1kg glass jars.');
      setCampaignOfferCode('');
    } else if (preset === 'offer') {
      setCampaignSubject('A Sweet Offer for Our Bee Basket Family 🍯');
      setCampaignHeadline('Special savings on pure Madurai honey.');
      setCampaignBody(
        'As a thank-you for being part of The Bee Basket family, enjoy a special subscriber offer on your next honey basket.\n\nShop your favourite varieties directly from our Madurai storefront.',
      );
      setCampaignHighlightTitle('Subscriber-Only Offer');
      setCampaignHighlightBody('Valid across Raw, Hill, Multifloral, and Kombu Honey.');
      setCampaignOfferCode('HIVE10');
    } else {
      setCampaignSubject('Back in Stock: Pure Madurai Honey Restocked 🍯');
      setCampaignHeadline('Your favourite jars are back.');
      setCampaignBody(
        'We have just restocked our most popular honey pack sizes from our Madurai beekeeper partners.\n\nReserve your jars before this small batch sells out.',
      );
      setCampaignHighlightTitle('Freshly Restocked');
      setCampaignHighlightBody('Limited jars available across 250g, 500g, and 1kg packs.');
      setCampaignOfferCode('');
    }
  }

  async function sendNewsletterCampaign(mode: 'test' | 'broadcast') {
    if (!canManage || campaignBusy) return;
    setCampaignError('');
    setCampaignResult('');
    if (mode === 'test' && !campaignTestEmail.trim()) {
      setCampaignError('Enter a test email address before sending a test.');
      return;
    }
    if (
      mode === 'broadcast' &&
      !window.confirm(
        `Send "${campaignSubject.trim() || 'this campaign'}" to all ${subscribers.filter((s) => s.status === 'subscribed').length} active subscribers?`,
      )
    ) {
      return;
    }
    setCampaignBusy(true);
    try {
      const response = await adminFetch(`${apiBaseUrl}/newsletter/admin/broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: campaignSubject,
          headline: campaignHeadline,
          body: campaignBody,
          highlightTitle: campaignHighlightTitle,
          highlightBody: campaignHighlightBody,
          offerCode: campaignOfferCode,
          ctaLabel: campaignCtaLabel,
          ctaUrl: campaignCtaUrl,
          testEmail: mode === 'test' ? campaignTestEmail.trim() : '',
        }),
      });
      const payload = (await response.json()) as {
        data?: {
          mode: 'test' | 'broadcast';
          provider: string;
          preview: boolean;
          totalRecipients: number;
          sent: number;
          failed: number;
          error?: string;
        };
        error?: { message?: string };
      };
      if (!response.ok || !payload.data) {
        throw new Error(payload.error?.message ?? 'Could not send newsletter campaign.');
      }
      const res = payload.data;
      const previewNote = res.preview
        ? ' (Console preview mode — configure RESEND_API_KEY in .env to deliver live emails)'
        : '';
      setCampaignResult(
        res.mode === 'test'
          ? `Test email processed via ${res.provider}: ${res.sent} sent, ${res.failed} failed.${previewNote}`
          : `Campaign sent via ${res.provider}: ${res.sent}/${res.totalRecipients} delivered (${res.failed} failed).${previewNote}`,
      );
    } catch (reason) {
      setCampaignError(
        reason instanceof Error ? reason.message : 'Could not send newsletter campaign.',
      );
    } finally {
      setCampaignBusy(false);
    }
  }

  const activeSubscriberCount = subscribers.filter((s) => s.status === 'subscribed').length;

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div><h2>Contact enquiries</h2><p>Messages submitted from the storefront Contact page</p></div>
          <span className="muted-chip">{enquiries.length} {enquiries.length === 1 ? 'enquiry' : 'enquiries'}</span>
        </div>
        {error && <div className="source-note source-warning">{error}</div>}
        {loading ? <div className="empty">Loading enquiries from the local database…</div> : (
          <div className="table-wrap"><table><thead><tr><th>FROM</th><th>MESSAGE</th><th>DATE</th><th>STATUS</th><th>UPDATE</th></tr></thead><tbody>
            {enquiries.map((item) => (
              <tr key={item.id}>
                <td><b>{item.name}</b><small className="order-contact">{item.email}</small></td>
                <td className="movement-reason">{item.message}</td>
                <td>{new Date(item.createdAt).toLocaleString()}</td>
                <td><span className={`status ${item.status === 'resolved' ? 'status-green' : item.status === 'in-progress' ? 'status-blue' : 'status-amber'}`}><i />{item.status}</span></td>
                <td>
                  <div className="order-status-control">
                    <select
                      aria-label={`Status for ${item.name}`}
                      value={draftStatuses[item.id] ?? item.status}
                      disabled={!canManage || savingId === item.id}
                      onChange={(event) => setDraftStatuses((current) => ({ ...current, [item.id]: event.target.value as ContactEnquiryStatus }))}
                    >
                      <option value="new">New</option>
                      <option value="in-progress">In progress</option>
                      <option value="resolved">Resolved</option>
                    </select>
                    <input
                      aria-label={`Admin note for ${item.name}`}
                      placeholder="Internal note (optional)"
                      value={draftNotes[item.id] ?? ''}
                      disabled={!canManage || savingId === item.id}
                      onChange={(event) => setDraftNotes((current) => ({ ...current, [item.id]: event.target.value }))}
                    />
                    {(draftStatuses[item.id] !== item.status || (draftNotes[item.id] ?? '') !== (item.adminNote ?? '')) && (
                      <button type="button" className="secondary-button" disabled={!canManage || savingId === item.id} onClick={() => void saveEnquiry(item)}>
                        {savingId === item.id ? 'Saving…' : 'Save'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody></table>{!enquiries.length && <div className="empty">No enquiries submitted yet.</div>}</div>
        )}
      </section>
      <section className="panel table-panel movement-panel">
        <div className="panel-head">
          <div>
            <h2>Newsletter subscribers</h2>
            <p>Emails saved from Notes from the Hive · Provider: <b>{emailProvider}</b></p>
          </div>
          <span className="muted-chip">
            {activeSubscriberCount} active / {subscribers.length} total
          </span>
        </div>
        <div className="table-wrap"><table><thead><tr><th>EMAIL</th><th>SOURCE</th><th>STATUS</th><th>SUBSCRIBED</th></tr></thead><tbody>
          {subscribers.map((subscriber) => (
            <tr key={subscriber.id}>
              <td><b>{subscriber.email}</b></td>
              <td>{subscriber.source}</td>
              <td><span className={`status ${subscriber.status === 'subscribed' ? 'status-green' : 'status-amber'}`}><i />{subscriber.status}</span></td>
              <td>{new Date(subscriber.createdAt).toLocaleString()}</td>
            </tr>
          ))}
        </tbody></table>{!subscribers.length && !loading && <div className="empty">No newsletter subscribers yet.</div>}</div>
      </section>
      <section className="panel movement-panel">
        <div className="panel-head">
          <div>
            <h2>Automated email rules</h2>
            <p>
              Zero manual work — TheBeeBasket automatically emails your{' '}
              <b>{activeSubscriberCount}</b> active subscribers when store events happen.
            </p>
          </div>
          <span className="status status-green">
            <i />Auto · {emailProvider}
          </span>
        </div>

        <div className="automation-list">
          {(
            [
              {
                key: 'welcomeEmail',
                title: 'Welcome email',
                desc: 'Automatically sends “Welcome to The Bee Basket Family 🍯” the moment someone subscribes in Notes from the Hive.',
              },
              {
                key: 'newProductLaunch',
                title: 'New product launch alert',
                desc: 'Automatically announces new honey products to all subscribers whenever you publish a product in Products.',
              },
              {
                key: 'priceDropOffer',
                title: 'Price drop & offer alert',
                desc: 'Automatically sends a subscriber offer email whenever you lower the price on any published honey pack.',
              },
              {
                key: 'backInStock',
                title: 'Back-in-stock restock alert',
                desc: 'Automatically alerts subscribers whenever an out-of-stock pack (0 units) is restocked in Inventory or Products.',
              },
            ] as const
          ).map((rule) => {
            const enabled = automations[rule.key];
            return (
              <div
                key={rule.key}
                className={`automation-rule ${enabled ? 'is-enabled' : 'is-paused'}`}
              >
                <div className="automation-rule-copy">
                  <div className="automation-rule-title">
                    <b>{rule.title}</b>
                    <span className={`status ${enabled ? 'status-green' : 'status-amber'}`}>
                      <i />
                      {enabled ? 'Auto ON' : 'Paused'}
                    </span>
                  </div>
                  <small className="automation-rule-desc">{rule.desc}</small>
                </div>
                <div className="automation-rule-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={!canManage || previewingRule === rule.key}
                    onClick={() => void sendRulePreview(rule.key)}
                  >
                    {previewingRule === rule.key ? 'Running…' : 'Test preview'}
                  </button>
                  <button
                    type="button"
                    className={enabled ? 'secondary-button' : 'primary-button'}
                    disabled={!canManage || togglingRule === rule.key}
                    onClick={() => void toggleAutomationRule(rule.key)}
                  >
                    {togglingRule === rule.key ? 'Saving…' : enabled ? 'Pause' : 'Turn ON'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {automationError && (
          <div className="source-note source-warning automation-feedback" role="alert">
            {automationError}
          </div>
        )}
        {automationNotice && (
          <div className="source-note automation-feedback" role="status">
            {automationNotice}
          </div>
        )}

        <div className="automation-activity">
          <h3>Recent automated activity</h3>
          {automationLogs.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>TRIGGER</th>
                    <th>SUBJECT</th>
                    <th>RESULT</th>
                    <th>TIME</th>
                  </tr>
                </thead>
                <tbody>
                  {automationLogs.slice(0, 8).map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <span className="status status-green">
                          <i />
                          {entry.trigger}
                        </span>
                      </td>
                      <td className="wrap-cell">
                        <b>{entry.subject}</b>
                        <small className="order-contact">{entry.summary}</small>
                      </td>
                      <td>
                        {entry.sent}/{entry.recipientCount} sent ({entry.provider})
                      </td>
                      <td>{new Date(entry.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="automation-empty">
              No automated emails triggered yet — subscribe a user, publish a product, lower a price, or restock an item to see automatic activity here.
            </p>
          )}
        </div>

        <details className="campaign-details">
          <summary>
            Optional: Send a custom one-off announcement (with 1-click templates)
          </summary>
          <div className="campaign-templates">
            <button type="button" className="secondary-button" onClick={() => applyQuickTemplate('harvest')}>
              Fill Fresh Harvest template
            </button>
            <button type="button" className="secondary-button" onClick={() => applyQuickTemplate('offer')}>
              Fill Subscriber Offer template
            </button>
            <button type="button" className="secondary-button" onClick={() => applyQuickTemplate('restock')}>
              Fill Restock template
            </button>
          </div>
          <form
            className="campaign-form"
            onSubmit={(event) => {
              event.preventDefault();
              void sendNewsletterCampaign('broadcast');
            }}
          >
            <div className="campaign-grid-2">
              <label>
                Email subject
                <input value={campaignSubject} onChange={(e) => setCampaignSubject(e.target.value)} placeholder="Fresh Hill Honey Harvest + 10% Off 🍯" maxLength={140} required />
              </label>
              <label>
                Email headline
                <input value={campaignHeadline} onChange={(e) => setCampaignHeadline(e.target.value)} placeholder="Our fresh Madurai harvest is here." maxLength={140} required />
              </label>
            </div>
            <label>
              Message body
              <textarea rows={3} value={campaignBody} onChange={(e) => setCampaignBody(e.target.value)} placeholder="Share harvest notes, restock details, or seasonal offer details..." maxLength={4000} required />
            </label>
            <div className="campaign-grid-3">
              <label>
                Highlight title (optional)
                <input value={campaignHighlightTitle} onChange={(e) => setCampaignHighlightTitle(e.target.value)} placeholder="Limited Kombu Honey Batch" maxLength={120} />
              </label>
              <label>
                Offer code (optional)
                <input value={campaignOfferCode} onChange={(e) => setCampaignOfferCode(e.target.value)} placeholder="HIVE10" maxLength={40} />
              </label>
              <label>
                CTA button label
                <input value={campaignCtaLabel} onChange={(e) => setCampaignCtaLabel(e.target.value)} placeholder="Shop The Bee Basket" maxLength={60} />
              </label>
            </div>
            <div className="campaign-grid-2">
              <label>
                Highlight details (optional)
                <input value={campaignHighlightBody} onChange={(e) => setCampaignHighlightBody(e.target.value)} placeholder="Small-batch 250g & 500g jars now back in stock." maxLength={600} />
              </label>
              <label>
                CTA URL (optional, defaults to /#/shop)
                <input type="url" value={campaignCtaUrl} onChange={(e) => setCampaignCtaUrl(e.target.value)} placeholder="https://thebeebasket.in/#/shop" maxLength={500} />
              </label>
            </div>
            <div className="campaign-send-row">
              <label className="campaign-test-label">
                Test email address (optional)
                <input type="email" value={campaignTestEmail} onChange={(e) => setCampaignTestEmail(e.target.value)} placeholder="you@example.com" />
              </label>
              <button
                type="button"
                className="secondary-button"
                disabled={!canManage || campaignBusy}
                onClick={() => void sendNewsletterCampaign('test')}
              >
                {campaignBusy ? 'Sending…' : 'Send test email'}
              </button>
              <button
                type="submit"
                className="primary-button"
                disabled={!canManage || campaignBusy || activeSubscriberCount === 0}
              >
                {campaignBusy ? 'Broadcasting…' : `Send to ${activeSubscriberCount} subscribers`}
              </button>
            </div>
            {campaignError && <div className="source-note source-warning campaign-feedback" role="alert">{campaignError}</div>}
            {campaignResult && <div className="source-note campaign-feedback" role="status">{campaignResult}</div>}
          </form>
        </details>
      </section>
    </>
  );
}
function Reviews({ onNotice }: { onNotice: (s: string) => void }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Reviews to moderate</h2>
          <p>Demo reviews are examples only, not customer testimonials.</p>
        </div>
        <span className="status status-amber">
          <i />2 pending
        </span>
      </div>
      {[
        [
          '“Lovely taste with breakfast.”',
          'Example customer · Hill Honey',
          'Pending review',
        ],
        [
          '“The comb made a thoughtful gift.”',
          'Example customer · Kombu Honey',
          'Pending review',
        ],
      ].map((r) => (
        <div className="review-row" key={r[0]}>
          <div className="stars">★★★★★</div>
          <b>{r[0]}</b>
          <small>{r[1]} · Verified purchase example</small>
          <div className="review-actions">
            <button
              onClick={() =>
                onNotice(
                  'Moderation actions will be persisted once the API is connected.',
                )
              }
            >
              Approve
            </button>
            <button
              onClick={() =>
                onNotice(
                  'Moderation actions will be persisted once the API is connected.',
                )
              }
            >
              Decline
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
function Categories() {
  return (
    <div className="category-grid">
      {[
        ['🍯', 'Raw Honey', 'A raw honey selection', '3 pack sizes'],
        ['🌄', 'Hill Honey', 'Harvest details confirmed by batch', '3 pack sizes'],
        ['🌼', 'Multifloral Honey', 'Honey from multiple floral sources', '3 pack sizes'],
        ['🍯', 'Kombu Honey', 'Product details to be confirmed', '3 pack sizes'],
      ].map((c) => (
        <article className="panel category-card" key={c[1]}>
          <div className="category-emoji">{c[0]}</div>
          <span className="status status-green">
            <i />
            Active
          </span>
          <h2>{c[1]}</h2>
          <p>{c[2]}</p>
          <small>{c[3]}</small>
          <button className="text-button">Edit category ↗</button>
        </article>
      ))}
    </div>
  );
}
function Homepage() {
  const sections = [
    'Hero & announcement',
    'Shop by category',
    'Best sellers',
    'Our beekeeper story',
    'How it works',
    'Reviews & FAQ',
  ];
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Homepage sections</h2>
          <p>Preview of the content structure planned for the storefront.</p>
        </div>
        <button className="secondary-button">Preview storefront ↗</button>
      </div>
      {sections.map((s, i) => (
        <div className="content-row" key={s}>
          <span className="drag">⠿</span>
          <span className="content-number">0{i + 1}</span>
          <b>{s}</b>
          <span className="status status-green">
            <i />
            Visible
          </span>
          <button className="more">···</button>
        </div>
      ))}
    </section>
  );
}
function Settings({ onNotice }: { onNotice: (s: string) => void }) {
  return (
    <div className="settings-grid">
      <section className="panel settings-card">
        <p className="eyebrow">STORE PROFILE</p>
        <h2>Store details</h2>
        <label>
          Store name
          <input value="TheBeeBasket" readOnly />
        </label>
        <label>
          Business location
          <input value="Madurai, Tamil Nadu" readOnly />
        </label>
        <label>
          Delivery region
          <input value="Tamil Nadu · initial region" readOnly />
        </label>
        <button
          className="secondary-button"
          onClick={() =>
            onNotice(
              'Store settings editing will be added in a later admin stage.',
            )
          }
        >
          Edit store details
        </button>
      </section>
      <section className="panel settings-card">
        <p className="eyebrow">LOCAL PREVIEW</p>
        <h2>Environment</h2>
        <p>
          Catalog changes are saved locally. Customer login, notifications, and
          payment processing are later stages.
        </p>
        <div className="setting-line">
          <span>Payment mode</span>
          <b>Not connected</b>
        </div>
        <div className="setting-line">
          <span>Notifications</span>
          <b>Email · planned</b>
        </div>
        <div className="setting-line">
          <span>Database</span>
          <b>MongoDB · connected</b>
        </div>
      </section>
    </div>
  );
}

function AdminLogin({ onAuthenticated }: { onAuthenticated: (token: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`${apiBaseUrl}/auth/admin/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const payload = (await response.json()) as { data?: { token: string }; error?: { message?: string } };
      if (!response.ok || !payload.data?.token) throw new Error(payload.error?.message ?? 'Could not sign in to the local admin.');
      onAuthenticated(payload.data.token);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not reach the local API.');
    } finally { setBusy(false); }
  }
  return (
    <main className="admin-login-page">
      <form className="admin-login-card" onSubmit={submit}>
        <span className="login-brand-mark"><img src="/brand/thebeebasket_logo.svg" alt="" /></span>
        <p className="eyebrow">THEBEEBASKET · LOCAL ADMIN</p>
        <h1>Welcome back.</h1>
        <p className="login-intro">Sign in to manage your local store preview.</p>
        <label>Email address<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required autoFocus /></label>
        <label>
          Password
          <div className="password-field">
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button
              type="button"
              className="secondary-button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </label>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="primary-button login-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <small>Local workspace only · Sessions expire after 12 hours.</small>
      </form>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

