import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { CustomerAddress } from '@thebeebasket/types';
import CatalogNotice from './CatalogNotice';
import './CheckoutPage.css';

export type CheckoutCustomer = {
  id: string;
  name: string;
  email?: string;
  phone: string;
};

export type CheckoutLine = {
  key: string;
  productId: string;
  variantId: string;
  apiVariantId?: string;
  name: string;
  packLabel: string;
  quantity: number;
  unitPrice: number;
  stock: number;
  thumbUrl?: string;
  icon: string;
};

export type InlineDeliveryAddress = {
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
  countryCode: 'IN';
};

export type CheckoutSubmission = {
  addressId?: string;
  recipientName: string;
  phone: string;
  shippingAddress: {
    line1: string;
    line2?: string;
    landmark?: string;
    city: string;
    state: string;
    postalCode: string;
    countryCode: 'IN';
  };
  expectedSubtotalPaise: number;
  idempotencyKey: string;
};

type AddressFormState = InlineDeliveryAddress & {
  label: string;
  isDefault: boolean;
};

type AddressErrors = Partial<Record<keyof AddressFormState, string>>;

type CheckoutPageProps = {
  apiBaseUrl: string;
  customer: CheckoutCustomer;
  lines: CheckoutLine[];
  subtotal: number;
  formatCurrency: (amount: number) => string;
  placingOrder: boolean;
  attemptResetKey: number;
  error: string;
  errorCode?: string;
  onClearError: () => void;
  onRefreshCatalog: () => Promise<void>;
  onSubmitOrder: (payload: CheckoutSubmission) => Promise<void>;
  catalogUnavailable?: boolean;
  purchaseBlocked?: boolean;
  catalogRetrying?: boolean;
  sampleMode?: boolean;
  hasPendingVerification?: boolean;
  onRetryVerification?: () => Promise<void>;
};

const INDIAN_STATES = [
  'Tamil Nadu',
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits;
}

function validateAddressForm(values: AddressFormState): AddressErrors {
  const errors: AddressErrors = {};
  if (values.recipientName.trim().length < 2) {
    errors.recipientName = 'Enter the recipient’s full name.';
  }
  const phoneDigits = normalizePhone(values.phone);
  if (!/^[6-9]\d{9}$/.test(phoneDigits)) {
    errors.phone = 'Enter a valid 10-digit Indian mobile number.';
  }
  if (values.line1.trim().length < 3) {
    errors.line1 = 'Enter your house, flat, or building address.';
  }
  if (values.city.trim().length < 2) {
    errors.city = 'Enter your city or town.';
  }
  if (values.state.trim().length < 2) {
    errors.state = 'Select your state.';
  }
  if (!/^[1-9]\d{5}$/.test(values.postalCode.trim())) {
    errors.postalCode = 'Enter a valid 6-digit Indian PIN code.';
  }
  return errors;
}

function emptyAddressForm(customer: CheckoutCustomer): AddressFormState {
  return {
    label: 'Home',
    recipientName: customer.name || '',
    phone: customer.phone || '',
    line1: '',
    line2: '',
    landmark: '',
    city: '',
    state: 'Tamil Nadu',
    postalCode: '',
    countryCode: 'IN',
    isDefault: true,
  };
}

function formatAddressLines(addr: {
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  postalCode: string;
}) {
  const lineA = [addr.line1, addr.line2].filter(Boolean).join(', ');
  const lineB = addr.landmark ? `Near ${addr.landmark}` : '';
  const lineC = `${addr.city}, ${addr.state} – ${addr.postalCode}`;
  return [lineA, lineB, lineC].filter(Boolean);
}

