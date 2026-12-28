import './SiteFooter.css';

type SiteFooterProps = {
  onBrowse?: (category?: string) => void;
};

type AccentCell = {
  cx: number;
  cy: number;
  tone: 'warm' | 'soft';
  ring?: boolean;
  opacity?: number;
};

const provenanceCues = [
  { icon: 'eco', label: 'Harvested around Madurai' },
  { icon: 'local_shipping', label: 'Dispatched across India' },
  { icon: 'verified_user', label: 'Secure Razorpay checkout' },
];

const honeyLinks = [
  { label: 'Raw Honey', href: '#/product/raw-honey' },
  { label: 'Hill Honey', href: '#/product/hill-honey' },
  { label: 'Multifloral Honey', href: '#/product/multifloral-honey' },
  { label: 'Kombu Honey', href: '#/product/kombu-honey' },
];

const exploreLinks = [
  { label: 'Home', href: '#top' },
  { label: 'Our Story', href: '#story' },
  { label: 'Quick Answers', href: '#faq' },
  { label: 'Your Account', href: '#/account' },
  { label: 'Track Order', href: '#/track' },
  { label: 'Contact Us', href: '#/contact' },
];

const legalLinks = [
  { label: 'Privacy Policy', href: '#/privacy-policy' },
  { label: 'Terms & Conditions', href: '#/terms' },
  { label: 'Return & Replacement Policy', href: '#/refund-policy' },
  { label: 'Contact Information', href: '#/contact' },
];

