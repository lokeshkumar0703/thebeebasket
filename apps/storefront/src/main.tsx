import React, { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import BeeHero from './components/BeeHero';
import type { CatalogProduct } from '@thebeebasket/types';
import './style.css';
import PolicyPage from './components/PolicyPage';

type Variant = { id: string; apiVariantId?: string; label: string; price: number; mrp: number; stock: number };
type Product = {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  story: string;
  icon: string;
  tone: string;
  variants: Variant[];
};
type OrderConfirmationData = {
  orderNumber: string;
  status: string;
  subtotal: number;
  customer: { name: string };
  lines: { productName: string; packSize: string; quantity: number; unitPrice: number }[];
  statusHistory: { status: string; occurredAt: string; note?: string }[];
  shipment?: { courierName?: string; trackingNumber?: string; trackingUrl?: string };
  trackingToken?: string;
};
type CustomerSession = { id: string; name: string; email?: string; phone: string };
type CustomerOrder = {
  orderNumber: string;
  trackingToken: string;
  status: string;
  subtotal: number;
  currency: string;
  lines: OrderConfirmationData['lines'];
  statusHistory: OrderConfirmationData['statusHistory'];
  shipment?: OrderConfirmationData['shipment'];
  createdAt: string;
  updatedAt: string;
};
type AuthField = 'name' | 'email' | 'phone' | 'password' | 'confirmPassword';
type AuthFieldErrors = Partial<Record<AuthField, string>>;

function normalizeIndianPhone(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  let digits = trimmed.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

type GoogleCredentialResponse = { credential?: string };
type GoogleIdentityServices = {
  accounts: { id: {
    initialize: (options: { client_id: string; callback: (response: GoogleCredentialResponse) => void }) => void;
    renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
  } };
};

declare global {
  interface Window { google?: GoogleIdentityServices }
}

let googleIdentityScript: Promise<void> | undefined;
function loadGoogleIdentityServices() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!googleIdentityScript) {
    googleIdentityScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Google sign-in could not load. Check your connection and try again.'));
      document.head.appendChild(script);
    });
  }
  return googleIdentityScript;
}