export default function CheckoutPage({
  apiBaseUrl,
  customer,
  lines,
  subtotal,
  formatCurrency,
  placingOrder,
  attemptResetKey,
  error,
  errorCode,
  onClearError,
  onRefreshCatalog,
  onSubmitOrder,
  catalogUnavailable = false,
  purchaseBlocked = false,
  catalogRetrying = false,
  sampleMode = false,
  hasPendingVerification = false,
  onRetryVerification,
}: CheckoutPageProps) {
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [addressesError, setAddressesError] = useState('');
  const [addressesUnavailable, setAddressesUnavailable] = useState(false);

  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressForm, setAddressForm] = useState<AddressFormState>(() =>
    (() => { const empty = emptyAddressForm(customer); try { const saved = JSON.parse(sessionStorage.getItem('beebasket-checkout-address:' + customer?.id) ?? 'null'); return saved && Object.entries(empty).every(([k, v]) => typeof saved[k] === typeof v) ? { ...empty, ...saved } : empty; } catch { return empty; } })(),
  );
  useEffect(() => { if (customer?.id) sessionStorage.setItem('beebasket-checkout-address:' + customer.id, JSON.stringify(addressForm)); }, [addressForm, customer?.id]);
  const [addressErrors, setAddressErrors] = useState<AddressErrors>({});
  const [addressActionNotice, setAddressActionNotice] = useState('');
  const [deletingAddressId, setDeletingAddressId] = useState('');

  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  const idempotencyRef = useRef<{ signature: string; key: string } | null>((() => { try { return JSON.parse(sessionStorage.getItem('beebasket-checkout-intent') ?? 'null'); } catch { return null; } })());

  useEffect(() => {
    if (attemptResetKey) { idempotencyRef.current = null; sessionStorage.removeItem('beebasket-checkout-intent'); }
  }, [attemptResetKey]);

  const itemCount = useMemo(() => lines.reduce((sum, line) => sum + line.quantity, 0), [lines]);
  const hasStockIssue = useMemo(
    () => lines.some((line) => line.stock <= 0 || line.quantity > line.stock),
    [lines],
  );

  useEffect(() => {
    const controller = new AbortController();
    setAddressesLoading(true);
    setAddressesError('');
    setAddressesUnavailable(false);

    fetch(`${apiBaseUrl}/addresses`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(
            response.status === 404 || response.status === 503
              ? 'UNAVAILABLE'
              : 'Could not load saved addresses.',
          );
        }
        const payload = (await response.json()) as { data?: CustomerAddress[] };
        const list = Array.isArray(payload.data) ? payload.data : [];
        setAddresses(list);
        if (list.length > 0) {
          const defaultAddr = list.find((item) => item.isDefault) ?? list[0];
          setSelectedAddressId(defaultAddr.id);
          setAddressFormOpen(false);
        } else {
          setAddressFormOpen(true);
        }
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        setAddressesUnavailable(true);
        setAddressFormOpen(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setAddressesLoading(false);
      });

    return () => controller.abort();
  }, [apiBaseUrl, customer.id]);

  const selectedAddress = useMemo(
    () => addresses.find((item) => item.id === selectedAddressId) ?? null,
    [addresses, selectedAddressId],
  );

  const startNewAddress = () => {
    setEditingAddressId(null);
    setAddressForm({
      ...emptyAddressForm(customer),
      isDefault: addresses.length === 0,
    });
    setAddressErrors({});
    setAddressesError('');
    setAddressFormOpen(true);
    requestAnimationFrame(() => document.getElementById('co-recipientName')?.focus());
  };

  const startEditAddress = (addr: CustomerAddress) => {
    setEditingAddressId(addr.id);
    setAddressForm({
      label: addr.label || 'Home',
      recipientName: addr.fullName,
      phone: addr.phone,
      line1: addr.line1,
      line2: addr.line2 ?? '',
      landmark: addr.landmark ?? '',
      city: addr.city,
      state: addr.state,
      postalCode: addr.postalCode,
      countryCode: 'IN',
      isDefault: addr.isDefault,
    });
    setAddressErrors({});
    setAddressesError('');
    setAddressFormOpen(true);
    requestAnimationFrame(() => document.getElementById('co-recipientName')?.focus());
  };

  const handleSaveAddress = async () => {
    const errors = validateAddressForm(addressForm);
    setAddressErrors(errors);
    if (Object.keys(errors).length > 0) {
      document.getElementById(`co-${Object.keys(errors)[0]}`)?.focus();
      return;
    }

    if (addressesUnavailable) {
      // Inline-only mode when saved address endpoint is offline; keep form open as active delivery address.
      setAddressActionNotice('Address ready for this order.');
      window.setTimeout(() => setAddressActionNotice(''), 2500);
      return;
    }

    setSavingAddress(true);
    setAddressesError('');
    const body = {
      label: addressForm.label.trim() || 'Home',
      fullName: addressForm.recipientName.trim(),
      phone: normalizePhone(addressForm.phone),
      line1: addressForm.line1.trim(),
      line2: addressForm.line2.trim(),
      landmark: addressForm.landmark.trim(),
      city: addressForm.city.trim(),
      state: addressForm.state.trim(),
      postalCode: addressForm.postalCode.trim(),
      countryCode: 'IN' as const,
      isDefault: addressForm.isDefault,
    };

    try {
      const endpoint = editingAddressId
        ? `${apiBaseUrl}/addresses/${encodeURIComponent(editingAddressId)}`
        : `${apiBaseUrl}/addresses`;
      const response = await fetch(endpoint, {
        method: editingAddressId ? 'PUT' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as {
        data?: CustomerAddress;
        error?: { message?: string };
      };
      if (!response.ok || !payload.data) {
        throw new Error(payload.error?.message ?? 'Could not save address.');
      }
      const saved = payload.data;
      setAddresses((current) => {
        const mapped = editingAddressId
          ? current.map((item) =>
              item.id === saved.id ? saved : saved.isDefault ? { ...item, isDefault: false } : item,
            )
          : [
              saved,
              ...current.map((item) => (saved.isDefault ? { ...item, isDefault: false } : item)),
            ];
        return mapped.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
      });
      setSelectedAddressId(saved.id);
      setAddressFormOpen(false);
      setEditingAddressId(null);
      setAddressActionNotice(editingAddressId ? 'Address updated.' : 'Address saved.');
      window.setTimeout(() => setAddressActionNotice(''), 2500);
    } catch (reason: unknown) {
      setAddressesError(
        reason instanceof Error ? reason.message : 'Could not save address. Please try again.',
      );
    } finally {
      setSavingAddress(false);
    }
  };

  const handleSetDefault = async (addressId: string) => {
    setAddressesError('');
    try {
      const response = await fetch(
        `${apiBaseUrl}/addresses/${encodeURIComponent(addressId)}/default`,
        {
          method: 'PATCH',
          credentials: 'include',
        },
      );
      if (!response.ok) throw new Error('Could not update default address.');
      setAddresses((current) =>
        current
          .map((item) => ({ ...item, isDefault: item.id === addressId }))
          .sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
      );
      setSelectedAddressId(addressId);
      setAddressActionNotice('Default address updated.');
      window.setTimeout(() => setAddressActionNotice(''), 2500);
    } catch (reason: unknown) {
      setAddressesError(
        reason instanceof Error ? reason.message : 'Could not update default address.',
      );
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    setDeletingAddressId(addressId);
    setAddressesError('');
    try {
      const response = await fetch(`${apiBaseUrl}/addresses/${encodeURIComponent(addressId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) throw new Error('Could not delete address.');
      const deletedWasDefault = addresses.find((item) => item.id === addressId)?.isDefault;
      let remaining = addresses.filter((item) => item.id !== addressId);
      if (deletedWasDefault && remaining.length > 0 && !remaining.some((item) => item.isDefault)) {
        remaining = remaining.map((item, idx) => (idx === 0 ? { ...item, isDefault: true } : item));
      }
      setAddresses(remaining);
      if (selectedAddressId === addressId) {
        const nextSelected = remaining.find((item) => item.isDefault) ?? remaining[0];
        setSelectedAddressId(nextSelected?.id ?? '');
        if (remaining.length === 0) setAddressFormOpen(true);
      }
    } catch (reason: unknown) {
      setAddressesError(reason instanceof Error ? reason.message : 'Could not delete address.');
    } finally {
      setDeletingAddressId('');
    }
  };

  const activeDeliverySummary = useMemo(() => {
    if (!addressFormOpen && selectedAddress) {
      return {
        name: selectedAddress.fullName,
        phone: selectedAddress.phone,
        lines: formatAddressLines(selectedAddress),
      };
    }

    return {
      name: addressForm.recipientName.trim(),
      phone: normalizePhone(addressForm.phone),
      lines: formatAddressLines(addressForm),
    };
  }, [addressFormOpen, selectedAddress, addressForm]);

  const handlePlaceOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (placingOrder || savingAddress || addressesLoading || hasPendingVerification || purchaseBlocked) return;
    onClearError();

    if (!lines.length || hasStockIssue) return;

    let payloadBase: Omit<CheckoutSubmission, 'idempotencyKey'>;
    if (!addressFormOpen && selectedAddress) {
      payloadBase = {
        addressId: selectedAddress.id,
        recipientName: selectedAddress.fullName,
        phone: selectedAddress.phone,
        shippingAddress: {
          line1: selectedAddress.line1,
          line2: selectedAddress.line2 || undefined,
          landmark: selectedAddress.landmark || undefined,
          city: selectedAddress.city,
          state: selectedAddress.state,
          postalCode: selectedAddress.postalCode,
          countryCode: 'IN',
        },
        expectedSubtotalPaise: Math.round(subtotal * 100),
      };
    } else {
      const errors = validateAddressForm(addressForm);
      setAddressErrors(errors);
      if (Object.keys(errors).length > 0) {
        const firstKey = Object.keys(errors)[0];
        document.getElementById(`co-${firstKey}`)?.focus();
        return;
      }
      payloadBase = {
        recipientName: addressForm.recipientName.trim(),
        phone: normalizePhone(addressForm.phone),
        shippingAddress: {
          line1: addressForm.line1.trim(),
          line2: addressForm.line2.trim() || undefined,
          landmark: addressForm.landmark.trim() || undefined,
          city: addressForm.city.trim(),
          state: addressForm.state.trim(),
          postalCode: addressForm.postalCode.trim(),
          countryCode: 'IN',
        },
        expectedSubtotalPaise: Math.round(subtotal * 100),
      };
    }

    if (!reviewing) {
      setReviewing(true);
      setMobileSummaryOpen(true);
      requestAnimationFrame(() => document.getElementById('co-title')?.focus());
      return;
    }

    const signature = JSON.stringify({
      customerId: customer.id,
      lines: lines.map((line) => [line.apiVariantId ?? line.variantId, line.quantity]),
      checkout: payloadBase,
    });
    if (idempotencyRef.current?.signature !== signature) {
      idempotencyRef.current = { signature, key: crypto.randomUUID() };
      sessionStorage.setItem('beebasket-checkout-intent', JSON.stringify(idempotencyRef.current));
    }

    await onSubmitOrder({
      ...payloadBase,
      idempotencyKey: idempotencyRef.current.key,
    });
  };

  if (lines.length === 0) {
    return (
      <main className="page-shell co-page">
        <section className="co-empty">
          <span className="material-icons" aria-hidden="true">
            shopping_basket
          </span>
          <p className="co-eyebrow">YOUR BASKET IS EMPTY</p>
          <h1>Add honey before checking out.</h1>
          <p>
            Explore our four honey selections from Madurai and return here when you are ready to
            order.
          </p>
          <a className="button co-gold-button" href="#/shop">
            <span>Browse honey collection</span>
            <span className="material-icons" aria-hidden="true">
              arrow_forward
            </span>
          </a>
        </section>
      </main>
    );
  }

  return (
    <main className="page-shell co-page">
      <div className="co-topbar">
        <a className="co-back-link" href="#/cart">
          <span className="material-icons" aria-hidden="true">
            arrow_back
          </span>
          Back to basket
        </a>
      </div>
      <header className="co-header">
        <h1 id="co-title" tabIndex={-1} className="co-title">
          {reviewing ? (
            <>
              Review &amp; <em>pay</em>
            </>
          ) : (
            <>
              Check<em>out</em>
            </>
          )}
        </h1>
        <ol className="co-steps" aria-label="Checkout progress">
          <li
            className={reviewing ? 'is-done' : 'is-current'}
            aria-current={!reviewing ? 'step' : undefined}
          >
            {reviewing ? (
              <span className="material-icons" aria-hidden="true">
                check
              </span>
            ) : (
              <b>1</b>
            )}{' '}
            Delivery
          </li>
          <li className="co-steps-sep" aria-hidden="true" />
          <li
            className={reviewing ? 'is-current' : ''}
            aria-current={reviewing ? 'step' : undefined}
          >
            <b>2</b> Payment
          </li>
          <li className="co-steps-sep" aria-hidden="true" />
          <li>
            <b>3</b> Confirmation
          </li>
        </ol>
      </header>

      {catalogUnavailable && (
        <CatalogNotice
          retrying={catalogRetrying}
          onRetry={() => void onRefreshCatalog()}
          sampleMode={sampleMode}
        />
      )}

      <div className="co-mobile-summary">
        <button
          type="button"
          className="co-mobile-summary-toggle"
          aria-expanded={mobileSummaryOpen}
          aria-controls="co-mobile-summary-panel"
          onClick={() => setMobileSummaryOpen((open) => !open)}
        >
          <span>
            <span className="material-icons" aria-hidden="true">
              shopping_bag
            </span>
            Order summary ({itemCount})
            <span className="material-icons" aria-hidden="true">
              {mobileSummaryOpen ? 'expand_less' : 'expand_more'}
            </span>
          </span>
          <strong>{formatCurrency(subtotal)}</strong>
        </button>
        {mobileSummaryOpen && (
          <div id="co-mobile-summary-panel" className="co-mobile-summary-body">
            <OrderSummaryContent
              lines={lines}
              subtotal={subtotal}
              formatCurrency={formatCurrency}
            />
            <a className="co-edit-cart-link" href="#/cart">
              Edit basket
            </a>
          </div>
        )}
      </div>

      <form className="co-layout" noValidate onSubmit={(event) => void handlePlaceOrder(event)}>
        <div className="co-main">
          {!reviewing ? (
            <section className="co-card" aria-labelledby="co-step-address">
              <div className="co-card-head">
                <div>
                  <h2 id="co-step-address">Delivery address</h2>
                  <p>
                    Signed in as{' '}
                    <strong>{customer.email || customer.phone || customer.name}</strong>
                  </p>
                </div>
                {!addressesUnavailable && addresses.length > 0 && !addressFormOpen && (
                  <button type="button" className="co-inline-button" onClick={startNewAddress}>
                    <span className="material-icons" aria-hidden="true">
                      add
                    </span>
                    Add new
                  </button>
                )}
              </div>

              {addressActionNotice && (
                <p className="co-info-banner" role="status">
                  <span className="material-icons" aria-hidden="true">
                    check_circle
                  </span>
                  {addressActionNotice}
                </p>
              )}

              {addressesError && (
                <p className="co-error-banner" role="alert">
                  <span className="material-icons" aria-hidden="true">
                    error_outline
                  </span>
                  <span>{addressesError}</span>
                </p>
              )}

              {addressesLoading ? (
                <div className="co-address-skel" aria-busy="true">
                  <div className="co-skel" />
                  <div className="co-skel" />
                </div>
              ) : (
                <>
                  {!addressesUnavailable && addresses.length > 0 && (
                    <div
                      className="co-address-list"
                      role="radiogroup"
                      aria-label="Saved delivery addresses"
                    >
                      {addresses.map((addr) => {
                        const active = !addressFormOpen && selectedAddressId === addr.id;
                        return (
                          <article
                            key={addr.id}
                            className={`co-address-tile${active ? ' is-selected' : ''}`}
                          >
                            <label className="co-address-select">
                              <input
                                type="radio"
                                name="selectedAddress"
                                checked={active}
                                onChange={() => {
                                  setSelectedAddressId(addr.id);
                                  setAddressFormOpen(false);
                                  setEditingAddressId(null);
                                }}
                              />
                              <div className="co-address-body">
                                <div className="co-address-meta">
                                  <strong>{addr.fullName}</strong>
                                  <span className="co-address-tag">{addr.label}</span>
                                  {addr.isDefault && (
                                    <span className="co-address-tag is-default">Default</span>
                                  )}
                                </div>
                                <p>{formatAddressLines(addr).join(' · ')}</p>
                                <small>Mobile: {addr.phone}</small>
                              </div>
                            </label>
                            <div className="co-address-actions">
                              <button type="button" onClick={() => startEditAddress(addr)}>
                                Edit
                              </button>
                              {!addr.isDefault && (
                                <button
                                  type="button"
                                  onClick={() => void handleSetDefault(addr.id)}
                                >
                                  Set default
                                </button>
                              )}
                              <button
                                type="button"
                                className="is-danger"
                                disabled={deletingAddressId === addr.id}
                                onClick={() => void handleDeleteAddress(addr.id)}
                              >
                                {deletingAddressId === addr.id ? 'Removing…' : 'Delete'}
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {addressFormOpen && (
                    <fieldset disabled={savingAddress} className="co-address-form">
                      {addresses.length > 0 && (
                        <div className="co-address-form-head">
                          <h3>{editingAddressId ? 'Edit saved address' : 'Add a new address'}</h3>
                          <button
                            type="button"
                            className="co-inline-button"
                            onClick={() => {
                              setAddressFormOpen(false);
                              setEditingAddressId(null);
                              setAddressErrors({});
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {!addressesUnavailable && (
                        <div className="co-label-chips" role="group" aria-label="Address label">
                          {['Home', 'Work', 'Other'].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              aria-pressed={addressForm.label === preset}
                              className={addressForm.label === preset ? 'is-active' : ''}
                              onClick={() => setAddressForm((curr) => ({ ...curr, label: preset }))}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="co-grid-2">
                        <div className="co-field">
                          <label htmlFor="co-recipientName">Full name</label>
                          <input
                            id="co-recipientName"
                            autoComplete="name"
                            placeholder="Recipient full name"
                            value={addressForm.recipientName}
                            aria-invalid={Boolean(addressErrors.recipientName)}
                            aria-describedby={
                              addressErrors.recipientName ? 'error-recipientName' : undefined
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              setAddressForm((curr) => ({ ...curr, recipientName: val }));
                              if (addressErrors.recipientName) {
                                setAddressErrors((prev) => ({
                                  ...prev,
                                  recipientName: undefined,
                                }));
                              }
                            }}
                          />
                          {addressErrors.recipientName && (
                            <small id="error-recipientName" className="co-field-error">
                              {addressErrors.recipientName}
                            </small>
                          )}
                        </div>

                        <div className="co-field">
                          <label htmlFor="co-phone">Mobile number</label>
                          <input
                            id="co-phone"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            placeholder="10-digit Indian mobile"
                            maxLength={18}
                            value={addressForm.phone}
                            aria-invalid={Boolean(addressErrors.phone)}
                            aria-describedby={addressErrors.phone ? 'error-phone' : undefined}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAddressForm((curr) => ({ ...curr, phone: val }));
                              if (addressErrors.phone) {
                                setAddressErrors((prev) => ({ ...prev, phone: undefined }));
                              }
                            }}
                          />
                          {addressErrors.phone && (
                            <small id="error-phone" className="co-field-error">
                              {addressErrors.phone}
                            </small>
                          )}
                        </div>
                      </div>

                      <div className="co-field">
                        <label htmlFor="co-line1">House, flat or building</label>
                        <input
                          id="co-line1"
                          autoComplete="address-line1"
                          placeholder="e.g., 14A, Lotus Residency"
                          maxLength={180}
                          value={addressForm.line1}
                          aria-invalid={Boolean(addressErrors.line1)}
                          aria-describedby={addressErrors.line1 ? 'error-line1' : undefined}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAddressForm((curr) => ({ ...curr, line1: val }));
                            if (addressErrors.line1) {
                              setAddressErrors((prev) => ({ ...prev, line1: undefined }));
                            }
                          }}
                        />
                        {addressErrors.line1 && (
                          <small id="error-line1" className="co-field-error">
                            {addressErrors.line1}
                          </small>
                        )}
                      </div>

                      <div className="co-grid-2">
                        <div className="co-field">
                          <label htmlFor="co-line2">
                            <span>Street or area</span>
                            <small className="co-optional">Optional</small>
                          </label>
                          <input
                            id="co-line2"
                            autoComplete="address-line2"
                            placeholder="Street, colony, or locality"
                            maxLength={180}
                            value={addressForm.line2}
                            onChange={(e) =>
                              setAddressForm((curr) => ({ ...curr, line2: e.target.value }))
                            }
                          />
                        </div>

                        <div className="co-field">
                          <label htmlFor="co-landmark">
                            <span>Landmark</span>
                            <small className="co-optional">Optional</small>
                          </label>
                          <input
                            id="co-landmark"
                            placeholder="e.g., Near Anna Nagar Park"
                            maxLength={180}
                            value={addressForm.landmark}
                            onChange={(e) =>
                              setAddressForm((curr) => ({ ...curr, landmark: e.target.value }))
                            }
                          />
                        </div>
                      </div>

                      <div className="co-grid-3">
                        <div className="co-field">
                          <label htmlFor="co-city">City</label>
                          <input
                            id="co-city"
                            autoComplete="address-level2"
                            placeholder="Madurai"
                            maxLength={100}
                            value={addressForm.city}
                            aria-invalid={Boolean(addressErrors.city)}
                            aria-describedby={addressErrors.city ? 'error-city' : undefined}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAddressForm((curr) => ({ ...curr, city: val }));
                              if (addressErrors.city) {
                                setAddressErrors((prev) => ({ ...prev, city: undefined }));
                              }
                            }}
                          />
                          {addressErrors.city && (
                            <small id="error-city" className="co-field-error">
                              {addressErrors.city}
                            </small>
                          )}
                        </div>

                        <div className="co-field">
                          <label htmlFor="co-state">State</label>
                          <select
                            id="co-state"
                            autoComplete="address-level1"
                            value={addressForm.state}
                            aria-invalid={Boolean(addressErrors.state)}
                            aria-describedby={addressErrors.state ? 'error-state' : undefined}
                            onChange={(e) =>
                              setAddressForm((curr) => ({ ...curr, state: e.target.value }))
                            }
                          >
                            {INDIAN_STATES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          {addressErrors.state && (
                            <small id="error-state" className="co-field-error">
                              {addressErrors.state}
                            </small>
                          )}
                        </div>

                        <div className="co-field">
                          <label htmlFor="co-postalCode">PIN code</label>
                          <input
                            id="co-postalCode"
                            inputMode="numeric"
                            autoComplete="postal-code"
                            placeholder="625014"
                            maxLength={6}
                            value={addressForm.postalCode}
                            aria-invalid={Boolean(addressErrors.postalCode)}
                            aria-describedby={
                              addressErrors.postalCode ? 'error-postalCode' : undefined
                            }
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                              setAddressForm((curr) => ({ ...curr, postalCode: digits }));
                              if (addressErrors.postalCode) {
                                setAddressErrors((prev) => ({
                                  ...prev,
                                  postalCode: undefined,
                                }));
                              }
                            }}
                          />
                          {addressErrors.postalCode && (
                            <small id="error-postalCode" className="co-field-error">
                              {addressErrors.postalCode}
                            </small>
                          )}
                        </div>
                      </div>

                      {!addressesUnavailable && (
                        <div className="co-address-form-actions">
                          <label className="co-checkbox">
                            <input
                              type="checkbox"
                              checked={addressForm.isDefault}
                              onChange={(e) =>
                                setAddressForm((curr) => ({
                                  ...curr,
                                  isDefault: e.target.checked,
                                }))
                              }
                            />
                            <span>Make default if saved</span>
                          </label>
                          <button
                            type="button"
                            className="co-secondary-button"
                            disabled={savingAddress}
                            onClick={() => void handleSaveAddress()}
                          >
                            {savingAddress
                              ? 'Saving…'
                              : editingAddressId
                                ? 'Update address'
                                : 'Save to address book'}
                          </button>
                        </div>
                      )}
                    </fieldset>
                  )}
                </>
              )}
            </section>
          ) : (
            <>
              <section className="co-card" aria-labelledby="co-step-delivery">
                <div className="co-card-head">
                  <h2 id="co-step-delivery">Deliver to</h2>
                  <button
                    type="button"
                    className="co-inline-button"
                    disabled={placingOrder || hasPendingVerification}
                    onClick={() => {
                      setReviewing(false);
                      setMobileSummaryOpen(false);
                      requestAnimationFrame(() => document.getElementById('co-title')?.focus());
                    }}
                  >
                    Change address
                  </button>
                </div>
                <div className="co-delivery-box">
                  <span className="material-icons" aria-hidden="true">
                    local_shipping
                  </span>
                  <div>
                    <strong>
                      {activeDeliverySummary.name} · {activeDeliverySummary.phone}
                    </strong>
                    <p>{activeDeliverySummary.lines.join(', ')}</p>
                    <small>Dispatched from Madurai, Tamil Nadu.</small>
                  </div>
                </div>
              </section>
              <section className="co-card" aria-labelledby="co-step-payment">
                <div className="co-card-head">
                  <h2 id="co-step-payment">Payment method</h2>
                </div>
                <div className="co-payment-card is-selected">
                  <div className="co-payment-badge" aria-hidden="true">
                    <span className="material-icons">lock</span>
                  </div>
                  <div className="co-payment-copy">
                    <strong>Pay online with Razorpay</strong>
                    <p>We’ll hold your items for 20 minutes while you pay.</p>
                    <div className="co-payment-methods-tags">
                      <span>UPI</span>
                      <span>Cards</span>
                      <span>Netbanking</span>
                    </div>
                  </div>
                  <span className="co-payment-check material-icons" aria-hidden="true">
                    check_circle
                  </span>
                </div>
              </section>
            </>
          )}

          {hasStockIssue && (
            <div className="co-error-banner" role="alert">
              <span className="material-icons" aria-hidden="true">
                inventory_2
              </span>
              <span>
                One or more items in your basket exceed current stock.{' '}
                <a href="#/cart">Review your basket</a> before paying.
              </span>
            </div>
          )}

          {(error || hasPendingVerification) && (
            <div className="co-error-banner" role="alert">
              <span className="material-icons" aria-hidden="true">
                error_outline
              </span>
              <div className="co-error-content">
                <span>{error || 'Your payment still needs confirmation. Retry verification before paying again.'}</span>
                <div className="co-error-actions">
                  {hasPendingVerification && onRetryVerification && (
                    <button
                      type="button"
                      disabled={placingOrder}
                      onClick={() => void onRetryVerification()}
                    >
                      Retry verification
                    </button>
                  )}
                  {errorCode === 'PRICE_CHANGED' && (
                    <button
                      type="button"
                      onClick={() => {
                        void onRefreshCatalog();
                        onClearError();
                      }}
                    >
                      Refresh totals
                    </button>
                  )}
                  {(errorCode === 'CUSTOMER_AUTH_REQUIRED' ||
                    error.toLowerCase().includes('sign in')) && (
                    <a href="#/auth?next=checkout">Sign in again</a>
                  )}
                </div>
              </div>
            </div>
          )}

          {purchaseBlocked && (
            <p className="catalog-blocked-note" role="alert">
              Checkout is disabled until live catalog prices and stock reconnect.
            </p>
          )}

          <button
            key={reviewing ? 'pay' : 'review'}
            className="button co-gold-button co-submit-btn"
            type="submit"
            disabled={
              purchaseBlocked ||
              placingOrder ||
              savingAddress ||
              hasStockIssue ||
              addressesLoading ||
              hasPendingVerification
            }
            aria-busy={placingOrder}
          >
            <span>
              {placingOrder
                ? 'Opening Razorpay…'
                : reviewing
                  ? `Pay ${formatCurrency(subtotal)}`
                  : 'Review order'}
            </span>
            <span className={`material-icons${placingOrder ? ' co-spin' : ''}`} aria-hidden="true">
              {placingOrder ? 'autorenew' : 'arrow_forward'}
            </span>
          </button>

          {reviewing ? (
            <p className="co-legal-note">
              By placing your order, you agree to our <a href="#/terms">Terms &amp; Conditions</a>,{' '}
              <a href="#/privacy-policy">Privacy Policy</a>, and{' '}
              <a href="#/refund-policy">Return &amp; Replacement Policy</a>.
            </p>
          ) : (
            <p className="co-legal-note">
              {addressFormOpen && !addressesUnavailable
                ? 'You can continue without saving this address. '
                : ''}
              Payment is on the next step.
            </p>
          )}
        </div>

        {/* Desktop sticky right column: Order summary */}
        <aside className="co-summary" aria-label="Order summary">
          <div className="co-summary-card">
            <div className="co-summary-head">
              <h2>Order summary</h2>
              <span>
                {itemCount} {itemCount === 1 ? 'item' : 'items'}
              </span>
            </div>
            <OrderSummaryContent
              lines={lines}
              subtotal={subtotal}
              formatCurrency={formatCurrency}
            />
            <a className="co-edit-cart-link" href="#/cart">
              Edit basket
            </a>
          </div>
        </aside>
      </form>
    </main>
  );
}

function OrderSummaryContent({
  lines,
  subtotal,
  formatCurrency,
}: {
  lines: CheckoutLine[];
  subtotal: number;
  formatCurrency: (amount: number) => string;
}) {
  return (
    <>
      <ul className="co-summary-items">
        {lines.map((line) => (
          <li key={line.key} className="co-summary-item">
            <div className="co-summary-thumb">
              {line.thumbUrl ? (
                <img src={line.thumbUrl} alt={`${line.name}, ${line.packLabel}`} loading="lazy" />
              ) : (
                <span aria-hidden="true">{line.icon}</span>
              )}
              <b className="co-summary-qty" aria-label={`Quantity ${line.quantity}`}>
                {line.quantity}
              </b>
            </div>
            <div className="co-summary-meta">
              <strong>{line.name}</strong>
              <small>
                {line.packLabel} · {formatCurrency(line.unitPrice)} each
              </small>
              {line.stock <= 0 ? (
                <span className="co-stock-warn">Out of stock</span>
              ) : line.quantity > line.stock ? (
                <span className="co-stock-warn">Only {line.stock} available</span>
              ) : null}
            </div>
            <strong className="co-summary-price">
              {formatCurrency(line.unitPrice * line.quantity)}
            </strong>
          </li>
        ))}
      </ul>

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
        <div className="co-total-final">
          <dt>Payable now</dt>
          <dd>{formatCurrency(subtotal)}</dd>
        </div>
      </dl>

      <p className="co-summary-note">We’ll confirm your total before opening Razorpay.</p>
    </>
  );
}
