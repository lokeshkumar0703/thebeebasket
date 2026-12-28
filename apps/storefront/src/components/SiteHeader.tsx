import './SiteHeader.css';
import type { Product } from '../catalog';

type SiteHeaderProps = {
  route: string;
  itemCount: number;
  products: Product[];
  search: string;
  onSearchChange: (value: string) => void;
  searchOpen: boolean;
  onToggleSearch: () => void;
  onCloseSearch: () => void;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  onCloseMobileMenu: () => void;
  onOpenBasket: () => void;
};

type HeaderAccentCell = {
  cx: number;
  cy: number;
  tone: 'warm' | 'soft';
  ring?: boolean;
  opacity?: number;
};

const announcementItems = [
  'From Madurai to the world',
  'Raw Honey',
  'Hill Honey',
  'Multifloral Honey',
  'Kombu Honey',
];

// Aligned to the 56x96 honeycomb SVG tessellation matching SiteFooter.
const accentCells: HeaderAccentCell[] = [
  // Left wing
  { cx: 28, cy: 32, tone: 'warm', ring: true, opacity: 0.72 },
  { cx: 84, cy: 32, tone: 'soft', opacity: 0.56 },
  { cx: 56, cy: 80, tone: 'warm', opacity: 0.62 },
  { cx: 140, cy: 32, tone: 'soft', opacity: 0.42 },
  // Right wing
  { cx: 1260, cy: 32, tone: 'soft', opacity: 0.58 },
  { cx: 1316, cy: 32, tone: 'warm', ring: true, opacity: 0.78 },
  { cx: 1288, cy: 80, tone: 'warm', opacity: 0.68 },
  { cx: 1372, cy: 32, tone: 'soft', opacity: 0.6 },
  { cx: 1344, cy: 80, tone: 'soft', opacity: 0.56 },
];

function hexPoints(cx: number, cy: number, scale = 1) {
  const dx = 28 * scale;
  const h = 16 * scale;
  const t = 32 * scale;
  return `${cx},${cy - t} ${cx + dx},${cy - h} ${cx + dx},${cy + h} ${cx},${cy + t} ${cx - dx},${cy + h} ${cx - dx},${cy - h}`;
}