function validateCustomerAuthField(field: AuthField, value: string, mode: 'signin' | 'signup', form?: HTMLFormElement) {
  const trimmed = value.trim();
  if (field === 'name' && mode === 'signup') {
    if (trimmed.length < 2) return 'Enter your full name (at least 2 characters).';
    if (trimmed.length > 100) return 'Your name must be 100 characters or fewer.';
    if (!/^[\p{L}\p{M}]+(?:[ '\u2019.-][\p{L}\p{M}]+)*$/u.test(trimmed)) return 'Use letters, spaces, and common name punctuation only.';
  }
  if (field === 'email') {
    if (!trimmed) return 'Enter your email address.';
    const [localPart, domain] = trimmed.split('@');
    const domainLabels = domain?.split('.') ?? [];
    if (trimmed.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) || trimmed.includes('..') || (localPart?.length ?? 0) > 64 || domainLabels.some((label) => !label || label.startsWith('-') || label.endsWith('-'))) return 'Enter a valid email address, such as name@example.com.';
  }
  if (field === 'phone' && mode === 'signup' && trimmed && normalizeIndianPhone(trimmed) === null) return 'Enter a valid Indian mobile number. You can include +91.';
  if (field === 'password') {
    if (!value) return 'Enter your password.';
    if (mode === 'signup') {
      if (value.length < 12) return 'Use at least 12 characters.';
      if (!/[A-Z]/.test(value)) return 'Add at least one uppercase letter.';
      if (!/[a-z]/.test(value)) return 'Add at least one lowercase letter.';
      if (!/[0-9]/.test(value)) return 'Add at least one number.';
      if (!/[^A-Za-z0-9]/.test(value)) return 'Add at least one special character.';
    }
  }
  if (field === 'confirmPassword' && mode === 'signup') {
    const password = String((form ? new FormData(form).get('password') : '') ?? '');
    if (!value) return 'Confirm your password.';
    if (value !== password) return 'Those passwords do not match.';
  }
  return '';
}

// Preview catalog only. Prices and stock are examples and will move to admin/API data.
const previewProducts: Product[] = [
  {
    id: 'raw-honey',
    name: 'Raw Honey',
    subtitle: 'Raw honey from Madurai.',
    category: 'Raw honey',
    story: 'A simple honey selection for your everyday table.',
    icon: '🍯', tone: 'natural',
    variants: [
      { id: '250g', label: '250 g', price: 269, mrp: 299, stock: 8 },
      { id: '500g', label: '500 g', price: 499, mrp: 579, stock: 5 },
      { id: '1kg', label: '1 kg', price: 899, mrp: 999, stock: 2 },
    ],
  },
  {
    id: 'hill-honey',
    name: 'Hill Honey',
    subtitle: 'Hill honey gathered around Madurai.',
    category: 'Hill honey',
    story: 'A thoughtful honey selection inspired by the hills.',
    icon: '🌄', tone: 'forest',
    variants: [
      { id: '250g', label: '250 g', price: 299, mrp: 349, stock: 7 },
      { id: '500g', label: '500 g', price: 549, mrp: 629, stock: 4 },
      { id: '1kg', label: '1 kg', price: 999, mrp: 1149, stock: 2 },
    ],
  },
  {
    id: 'multifloral-honey',
    name: 'Multifloral Honey',
    subtitle: 'Multifloral honey from Madurai.',
    category: 'Multifloral honey',
    story: 'A honey selection gathered from a variety of blossoms.',
    icon: '🌼', tone: 'natural',
    variants: [
      { id: '250g', label: '250 g', price: 249, mrp: 299, stock: 10 },
      { id: '500g', label: '500 g', price: 449, mrp: 529, stock: 6 },
      { id: '1kg', label: '1 kg', price: 799, mrp: 949, stock: 3 },
    ],
  },
  {
    id: 'kombu-honey',
    name: 'Kombu Honey',
    subtitle: 'Kombu honey from Madurai.',
    category: 'Kombu honey',
    story: 'A distinctive honey selection for a little something special.',
    icon: '🍯', tone: 'comb',
    variants: [
      { id: '250g', label: '250 g', price: 299, mrp: 349, stock: 6 },
      { id: '500g', label: '500 g', price: 549, mrp: 629, stock: 4 },
      { id: '1kg', label: '1 kg', price: 999, mrp: 1149, stock: 2 },
    ],
  },
];

const apiBaseUrl = 'http://127.0.0.1:5000/api/v1';
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? '';
const categoryDisplay: Record<CatalogProduct['category'], { label: string; icon: string; tone: string }> = {
  'raw-honey': { label: 'Raw honey', icon: '🍯', tone: 'natural' },
  'hill-honey': { label: 'Hill honey', icon: '🌄', tone: 'forest' },
  'multifloral-honey': { label: 'Multifloral honey', icon: '🌼', tone: 'natural' },
  'kombu-honey': { label: 'Kombu honey', icon: '🍯', tone: 'comb' },
};

function fromCatalogProduct(item: CatalogProduct): Product {
  const display = categoryDisplay[item.category];
  return {
    id: item.id,
    name: item.name,
    subtitle: item.subtitle,
    category: display.label,
    story: item.story,
    icon: display.icon,
    tone: display.tone,
    variants: item.variants.map((variant) => ({
      id: variant.packSize,
      apiVariantId: variant.id,
      label: variant.packSize === '1kg' ? '1 kg' : `${variant.packSize.slice(0, -1)} g`,
      price: variant.price,
      mrp: variant.mrp,
      stock: variant.stock.available,
    })),
  };
}

const currency = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const cartKey = (productId: string, variantId: string) => `${productId}::${variantId}`;

function routeFromHash() {
  const route = window.location.hash.startsWith('#/') ? window.location.hash.slice(2) : 'home';
  return route.split('?')[0] || 'home';
}

const homeAnchorIds = new Set(['top', 'categories', 'story', 'faq']);

function anchorFromHash() {
  const { hash } = window.location;
  if (!hash || hash.startsWith('#/')) return '';
  try { return decodeURIComponent(hash.slice(1)); }
  catch { return hash.slice(1); }
}

function scrollToTopInstantly() {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
}

function App() {
  const [route, setRoute] = useState(routeFromHash);
  const [products, setProducts] = useState<Product[]>(previewProducts);
  const [catalogSource, setCatalogSource] = useState<'connecting' | 'api' | 'fallback'>('connecting');
  const [cart, setCart] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('thebeebasket-preview-cart') ?? '{}') as Record<string, number>; }
    catch { return {}; }
  });
  const [category, setCategory] = useState('All honey');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [priceBand, setPriceBand] = useState('any');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(null);
  const [customerSessionLoading, setCustomerSessionLoading] = useState(true);
  const [accountOrders, setAccountOrders] = useState<CustomerOrder[]>([]);
  const [accountOrdersLoading, setAccountOrdersLoading] = useState(false);
  const [accountOrdersError, setAccountOrdersError] = useState('');
  const [accountOrdersReload, setAccountOrdersReload] = useState(0);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authError, setAuthError] = useState('');
  const [authFieldErrors, setAuthFieldErrors] = useState<AuthFieldErrors>({});
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [passwordDraft, setPasswordDraft] = useState('');
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const googleAuthHandlerRef = useRef<(credential: string) => Promise<void>>(async () => {});
  const [orderPreview, setOrderPreview] = useState<OrderConfirmationData | null>(null);

  useEffect(() => {
    const syncRoute = () => {
      setMobileMenuOpen(false);
      if (window.location.hash.startsWith('#/')) {
        setRoute(routeFromHash());
        scrollToTopInstantly();
        return;
      }
      const anchor = anchorFromHash();
      if (!anchor || homeAnchorIds.has(anchor)) setRoute('home');
    };
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);

  useEffect(() => {
    if (route !== 'home') return;
    const anchor = anchorFromHash();
    if (!anchor) return;
    if (anchor === 'top') { scrollToTopInstantly(); return; }
    document.getElementById(anchor)?.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior });
  }, [route]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiBaseUrl}/catalog/products`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error('Catalog request failed'); return response.json() as Promise<{ data: CatalogProduct[] }>; })
      .then((payload) => { if (payload.data?.length) { setProducts(payload.data.map(fromCatalogProduct)); setCatalogSource('api'); } else { setCatalogSource('fallback'); } })
      .catch((error: unknown) => { if (!(error instanceof DOMException && error.name === 'AbortError')) setCatalogSource('fallback'); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (route !== 'account' || customerSessionLoading || !customerSession) {
      setAccountOrders([]);
      setAccountOrdersError('');
      setAccountOrdersLoading(false);
      return;
    }
    const controller = new AbortController();
    setAccountOrdersLoading(true);
    setAccountOrdersError('');
    fetch(`${apiBaseUrl}/orders/customer`, { credentials: 'include', signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as { data?: CustomerOrder[]; error?: { message?: string } };
        if (!response.ok || !Array.isArray(result.data)) throw new Error(result.error?.message ?? 'We couldn’t load your order history. Please try again.');
        return result.data;
      })
      .then(setAccountOrders)
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setAccountOrdersError(error instanceof TypeError ? 'We couldn’t reach the order service. Check that the API is running, then try again.' : error instanceof Error ? error.message : 'We couldn’t load your order history. Please try again.');
      })
      .finally(() => { if (!controller.signal.aborted) setAccountOrdersLoading(false); });
    return () => controller.abort();
  }, [route, customerSession?.id, customerSessionLoading, accountOrdersReload]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiBaseUrl}/auth/customer/session`, { credentials: 'include', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return null;
        const result = await response.json() as { data?: { customer?: CustomerSession } };
        return result.data?.customer ?? null;
      })
      .then(setCustomerSession)
      .catch((error: unknown) => { if (!(error instanceof DOMException && error.name === 'AbortError')) setCustomerSession(null); })
      .finally(() => { if (!controller.signal.aborted) setCustomerSessionLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const revealItems = document.querySelectorAll<HTMLElement>(
      '.section-heading, .category-card, .product-card, .story-art, .story-copy, .steps-grid article, .trust-section > div, .review-empty, .social-copy, .social-tile, .faq-list details, .newsletter-section > *',
    );
    if (reduceMotion) return;

    document.documentElement.classList.add('motion-ready');
    revealItems.forEach((item, index) => {
      item.dataset.reveal = '';
      item.style.setProperty('--reveal-delay', `${(index % 3) * 90}ms`);
    });
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('reveal-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -35px 0px' });
    revealItems.forEach((item) => observer.observe(item));
    return () => {
      observer.disconnect();
      document.documentElement.classList.remove('motion-ready');
    };
  }, [route]);

  useEffect(() => {
    localStorage.setItem('thebeebasket-preview-cart', JSON.stringify(cart));
  }, [cart]);

  const lines = useMemo(() => Object.entries(cart).flatMap(([key, quantity]) => {
    const [productId, variantId] = key.split('::');
    const product = products.find((item) => item.id === productId);
    const variant = product?.variants.find((item) => item.id === variantId);
    return product && variant ? [{ key, product, variant, quantity }] : [];
  }), [cart, products]);
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const subtotal = lines.reduce((sum, line) => sum + line.variant.price * line.quantity, 0);
  const selectedProduct = products.find((product) => route === `product/${product.id}`);
  const searchMatches = products.filter((product) => `${product.name} ${product.category}`.toLowerCase().includes(search.toLowerCase()));
  const filteredProducts = products.filter((product) => {
    const categoryMatches = category === 'All honey' || product.name === category;
    const stockMatches = !inStockOnly || product.variants.some((variant) => variant.stock > 0);
    const priceMatches = priceBand === 'any' || product.variants.some((variant) => (priceBand === 'under500' && variant.price < 500) || (priceBand === '500to999' && variant.price >= 500 && variant.price < 1000) || (priceBand === '1000plus' && variant.price >= 1000));
    return categoryMatches && stockMatches && priceMatches;
  });

  useEffect(() => {
    if (customerSessionLoading) return;
    if (route === 'checkout' && !customerSession) window.location.hash = '#/auth?next=checkout';
  }, [route, customerSession, customerSessionLoading]);

  const addToCart = (product: Product, variant: Variant, quantity = 1) => {
    if (variant.stock <= 0) { setNotice(`${product.name} (${variant.label}) is out of stock.`); return; }
    const key = cartKey(product.id, variant.id);
    setCart((current) => ({ ...current, [key]: Math.min((current[key] ?? 0) + quantity, variant.stock) }));
    setNotice(`${product.name} · ${variant.label} added to your basket.`);
    window.setTimeout(() => setNotice(''), 2800);
  };

  const changeQuantity = (key: string, change: number) => setCart((current) => {
    const nextQuantity = (current[key] ?? 0) + change;
    const [productId, variantId] = key.split('::');
    const stock = products.find((product) => product.id === productId)?.variants.find((variant) => variant.id === variantId)?.stock ?? 0;
    const next = { ...current };
    const cappedQuantity = Math.min(nextQuantity, stock);
    if (cappedQuantity <= 0) delete next[key];
    else next[key] = cappedQuantity;
    return next;
  });

  const submitPreviewForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!lines.length) { setCheckoutError('Add at least one item to your basket first.'); return; }
    setCheckoutError('');
    setPlacingOrder(true);
    const form = new FormData(event.currentTarget);
    const payload = {
      lines: lines.map((line) => ({ variantId: line.variant.apiVariantId ?? `${line.product.id}-${line.variant.id}`, quantity: line.quantity })),
      phone: String(form.get('phone') ?? ''),
      shippingAddress: { line1: String(form.get('line1') ?? ''), line2: String(form.get('line2') ?? '') || undefined, city: String(form.get('city') ?? ''), state: String(form.get('state') ?? ''), postalCode: String(form.get('postalCode') ?? ''), countryCode: 'IN' },
    };
    try {
      const response = await fetch(`${apiBaseUrl}/orders/customer`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const result = await response.json() as { data?: OrderConfirmationData & { trackingToken: string }; error?: { message?: string } };
      if (!response.ok || !result.data?.trackingToken) throw new Error(result.error?.message ?? 'Could not save your order.');
      setCart({});
      setOrderPreview(result.data);
      window.location.hash = `#/order/${result.data.trackingToken}`;
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'The local order service is unavailable. Start the API and try again.');
    } finally { setPlacingOrder(false); }
  };

  const submitCustomerAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError('');
    const form = new FormData(event.currentTarget);
    const fields: AuthField[] = authMode === 'signup'
      ? ['name', 'email', 'phone', 'password', 'confirmPassword']
      : ['email', 'password'];
    const fieldErrors = Object.fromEntries(fields.map((field) => [field, validateCustomerAuthField(field, String(form.get(field) ?? ''), authMode, event.currentTarget)])) as AuthFieldErrors;
    setAuthFieldErrors(fieldErrors);
    const firstInvalid = fields.find((field) => fieldErrors[field]);
    if (firstInvalid) {
      (event.currentTarget.elements.namedItem(firstInvalid) as HTMLInputElement | null)?.focus();
      return;
    }
    const password = String(form.get('password') ?? '');
    setAuthSubmitting(true);
    const payload = authMode === 'signup'
      ? { name: String(form.get('name') ?? '').trim().replace(/\s+/g, ' '), email: String(form.get('email') ?? '').trim().toLowerCase(), phone: normalizeIndianPhone(String(form.get('phone') ?? '')) ?? '', password }
      : { email: String(form.get('email') ?? '').trim().toLowerCase(), password };
    try {
      const response = await fetch(`${apiBaseUrl}/auth/customer/${authMode === 'signup' ? 'signup' : 'login'}`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const result = await response.json() as { data?: { customer: CustomerSession }; error?: { message?: string } };
      if (!response.ok || !result.data?.customer) throw new Error(result.error?.message ?? 'Could not sign in. Please try again.');
      setCustomerSession(result.data.customer);
      const next = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('next');
      window.location.hash = next === 'checkout' && lines.length ? '#/checkout' : '#/account';
    } catch (error) {
      setAuthError(error instanceof TypeError ? 'We couldn’t reach the account service. Check that the API is running, then try again. Your details are still here.' : error instanceof Error ? error.message : 'The account service is unavailable. Try again in a moment.');
    } finally { setAuthSubmitting(false); }
  };

  const submitGoogleCredential = async (credential: string) => {
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const response = await fetch(`${apiBaseUrl}/auth/customer/google`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential }),
      });
      const result = await response.json() as { data?: { customer: CustomerSession }; error?: { message?: string } };
      if (!response.ok || !result.data?.customer) throw new Error(result.error?.message ?? 'Could not sign in with Google. Please try again.');
      setCustomerSession(result.data.customer);
      const next = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('next');
      window.location.hash = next === 'checkout' && lines.length ? '#/checkout' : '#/account';
    } catch (error) {
      setAuthError(error instanceof TypeError ? 'We couldn’t reach the account service. Check that the API is running, then try again.' : error instanceof Error ? error.message : 'Google sign-in is unavailable. Please try again.');
    } finally { setAuthSubmitting(false); }
  };
  googleAuthHandlerRef.current = submitGoogleCredential;

  useEffect(() => {
    if (route !== 'auth' || customerSessionLoading || customerSession || !googleClientId || !googleButtonRef.current) return;
    let active = true;
    loadGoogleIdentityServices().then(() => {
      if (!active || !googleButtonRef.current || !window.google) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response) => {
          if (response.credential) void googleAuthHandlerRef.current(response.credential);
          else setAuthError('Google did not return a sign-in credential. Please try again.');
        },
      });
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular',
        logo_alignment: 'left', width: Math.min(360, Math.floor(googleButtonRef.current.clientWidth || 360)),
      });
    }).catch((error: unknown) => {
      if (active) setAuthError(error instanceof Error ? error.message : 'Google sign-in could not load.');
    });
    return () => { active = false; };
  }, [route, customerSessionLoading, customerSession]);

  const signOutCustomer = async () => {
    try { await fetch(`${apiBaseUrl}/auth/customer/logout`, { method: 'POST', credentials: 'include' }); }
    catch { /* Clear the local view even when the preview API is offline. */ }
    finally { setCustomerSession(null); window.location.hash = '#/account'; }
  };

  const submitContactForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice('This contact form is not active. Your message was not sent or saved.');
    window.setTimeout(() => setNotice(''), 5000);
  };

  const submitNewsletterForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice('Email sign-up is not active. Your address was not sent or saved.');
    window.setTimeout(() => setNotice(''), 5000);
  };

  return (
    <>
      <div id="top" />
      <div className="announcement"><div className="announcement-track"><div className="announcement-group"><span>From Madurai to the world</span><b>✳</b><span>Raw Honey</span><b>✳</b><span>Hill Honey</span><b>✳</b><span>Multifloral Honey</span><b>✳</b><span>Kombu Honey</span><b>✳</b></div><div className="announcement-group" aria-hidden="true"><span>From Madurai to the world</span><b>✳</b><span>Raw Honey</span><b>✳</b><span>Hill Honey</span><b>✳</b><span>Multifloral Honey</span><b>✳</b><span>Kombu Honey</span><b>✳</b></div></div></div>
      <header className="site-header">
        <a className="brand" href="#top" aria-label="TheBeeBasket home"><span className="brand-mark" aria-hidden="true"><img src="/brand/thebeebasket_logo.svg" alt="" /></span><span>TheBeeBasket<small>FROM THE HIVE TO YOUR HOME</small></span></a>
        <nav className={mobileMenuOpen ? 'open' : ''} aria-label="Main navigation"><a href="#top">Home</a><a href="#/shop">Shop honey</a><a href="#story">Our story</a><a href="#faq">FAQs</a><a href="#/contact">Contact</a></nav>
        <div className="header-actions"><button className="icon-button search" aria-label="Search" data-tooltip="Search" onClick={() => setSearchOpen((open) => !open)}><span className="material-icons" aria-hidden="true">search</span></button><a className="icon-button bag" aria-label={`Shopping bag, ${itemCount} items`} data-tooltip="Add to cart" href="#/cart"><span className="material-icons" aria-hidden="true">shopping_bag</span><span className="bag-count">{itemCount}</span></a><button className="menu-button" aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'} aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen((open) => !open)}><span className="material-icons" aria-hidden="true">{mobileMenuOpen ? 'close' : 'menu'}</span></button></div>
      </header>

      {searchOpen && <div className="search-panel"><label htmlFor="site-search">Search the honey collection</label><input id="site-search" autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Try Raw Honey"/><div className="search-results">{(search ? searchMatches : products).map((product) => <a href={`#/product/${product.id}`} key={product.id}><span>{product.icon}</span>{product.name}<b className="material-icons" aria-hidden="true">arrow_outward</b></a>)}</div></div>}

      {notice && <div className="notice" role="status">{notice}</div>}

      {route === 'home' && <main>
        <BeeHero />

        <section className="picks-section"><div className="section-heading"><div><p className="eyebrow">FOUR HONEY SELECTIONS</p><h2>Good things, <em>from our place.</em></h2></div><a className="text-link" href="#/shop">Shop all honey <span className="material-icons" aria-hidden="true">arrow_outward</span></a></div><div className="product-grid">{products.map((product, index) => <ProductCard product={product} index={index} key={product.id} onAdd={(variant) => addToCart(product, variant)}/>)}</div></section>

        <section className="story-section" id="story"><div className="story-art"><img className="story-honey" src="https://images.pexels.com/photos/13230080/pexels-photo-13230080.jpeg?auto=compress&cs=tinysrgb&w=900" alt="Honeybees working across a honeycomb in a sunny outdoor apiary" loading="lazy" decoding="async"/><span className="story-stamp">ILLUSTRATIVE<br/>IMAGE</span><a className="story-photo-credit" href="https://www.pexels.com/photo/bees-on-honeycombs-13230080/" target="_blank" rel="noreferrer">Photo by Rahib Yaqubov · Pexels</a></div><div className="story-copy"><p className="eyebrow">OUR PLACE, OUR PEOPLE</p><h2>A closer connection<br/>to <em>the source.</em></h2><p>TheBeeBasket brings honey from Madurai to customers around the world. Our story begins with local beekeepers and the people behind each harvest.</p><p>We’ll share confirmed batch and quality details as they become available. We won’t make claims we can’t verify.</p><a className="text-link" href="#/shop">Meet the honey <span className="material-icons" aria-hidden="true">arrow_outward</span></a></div></section>

        <section className="how-section"><p className="eyebrow">A SIMPLE WAY TO SHOP</p><h2>Good honey, <em>gathered thoughtfully.</em></h2><div className="steps-grid"><article><span>01</span><h3>Choose your honey</h3><p>Explore Raw Honey, Hill Honey, Multifloral Honey, and Kombu Honey.</p></article><article><span>02</span><h3>Pick a size</h3><p>Choose 250 g, 500 g, or 1 kg where available.</p></article><article><span>03</span><h3>We prepare your basket</h3><p>We bring honey from Madurai to customers around the world.</p></article></div></section>

        <section className="trust-section"><div><span>✳</span><h3>Local roots</h3><p>Our sourcing story starts with beekeepers around Madurai.</p></div><div><span>✳</span><h3>Honest details</h3><p>We share batch and quality details when they have been verified.</p></div><div><span>✳</span><h3>Made for your table</h3><p>Four honey selections and flexible pack sizes for everyday choosing.</p></div></section>

        

        <section className="social-section"><div className="social-copy"><p className="eyebrow">LIFE AROUND THE HIVE</p><h2>Good things are <em>better shared.</em></h2><p>Community stories and social updates will find a home here.</p><a className="text-link" href="#/contact">Say hello <span className="material-icons" aria-hidden="true">arrow_outward</span></a></div><div className="social-grid"><div className="social-tile tile-honey"><img src="https://images.pexels.com/photos/4480158/pexels-photo-4480158.jpeg?auto=compress&cs=tinysrgb&w=700" alt="Glass jar of honey with a wooden dipper" loading="lazy" decoding="async"/><small>HONEY AT HOME</small><a className="photo-credit" href="https://www.pexels.com/photo/jar-of-honey-4480158/" target="_blank" rel="noreferrer">Nothing Ahead · Pexels</a></div><div className="social-tile tile-flower"><img src="https://images.pexels.com/photos/35042437/pexels-photo-35042437.jpeg?auto=compress&cs=tinysrgb&w=700" alt="Artisanal honey jars and honeycomb outdoors" loading="lazy" decoding="async"/><small>FROM OUR REGION</small><a className="photo-credit" href="https://www.pexels.com/photo/artisanal-honey-jars-with-honeycomb-outdoors-35042437/" target="_blank" rel="noreferrer">Mykhailo Kaparchuk · Pexels</a></div><div className="social-tile tile-bee"><img src="https://images.pexels.com/photos/4247129/pexels-photo-4247129.jpeg?auto=compress&cs=tinysrgb&w=700" alt="Beekeeper inspecting a honeycomb frame with bees" loading="lazy" decoding="async"/><small>OUR COMMUNITY</small><a className="photo-credit" href="https://www.pexels.com/photo/beekeeper-holding-a-swarm-of-honey-bees-in-a-hive-frame-4247129/" target="_blank" rel="noreferrer">Dmytro Glazunov · Pexels</a></div></div></section>

        <section className="faq-section" id="faq"><div className="section-heading"><div><p className="eyebrow">GOOD TO KNOW</p><h2>A few <em>quick answers.</em></h2></div></div><div className="faq-list"><details><summary>Where does TheBeeBasket source its honey?</summary><p>Our honey comes from local beekeeper partners around Madurai, Tamil Nadu. Harvest details are shared when verified for each batch.</p></details><details><summary>Which sizes will be available?</summary><p>Choose from 250 g, 500 g, and 1 kg sizes. Available sizes are listed on each product page.</p></details><details><summary>Where do you deliver?</summary><p>We ship honey from Madurai to customers worldwide. Delivery availability and charges vary by destination.</p></details><details><summary>How do I know about testing or quality checks?</summary><p>We’ll publish batch-specific test or quality information only when the relevant documentation is available and verified.</p></details></div></section>

        <section className="newsletter-section"><span className="newsletter-bee">✳</span><p className="eyebrow">NOTES FROM THE HIVE</p><h2>A little goodness in your <em>inbox.</em></h2><p>Product stories and updates from around Madurai.</p><form onSubmit={submitNewsletterForm}><label className="sr-only" htmlFor="newsletter-email">Email address</label><input id="newsletter-email" type="email" placeholder="Your email address" required/><button type="submit">Join the list <span className="material-icons" aria-hidden="true">arrow_forward</span></button></form><small>Email sign-up is not available yet. Your address will not be sent or saved.</small></section>
      </main>}

      {route === 'shop' && <main className="page-shell"><p className="eyebrow">THE WHOLE HONEY COLLECTION</p><h1 className="page-title">Shop the <em>hive.</em></h1><p className="page-intro">Explore four honey varieties from Madurai, with pack sizes and availability listed for each.</p><div className="shop-toolbar"><span>{filteredProducts.length} honey {filteredProducts.length === 1 ? 'selection' : 'selections'}</span><label>Price <select value={priceBand} onChange={(event) => setPriceBand(event.target.value)}><option value="any">All prices</option><option value="under500">Under ₹500</option><option value="500to999">₹500–₹999</option><option value="1000plus">₹1,000+</option></select></label></div><div className="shop-filters"><div className="filter-categories">{['All honey', ...products.map((product) => product.name)].map((item) => <button className={category === item ? 'selected' : ''} key={item} onClick={() => setCategory(item)}>{item}</button>)}</div><label className="stock-filter"><input type="checkbox" checked={inStockOnly} onChange={(event) => setInStockOnly(event.target.checked)}/> In stock</label></div>{filteredProducts.length ? <div className="product-grid">{filteredProducts.map((product, index) => <ProductCard product={product} index={index} key={product.id} onAdd={(variant) => addToCart(product, variant)}/>)}</div> : <div className="empty-filter"><p>No honey matches those filters.</p><button onClick={() => { setCategory('All honey'); setInStockOnly(false); setPriceBand('any'); }}>Clear filters</button></div>}{import.meta.env.DEV && import.meta.env.MODE !== 'production' && <p className="sample-note">{catalogSource === 'api' ? 'Connected to the local catalog API · prices and availability are preview data.' : 'Preview catalog · the API is unavailable; showing fallback sample values.'}</p>}</main>}

      {route.startsWith('product/') && (selectedProduct ? <ProductDetail product={selectedProduct} products={products} onAdd={addToCart}/> : <main className="page-shell"><h1 className="page-title">We can’t find that honey.</h1><a className="text-link" href="#/shop">Return to the collection ↗</a></main>)}

      {route === 'cart' && <main className="page-shell"><p className="eyebrow">YOUR LITTLE COLLECTION</p><h1 className="page-title">Your <em>basket.</em></h1>{lines.length === 0 ? <div className="empty-state"><span>🧺</span><h2>Your basket is ready for something good.</h2><a className="button button-dark" href="#/shop">Explore the honey <span className="material-icons" aria-hidden="true">arrow_outward</span></a></div> : <div className="cart-layout"><div className="cart-list">{lines.map((line) => <article className="cart-row" key={line.key}><div className={`cart-thumb ${line.product.tone}`}><span>{line.product.icon}</span></div><div className="cart-item-copy"><h3>{line.product.name}</h3><p>{line.variant.label} · Sample price</p><a href={`#/product/${line.product.id}`}>View honey details</a></div><div className="quantity"><button aria-label={`Remove one ${line.product.name}`} onClick={() => changeQuantity(line.key, -1)}><span className="material-icons" aria-hidden="true">remove</span></button><span>{line.quantity}</span><button aria-label={`Add one ${line.product.name}`} onClick={() => changeQuantity(line.key, 1)}><span className="material-icons" aria-hidden="true">add</span></button></div><strong>{currency(line.variant.price * line.quantity)}</strong></article>)}</div><aside className="order-summary"><h2>Basket summary</h2><div><span>Estimated subtotal</span><b>{currency(subtotal)}</b></div><div><span>Delivery</span><b>Shown at checkout</b></div><p>Sample prices only. The checkout preview won’t place an order or accept payment.</p><a className="button button-dark checkout-button" href="#/auth?next=checkout">Continue to checkout <span className="material-icons" aria-hidden="true">arrow_forward</span></a></aside></div>}</main>}

      {route === 'auth' && customerSessionLoading && <main className="page-shell auth-page auth-state-page"><p className="eyebrow">CUSTOMER ACCOUNT</p><h1 className="page-title">One moment <em>please.</em></h1></main>}
      {route === 'auth' && !customerSessionLoading && customerSession && <main className="page-shell auth-page auth-state-page"><p className="eyebrow">YOU’RE SIGNED IN</p><h1 className="page-title">Welcome back, <em>{customerSession.name}.</em></h1><p className="page-intro">Continue with your saved basket, or visit your account.</p><div className="account-actions"><a className="button button-dark" href={new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('next') === 'checkout' && lines.length ? '#/checkout' : '#/account'}>{new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('next') === 'checkout' && lines.length ? 'Continue to checkout' : 'Go to my account'} <span className="material-icons" aria-hidden="true">arrow_forward</span></a><button className="button account-signout" type="button" onClick={signOutCustomer}>Sign out</button></div></main>}
      {route === 'auth' && !customerSessionLoading && !customerSession && <main className="page-shell auth-page"><a className="back-link" href={lines.length ? '#/cart' : '#/shop'}><span className="material-icons" aria-hidden="true">arrow_back</span>{lines.length ? 'Back to basket' : 'Back to honey'}</a><section className="auth-screen"><div className="auth-panel"><p className="eyebrow">THE BEE BASKET · MADURAI</p><h1>{authMode === 'signup' ? <>A little closer <em>to home.</em></> : <>Welcome <em>back.</em></>}</h1><p className="auth-intro">{new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('next') === 'checkout' ? 'Sign in or create an account to continue to checkout. Your basket will be waiting right here.' : 'Sign in or create an account to keep your honey orders close.'}</p><section className="auth-card"><div className="auth-tabs" role="group" aria-label="Account access"><button type="button" aria-pressed={authMode === 'signin'} className={authMode === 'signin' ? 'selected' : ''} onClick={() => { setAuthMode('signin'); setAuthError(''); setAuthFieldErrors({}); setPasswordVisible(false); setPasswordDraft(''); }}>Sign in</button><button type="button" aria-pressed={authMode === 'signup'} className={authMode === 'signup' ? 'selected' : ''} onClick={() => { setAuthMode('signup'); setAuthError(''); setAuthFieldErrors({}); setPasswordVisible(false); setPasswordDraft(''); }}>Create account</button></div>{googleClientId ? <><div className="auth-google-button" ref={googleButtonRef} aria-label="Continue with Google"/><div className="auth-divider"><span>or continue with email</span></div></> : <p className="auth-google-setup">Google sign-in will be available after its OAuth client ID is configured.</p>}<form className="auth-form" noValidate onSubmit={submitCustomerAuth}>
  {authMode === 'signup' && <>
    <div className="auth-field">
      <label htmlFor="auth-name">Full name</label>
      <input id="auth-name" name="name" autoComplete="name" placeholder="Your name" required minLength={2} maxLength={100} aria-invalid={Boolean(authFieldErrors.name)} aria-describedby={authFieldErrors.name ? 'auth-name-error' : undefined} onBlur={(event) => { const input = event.currentTarget; input.value = input.value.trim().replace(/\s+/g, ' '); const value = input.value; setAuthFieldErrors((current) => ({ ...current, name: validateCustomerAuthField('name', value, 'signup') || undefined })); }} onChange={(event) => { const value = event.currentTarget.value; if (authFieldErrors.name) setAuthFieldErrors((current) => ({ ...current, name: validateCustomerAuthField('name', value, 'signup') || undefined })); }} />
      {authFieldErrors.name && <small id="auth-name-error" className="auth-field-error" aria-live="polite">{authFieldErrors.name}</small>}
    </div>
    <div className="auth-field">
      <label htmlFor="auth-phone">Mobile number <small>(optional)</small></label>
      <input id="auth-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="10-digit number or +91" maxLength={24} aria-invalid={Boolean(authFieldErrors.phone)} aria-describedby={authFieldErrors.phone ? 'auth-phone-error' : 'auth-phone-hint'} onBlur={(event) => { const input = event.currentTarget; const value = input.value.trim(); const normalized = normalizeIndianPhone(value); if (normalized) input.value = normalized; setAuthFieldErrors((current) => ({ ...current, phone: validateCustomerAuthField('phone', value, 'signup') || undefined })); }} onChange={(event) => { const value = event.currentTarget.value; if (authFieldErrors.phone) setAuthFieldErrors((current) => ({ ...current, phone: validateCustomerAuthField('phone', value, 'signup') || undefined })); }} />
      {authFieldErrors.phone && <small id="auth-phone-error" className="auth-field-error" aria-live="polite">{authFieldErrors.phone}</small>}
      {!authFieldErrors.phone && <small id="auth-phone-hint" className="auth-field-hint">Optional · We use this for delivery updates.</small>}
    </div>
  </>}
  <div className="auth-field">
    <label htmlFor="auth-email">Email address</label>
    <input id="auth-email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required maxLength={254} aria-invalid={Boolean(authFieldErrors.email)} aria-describedby={authFieldErrors.email ? 'auth-email-error' : undefined} onBlur={(event) => { const input = event.currentTarget; input.value = input.value.trim().toLowerCase(); const value = input.value; setAuthFieldErrors((current) => ({ ...current, email: validateCustomerAuthField('email', value, authMode) || undefined })); }} onChange={(event) => { const value = event.currentTarget.value; if (authFieldErrors.email) setAuthFieldErrors((current) => ({ ...current, email: validateCustomerAuthField('email', value, authMode) || undefined })); }} />
    {authFieldErrors.email && <small id="auth-email-error" className="auth-field-error" aria-live="polite">{authFieldErrors.email}</small>}
  </div>
  <div className="auth-field">
    <label htmlFor="auth-password">Password</label>
    <span className="auth-password-control">
      <input id="auth-password" name="password" type={passwordVisible ? 'text' : 'password'} autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'} placeholder={authMode === 'signup' ? 'Create a strong password' : 'Your password'} required minLength={authMode === 'signup' ? 12 : 1} maxLength={200} aria-invalid={Boolean(authFieldErrors.password)} aria-describedby={authFieldErrors.password ? (authMode === 'signup' ? 'auth-password-error auth-password-hint' : 'auth-password-error') : authMode === 'signup' ? 'auth-password-hint' : undefined} onBlur={(event) => { const value = event.currentTarget.value; setAuthFieldErrors((current) => ({ ...current, password: validateCustomerAuthField('password', value, authMode) || undefined })); }} onChange={(event) => { const input = event.currentTarget; const value = input.value; const form = input.form; setPasswordDraft(value); if (authFieldErrors.password) setAuthFieldErrors((current) => ({ ...current, password: validateCustomerAuthField('password', value, authMode) || undefined })); if (authFieldErrors.confirmPassword && form) { const confirmation = String(new FormData(form).get('confirmPassword') ?? ''); setAuthFieldErrors((current) => ({ ...current, confirmPassword: validateCustomerAuthField('confirmPassword', confirmation, 'signup', form) || undefined })); } }} />
      <button className="auth-password-toggle" type="button" aria-label={passwordVisible ? 'Hide password' : 'Show password'} aria-pressed={passwordVisible} onClick={() => setPasswordVisible((visible) => !visible)}><span className="material-icons" aria-hidden="true">{passwordVisible ? 'visibility_off' : 'visibility'}</span></button>
    </span>
    {authFieldErrors.password && <small id="auth-password-error" className="auth-field-error" aria-live="polite">{authFieldErrors.password}</small>}
    {authMode === 'signup' && <div id="auth-password-hint" className="auth-password-checklist" role="group" aria-label="Password requirements">
      {([
        [passwordDraft.length >= 12, 'At least 12 characters'],
        [/[A-Z]/.test(passwordDraft), 'One uppercase letter'],
        [/[a-z]/.test(passwordDraft), 'One lowercase letter'],
        [/[0-9]/.test(passwordDraft), 'One number'],
        [/[^A-Za-z0-9]/.test(passwordDraft), 'One symbol'],
      ] as [boolean, string][]).map(([met, label]) => <span key={label} className={met ? 'met' : ''}><span className="material-icons" aria-hidden="true">{met ? 'check_circle' : 'radio_button_unchecked'}</span>{label}</span>)}
    </div>}
  </div>
  {authMode === 'signup' && <div className="auth-field">
    <label htmlFor="auth-confirm-password">Confirm password</label>
    <span className="auth-password-control">
      <input id="auth-confirm-password" name="confirmPassword" type={passwordVisible ? 'text' : 'password'} autoComplete="new-password" placeholder="Enter your password again" required minLength={12} maxLength={200} aria-invalid={Boolean(authFieldErrors.confirmPassword)} aria-describedby={authFieldErrors.confirmPassword ? 'auth-confirm-password-error' : undefined} onBlur={(event) => { const input = event.currentTarget; const value = input.value; const form = input.form ?? undefined; setAuthFieldErrors((current) => ({ ...current, confirmPassword: validateCustomerAuthField('confirmPassword', value, 'signup', form) || undefined })); }} onChange={(event) => { const input = event.currentTarget; const value = input.value; const form = input.form ?? undefined; if (authFieldErrors.confirmPassword) setAuthFieldErrors((current) => ({ ...current, confirmPassword: validateCustomerAuthField('confirmPassword', value, 'signup', form) || undefined })); }} />
      <button className="auth-password-toggle" type="button" aria-label={passwordVisible ? 'Hide password' : 'Show password'} aria-pressed={passwordVisible} onClick={() => setPasswordVisible((visible) => !visible)}><span className="material-icons" aria-hidden="true">{passwordVisible ? 'visibility_off' : 'visibility'}</span></button>
    </span>
    {authFieldErrors.confirmPassword && <small id="auth-confirm-password-error" className="auth-field-error" aria-live="polite">{authFieldErrors.confirmPassword}</small>}
  </div>}
  {authError && <p className="checkout-error" role="alert">{authError}</p>}
  <button className="button button-dark checkout-button" type="submit" disabled={authSubmitting} aria-busy={authSubmitting}>{authSubmitting ? 'Please wait…' : authMode === 'signup' ? 'Create my account' : 'Sign in'} <span className="material-icons" aria-hidden="true">arrow_forward</span></button>
  <p className="auth-note">{authMode === 'signup' ? 'Email verification and password recovery are not available yet.' : 'Your basket stays saved while you sign in.'}</p>
  <p className="auth-mode-switch">{authMode === 'signup' ? 'Already have an account?' : 'New to TheBeeBasket?'} <button type="button" onClick={() => { setAuthMode(authMode === 'signup' ? 'signin' : 'signup'); setAuthError(''); setAuthFieldErrors({}); setPasswordVisible(false); setPasswordDraft(''); }}>{authMode === 'signup' ? 'Sign in' : 'Create an account'}</button></p>
</form></section></div><aside className="auth-aside" aria-label="TheBeeBasket honey story"><div className="auth-aside-caption"><span className="auth-aside-mark">✳</span><p>From the hive to your home</p><h2>Thoughtfully gathered.<br/><em>Simply honey.</em></h2><div className="auth-aside-note"><span>LOCAL BEEKEEPERS</span><span>MADURAI, TAMIL NADU</span></div></div><span className="auth-aside-index">01 / YOUR BEE BASKET</span></aside></section></main>}

      {route === 'checkout' && customerSessionLoading && <main className="page-shell"><p className="eyebrow">CHECKING YOUR ACCOUNT</p><h1 className="page-title">One moment <em>please.</em></h1></main>}
      {route === 'checkout' && !customerSessionLoading && !customerSession && <main className="page-shell"><p className="eyebrow">CUSTOMER ACCOUNT</p><h1 className="page-title">Sign in to <em>continue.</em></h1><a className="button button-dark" href="#/auth?next=checkout">Sign in or create an account <span className="material-icons" aria-hidden="true">arrow_forward</span></a></main>}
      {route === 'checkout' && !customerSessionLoading && customerSession && <main className="page-shell"><a className="back-link" href="#/cart">← Back to basket</a><p className="eyebrow">ORDER DETAILS</p><h1 className="page-title">Almost <em>there.</em></h1><div className="checkout-preview"><form onSubmit={submitPreviewForm}><h2>Delivery details</h2><div className="checkout-account"><span>Signed in as</span><b>{customerSession.name}</b><span>{customerSession.email}</span></div><div className="form-grid"><label>Mobile number<input name="phone" type="tel" autoComplete="tel" defaultValue={customerSession.phone} placeholder="Your phone number" required minLength={8} maxLength={18}/></label><label>PIN code<input name="postalCode" inputMode="numeric" autoComplete="postal-code" placeholder="Tamil Nadu PIN code" required minLength={5} maxLength={10}/></label></div><label>Address line 1<input name="line1" autoComplete="address-line1" placeholder="House / street, area" required minLength={3} maxLength={180}/></label><label>Address line 2 <small>(optional)</small><input name="line2" autoComplete="address-line2" placeholder="Landmark or apartment" maxLength={180}/></label><div className="form-grid"><label>City<input name="city" autoComplete="address-level2" placeholder="Madurai" required minLength={2} maxLength={100}/></label><label>State<input name="state" autoComplete="address-level1" placeholder="Tamil Nadu" required minLength={2} maxLength={100}/></label></div><p className="detail-note">Your order will be saved to your account. No payment is taken, and stock is not reserved.</p>{checkoutError && <p className="checkout-error" role="alert">{checkoutError}</p>}<button className="button button-dark checkout-button" type="submit" disabled={placingOrder || !lines.length}>{placingOrder ? 'Saving your order…' : 'Save order details'} <span className="material-icons" aria-hidden="true">arrow_forward</span></button></form><aside className="order-summary"><h2>Order summary</h2>{lines.map((line) => <div key={line.key}><span>{line.product.name} · {line.variant.label} × {line.quantity}</span><b>{currency(line.variant.price * line.quantity)}</b></div>)}<div><span>Estimated subtotal</span><b>{currency(subtotal)}</b></div><p>Delivery charges are not available yet.</p></aside></div></main>}

      {route.startsWith('order/') && <OrderConfirmation token={route.slice('order/'.length)} initialOrder={orderPreview?.trackingToken === route.slice('order/'.length) ? orderPreview : null} />}

      {route === 'account' && <main className="page-shell account-page">
        <p className="eyebrow">YOUR BEE BASKET</p>
        <h1 className="page-title">A home for your <em>orders.</em></h1>
        {customerSessionLoading ? <section className="account-loading" role="status"><span className="material-icons" aria-hidden="true">hourglass_top</span><p>Opening your account…</p></section> : customerSession ? <>
          <section className="account-profile" aria-labelledby="account-profile-title">
            <div className="account-profile-heading"><span className="account-avatar" aria-hidden="true">{customerSession.name.trim().charAt(0).toUpperCase()}</span><div><span className="account-kicker">SIGNED IN</span><h2 id="account-profile-title">Welcome, {customerSession.name.split(' ')[0]}.</h2></div></div>
            <dl className="account-details"><div><dt>Email</dt><dd>{customerSession.email}</dd></div>{customerSession.phone && <div><dt>Mobile</dt><dd>{customerSession.phone}</dd></div>}</dl>
            <p className="account-detail-note">These are the details connected to your account.</p>
          </section>
          <section className="account-order-section" aria-labelledby="account-orders-title">
            <div className="account-order-heading"><div><p className="account-kicker">YOUR ORDERS</p><h2 id="account-orders-title">Order history</h2></div><span>{accountOrders.length} {accountOrders.length === 1 ? 'order' : 'orders'}</span></div>
            {accountOrdersLoading ? <div className="account-orders-message" role="status"><span className="material-icons" aria-hidden="true">hourglass_top</span>Loading your orders…</div> : accountOrdersError ? <div className="account-orders-message account-orders-error" role="alert"><p>{accountOrdersError}</p><button className="account-retry" type="button" onClick={() => setAccountOrdersReload((value) => value + 1)}>Try again</button></div> : accountOrders.length ? <div className="account-order-list">{accountOrders.map((order) => <article className="account-order-row" key={order.orderNumber}><div className="account-order-main"><span className="account-order-number">{order.orderNumber}</span><time dateTime={order.createdAt}>{new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</time><p>{order.lines.map((line) => `${line.productName} · ${line.packSize} × ${line.quantity}`).join(' · ')}</p></div><div className="account-order-total"><span className={`order-status status-${order.status}`}>{order.status.replaceAll('-', ' ')}</span><strong>{currency(order.subtotal)}</strong></div><a className="account-track-link" href={`#/order/${encodeURIComponent(order.trackingToken)}`} aria-label={`Track order ${order.orderNumber}`}>Track order <span className="material-icons" aria-hidden="true">arrow_forward</span></a></article>)}</div> : <div className="account-orders-empty"><span className="material-icons" aria-hidden="true">inventory_2</span><div><h3>No orders yet</h3><p>Your placed orders will appear here, ready to track whenever you sign in.</p></div><a className="text-link" href="#/shop">Explore the honey ↗</a></div>}
          </section>
          <div className="account-actions"><a className="account-secondary-link" href="#/cart"><span className="material-icons" aria-hidden="true">shopping_basket</span>Go to your basket</a><button className="button account-signout" type="button" onClick={signOutCustomer}>Sign out</button></div>
        </> : <>
          <p className="page-intro">Sign in to continue checkout and keep your account details together.</p>
          <section className="account-welcome">
            <span className="account-welcome-mark material-icons" aria-hidden="true">emoji_nature</span>
            <div><h2>Your honey orders, all in one place.</h2><p>Sign in or create an account to continue checkout and see orders linked to your account from any device.</p></div>
          </section>
          <div className="account-options"><a className="button button-dark" href="#/auth?next=account">Sign in or create an account <span className="material-icons" aria-hidden="true">arrow_forward</span></a><a className="account-secondary-link" href="#/shop"><span className="material-icons" aria-hidden="true">storefront</span>Browse the honey collection</a></div>
        </>}
      </main>}
      {['privacy-policy', 'terms', 'refund-policy'].includes(route) && <PolicyPage route={route} />}
      {route === 'contact' && <main className="page-shell contact-page"><p className="eyebrow">WE’RE HERE TO HELP</p><h1 className="page-title">Let’s <em>talk honey.</em></h1><p className="page-intro">Questions about our honey or orders? This contact form is not active yet, so your message will not be sent.</p><form className="contact-form" onSubmit={submitContactForm}><label>Name<input name="name" autoComplete="name" placeholder="Your name" required/></label><label>Email<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required/></label><label>How can we help?<textarea name="message" placeholder="Write your message" required/></label><button className="button button-dark" type="submit">Send message <span className="material-icons" aria-hidden="true">arrow_forward</span></button></form><p className="sample-note">Our contact details will be posted here when available.</p></main>}

      {route === 'track' && <main className="page-shell"><p className="eyebrow">ORDER JOURNEY</p><h1 className="page-title">From our place <em>to yours.</em></h1><p className="page-intro">Tracking details will appear here once your order has shipped.</p><ol className="tracking-list">{['Order Placed', 'Confirmed', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered'].map((status, index) => <li key={status}><span>{String(index + 1).padStart(2, '0')}</span><b>{status}</b></li>)}</ol></main>}

      <footer id="footer" className="site-footer">
        <div className="footer-decoration" aria-hidden="true" />
        <div className="footer-inner">
          <div className="footer-main">
            <section className="footer-column footer-brand-column" aria-label="TheBeeBasket">
              <a className="brand footer-brand" href="#top" aria-label="TheBeeBasket home">
                <span className="brand-mark" aria-hidden="true"><img src="/brand/thebeebasket_logo.svg" alt=""/></span>
                <span>TheBeeBasket<small>From the Hive to Your Home.</small></span>
              </a>
              <p className="footer-description">Honey from Madurai, thoughtfully brought to homes around the world.</p>
              <div className="footer-social">
                <a className="footer-social-icon" href="https://www.instagram.com/thebeebasket.in?dmpr=MW53enp2Nm16MnNidQ==" target="_blank" rel="noreferrer" aria-label="TheBeeBasket on Instagram"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.25" y="3.25" width="17.5" height="17.5" rx="5.25"/><circle cx="12" cy="12" r="4.1"/><circle className="instagram-dot" cx="17.65" cy="6.65" r="1"/></svg></a>
                <a className="footer-social-icon" href="https://mail.google.com/mail/?view=cm&amp;fs=1&amp;to=hello.thebeebasket@gmail.com" target="_blank" rel="noreferrer" aria-label="Email TheBeeBasket"><span className="material-icons" aria-hidden="true">mail_outline</span></a>
              </div>
              <div className="footer-business">
                <p><b>Brand owned &amp; marketed by</b><br/>R.S. GLOBAL ENTERPRISES</p>
                <address>371/13 SIVA NAGAR, RAMASAMY NAGAR, TIRUPPALAI, MADURAI - 625014</address>
                <a href="tel:9345689559">PH: 9345689559</a>
              </div>
            </section>
            <nav className="footer-column" aria-label="Our products">
              <h2>Our Products</h2>
              <ul className="footer-list">
                <li><a href="#/product/raw-honey">Raw Honey</a></li>
                <li><a href="#/product/hill-honey">Hill Honey</a></li>
                <li><a href="#/product/multifloral-honey">Multi Flower Honey</a></li>
                <li><a href="#/product/kombu-honey">Kombu Honey</a></li>
              </ul>
            </nav>
            <nav className="footer-column" aria-label="Quick links">
              <h2>Quick Links</h2>
              <ul className="footer-list">
                <li><a href="#top">Home</a></li>
                <li><a href="#/shop">Shop</a></li>
                <li><a href="#story">About Us</a></li>
                <li><a href="#/contact">Contact Us</a></li>
              </ul>
            </nav>
            <section className="footer-column footer-connect" aria-labelledby="footer-connect-heading">
              <h2 id="footer-connect-heading">Stay Connected</h2>
              <p>Get updates about our honey, new arrivals and special announcements.</p>
              <form className="footer-subscribe" onSubmit={(event) => event.preventDefault()}>
                <label className="sr-only" htmlFor="footer-email">Email address</label>
                <input id="footer-email" type="email" placeholder="Enter your email" disabled aria-describedby="footer-subscribe-note"/>
                <button type="submit" disabled>Subscribe</button>
              </form>
              <small id="footer-subscribe-note" className="footer-note">Email sign-up is not available yet.</small>
            </section>
          </div>
          <div className="footer-bottom">
            <p>© 2026 TheBeeBasket. All rights reserved.</p>
            <nav className="footer-legal" aria-label="Policies and contact">
              <a href="#/privacy-policy">Privacy Policy</a>
              <a href="#/terms">Terms &amp; Conditions</a>
              <a href="#/refund-policy">Return &amp; Replacement Policy</a>
              <a href="#/contact">Contact Information</a>
            </nav>
          </div>
        </div>
      </footer>
      <CursorFollowingBee />
    </>
  );
}

function CursorFollowingBee() {
  const beeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bee = beeRef.current;
    if (!bee || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    let previous: { x: number; y: number } | null = null;
    let frame = 0;
    let target: { x: number; y: number } = { x: window.innerWidth - 100, y: window.innerHeight - 100 };
    let pointerOverField = false;
    const fieldSelector = 'input, textarea, select, [contenteditable="true"]';
    const isField = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest(fieldSelector));
    const setBeeAway = (away: boolean) => bee.classList.toggle('cursor-bee-away', away);
    const moveBee = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      pointerOverField = isField(event.target);
      setBeeAway(pointerOverField || document.activeElement instanceof Element && document.activeElement.matches(fieldSelector));
      if (pointerOverField || document.activeElement instanceof Element && document.activeElement.matches(fieldSelector)) {
        previous = { x: event.clientX, y: event.clientY };
        return;
      }
      if (!previous) {
        previous = { x: event.clientX, y: event.clientY };
        target = { x: event.clientX - 42, y: event.clientY + 6 };
        bee.classList.remove('cursor-bee-left');
        bee.style.left = `${Math.max(36, Math.min(window.innerWidth - 36, target.x))}px`;
        bee.style.top = `${Math.max(36, Math.min(window.innerHeight - 36, target.y))}px`;
        return;
      }
      const dx = previous ? event.clientX - previous.x : -1;
      const dy = previous ? event.clientY - previous.y : 0;
      const distance = Math.hypot(dx, dy) || 1;
      const trail = 42;
      bee.classList.toggle('cursor-bee-left', dx < -1);
      const margin = 42;
      target = {
        x: Math.max(margin, Math.min(window.innerWidth - margin, event.clientX - (dx / distance) * trail)),
        y: Math.max(margin, Math.min(window.innerHeight - margin, event.clientY - (dy / distance) * trail)),
      };
      previous = { x: event.clientX, y: event.clientY };
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        bee.style.left = `${target.x}px`;
        bee.style.top = `${target.y}px`;
      });
    };
    const onFocusIn = (event: FocusEvent) => {
      if (isField(event.target)) setBeeAway(true);
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        const focusInField = document.activeElement instanceof Element && document.activeElement.matches(fieldSelector);
        setBeeAway(pointerOverField || focusInField);
      }, 0);
    };

    window.addEventListener('pointermove', moveBee, { passive: true });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      window.removeEventListener('pointermove', moveBee);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="cursor-bee" ref={beeRef} aria-hidden="true">
      <img className="cursor-bee-art" src="/mascots/cute-bee.webp" alt="" />
    </div>
  );
}