// Curated cells aligned exactly to the 56x96 honeycomb SVG tessellation.
// Even rows: cx = 28 + 56*col, cy = 32 + 96*row
// Odd rows:  cx = 56*col,      cy = 80 + 96*row
const accentCells: AccentCell[] = [
  // Right-side sunlit honeycomb cluster
  { cx: 1260, cy: 32, tone: 'soft', opacity: 0.72 },
  { cx: 1316, cy: 32, tone: 'warm', ring: true },
  { cx: 1288, cy: 80, tone: 'warm', opacity: 0.88 },
  { cx: 1344, cy: 80, tone: 'soft', opacity: 0.76 },
  { cx: 1204, cy: 128, tone: 'soft', opacity: 0.56 },
  { cx: 1316, cy: 128, tone: 'warm', opacity: 0.92 },
  { cx: 1232, cy: 176, tone: 'soft', opacity: 0.65 },
  { cx: 1344, cy: 176, tone: 'warm', ring: true },
  { cx: 1260, cy: 224, tone: 'warm', opacity: 0.82 },
  { cx: 1288, cy: 272, tone: 'soft', opacity: 0.72 },
  { cx: 1316, cy: 320, tone: 'warm', opacity: 0.78 },
  { cx: 1204, cy: 416, tone: 'soft', opacity: 0.5 },
  { cx: 1288, cy: 464, tone: 'warm', ring: true, opacity: 0.78 },
  { cx: 1344, cy: 560, tone: 'soft', opacity: 0.62 },
  // Subtle upper-left balance cluster
  { cx: 28, cy: 32, tone: 'warm', opacity: 0.48 },
  { cx: 84, cy: 32, tone: 'soft', opacity: 0.38 },
  { cx: 56, cy: 80, tone: 'soft', opacity: 0.42 },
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

function HeadingHex() {
  return (
    <svg className="sf-heading-hex" viewBox="0 0 10 12" aria-hidden="true">
      <polygon points="5,0.8 9.2,3.4 9.2,8.6 5,11.2 0.8,8.6 0.8,3.4" />
    </svg>
  );
}

function HoneycombCrest() {
  return (
    <div className="sf-crest" aria-hidden="true">
      <svg viewBox="0 0 68 38" width="68" height="38" fill="none">
        <path
          d="M11 19 L21 13 L31 19 L34 11 L44 5 L54 11 L57 19 L47 25 L37 19 L34 27 L24 33 L14 27 Z"
          fill="#241409"
        />
        <polygon
          points="20,10 29,15 29,25 20,30 11,25 11,15"
          fill="rgba(244,185,66,0.12)"
          stroke="#f4b942"
          strokeWidth="1.2"
          strokeOpacity="0.68"
          strokeLinejoin="round"
        />
        <polygon
          points="48,10 57,15 57,25 48,30 39,25 39,15"
          fill="rgba(244,185,66,0.12)"
          stroke="#f4b942"
          strokeWidth="1.2"
          strokeOpacity="0.68"
          strokeLinejoin="round"
        />
        <polygon
          points="34,4 44,9.8 44,21.2 34,27 24,21.2 24,9.8"
          fill="url(#sf-crest-fill)"
          stroke="#ffda82"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <circle cx="34" cy="15.5" r="2.2" fill="#241409" />
        <defs>
          <linearGradient id="sf-crest-fill" x1="24" y1="4" x2="44" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffda82" />
            <stop offset="100%" stopColor="#d99220" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

function HoneycombBackdrop() {
  return (
    <div className="sf-backdrop" aria-hidden="true">
      <div className="sf-glow" />
      <div className="sf-grain" />
      <svg
        className="sf-comb-svg"
        viewBox="0 0 1400 672"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <pattern
            id="sf-hex-grid"
            width="56"
            height="96"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 16L28 0L56 16L56 48M56 48L28 64L0 48M28 64L28 96"
              fill="none"
              stroke="#f4b942"
              strokeWidth="0.95"
              strokeOpacity="0.2"
            />
          </pattern>

          <linearGradient id="sf-cell-warm" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f9ce6e" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#c97b12" stopOpacity="0.05" />
          </linearGradient>

          <linearGradient id="sf-cell-soft" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#f4b942" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#9e5a0a" stopOpacity="0.03" />
          </linearGradient>

          <linearGradient id="sf-mask-linear" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
            <stop offset="22%" stopColor="#ffffff" stopOpacity="0.08" />
            <stop offset="56%" stopColor="#ffffff" stopOpacity="0.1" />
            <stop offset="82%" stopColor="#ffffff" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="1" />
          </linearGradient>

          <radialGradient id="sf-mask-radial" cx="88%" cy="32%" r="46%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>

          <mask id="sf-comb-mask">
            <rect width="1400" height="672" fill="url(#sf-mask-linear)" />
            <rect width="1400" height="672" fill="url(#sf-mask-radial)" />
          </mask>
        </defs>

        <rect width="1400" height="672" fill="url(#sf-hex-grid)" mask="url(#sf-comb-mask)" />

        <g className="sf-comb-accents">
          {accentCells.map(({ cx, cy, tone, ring, opacity = 1 }) => (
            <g key={`${cx}-${cy}`} opacity={opacity}>
              <polygon
                points={hexPoints(cx, cy)}
                fill={tone === 'warm' ? 'url(#sf-cell-warm)' : 'url(#sf-cell-soft)'}
                stroke="#f4b942"
                strokeOpacity={tone === 'warm' ? '0.32' : '0.2'}
                strokeWidth="0.95"
                strokeLinejoin="round"
              />
              {ring && (
                <polygon
                  points={hexPoints(cx, cy, 0.74)}
                  fill="none"
                  stroke="#ffda82"
                  strokeOpacity="0.28"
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

export default function SiteFooter({ onBrowse }: SiteFooterProps) {
  return (
    <footer id="footer" className="site-footer">
      <HoneycombBackdrop />
      <HoneycombCrest />

      <div className="sf-inner">
        <div className="sf-top">
          <ul className="sf-provenance" aria-label="Store highlights">
            {provenanceCues.map(({ icon, label }) => (
              <li key={label}>
                <span className="sf-provenance-hex" aria-hidden="true">
                  <HexOutline className="sf-hex-bg" />
                  <span className="material-icons">{icon}</span>
                </span>
                <span>{label}</span>
              </li>
            ))}
          </ul>

          <a className="sf-top-btn" href="#top">
            <span>Back to top</span>
            <span className="sf-top-btn-hex" aria-hidden="true">
              <HexOutline className="sf-hex-bg" />
              <span className="material-icons">north</span>
            </span>
          </a>
        </div>

        <div className="sf-grid">
          <section className="sf-brand-col" aria-label="TheBeeBasket">
            <div className="sf-brand-block">
              <a className="sf-brand" href="#top" aria-label="TheBeeBasket home">
                <span className="sf-brand-mark" aria-hidden="true">
                  <HexOutline className="sf-brand-hex" />
                  <span className="sf-brand-circle">
                    <img src="/brand/thebeebasket_logo.svg" alt="" />
                  </span>
                </span>
                <span className="sf-brand-text">
                  <span className="sf-brand-name">TheBeeBasket</span>
                  <small>FROM THE HIVE TO YOUR HOME</small>
                </span>
              </a>

              <p className="sf-tagline">
                Pure, raw honey from local beekeeper partners around Madurai, thoughtfully brought
                to homes across India and beyond.
              </p>
            </div>

            <div className="sf-socials" aria-label="Connect with TheBeeBasket">
              <a
                className="sf-social-btn"
                href="https://www.instagram.com/thebeebasket.in"
                target="_blank"
                rel="noreferrer"
                aria-label="TheBeeBasket on Instagram"
              >
                <HexOutline className="sf-hex-bg" />
                <svg className="sf-social-glyph" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3.25" y="3.25" width="17.5" height="17.5" rx="5.25" />
                  <circle cx="12" cy="12" r="4.1" />
                  <circle className="sf-ig-dot" cx="17.65" cy="6.65" r="1" />
                </svg>
              </a>

              <a
                className="sf-social-btn"
                href="https://wa.me/919345689559"
                target="_blank"
                rel="noreferrer"
                aria-label="Message TheBeeBasket on WhatsApp"
              >
                <HexOutline className="sf-hex-bg" />
                <span className="material-icons sf-social-glyph" aria-hidden="true">
                  chat_bubble_outline
                </span>
              </a>

              <a
                className="sf-social-btn"
                href="mailto:hello.thebeebasket@gmail.com"
                aria-label="Email TheBeeBasket"
              >
                <HexOutline className="sf-hex-bg" />
                <span className="material-icons sf-social-glyph" aria-hidden="true">
                  mail_outline
                </span>
              </a>
            </div>
          </section>

          <nav className="sf-col" aria-label="Our honey">
            <h2>
              <HeadingHex />
              <span>Our Honey</span>
            </h2>
            <ul className="sf-links">
              {honeyLinks.map(({ label, href }) => (
                <li key={href}>
                  <a href={href}>{label}</a>
                </li>
              ))}
              <li>
                <a className="sf-link-accent" href="#/shop" onClick={() => onBrowse?.('')}>
                  <span>Shop all honey</span>
                  <span className="material-icons" aria-hidden="true">
                    arrow_forward
                  </span>
                </a>
              </li>
            </ul>
          </nav>

          <nav className="sf-col" aria-label="Explore">
            <h2>
              <HeadingHex />
              <span>Explore</span>
            </h2>
            <ul className="sf-links">
              {exploreLinks.map(({ label, href }) => (
                <li key={href}>
                  <a href={href}>{label}</a>
                </li>
              ))}
            </ul>
          </nav>

          <section className="sf-col sf-contact-col" aria-label="Contact and business details">
            <h2>
              <HeadingHex />
              <span>Get in Touch</span>
            </h2>
            <div className="sf-contact-links">
              <a className="sf-contact-item sf-contact-phone" href="tel:+919345689559">
                <span className="sf-contact-hex" aria-hidden="true">
                  <HexOutline className="sf-hex-bg" />
                  <span className="material-icons">phone_in_talk</span>
                </span>
                <span>+91 93456 89559</span>
              </a>

              <a
                className="sf-contact-item sf-contact-email"
                href="mailto:hello.thebeebasket@gmail.com"
              >
                <span className="sf-contact-hex" aria-hidden="true">
                  <HexOutline className="sf-hex-bg" />
                  <span className="material-icons">mail_outline</span>
                </span>
                <span>hello.thebeebasket@gmail.com</span>
              </a>
            </div>

            <div className="sf-address-card">
              <svg
                className="sf-card-comb"
                viewBox="0 0 88 76"
                fill="none"
                aria-hidden="true"
              >
                <polygon
                  points="44,6 62,16.5 62,37.5 44,48 26,37.5 26,16.5"
                  stroke="#f4b942"
                  strokeWidth="1"
                  strokeOpacity="0.28"
                  fill="rgba(244,185,66,0.06)"
                />
                <polygon
                  points="62,37.5 80,48 80,69 62,79.5 44,69 44,48"
                  stroke="#f4b942"
                  strokeWidth="1"
                  strokeOpacity="0.2"
                  fill="rgba(244,185,66,0.04)"
                />
                <polygon
                  points="26,37.5 44,48 44,69 26,79.5 8,69 8,48"
                  stroke="#f4b942"
                  strokeWidth="1"
                  strokeOpacity="0.16"
                />
              </svg>
              <span className="sf-address-label">Brand owned &amp; marketed by</span>
              <strong className="sf-address-org">R.S. GLOBAL ENTERPRISES</strong>
              <address>
                371/13 Siva Nagar, Ramasamy Nagar, Tiruppalai, Madurai 625014, Tamil Nadu
              </address>
            </div>
          </section>
        </div>

        <div className="sf-wordmark" aria-hidden="true">
          TheBeeBasket
        </div>

        <div className="sf-bottom">
          <p className="sf-copy">&copy; 2026 TheBeeBasket. All rights reserved.</p>
          <nav className="sf-legal" aria-label="Policies and legal">
            {legalLinks.map(({ label, href }) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}
