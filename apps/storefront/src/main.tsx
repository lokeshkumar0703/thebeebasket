import './style.css';
import './storefront.css';
import { cartKey, currency, type Product, type Variant } from './catalog';
import ProductVisual from './components/ProductVisual';
import ShopPage, { defaultShopOptions } from './components/ShopPage';
import { productImage } from './productImages';
import React, { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import HomePage from './components/HomePage';
import AuthPage, { type AuthField, type AuthFieldErrors } from './components/AuthPage';
import AccountPage, {type CustomerSession} from './components/AccountPage';
import { normalizeIndianPhone, validateCustomerAuthField } from './customerFields';
import ContactPage from './components/ContactPage';
import CartPage from './components/CartPage';
import CheckoutPage, { type CheckoutSubmission } from './components/CheckoutPage';
import OrderConfirmationPage, { OrderTrackingPage, type OrderConfirmationViewData } from './components/OrderConfirmationPage';
import type { CatalogProduct } from '@thebeebasket/types';
import './components/ProductDetail.css';
import PolicyPage from './components/PolicyPage';
import CatalogNotice from './components/CatalogNotice';
import SiteHeader from './components/SiteHeader';
import SiteFooter from './components/SiteFooter';

type OrderConfirmationData = OrderConfirmationViewData;
type GoogleCredentialResponse = { credential?: string };
type GoogleIdentityServices = {
  accounts: { id: {
    initialize: (options: { client_id: string; callback: (response: GoogleCredentialResponse) => void }) => void;
    renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
  } };
};

type RazorpaySuccessResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color?: string };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: { ondismiss?: () => void };
};
type RazorpayInstance = {
  open: () => void;
  on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void;
};

declare global {
  interface Window {
    google?: GoogleIdentityServices;
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

let razorpayCheckoutScript: Promise<void> | undefined;
function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!razorpayCheckoutScript) {
    razorpayCheckoutScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        razorpayCheckoutScript = undefined;
        reject(new Error('Razorpay checkout could not load. Check your connection and try again.'));
      };
      document.head.appendChild(script);
    });
  }
  return razorpayCheckoutScript;
}

// Preview catalog only. Prices and stock are examples and will move to admin/API data.
const previewProducts: Product[] = [
  {
    id: 'raw-honey',
    name: 'Raw Honey',
    subtitle: 'Raw honey from Madurai.',
    category: 'Raw honey',
    badge: 'RAW HONEY',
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
    badge: 'HILL HONEY',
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
    badge: 'MULTIFLORAL HONEY',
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
    badge: 'KOMBU HONEY',
    story: 'A distinctive honey selection for a little something special.',
    icon: '🍯', tone: 'comb',
    variants: [
      { id: '250g', label: '250 g', price: 299, mrp: 349, stock: 6 },
      { id: '500g', label: '500 g', price: 549, mrp: 629, stock: 4 },
      { id: '1kg', label: '1 kg', price: 999, mrp: 1149, stock: 2 },
    ],
  },
];

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() || 'http://127.0.0.1:5000/api/v1';
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? '';
const allowSampleCatalogWorkflow =
  import.meta.env.DEV && import.meta.env.VITE_ALLOW_SAMPLE_CATALOG === 'true';
const categoryDisplay: Record<CatalogProduct['category'], { label: string; badge: string; icon: string; tone: string }> = {
  'raw-honey': { label: 'Raw honey', badge: 'RAW HONEY', icon: '🍯', tone: 'natural' },
  'hill-honey': { label: 'Hill honey', badge: 'HILL HONEY', icon: '🌄', tone: 'forest' },
  'multifloral-honey': { label: 'Multifloral honey', badge: 'MULTIFLORAL HONEY', icon: '🌼', tone: 'natural' },
  'kombu-honey': { label: 'Kombu honey', badge: 'KOMBU HONEY', icon: '🍯', tone: 'comb' },
  'natural-honey': { label: 'Natural honey', badge: 'NATURAL HONEY', icon: '', tone: 'natural' },
  'forest-honey': { label: 'Forest honey', badge: 'FOREST HONEY', icon: '', tone: 'forest' },
  'honey-comb': { label: 'Honey comb', badge: 'HONEY COMB', icon: '', tone: 'comb' },
};