function ProductVisual({ product, size = 'card' }: { product: Product; size?: 'card' | 'large' }) {
  return <div className={`product-visual ${product.tone} ${size}`} aria-label={`${product.name} package mockup`}><div className="jar-shadow"/><div className={`mock-jar ${product.tone}`}><div className="jar-cap"/><div className="jar-neck"/><div className="jar-body"><span className="jar-bee">{product.icon}</span><b>THE BEE BASKET</b><small>{product.name.toUpperCase()}</small><i/><em>FROM THE HIVE<br/>TO YOUR HOME</em></div><div className="jar-glint"/></div><span className="visual-caption">PACKAGING MOCKUP</span></div>;
}

function OrderConfirmation({ token, initialOrder }: { token: string; initialOrder: OrderConfirmationData | null }) {
  const [order, setOrder] = useState<OrderConfirmationData | null>(initialOrder);
  const [error, setError] = useState('');
  useEffect(() => {
    if (initialOrder?.trackingToken === token) { setOrder(initialOrder); setError(''); return; }
    const controller = new AbortController();
    fetch(`${apiBaseUrl}/orders/track/${encodeURIComponent(token)}`, { signal: controller.signal })
      .then(async (response) => { const body = await response.json() as { data?: typeof order; error?: { message?: string } }; if (!response.ok || !body.data) throw new Error(body.error?.message ?? 'Order not found.'); return body.data; })
      .then(setOrder).catch((reason: unknown) => { if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(reason instanceof Error ? reason.message : 'Could not load this order.'); });
    return () => controller.abort();
  }, [token, initialOrder]);
  if (error) return <main className="page-shell"><p className="eyebrow">ORDER LOOKUP</p><h1 className="page-title">We couldn’t find <em>that order.</em></h1><p className="page-intro">{error}</p><a className="button button-dark" href="#/shop">Return to the shop <span className="material-icons" aria-hidden="true">arrow_outward</span></a></main>;
  if (!order) return <main className="page-shell"><p className="eyebrow">LOCAL ORDER</p><h1 className="page-title">Loading your <em>basket.</em></h1></main>;
  const statuses = ['order-placed', 'confirmed', 'packed', 'shipped', 'out-for-delivery', 'delivered'];
  const labels: Record<string, string> = { 'order-placed': 'Order Placed', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', 'out-for-delivery': 'Out for Delivery', delivered: 'Delivered' };
  const currentIndex = statuses.indexOf(order.status);
  return <main className="page-shell order-confirmation"><p className="eyebrow">ORDER SAVED</p><h1 className="page-title">Thank you, <em>{order.customer.name}.</em></h1><p className="page-intro">Order <b>{order.orderNumber}</b> is saved to your account. Payments are not available yet; no money was collected.</p><section className="order-summary confirmation-summary"><h2>Your basket</h2>{order.lines.map((line, index) => <div key={`${line.productName}-${index}`}><span>{line.productName} · {line.packSize} × {line.quantity}</span><b>{currency(line.unitPrice * line.quantity)}</b></div>)}<div><span>Estimated subtotal</span><b>{currency(order.subtotal)}</b></div></section>{order.shipment && <section className="shipment-card"><h2>Shipment tracking</h2>{order.shipment.courierName && <p><span>Courier</span><b>{order.shipment.courierName}</b></p>}{order.shipment.trackingNumber && <p><span>Tracking number</span><b>{order.shipment.trackingNumber}</b></p>}{order.shipment.trackingUrl && <a className="text-link" href={order.shipment.trackingUrl} target="_blank" rel="noreferrer">Track with courier ↗</a>}</section>}<h2 className="confirmation-heading">Order journey</h2><ol className="tracking-list">{statuses.map((status, index) => <li className={index <= currentIndex ? 'complete' : ''} key={status}><span>{index <= currentIndex ? '✓' : String(index + 1).padStart(2, '0')}</span><b>{labels[status]}</b>{index === currentIndex && <small>{new Date(order.statusHistory.at(-1)?.occurredAt ?? '').toLocaleString()}</small>}</li>)}</ol><p className="sample-note">Your order is available in your account on any device when you sign in. Status updates are shown here. Email and SMS notifications are not available yet.</p><a className="button button-dark" href="#/account">Go to your account <span className="material-icons" aria-hidden="true">arrow_forward</span></a></main>;
}

function ProductCard({ product, index, onAdd }: { product: Product; index: number; onAdd: (variant: Variant) => void }) {
  const [variantId, setVariantId] = useState(product.variants.find((variant) => variant.stock > 0)?.id ?? product.variants[0].id);
  const selected = product.variants.find((variant) => variant.id === variantId) ?? product.variants[0];
  const available = product.variants.some((variant) => variant.stock > 0);
  return <article className="product-card"><a href={`#/product/${product.id}`} className="product-art-link" aria-label={`View ${product.name}`}><span className="product-badge">{index === 0 ? 'FROM MADURAI' : index === 1 ? 'FOREST SELECTION' : 'HONEYCOMB'}</span><ProductVisual product={product}/><span className="heart" aria-hidden="true">♡</span></a><div className="product-meta"><div><h3><a href={`#/product/${product.id}`}>{product.name}</a></h3>{product.story?.trim() && <p>{product.story}</p>}</div><strong>{currency(selected.price)}</strong></div><label className="variant-label">Pack size<select aria-label={`${product.name} pack size`} value={variantId} onChange={(event) => setVariantId(event.target.value)}>{product.variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.label}{variant.stock <= 0 ? ' · Out of stock' : ''}</option>)}</select></label><button className="add-button" onClick={() => onAdd(selected)} disabled={selected.stock <= 0}>{selected.stock > 0 ? 'Add to basket' : 'Out of stock'} <span className="material-icons" aria-hidden="true">{selected.stock > 0 ? 'add' : 'remove'}</span></button>{!available && <span className="availability-note">Currently unavailable</span>}</article>;
}