function HexOutline({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 44 50" aria-hidden="true">
      <polygon
        points="22,2 42,13.5 42,36.5 22,48 2,36.5 2,13.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MicroHex() {
  return (
    <svg className="sh-micro-hex" viewBox="0 0 10 12" aria-hidden="true">
      <polygon points="5,0.8 9.2,3.4 9.2,8.6 5,11.2 0.8,8.6 0.8,3.4" />
    </svg>
  );
}

function HeaderHoneycombBackdrop() {
  return (
    <div className="sh-backdrop" aria-hidden="true">
      <div className="sh-glow" />
      <svg
        className="sh-comb-svg"
        viewBox="0 0 1400 84"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <pattern
            id="sh-hex-grid"
            width="56"
            height="96"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 16L28 0L56 16L56 48M56 48L28 64L0 48M28 64L28 96"
              fill="none"
              stroke="#f4b942"
              strokeWidth="0.95"
              strokeOpacity="0.24"
            />
          </pattern>

          <linearGradient id="sh-cell-warm" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f9ce6e" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#c97b12" stopOpacity="0.06" />
          </linearGradient>

          <linearGradient id="sh-cell-soft" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#f4b942" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#9e5a0a" stopOpacity="0.04" />
          </linearGradient>

          <linearGradient id="sh-mask-linear" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
            <stop offset="18%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="34%" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="66%" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="82%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.96" />
          </linearGradient>

          <mask id="sh-comb-mask">
            <rect width="1400" height="84" fill="url(#sh-mask-linear)" />
          </mask>
        </defs>

        <rect width="1400" height="84" fill="url(#sh-hex-grid)" mask="url(#sh-comb-mask)" />

        <g className="sh-comb-accents">
          {accentCells.map(({ cx, cy, tone, ring, opacity = 1 }) => (
            <g key={`${cx}-${cy}`} opacity={opacity}>
              <polygon
                points={hexPoints(cx, cy)}
                fill={tone === 'warm' ? 'url(#sh-cell-warm)' : 'url(#sh-cell-soft)'}
                stroke="#f4b942"
                strokeOpacity={tone === 'warm' ? '0.34' : '0.22'}
                strokeWidth="0.95"
                strokeLinejoin="round"
              />
              {ring && (
                <polygon
                  points={hexPoints(cx, cy, 0.72)}
                  fill="none"
                  stroke="#ffda82"
                  strokeOpacity="0.3"
                  strokeWidth="0.75"
                  strokeLinejoin="round"
                />
              )}
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}

export default function SiteHeader({
  route,
  itemCount,
  products,
  search,
  onSearchChange,
  searchOpen,
  onToggleSearch,
  onCloseSearch,
  mobileMenuOpen,
  onToggleMobileMenu,
  onCloseMobileMenu,
  onOpenBasket,
}: SiteHeaderProps) {
  const query = search.trim().toLowerCase();
  const searchMatches = query
    ? products.filter((product) =>
        `${product.name} ${product.category}`.toLowerCase().includes(query),
      )
    : products;

  const isShopActive = route === 'shop' || route.startsWith('product/');
  const isAccountActive = route === 'account' || route === 'auth';

  const navLinks = [
    { label: 'Home', href: '#top', active: route === 'home' },
    { label: 'Shop', href: '#/shop', active: isShopActive },
    { label: 'Collections', href: '#categories', active: false },
    { label: 'Our Story', href: '#story', active: false },
    { label: 'Contact', href: '#/contact', active: route === 'contact' },
  ];

  return (
    <>
      <div id="top" />

      <div className="sh-announcement">
        <div className="sh-announcement-track">
          <div className="sh-announcement-group">
            {announcementItems.map((item) => (
              <span className="sh-announcement-item" key={item}>
                <span>{item}</span>
                <MicroHex />
              </span>
            ))}
          </div>
          <div className="sh-announcement-group" aria-hidden="true">
            {announcementItems.map((item) => (
              <span className="sh-announcement-item" key={`${item}-dup`}>
                <span>{item}</span>
                <MicroHex />
              </span>
            ))}
          </div>
        </div>
      </div>

      <header className="site-header">
        <HeaderHoneycombBackdrop />

        <div className="sh-inner">
          <a className="sh-brand" href="#top" aria-label="TheBeeBasket home">
            <span className="sh-brand-mark" aria-hidden="true">
              <HexOutline className="sh-brand-hex" />
              <span className="sh-brand-circle">
                <img src="/brand/thebeebasket_logo.svg" alt="" />
              </span>
            </span>
            <span className="sh-brand-text">
              <span className="sh-brand-name">TheBeeBasket</span>
              <small>FROM THE HIVE TO YOUR HOME</small>
            </span>
          </a>

          <nav
            className={mobileMenuOpen ? 'sh-nav open' : 'sh-nav'}
            aria-label="Main navigation"
            onClick={onCloseMobileMenu}
          >
            {navLinks.map(({ label, href, active }) => (
              <a
                key={label}
                href={href}
                className={active ? 'is-active' : undefined}
                aria-current={active ? 'page' : undefined}
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="sh-actions">
            <button
              type="button"
              className={`sh-hex-btn sh-search-btn${searchOpen ? ' is-active' : ''}`}
              aria-label="Search"
              aria-expanded={searchOpen}
              data-tooltip="Search"
              onClick={onToggleSearch}
            >
              <HexOutline className="sh-hex-bg" />
              <span className="material-icons" aria-hidden="true">
                search
              </span>
            </button>

            <a
              className={`sh-hex-btn${isAccountActive ? ' is-active' : ''}`}
              href="#/account"
              aria-label="Account"
              data-tooltip="Account"
            >
              <HexOutline className="sh-hex-bg" />
              <span className="material-icons" aria-hidden="true">
                person_outline
              </span>
            </a>

            <button
              type="button"
              className="sh-hex-btn sh-bag-btn"
              aria-label={`Shopping bag, ${itemCount} items`}
              data-tooltip="Your basket"
              aria-haspopup="dialog"
              onClick={onOpenBasket}
            >
              <HexOutline className="sh-hex-bg" />
              <span className="material-icons" aria-hidden="true">
                shopping_bag
              </span>
              <span className="sh-bag-count">{itemCount}</span>
            </button>

            <button
              type="button"
              className={`sh-hex-btn sh-menu-btn${mobileMenuOpen ? ' is-active' : ''}`}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              onClick={onToggleMobileMenu}
            >
              <HexOutline className="sh-hex-bg" />
              <span className="material-icons" aria-hidden="true">
                {mobileMenuOpen ? 'close' : 'menu'}
              </span>
            </button>
          </div>
        </div>

        {searchOpen && (
          <div className="sh-search-panel">
            <svg
              className="sh-search-comb"
              viewBox="0 0 96 84"
              fill="none"
              aria-hidden="true"
            >
              <polygon
                points="28,4 50,17 50,43 28,56 6,43 6,17"
                stroke="#f4b942"
                strokeOpacity="0.18"
                strokeWidth="1"
              />
              <polygon
                points="72,28 94,41 94,67 72,80 50,67 50,41"
                stroke="#f4b942"
                strokeOpacity="0.12"
                strokeWidth="1"
              />
            </svg>

            <div className="sh-search-head">
              <label htmlFor="site-search">Search the honey collection</label>
              <button
                type="button"
                className="sh-search-close"
                aria-label="Close search"
                onClick={onCloseSearch}
              >
                <span className="material-icons" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <input
              id="site-search"
              autoFocus
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Try Raw Honey"
            />

            <div className="sh-search-results">
              {searchMatches.length ? (
                searchMatches.map((product) => (
                  <a
                    href={`#/product/${product.id}`}
                    key={product.id}
                    onClick={onCloseSearch}
                  >
                    <span className="sh-search-icon" aria-hidden="true">
                      {product.icon}
                    </span>
                    <span>{product.name}</span>
                    <b className="material-icons" aria-hidden="true">
                      arrow_outward
                    </b>
                  </a>
                ))
              ) : (
                <p className="sh-search-empty">
                  No honey matches “{search.trim()}”.
                </p>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  );
}