function fromCatalogProduct(item: CatalogProduct): Product {
  const display = categoryDisplay[item.category];
  return {
    id: item.id,
    name: item.name,
    subtitle: item.subtitle,
    category: display.label,
    badge: display.badge,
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

const knownExactRoutes = new Set([
  'home',
  'shop',
  'cart',
  'auth',
  'checkout',
  'account',
  'privacy-policy',
  'terms',
  'refund-policy',
  'contact',
  'track',
  'reset-password',
]);

function routeFromHash() {
  const route = window.location.hash.startsWith('#/') ? window.location.hash.slice(2) : 'home';
  return route.split('?')[0].replace(/\/+$/, '') || 'home';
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
  const drawer = useRef<HTMLDialogElement>(null);
  const [shopOptions, setShopOptions] = useState(defaultShopOptions);
  const [basketOpen, setBasketOpen] = useState(false);
  const showBasket = () => setBasketOpen(true);
  useEffect(() => {
    if (basketOpen) drawer.current?.showModal();
  }, [basketOpen]);
  useEffect(() => {
    const close = () => drawer.current?.close();
    window.addEventListener('hashchange', close);
    return () => window.removeEventListener('hashchange', close);
  }, []);
  const [route, setRoute] = useState(routeFromHash);
  const [products, setProducts] = useState<Product[]>(previewProducts);
  const [catalogSource, setCatalogSource] = useState<'connecting' | 'api' | 'fallback'>('connecting');
  const [catalogRetrying, setCatalogRetrying] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('thebeebasket-preview-cart') ?? '{}');
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
      const restored: Record<string, number> = {};
      for (const [key, quantity] of Object.entries(saved)) {
        if (key.split('::').length === 2 && typeof quantity === 'number' && Number.isInteger(quantity) && quantity > 0) {
          restored[key] = Math.min(quantity, 25);
        }
      }
      return restored;
    }
    catch { return {}; }
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutErrorCode, setCheckoutErrorCode] = useState('');
  const [checkoutAttemptReset, setCheckoutAttemptReset] = useState(0);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(null);
  const accountId = customerSession?.id;
  const updateAccount = React.useCallback((next: CustomerSession | null) => {
    setCustomerSession(current => current?.id === accountId ? next : current);
  }, [accountId]);
  const [customerSessionLoading, setCustomerSessionLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authError, setAuthError] = useState('');
  const [authFieldErrors, setAuthFieldErrors] = useState<AuthFieldErrors>({});
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [orderPreview, setOrderPreview] = useState<OrderConfirmationData | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [resetVisible, setResetVisible] = useState(false);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState(false);
  const [pendingRazorpayVerification, setPendingRazorpayVerification] = useState<{
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  } | null>(() => {
    try { const value = JSON.parse(sessionStorage.getItem('beebasket-payment-proof') ?? 'null'); return value && typeof value.razorpayOrderId === 'string' && typeof value.razorpayPaymentId === 'string' && typeof value.razorpaySignature === 'string' ? value : null; } catch { return null; }
  });

  useEffect(() => {
    if (!searchOpen && !mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSearchOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, mobileMenuOpen]);

  useEffect(() => {
    const syncRoute = () => {
      setMobileMenuOpen(false);
      setSearchOpen(false);
      setResetSuccess(false);
      setResetError('');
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

  const refreshCatalog = async (signal?: AbortSignal) => {
    const isManualRetry = !signal;
    if (isManualRetry) setCatalogRetrying(true);
    try {
      const response = await fetch(`${apiBaseUrl}/catalog/products`, { signal });
      if (!response.ok) throw new Error('Catalog request failed');
      const payload = await response.json() as { data: CatalogProduct[] };
      if (Array.isArray(payload.data)) {
        setProducts(payload.data.filter((item) => item.variants.length > 0).map(fromCatalogProduct));
        setCatalogSource('api');
      } else {
        setCatalogSource('fallback');
      }
    } catch (error: unknown) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setCatalogSource('fallback');
    } finally {
      if (isManualRetry) setCatalogRetrying(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void refreshCatalog(controller.signal);
    return () => controller.abort();
  }, []);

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
  const isKnownRoute =
    knownExactRoutes.has(route) ||
    route.startsWith('product/') ||
    route.startsWith('order/');
  useEffect(() => {
    if (customerSessionLoading) return;
    if (route === 'checkout' && !customerSession) window.location.hash = '#/auth?next=checkout';
  }, [route, customerSession, customerSessionLoading]);

  const catalogFallback = catalogSource === 'fallback';
  const sampleMode = catalogFallback && allowSampleCatalogWorkflow;
  const purchaseBlocked = catalogFallback && !allowSampleCatalogWorkflow;

  const addToCart = (product: Product, variant: Variant, quantity = 1) => {
    if (purchaseBlocked) {
      setNotice('Live catalog is unavailable. Retry to refresh prices before adding items.');
      window.setTimeout(() => setNotice(''), 3500);
      return;
    }
    if (variant.stock <= 0) {
      setNotice(`${product.name} (${variant.label}) is out of stock.`);
      window.setTimeout(() => setNotice(''), 2800);
      return;
    }
    const key = cartKey(product.id, variant.id);
    setCart((current) => ({ ...current, [key]: Math.min((current[key] ?? 0) + quantity, variant.stock, 25) }));
    showBasket();
    window.setTimeout(() => setNotice(''), 2800);
  };

  const changeQuantity = (key: string, change: number) => setCart((current) => {
    if (purchaseBlocked && change > 0) return current;
    const nextQuantity = (current[key] ?? 0) + change;
    const [productId, variantId] = key.split('::');
    const stock = products.find((product) => product.id === productId)?.variants.find((variant) => variant.id === variantId)?.stock ?? 0;
    const next = { ...current };
    const cappedQuantity = Math.min(nextQuantity, stock, 25);
    if (cappedQuantity <= 0) delete next[key];
    else next[key] = cappedQuantity;
    return next;
  });

  const verifyRazorpayPayment = async (verification: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }) => {
    const verifyRes = await fetch(`${apiBaseUrl}/orders/customer/razorpay/verify`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(verification),
    });
    const verifyPayload = await verifyRes.json() as {
      data?: OrderConfirmationData & { trackingToken: string };
      error?: { code?: string; message?: string };
    };
    if (!verifyRes.ok || !verifyPayload.data?.trackingToken) {
      if (verifyPayload.error?.code) setCheckoutErrorCode(verifyPayload.error.code);
      throw new Error(verifyPayload.error?.message ?? 'Could not verify payment.');
    }
    setPendingRazorpayVerification(null);
    sessionStorage.removeItem('beebasket-payment-proof');
    sessionStorage.removeItem('beebasket-payment-order');
    sessionStorage.removeItem('beebasket-checkout-intent');
    setCart({});
    setOrderPreview(verifyPayload.data);
    void refreshCatalog();
    window.location.hash = `#/order/${verifyPayload.data.trackingToken}`;
  };

  const retryPendingRazorpayVerification = async () => {
    if (!pendingRazorpayVerification || placingOrder) return;
    setPlacingOrder(true);
    setCheckoutError('');
    setCheckoutErrorCode('');
    try {
      await verifyRazorpayPayment(pendingRazorpayVerification);
    } catch (error) {
      setCheckoutError(
        error instanceof Error
          ? error.message
          : 'Could not verify your payment yet. Please click Retry verification again.',
      );
    } finally {
      setPlacingOrder(false);
    }
  };

  const submitCheckoutOrder = async (payload: CheckoutSubmission) => {
    if (placingOrder || pendingRazorpayVerification) return;
    if (purchaseBlocked) {
      setCheckoutErrorCode('CATALOG_UNAVAILABLE');
      setCheckoutError('Live catalog prices and stock are unavailable. Retry refreshing the catalog before checking out.');
      return;
    }
    if (lines.some((line) => line.quantity > line.variant.stock)) {
      setCheckoutErrorCode('INSUFFICIENT_STOCK');
      setCheckoutError('Stock has changed. Review the quantities in your basket.');
      return;
    }
    if (!lines.length) {
      setCheckoutErrorCode('EMPTY_CART');
      setCheckoutError('Add at least one item to your basket first.');
      return;
    }
    setCheckoutError('');
    setCheckoutErrorCode('');
    setPlacingOrder(true);
    const orderLines = lines.map((line) => ({
      variantId: line.variant.apiVariantId ?? `${line.product.id}-${line.variant.id}`,
      quantity: line.quantity,
    }));

    let createdRazorpayOrderId = '';
    const catalogRefreshedInCallback = false;
    try {
      await loadRazorpayCheckout();
      if (!window.Razorpay) throw new Error('Razorpay checkout failed to initialize.');

      const initResponse = await fetch(`${apiBaseUrl}/orders/customer/razorpay`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': payload.idempotencyKey,
        },
        body: JSON.stringify({
          lines: orderLines,
          addressId: payload.addressId,
          recipientName: payload.recipientName,
          phone: payload.phone,
          shippingAddress: payload.shippingAddress,
          expectedSubtotalPaise: payload.expectedSubtotalPaise,
        }),
      });
      const initResult = await initResponse.json() as {
        data?: {
          orderNumber: string;
          trackingToken: string;
          razorpayOrderId: string;
          amountPaise: number;
          currency: string;
          keyId: string;
        };
        error?: { code?: string; message?: string };
      };
      if (!initResponse.ok || !initResult.data?.razorpayOrderId) {
        if (initResult.error?.code) setCheckoutErrorCode(initResult.error.code);
        if (initResult.error?.code === 'PAYMENT_HOLD_EXPIRED') setCheckoutAttemptReset(value => value + 1);
        throw new Error(initResult.error?.message ?? 'Could not start Razorpay checkout.');
      }

      const rzpInit = initResult.data;
      createdRazorpayOrderId = rzpInit.razorpayOrderId;
      sessionStorage.setItem('beebasket-payment-order', rzpInit.orderNumber);

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const instance = new window.Razorpay!({
          key: rzpInit.keyId,
          amount: rzpInit.amountPaise,
          currency: rzpInit.currency,
          name: 'TheBeeBasket',
          description: `Order ${rzpInit.orderNumber}`,
          order_id: rzpInit.razorpayOrderId,
          prefill: {
            name: payload.recipientName || customerSession?.name,
            email: customerSession?.email,
            contact: payload.phone,
          },
          theme: { color: '#593914' },
          handler: (paymentResponse) => {
            settled = true;
            const verification = {
              razorpayOrderId: paymentResponse.razorpay_order_id,
              razorpayPaymentId: paymentResponse.razorpay_payment_id,
              razorpaySignature: paymentResponse.razorpay_signature,
            };
            sessionStorage.setItem('beebasket-payment-proof', JSON.stringify(verification));
            setPendingRazorpayVerification(verification);
            verifyRazorpayPayment(verification)
              .then(resolve)
              .catch((verifyError) => {
                reject(
                  verifyError instanceof Error
                    ? verifyError
                    : new Error('Payment succeeded, but verification failed. Click "Retry verification" instead of paying again.'),
                );
              });
          },
          modal: {
            ondismiss: () => {
              if (settled) return;
              settled = true;
              reject(new Error('Checkout closed. Your basket is saved. Check payment status in your account before paying again.'));
            },
          },
        });
        instance.on('payment.failed', (failure) => {
          if (settled) return;
          setCheckoutError(failure.error?.description ?? 'Payment failed. You can retry within Checkout.');
        });
        instance.open();
      });
    } catch (error) {
      if (createdRazorpayOrderId && !catalogRefreshedInCallback) void refreshCatalog();

      setCheckoutError(error instanceof Error ? error.message : 'Could not complete online payment. Please try again.');
    } finally {
      setPlacingOrder(false);
    }
  };

  const submitCustomerAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (authSubmitting) return;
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
      const authMessage = authMode === 'signup'
        ? `Welcome to TheBeeBasket, ${result.data.customer.name.split(' ')[0]}. Your account is ready.`
        : `Signed in as ${result.data.customer.name}.`;
      setNotice(authMessage);
      window.setTimeout(() => setNotice(''), 4000);
      const next = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('next');
      window.location.hash = next === 'checkout' && lines.length ? (purchaseBlocked ? '#/cart' : '#/checkout') : '#/account';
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
      setNotice(`Signed in as ${result.data.customer.name}.`);
      window.setTimeout(() => setNotice(''), 4000);
      const next = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('next');
      window.location.hash = next === 'checkout' && lines.length ? (purchaseBlocked ? '#/cart' : '#/checkout') : '#/account';
    } catch (error) {
      setAuthError(error instanceof TypeError ? 'We couldn’t reach the account service. Check that the API is running, then try again.' : error instanceof Error ? error.message : 'Google sign-in is unavailable. Please try again.');
    } finally { setAuthSubmitting(false); }
  };

  useEffect(() => {
    if (route !== 'auth') return;
    const requestedMode = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('mode');
    if (requestedMode === 'signup' || requestedMode === 'signin') setAuthMode(requestedMode);
  }, [route]);

  const signOutCustomer = async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/auth/customer/logout`, { method: 'POST', credentials: 'include' });
      if (!response.ok && response.status !== 401) throw new Error();
    } catch {
      setNotice('Could not confirm sign-out. Check your connection and try again.');
      window.setTimeout(() => setNotice(''), 5000);
      return;
    }
    if (customerSession?.id) sessionStorage.removeItem('beebasket-checkout-address:' + customerSession.id);
    setCustomerSession(null);
    setPendingRazorpayVerification(null);
    sessionStorage.removeItem('beebasket-payment-proof');
    sessionStorage.removeItem('beebasket-payment-order');
    sessionStorage.removeItem('beebasket-checkout-intent');
    setCart({});
    localStorage.removeItem('thebeebasket-preview-cart');
    window.location.hash = '#/account';
  };

  const submitPasswordReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setResetError('');
    const token = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('token') ?? '';
    if (!token) {
      setResetError('This password reset link is missing its token. Request a new link from support.');
      return;
    }
    const passwordErr = validateCustomerAuthField('password', resetPassword, 'signup');
    if (passwordErr) {
      setResetError(passwordErr);
      return;
    }
    if (resetPassword !== resetConfirmPassword) {
      setResetError('Those passwords do not match.');
      return;
    }
    setResetSubmitting(true);
    try {
      const response = await fetch(`${apiBaseUrl}/auth/customer/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: resetPassword }),
      });
      const result = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(result.error?.message ?? 'Could not reset your password.');
      setCustomerSession(null);
      setResetSuccess(true);
      setResetPassword('');
      setResetConfirmPassword('');
    } catch (error) {
      setResetError(error instanceof Error ? error.message : 'Could not reach the account service. Please try again.');
    } finally {
      setResetSubmitting(false);
    }
  };

  const authNextTarget = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('next');
  const basketProps = {
    lines,
    itemCount,
    subtotal,
    formatCurrency: currency,
    changeQuantity,
    signedIn: Boolean(customerSession),
    catalogUnavailable: catalogFallback,
    purchaseBlocked,
    catalogRetrying,
    onRetryCatalog: () => void refreshCatalog(),
    sampleMode,
  };
  const isCheckoutAuth = authNextTarget === 'checkout';

  return (
    <>
      <SiteHeader
        route={route}
        itemCount={itemCount}
        products={products}
        search={search}
        onSearchChange={setSearch}
        searchOpen={searchOpen}
        onToggleSearch={() => {
          setMobileMenuOpen(false);
          setSearchOpen((open) => !open);
        }}
        onCloseSearch={() => setSearchOpen(false)}
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => {
          setSearchOpen(false);
          setMobileMenuOpen((open) => !open);
        }}
        onCloseMobileMenu={() => setMobileMenuOpen(false)}
        onOpenBasket={showBasket}
      />

      <dialog
        className="basket-drawer"
        ref={drawer}
        aria-labelledby="basket-heading"
        onClose={() => setBasketOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        {basketOpen && <CartPage {...basketProps} closeDrawer={() => drawer.current?.close()} />}
      </dialog>

      {notice && <div className="notice" role="status">{notice}</div>}

      {route === 'home' && (
        <HomePage
          products={products}
          selected={shopOptions.selected}
          choosePack={(id, pack) => setShopOptions(current => ({
            ...current, selected: { ...current.selected, [id]: pack },
          }))}
          browse={(category = '') => setShopOptions(current => ({
            ...defaultShopOptions, category, selected: current.selected,
          }))}
          cart={cart}
          onAdd={addToCart}
          openBasket={showBasket}
          apiBaseUrl={apiBaseUrl}
          catalogUnavailable={catalogFallback}
          purchaseBlocked={purchaseBlocked}
          catalogRetrying={catalogRetrying}
          onRetryCatalog={() => void refreshCatalog()}
          sampleMode={sampleMode}
          onNotice={(message) => {
            setNotice(message);
            window.setTimeout(() => setNotice(''), 4200);
          }}
        />
      )}

      {route === 'shop' && (
        <ShopPage
          products={products}
          options={shopOptions}
          setOptions={setShopOptions}
          cart={cart}
          onAdd={addToCart}
          openBasket={showBasket}
          catalogUnavailable={catalogFallback}
          purchaseBlocked={purchaseBlocked}
          catalogRetrying={catalogRetrying}
          onRetryCatalog={() => void refreshCatalog()}
          sampleMode={sampleMode}
        />
      )}

      {route.startsWith('product/') && (selectedProduct ? <ProductDetail key={selectedProduct.id} product={selectedProduct} products={products} cart={cart} openBasket={showBasket} preview={catalogSource!=='api'} catalogUnavailable={catalogFallback} purchaseBlocked={purchaseBlocked} catalogRetrying={catalogRetrying} onRetryCatalog={() => void refreshCatalog()} sampleMode={sampleMode} onAdd={addToCart}/> : <main className="page-shell co-page"><h1 className="page-title">We can’t find that honey.</h1><a className="text-link" href="#/shop">Return to the collection ↗</a></main>)}

      {route === 'cart' && <CartPage {...basketProps} />}

      {route === 'auth' && (
        <AuthPage
          mode={authMode}
          onModeChange={setAuthMode}
          loading={customerSessionLoading}
          customer={customerSession}
          email={authEmail}
          onEmailChange={setAuthEmail}
          error={authError}
          onError={setAuthError}
          fieldErrors={authFieldErrors}
          onFieldErrorsChange={setAuthFieldErrors}
          submitting={authSubmitting}
          googleClientId={googleClientId}
          onGoogleCredential={submitGoogleCredential}
          onSubmit={submitCustomerAuth}
          onSignOut={signOutCustomer}
          validateField={validateCustomerAuthField}
          normalizePhone={normalizeIndianPhone}
          isCheckoutFlow={isCheckoutAuth}
          checkoutBlocked={purchaseBlocked}
          basket={{
            itemCount,
            subtotal,
            items: lines.slice(0, 3).map((line) => ({
              key: line.key,
              name: line.product.name,
              label: line.variant.label,
              thumbUrl: productImage(line.product.id, line.variant.id, 120)?.toURL(),
              icon: line.product.icon,
            })),
          }}
          formatCurrency={currency}
        />
      )}

      {route === 'reset-password' && (
        <main className="page-shell auth-page auth-state-page">
          <section className="auth-signed-in-card">
            <a className="back-link" href="#/auth"><span className="material-icons" aria-hidden="true">arrow_back</span>Back to sign in</a>
            <p className="eyebrow">CUSTOMER ACCOUNT</p>
            <h1 className="page-title">Choose a new <em>password.</em></h1>
            {resetSuccess ? (
              <div className="auth-card">
                <p className="page-intro">Your password has been updated and previous sessions have been signed out.</p>
                <a className="button auth-gold-button auth-submit-button" href="#/auth">Sign in with your new password <span className="material-icons" aria-hidden="true">arrow_forward</span></a>
              </div>
            ) : (
              <div className="auth-card">
                <form className="auth-form" noValidate onSubmit={(event) => void submitPasswordReset(event)}>
                  <div className="auth-field">
                    <label htmlFor="reset-password">New password</label>
                    <span className="auth-password-control">
                      <input
                        id="reset-password"
                        type={resetVisible ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Min. 8 characters"
                        value={resetPassword}
                        onChange={(event) => setResetPassword(event.target.value)}
                        required
                        minLength={8}
                        maxLength={200}
                      />
                      <button className="auth-password-toggle" type="button" aria-label={resetVisible ? 'Hide password' : 'Show password'} aria-pressed={resetVisible} onClick={() => setResetVisible((visible) => !visible)}><span className="material-icons" aria-hidden="true">{resetVisible ? 'visibility_off' : 'visibility'}</span></button>
                    </span>
                    <div className="auth-password-checklist" role="group" aria-label="Password requirements">
                      {([
                        [resetPassword.length >= 8, '8+ characters'],
                        [/[A-Za-z]/.test(resetPassword), 'One letter'],
                        [/[0-9]/.test(resetPassword), 'One number'],
                      ] as [boolean, string][]).map(([met, label]) => <span key={label} className={met ? 'met' : ''}><span className="material-icons" aria-hidden="true">{met ? 'check_circle' : 'radio_button_unchecked'}</span>{label}</span>)}
                    </div>
                  </div>
                  <div className="auth-field">
                    <label htmlFor="reset-confirm-password">Confirm new password</label>
                    <input
                      id="reset-confirm-password"
                      type={resetVisible ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Enter your password again"
                      value={resetConfirmPassword}
                      onChange={(event) => setResetConfirmPassword(event.target.value)}
                      required
                      minLength={8}
                      maxLength={200}
                    />
                  </div>
                  {resetError && <p className="auth-alert" role="alert">{resetError}</p>}
                  <button className="button auth-gold-button auth-submit-button" type="submit" disabled={resetSubmitting}>
                    {resetSubmitting ? 'Updating password…' : 'Reset password'} <span className="material-icons" aria-hidden="true">arrow_forward</span>
                  </button>
                </form>
              </div>
            )}
          </section>
        </main>
      )}

      {route === 'checkout' && customerSessionLoading && <main className="page-shell co-page"><p className="eyebrow">CHECKING YOUR ACCOUNT</p><h1 className="page-title">One moment <em>please.</em></h1></main>}
      {route === 'checkout' && !customerSessionLoading && !customerSession && <main className="page-shell co-page"><p className="eyebrow">CUSTOMER ACCOUNT</p><h1 className="page-title">Sign in to <em>continue.</em></h1><a className="button co-gold-button" href="#/auth?next=checkout">Sign in or create an account <span className="material-icons" aria-hidden="true">arrow_forward</span></a></main>}
      {route === 'checkout' && !customerSessionLoading && customerSession && (
        <CheckoutPage
          apiBaseUrl={apiBaseUrl}
          customer={customerSession}
          lines={lines.map((line) => ({
            key: line.key,
            productId: line.product.id,
            variantId: line.variant.id,
            apiVariantId: line.variant.apiVariantId,
            name: line.product.name,
            packLabel: line.variant.label,
            quantity: line.quantity,
            unitPrice: line.variant.price,
            stock: line.variant.stock,
            thumbUrl: productImage(line.product.id, line.variant.id, 150)?.toURL(),
            icon: line.product.icon,
          }))}
          subtotal={subtotal}
          formatCurrency={currency}
          placingOrder={placingOrder}
          attemptResetKey={checkoutAttemptReset}
          error={checkoutError}
          errorCode={checkoutErrorCode}
          onClearError={() => {
            setCheckoutError('');
            setCheckoutErrorCode('');
          }}
          onRefreshCatalog={refreshCatalog}
          onSubmitOrder={submitCheckoutOrder}
          catalogUnavailable={catalogFallback}
          purchaseBlocked={purchaseBlocked}
          catalogRetrying={catalogRetrying}
          sampleMode={sampleMode}
          hasPendingVerification={Boolean(pendingRazorpayVerification)}
          onRetryVerification={retryPendingRazorpayVerification}
        />
      )}

      {route.startsWith('order/') && (
        <OrderConfirmationPage
          key={route.slice('order/'.length)}
          apiBaseUrl={apiBaseUrl}
          token={route.slice('order/'.length)}
          initialOrder={orderPreview?.trackingToken === route.slice('order/'.length) ? orderPreview : null}
          formatCurrency={currency}
        />
      )}

      {route === 'account' && (
        <AccountPage
          key={customerSession?.id ?? 'guest'}
          customer={customerSession}
          loading={customerSessionLoading}
          apiBaseUrl={apiBaseUrl}
          itemCount={itemCount}
          onSignOut={signOutCustomer}
          onCustomerChange={updateAccount}
        />
      )}
      {['privacy-policy', 'terms', 'refund-policy'].includes(route) && <PolicyPage route={route} />}
      {route === 'contact' && <ContactPage apiBaseUrl={apiBaseUrl} customer={customerSession} />}

      {route === 'track' && <OrderTrackingPage />}

      {!isKnownRoute && (
        <main className="page-shell co-page not-found-page">
          <p className="eyebrow">PAGE NOT FOUND</p>
          <h1 className="page-title">We couldn’t find <em>that page.</em></h1>
          <p className="page-intro">The link may be outdated or mistyped. Return home or explore our four honey selections.</p>
          <div className="not-found-actions">
            <a className="button co-gold-button" href="#top">Back to home <span className="material-icons" aria-hidden="true">arrow_forward</span></a>
            <a className="account-secondary-link" href="#/shop"><span className="material-icons" aria-hidden="true">storefront</span>Shop all honey</a>
          </div>
        </main>
      )}

      <SiteFooter
        onBrowse={(category = '') =>
          setShopOptions((current) => ({
            ...defaultShopOptions,
            category,
            selected: current.selected,
          }))
        }
      />
      {route !== 'auth' && route !== 'reset-password' && route !== 'checkout' && <CursorFollowingBee />}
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

function ProductCard({ product, onAdd, purchaseBlocked = false }: {
  product: Product;
  onAdd: (variant: Variant) => void;
  purchaseBlocked?: boolean;
}) {
  const visibleVariants = product.variants;
  const pickDefaultVariantId = (variants: Variant[]) =>
    variants.find((variant) => variant.stock > 0)?.id ?? variants[0].id;

  const [variantId, setVariantId] = useState(() => pickDefaultVariantId(visibleVariants));

  useEffect(() => {
    if (!visibleVariants.some((variant) => variant.id === variantId)) {
      setVariantId(pickDefaultVariantId(visibleVariants));
    }
  }, [visibleVariants, variantId]);

  const selected = visibleVariants.find((variant) => variant.id === variantId) ?? visibleVariants[0];
  const available = visibleVariants.some((variant) => variant.stock > 0);
  return <article className="product-card"><a href={`#/product/${product.id}?pack=${encodeURIComponent(selected.id)}`} className="product-art-link" aria-label={`View ${product.name}`}><span className="product-badge">{product.badge}</span><ProductVisual product={product} packSize={selected.id}/></a><div className="product-meta"><div><h3><a href={`#/product/${product.id}?pack=${encodeURIComponent(selected.id)}`}>{product.name}</a></h3>{product.story?.trim() && <p>{product.story}</p>}</div><strong>{currency(selected.price)}</strong></div><label className="variant-label">Pack size<select aria-label={`${product.name} pack size`} value={selected.id} onChange={(event) => setVariantId(event.target.value)}>{visibleVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.label}{variant.stock <= 0 ? ' · Out of stock' : ''}</option>)}</select></label><button className="add-button" onClick={() => onAdd(selected)} disabled={purchaseBlocked || selected.stock <= 0}>{selected.stock > 0 ? 'Quick add' : 'Out of stock'} <span className="material-icons" aria-hidden="true">{selected.stock > 0 && !purchaseBlocked ? 'add' : 'remove'}</span></button>{purchaseBlocked ? <p className="catalog-blocked-note">Paused while live catalog is unavailable.</p> : !available && <span className="availability-note">Currently unavailable</span>}</article>;
}

function ProductDetail({
  product,
  products,
  cart,
  onAdd,
  openBasket,
  preview,
  catalogUnavailable,
  purchaseBlocked,
  catalogRetrying,
  onRetryCatalog,
  sampleMode,
}: {
  product: Product;
  products: Product[];
  cart: Record<string, number>;
  onAdd: (product: Product, variant: Variant, quantity?: number) => void;
  openBasket: () => void;
  preview: boolean;
  catalogUnavailable: boolean;
  purchaseBlocked: boolean;
  catalogRetrying: boolean;
  onRetryCatalog: () => void;
  sampleMode: boolean;
}) {
  const readPack = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('pack');
  const [variantId, setVariantId] = useState(readPack);
  const [requested, setRequested] = useState(1);
  const zoom = useRef<HTMLDialogElement>(null);
  const [failedPhoto, setFailedPhoto] = useState(false);
  useEffect(() => {
    function syncPack() {
      setVariantId(readPack());
      setRequested(1);
      setFailedPhoto(false);
      zoom.current?.close();
    }
    window.addEventListener('hashchange', syncPack);
    return () => window.removeEventListener('hashchange', syncPack);
  }, []);
  const selected =
    product.variants.find((v) => v.id === variantId) ??
    product.variants.find((v) => v.stock > 0) ??
    product.variants[0];
  const inBasket = cart[cartKey(product.id, selected.id)] ?? 0;
  const remaining = Math.max(0, Math.min(25, selected.stock) - inBasket);
  const quantity = Math.min(requested, remaining);
  const savings = selected.mrp - selected.price;
  const photo = productImage(product.id, selected.id, 1000);
  const related = products.filter((p) => p.id !== product.id);
  function choosePack(variant: Variant) {
    if (variant.id === selected.id) return;
    setVariantId(variant.id);
    setFailedPhoto(false);
    setRequested(1);
    window.history.replaceState(
      window.history.state,
      '',
      `#/product/${product.id}?pack=${encodeURIComponent(variant.id)}`,
    );
  }

  return (
    <main className="page-shell co-page pd-page">
      <div className="co-topbar">
        <a className="co-back-link" href="#/shop">
          <span className="material-icons" aria-hidden="true">
            arrow_back
          </span>
          Back to shop
        </a>
      </div>
      {catalogUnavailable && (
        <CatalogNotice
          retrying={catalogRetrying}
          onRetry={onRetryCatalog}
          sampleMode={sampleMode}
        />
      )}
      <section className="pd-layout" aria-labelledby="pd-name">
        <div className="pd-gallery">
          {photo && !failedPhoto ? (
            <button
              className="pd-photo"
              aria-label={`Enlarge ${product.name} ${selected.label} photo`}
              onClick={() => zoom.current?.showModal()}
            >
              <img
                key={selected.id}
                src={photo.toURL()}
                alt={`${product.name}, ${selected.label}`}
                onError={() => setFailedPhoto(true)}
              />
              <span className="material-icons" aria-hidden="true">
                zoom_in
              </span>
            </button>
          ) : (
            <ProductVisual product={product} packSize={selected.id} size="large" />
          )}
          <dialog
            className="jar-zoom"
            aria-label={`${product.name} enlarged photo`}
            ref={zoom}
            onClick={(e) => {
              if (e.target === e.currentTarget) e.currentTarget.close();
            }}
          >
            <button aria-label="Close photo" onClick={() => zoom.current?.close()}>
              ×
            </button>
            <img
              src={productImage(product.id, selected.id, 1600)?.toURL()}
              alt={`${product.name}, ${selected.label}`}
            />
          </dialog>
        </div>
        <div className="co-card pd-buy">
          <p className="co-eyebrow">MADURAI · TAMIL NADU</p>
          <h1 className="co-title" id="pd-name">
            {product.name.endsWith(' Honey') ? (
              <>
                {product.name.slice(0, -6)} <em>Honey</em>
              </>
            ) : (
              product.name
            )}
          </h1>
          {product.subtitle?.trim() && <p className="pd-subtitle">{product.subtitle}</p>}
          <div className="pd-price" aria-live="polite">
            <strong>{currency(selected.price)}</strong>
            {savings > 0 && (
              <>
                <del>{currency(selected.mrp)}</del>
                <span>Save {currency(savings)}</span>
              </>
            )}
            <small>Inclusive of all taxes</small>
          </div>
          <fieldset className="pd-packs">
            <legend>Choose a pack</legend>
            <div>
              {product.variants.map((v) => (
                <label key={v.id}>
                  <input
                    type="radio"
                    name="pack"
                    checked={selected.id === v.id}
                    onChange={() => choosePack(v)}
                  />
                  <strong>{v.label}</strong>
                  <span>{v.stock > 0 ? currency(v.price) : 'Sold out'}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {catalogUnavailable && (
            <CatalogNotice
              variant="compact"
              retrying={catalogRetrying}
              onRetry={onRetryCatalog}
              sampleMode={sampleMode}
            />
          )}
          <div className="pd-quantity">
            <div>
              <strong>Quantity</strong>
              <p role="status" className={remaining ? '' : 'pd-unavailable'}>
                {!selected.stock
                  ? 'Out of stock'
                  : !remaining
                    ? 'Basket limit reached'
                    : inBasket
                      ? `${inBasket} in basket · ${remaining} more available`
                      : `${selected.stock} in stock`}
              </p>
            </div>
            <div className="basket-counter" role="group" aria-label="Quantity">
              <button
                aria-label="Decrease quantity"
                disabled={quantity <= 1}
                onClick={() => setRequested(quantity - 1)}
              >
                −
              </button>
              <span>{quantity}</span>
              <button
                aria-label="Increase quantity"
                disabled={purchaseBlocked || quantity >= remaining}
                onClick={() => setRequested(quantity + 1)}
              >
                +
              </button>
            </div>
          </div>
          {purchaseBlocked ? (
            <>
              <button className="button co-gold-button co-submit-btn" disabled>
                <span className="material-icons" aria-hidden="true">
                  shopping_bag
                </span>
                Add to basket · {currency(selected.price * quantity)}
              </button>
              <p className="catalog-blocked-note" role="status">
                Adding to basket is disabled until live catalog prices and stock reconnect.
              </p>
            </>
          ) : remaining > 0 ? (
            <button
              className="button co-gold-button co-submit-btn"
              onClick={() => {
                onAdd(product, selected, quantity);
                setRequested(1);
              }}
            >
              <span className="material-icons" aria-hidden="true">
                shopping_bag
              </span>
              Add to basket · {currency(selected.price * quantity)}
            </button>
          ) : inBasket ? (
            <button className="button co-gold-button co-submit-btn" onClick={openBasket}>
              View basket
            </button>
          ) : (
            <button className="button co-gold-button co-submit-btn" disabled>
              Out of stock
            </button>
          )}
          <details className="pd-shipping">
            <summary>
              <span className="material-icons" aria-hidden="true">
                local_shipping
              </span>
              Shipping across India
            </summary>
            <p>
              We dispatch from Madurai, Tamil Nadu. Shipping charges and tracking details are
              confirmed before dispatch.
            </p>
          </details>
        </div>
      </section>
      <section className="pd-info co-card">
        <div>
          <h2>
            Honey <em>story</em>
          </h2>
          {product.story?.trim() && <p>{product.story}</p>}
          <dl>
            <div>
              <dt>Source</dt>
              <dd>Local beekeepers near Madurai</dd>
            </div>
            <div>
              <dt>Ingredients</dt>
              <dd>Honey</dd>
            </div>
            <div>
              <dt>Pack size</dt>
              <dd>{selected.label}</dd>
            </div>
          </dl>
        </div>
        <div>
          <details>
            <summary>Product details</summary>
            <p>
              For storage and usage instructions, follow the label on your {selected.label} jar.
              Packaging and batch details are not yet available.
            </p>
          </details>
          <details>
            <summary>Why can colour and flavour vary?</summary>
            <p>
              Different flowers and harvest conditions can change the colour and flavour of each
              batch.
            </p>
          </details>
          <details>
            <summary>How do I check availability?</summary>
            <p>
              {preview
                ? 'This page shows sample inventory. Actual availability may change.'
                : 'Select a pack to see current stock. Jars already in your basket count toward the limit of 25 per size.'}
            </p>
          </details>
          <details>
            <summary>Verified reviews</summary>
            <p>No verified reviews yet. Reviews are shown only for confirmed purchases.</p>
          </details>
        </div>
      </section>
      {related.length > 0 && (
        <section className="pd-related">
          <h2>
            More from <em>the hive</em>
          </h2>
          <div className="product-grid">
            {related.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                purchaseBlocked={purchaseBlocked}
                onAdd={(variant) => onAdd(item, variant)}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