function ProductDetail({ product, products, onAdd }: { product: Product; products: Product[]; onAdd: (product: Product, variant: Variant, quantity?: number) => void }) {
  const [variantId, setVariantId] = useState(product.variants.find((variant) => variant.stock > 0)?.id ?? product.variants[0].id);
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState('story');
  const selected = product.variants.find((variant) => variant.id === variantId) ?? product.variants[0];
  return <main className="page-shell product-page"><a className="back-link" href="#/shop">← Back to honey</a><section className="detail-layout"><ProductVisual product={product} size="large"/><div className="detail-copy"><p className="eyebrow">{product.category.toUpperCase()} · MADURAI HONEY</p><h1 className="page-title">{product.name}</h1>{product.subtitle?.trim() && <p className="detail-subtitle">{product.subtitle}</p>}<div className="rating-row"><span aria-label="No reviews yet">☆☆☆☆☆</span><a href="#reviews">No verified reviews yet</a></div><div className="price-row"><strong>{currency(selected.price)}</strong><del>{currency(selected.mrp)}</del><small>Sample price</small></div><label className="detail-select">Choose a pack<select value={variantId} onChange={(event) => setVariantId(event.target.value)}>{product.variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.label}{variant.stock <= 0 ? ' · Out of stock' : ''}</option>)}</select></label><div className="stock-message">{selected.stock > 0 ? `Sample stock: ${selected.stock} units` : 'Out of stock'}</div><div className="purchase-row"><div className="quantity"><button aria-label="Decrease quantity" onClick={() => setQuantity((current) => Math.max(1, current - 1))}><span className="material-icons" aria-hidden="true">remove</span></button><span>{quantity}</span><button aria-label="Increase quantity" onClick={() => setQuantity((current) => Math.min(10, current + 1))}><span className="material-icons" aria-hidden="true">add</span></button></div><button className="button button-dark" disabled={selected.stock <= 0} onClick={() => onAdd(product, selected, quantity)}>Add to basket <span>+</span></button></div><a className="delivery-link" href="#delivery">⌖ Shipping from Madurai to customers worldwide <span>Learn more</span></a></div></section>
    <section className="product-information" id="delivery"><div className="tabs" role="tablist" aria-label="Product information">{[['story','Honey story'],['details','Details'],['reviews','Reviews']].map(([id,label]) => <button role="tab" aria-selected={activeTab === id} className={activeTab === id ? 'active' : ''} key={id} onClick={() => setActiveTab(id)}>{label}</button>)}</div>{activeTab === 'story' && <div className="tab-content"><h2>From local <em>beekeepers.</em></h2>{product.story?.trim() && <p>{product.story}</p>}<div className="fact-grid"><div><span>Source</span><b>Local beekeeper partners · Madurai area</b></div><div><span>Flavour</span><b>Batch details are not available yet.</b></div><div><span>Ingredients</span><b>Honey</b></div><div><span>Quality notes</span><b>Published when documentation is verified</b></div></div></div>}{activeTab === 'details' && <div className="tab-content"><h2>Product <em>details.</em></h2><div className="fact-grid"><div><span>Selected size</span><b>{selected.label}</b></div><div><span>Packaging</span><b>Packaging details are not available yet.</b></div><div><span>Storage</span><b>Follow the instructions on the final product label</b></div><div><span>Use</span><b>Enjoy as part of your everyday food choices</b></div></div></div>}{activeTab === 'reviews' && <div className="tab-content"><h2>Reviews from <em>real orders.</em></h2><p id="reviews">There are no verified reviews yet. Reviews are shown only for confirmed purchases.</p></div>}</section>
    <section className="faq-section product-faq"><h2>Good to <em>know.</em></h2><div className="faq-list"><details><summary>Why can honey look or taste different from batch to batch?</summary><p>Floral sources and harvest conditions can affect honey's appearance and flavour. We will provide specific batch notes when confirmed.</p></details><details><summary>How do I know whether this size is available?</summary><p>Availability shown here is based on sample inventory and may change.</p></details></div></section>
    <section className="related-section"><div className="section-heading"><div><p className="eyebrow">MORE FROM THE HIVE</p><h2>Explore another <em>selection.</em></h2></div></div><div className="product-grid">{products.filter((item) => item.id !== product.id).map((item, index) => <ProductCard product={item} index={index} key={item.id} onAdd={(variant) => onAdd(item, variant)}/>)}</div></section></main>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);












