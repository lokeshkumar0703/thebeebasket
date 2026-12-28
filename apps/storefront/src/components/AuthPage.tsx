import React, { type FormEvent, useEffect, useRef, useState } from 'react';
import './AuthPage.css';

export type AuthMode = 'signin' | 'signup';
export type AuthField = 'name' | 'email' | 'phone' | 'password' | 'confirmPassword';
export type AuthFieldErrors = Partial<Record<AuthField, string>>;

export type AuthCustomer = {
  id: string;
  name: string;
  email?: string;
  phone: string;
};

export type AuthBasketPreviewItem = {
  key: string;
  name: string;
  label: string;
  thumbUrl?: string;
  icon: string;
};

export type AuthBasketPreview = {
  itemCount: number;
  subtotal: number;
  items: AuthBasketPreviewItem[];
};

type AuthPageProps = {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  loading: boolean;
  customer: AuthCustomer | null;
  email: string;
  onEmailChange: (value: string) => void;
  error: string;
  onError: (message: string) => void;
  fieldErrors: AuthFieldErrors;
  onFieldErrorsChange: React.Dispatch<React.SetStateAction<AuthFieldErrors>>;
  submitting: boolean;
  googleClientId: string;
  onGoogleCredential: (credential: string) => Promise<void>;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onSignOut: () => void;
  validateField: (
    field: AuthField,
    value: string,
    mode: AuthMode,
    form?: HTMLFormElement,
  ) => string;
  normalizePhone: (value: string) => string | null;
  isCheckoutFlow: boolean;
  checkoutBlocked?: boolean;
  basket: AuthBasketPreview;
  formatCurrency: (amount: number) => string;
};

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
      script.onerror = () => {
        googleIdentityScript = undefined;
        reject(new Error('Google sign-in could not load. Check your connection and try again.'));
      };
      document.head.appendChild(script);
    });
  }
  return googleIdentityScript;
}

const HONEY_VARIETIES = [
  'Raw Honey',
  'Hill Honey',
  'Multi Flower Honey',
  'Kombu Honey',
];

export default function AuthPage({
  mode,
  onModeChange,
  loading,
  customer,
  email,
  onEmailChange,
  error,
  onError,
  fieldErrors,
  onFieldErrorsChange,
  submitting,
  googleClientId,
  onGoogleCredential,
  onSubmit,
  onSignOut,
  validateField,
  normalizePhone,
  isCheckoutFlow,
  checkoutBlocked = false,
  basket,
  formatCurrency,
}: AuthPageProps) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [passwordDraft, setPasswordDraft] = useState('');
  const [confirmPasswordDraft, setConfirmPasswordDraft] = useState('');
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);

  const googleButtonRef = useRef<HTMLDivElement>(null);
  const googleCardRef = useRef<HTMLDivElement>(null);
  const googleHandlerRef = useRef(onGoogleCredential);
  googleHandlerRef.current = onGoogleCredential;

  useEffect(() => {
    if (loading || customer || !googleClientId || !googleButtonRef.current) return;
    let active = true;
    let lastWidth = 0;
    let observer: ResizeObserver | undefined;

    const renderGoogleButton = () => {
      const container = googleButtonRef.current;
      const host = googleCardRef.current ?? container?.parentElement;
      if (!active || !container || !window.google) return;
      const available = Math.floor(
        (host?.getBoundingClientRect().width ?? container.getBoundingClientRect().width) || 360,
      );
      const nextWidth = Math.max(200, Math.min(400, available));
      if (Math.abs(nextWidth - lastWidth) < 4) return;
      lastWidth = nextWidth;
      container.innerHTML = '';
      window.google.accounts.id.renderButton(container, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: mode === 'signup' ? 'signup_with' : 'continue_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width: nextWidth,
      });
    };

    loadGoogleIdentityServices()
      .then(() => {
        if (!active || !googleButtonRef.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: (response) => {
            if (response.credential) void googleHandlerRef.current(response.credential);
            else onError('Google did not return a sign-in credential. Please try again.');
          },
        });
        renderGoogleButton();
        if (typeof ResizeObserver !== 'undefined') {
          const host = googleCardRef.current ?? googleButtonRef.current;
          observer = new ResizeObserver(() => renderGoogleButton());
          observer.observe(host);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          onError(reason instanceof Error ? reason.message : 'Google sign-in could not load.');
        }
      });

    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [loading, customer, googleClientId, mode, onError]);

  const switchMode = (nextMode: AuthMode) => {
    if (nextMode === mode) return;
    const params = new URLSearchParams(window.location.hash.split('?')[1]);
    params.set('mode', nextMode);
    window.history.replaceState(window.history.state, '', `#/auth?${params}`);
    onModeChange(nextMode);
    onError('');
    onFieldErrorsChange({});
    setPasswordVisible(false);
    setConfirmPasswordVisible(false);
    setPasswordDraft('');
    setConfirmPasswordDraft('');
    setCapsLockOn(false);
    setForgotPasswordOpen(false);
  };

  const passwordChecks: [boolean, string][] = [
    [passwordDraft.length >= 8, '8+ characters'],
    [/[A-Za-z]/.test(passwordDraft), 'One letter'],
    [/[0-9]/.test(passwordDraft), 'One number'],
  ];
  const passwordScore = passwordChecks.filter(([met]) => met).length;
  const passwordStrengthLabel =
    passwordScore === 0
      ? ''
      : passwordScore === 1
        ? 'Weak'
        : passwordScore === 2
          ? 'Good'
          : 'Strong';
  const passwordMatch = confirmPasswordDraft.length > 0 && confirmPasswordDraft === passwordDraft;

  const resetEmailHint = email.trim();
  const resetMailtoUrl = `mailto:hello.thebeebasket@gmail.com?subject=${encodeURIComponent(
    'Password reset request — TheBeeBasket',
  )}&body=${encodeURIComponent(
    `Hello TheBeeBasket team,\n\nPlease send a password reset link for my account${
      resetEmailHint ? ` (${resetEmailHint})` : ''
    }.\n\nThank you.`,
  )}`;
  const resetWhatsappUrl = `https://wa.me/919345689559?text=${encodeURIComponent(
    `Hello TheBeeBasket, please send a password reset link for my account${
      resetEmailHint ? ` (${resetEmailHint})` : ''
    }.`,
  )}`;

  if (loading) {
    return (
      <main className="page-shell auth-page" aria-busy="true" aria-label="Loading account sign-in">
        <div className="auth-shell auth-skeleton-shell">
          <div className="auth-visual auth-skel-visual" aria-hidden="true" />
          <div className="auth-form-col">
            <div className="auth-skel auth-skel-eyebrow" />
            <div className="auth-skel auth-skel-title" />
            <div className="auth-skel auth-skel-line" />
            <div className="auth-skel auth-skel-tabs" />
            <div className="auth-skel auth-skel-input" />
            <div className="auth-skel auth-skel-input" />
            <div className="auth-skel auth-skel-btn" />
          </div>
        </div>
      </main>
    );
  }

  if (customer) {
    const blockedCheckoutFlow = checkoutBlocked && isCheckoutFlow && basket.itemCount > 0;
    const nextHref = isCheckoutFlow && basket.itemCount > 0 ? '#/checkout' : '#/account';
    const nextLabel =
      isCheckoutFlow && basket.itemCount > 0 ? 'Continue to checkout' : 'Go to my account';
    return (
      <main className="page-shell auth-page auth-state-page">
        <section className="auth-signed-in-card" role="status">
          <span className="account-avatar auth-signed-in-avatar" aria-hidden="true">
            {customer.name.trim().charAt(0).toUpperCase()}
          </span>
          <p className="eyebrow">SIGNED IN TO THEBEEBASKET</p>
          <h1 className="page-title">
            Welcome back, <em>{customer.name.split(' ')[0]}.</em>
          </h1>
          <p className="page-intro">
            {customer.email ? `Signed in as ${customer.email}. ` : ''}
            {blockedCheckoutFlow
              ? 'Checkout is paused until the live catalog reconnects. Your basket is safely saved.'
              : isCheckoutFlow && basket.itemCount > 0
                ? `Your ${basket.itemCount} ${basket.itemCount === 1 ? 'jar' : 'jars'} (${formatCurrency(
                    basket.subtotal,
                  )}) ${basket.itemCount === 1 ? 'is' : 'are'} waiting at checkout.`
                : 'Your account and honey orders are ready whenever you are.'}
          </p>
          <div className="account-actions">
            {blockedCheckoutFlow ? (
              <>
                <button className="button auth-gold-button" type="button" disabled>
                  <span>Continue to checkout</span>
                  <span className="material-icons" aria-hidden="true">
                    arrow_forward
                  </span>
                </button>
                <a className="account-secondary-link" href="#/cart">
                  Back to basket
                </a>
              </>
            ) : (
              <a className="button auth-gold-button" href={nextHref}>
                <span>{nextLabel}</span>
                <span className="material-icons" aria-hidden="true">
                  arrow_forward
                </span>
              </a>
            )}
            <button className="button account-signout" type="button" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="page-shell co-page auth-page auth-access">
      <header className="co-header">
        <div>
          <p className="co-eyebrow">THEBEEBASKET</p>
          <h1 className="co-title">
            {mode === 'signup' ? <>Create an <em>account</em></> : <>Sign <em>in</em></>}
          </h1>
        </div>
        <a className="co-back-link" href={isCheckoutFlow ? '#/cart' : '#/account'}>
          <span className="material-icons" aria-hidden="true">arrow_back</span>
          {isCheckoutFlow ? 'Back to basket' : 'Back to account'}
        </a>
      </header>
      <section className="auth-shell auth-access-layout" aria-label="Account access">
        <div className="auth-form-col co-card">
          <div className="auth-form-inner">
            {isCheckoutFlow && basket.itemCount > 0 && (
              <div className="auth-basket-strip" aria-label="Your saved basket">
                <div className="auth-basket-thumbs" aria-hidden="true">
                  {basket.items.slice(0, 3).map((item) => (
                    <div className="auth-basket-thumb" key={item.key}>
                      {item.thumbUrl ? (
                        <img className="jar-thumb" src={item.thumbUrl} alt="" loading="lazy" />
                      ) : (
                        <span>{item.icon}</span>
                      )}
                    </div>
                  ))}
                </div>
                <div className="auth-basket-info">
                  <b>
                    {basket.itemCount} {basket.itemCount === 1 ? 'item' : 'items'} saved
                  </b>
                  <span>
                    Subtotal <strong>{formatCurrency(basket.subtotal)}</strong>
                  </span>
                </div>
                <a className="auth-basket-edit" href="#/cart">
                  View basket
                </a>
              </div>
            )}

            <div className="auth-card" ref={googleCardRef}>
              <div
                className="auth-tabs"
                role="tablist"
                aria-label="Account access"
                style={{ '--auth-tab-index': mode === 'signup' ? 1 : 0 } as React.CSSProperties}
              >
                <button
                  id="auth-tab-signin"
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  aria-controls="auth-tabpanel"
                  className={mode === 'signin' ? 'selected' : ''}
                  onClick={() => switchMode('signin')}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowRight') {
                      event.preventDefault();
                      switchMode('signup');
                      document.getElementById('auth-tab-signup')?.focus();
                    }
                  }}
                >
                  Sign In
                </button>
                <button
                  id="auth-tab-signup"
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  aria-controls="auth-tabpanel"
                  className={mode === 'signup' ? 'selected' : ''}
                  onClick={() => switchMode('signup')}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowLeft') {
                      event.preventDefault();
                      switchMode('signin');
                      document.getElementById('auth-tab-signin')?.focus();
                    }
                  }}
                >
                  Create Account
                </button>
                <span className="auth-tab-indicator" aria-hidden="true" />
              </div>

              <div
                id="auth-tabpanel"
                role="tabpanel"
                aria-labelledby={mode === 'signin' ? 'auth-tab-signin' : 'auth-tab-signup'}
              >
                {googleClientId ? (
                  <>
                    <div className="auth-google-wrap">
                      <div
                        className="auth-google-button"
                        ref={googleButtonRef}
                        aria-label={mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}
                      />
                    </div>
                    <div className="auth-divider">
                      <span>{mode === 'signup' ? 'or register with email' : 'or sign in with email'}</span>
                    </div>
                  </>
                ) : null}

                <form key={mode} className="auth-form auth-form-enter" noValidate onSubmit={onSubmit}>
                  {mode === 'signup' && (
                    <div className="auth-field-row">
                      <div className="auth-field">
                        <label htmlFor="auth-name">Full Name</label>
                        <input
                          id="auth-name"
                          name="name"
                          autoComplete="name"
                          placeholder="Ananya Krishnan"
                          required
                          minLength={2}
                          maxLength={100}
                          aria-invalid={Boolean(fieldErrors.name)}
                          aria-describedby={fieldErrors.name ? 'auth-name-error' : undefined}
                          onBlur={(event) => {
                            const input = event.currentTarget;
                            input.value = input.value.trim().replace(/\s+/g, ' ');
                            const value = input.value;
                            onFieldErrorsChange((current) => ({
                              ...current,
                              name: validateField('name', value, 'signup') || undefined,
                            }));
                          }}
                          onChange={(event) => {
                            const value = event.currentTarget.value;
                            if (fieldErrors.name) {
                              onFieldErrorsChange((current) => ({
                                ...current,
                                name: validateField('name', value, 'signup') || undefined,
                              }));
                            }
                          }}
                        />
                        {fieldErrors.name && (
                          <small id="auth-name-error" className="auth-field-error" aria-live="polite">
                            {fieldErrors.name}
                          </small>
                        )}
                      </div>

                      <div className="auth-field">
                        <label htmlFor="auth-phone">
                          <span>Mobile Number</span>
                          <small className="auth-label-optional">Optional</small>
                        </label>
                        <input
                          id="auth-phone"
                          name="phone"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          placeholder="+91 98765 43210"
                          maxLength={24}
                          aria-invalid={Boolean(fieldErrors.phone)}
                          aria-describedby={fieldErrors.phone ? 'auth-phone-error' : 'auth-phone-hint'}
                          onBlur={(event) => {
                            const input = event.currentTarget;
                            const value = input.value.trim();
                            const normalized = normalizePhone(value);
                            if (normalized) input.value = normalized;
                            onFieldErrorsChange((current) => ({
                              ...current,
                              phone: validateField('phone', value, 'signup') || undefined,
                            }));
                          }}
                          onChange={(event) => {
                            const value = event.currentTarget.value;
                            if (fieldErrors.phone) {
                              onFieldErrorsChange((current) => ({
                                ...current,
                                phone: validateField('phone', value, 'signup') || undefined,
                              }));
                            }
                          }}
                        />
                        {fieldErrors.phone ? (
                          <small id="auth-phone-error" className="auth-field-error" aria-live="polite">
                            {fieldErrors.phone}
                          </small>
                        ) : (
                          <small id="auth-phone-hint" className="auth-field-hint">
                            For delivery updates only.
                          </small>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="auth-field">
                    <label htmlFor="auth-email">Email Address</label>
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      required
                      maxLength={254}
                      value={email}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                      onBlur={(event) => {
                        const value = event.currentTarget.value.trim().toLowerCase();
                        onEmailChange(value);
                        onFieldErrorsChange((current) => ({
                          ...current,
                          email: validateField('email', value, mode) || undefined,
                        }));
                      }}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        onEmailChange(value);
                        if (fieldErrors.email) {
                          onFieldErrorsChange((current) => ({
                            ...current,
                            email: validateField('email', value, mode) || undefined,
                          }));
                        }
                      }}
                    />
                    {fieldErrors.email && (
                      <small id="auth-email-error" className="auth-field-error" aria-live="polite">
                        {fieldErrors.email}
                      </small>
                    )}
                  </div>

                  <div className="auth-field">
                    <div className="auth-label-row">
                      <label htmlFor="auth-password">Password</label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          className="auth-forgot-link"
                          aria-expanded={forgotPasswordOpen}
                          aria-controls="auth-forgot-panel"
                          onClick={() => setForgotPasswordOpen((open) => !open)}
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <span className="auth-password-control">
                      <input
                        id="auth-password"
                        name="password"
                        type={passwordVisible ? 'text' : 'password'}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        placeholder={
                          mode === 'signup' ? 'Min. 8 characters (letter + number)' : 'Enter your password'
                        }
                        required
                        minLength={mode === 'signup' ? 8 : 1}
                        maxLength={200}
                        aria-invalid={Boolean(fieldErrors.password)}
                        aria-describedby={
                          fieldErrors.password
                            ? mode === 'signup'
                              ? 'auth-password-error auth-password-hint'
                              : 'auth-password-error'
                            : mode === 'signup'
                              ? 'auth-password-hint'
                              : undefined
                        }
                        onKeyUp={(event) => setCapsLockOn(event.getModifierState('CapsLock'))}
                        onKeyDown={(event) => setCapsLockOn(event.getModifierState('CapsLock'))}
                        onBlur={(event) => {
                          setCapsLockOn(false);
                          const value = event.currentTarget.value;
                          onFieldErrorsChange((current) => ({
                            ...current,
                            password: validateField('password', value, mode) || undefined,
                          }));
                        }}
                        onChange={(event) => {
                          const input = event.currentTarget;
                          const value = input.value;
                          const form = input.form;
                          setPasswordDraft(value);
                          if (fieldErrors.password) {
                            onFieldErrorsChange((current) => ({
                              ...current,
                              password: validateField('password', value, mode) || undefined,
                            }));
                          }
                          if (fieldErrors.confirmPassword && form) {
                            const confirmation = String(
                              new FormData(form).get('confirmPassword') ?? '',
                            );
                            onFieldErrorsChange((current) => ({
                              ...current,
                              confirmPassword:
                                validateField('confirmPassword', confirmation, 'signup', form) ||
                                undefined,
                            }));
                          }
                        }}
                      />
                      <button
                        className="auth-password-toggle"
                        type="button"
                        aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                        aria-pressed={passwordVisible}
                        onClick={() => setPasswordVisible((visible) => !visible)}
                      >
                        <span className="material-icons" aria-hidden="true">
                          {passwordVisible ? 'visibility_off' : 'visibility'}
                        </span>
                      </button>
                    </span>

                    {capsLockOn && (
                      <small className="auth-caps-warning" role="status">
                        <span className="material-icons" aria-hidden="true">
                          keyboard_capslock
                        </span>
                        Caps Lock is on
                      </small>
                    )}

                    {fieldErrors.password && (
                      <small id="auth-password-error" className="auth-field-error" aria-live="polite">
                        {fieldErrors.password}
                      </small>
                    )}

                    {mode === 'signin' && forgotPasswordOpen && (
                      <div
                        id="auth-forgot-panel"
                        className="auth-forgot-panel"
                        role="region"
                        aria-label="Password reset help"
                      >
                        <p>
                          Reset links are issued by our Madurai support team for your security.
                          Message us and we will send one right away.
                        </p>
                        <div className="auth-forgot-actions">
                          <a href={resetWhatsappUrl} target="_blank" rel="noreferrer">
                            <span className="material-icons" aria-hidden="true">
                              chat
                            </span>
                            WhatsApp
                          </a>
                          <a href={resetMailtoUrl}>
                            <span className="material-icons" aria-hidden="true">
                              mail_outline
                            </span>
                            Email us
                          </a>
                          <a href="#/contact">Contact page</a>
                        </div>
                      </div>
                    )}

                    {mode === 'signup' && (
                      <div
                        id="auth-password-hint"
                        className="auth-password-meter-wrap"
                        role="group"
                        aria-label="Password requirements"
                      >
                        <div className="auth-strength-header">
                          <div className="auth-strength-bars" aria-hidden="true">
                            {[1, 2, 3].map((level) => (
                              <span
                                key={level}
                                className={passwordScore >= level ? `active level-${passwordScore}` : ''}
                              />
                            ))}
                          </div>
                          {passwordStrengthLabel && (
                            <span className={`auth-strength-label level-${passwordScore}`}>
                              {passwordStrengthLabel}
                            </span>
                          )}
                        </div>
                        <div className="auth-password-checklist">
                          {passwordChecks.map(([met, label]) => (
                            <span key={label} className={met ? 'met' : ''}>
                              <span className="material-icons" aria-hidden="true">
                                {met ? 'check_circle' : 'radio_button_unchecked'}
                              </span>
                              {label}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {mode === 'signup' && (
                    <div className="auth-field">
                      <label htmlFor="auth-confirm-password">Confirm Password</label>
                      <span className="auth-password-control">
                        <input
                          id="auth-confirm-password"
                          name="confirmPassword"
                          type={confirmPasswordVisible ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Re-enter your password"
                          required
                          minLength={8}
                          maxLength={200}
                          aria-invalid={Boolean(fieldErrors.confirmPassword)}
                          aria-describedby={
                            fieldErrors.confirmPassword
                              ? 'auth-confirm-password-error'
                              : passwordMatch
                                ? 'auth-confirm-password-match'
                                : undefined
                          }
                          onBlur={(event) => {
                            const input = event.currentTarget;
                            const value = input.value;
                            const form = input.form ?? undefined;
                            onFieldErrorsChange((current) => ({
                              ...current,
                              confirmPassword:
                                validateField('confirmPassword', value, 'signup', form) || undefined,
                            }));
                          }}
                          onChange={(event) => {
                            const input = event.currentTarget;
                            const value = input.value;
                            const form = input.form ?? undefined;
                            setConfirmPasswordDraft(value);
                            if (fieldErrors.confirmPassword) {
                              onFieldErrorsChange((current) => ({
                                ...current,
                                confirmPassword:
                                  validateField('confirmPassword', value, 'signup', form) ||
                                  undefined,
                              }));
                            }
                          }}
                        />
                        <button
                          className="auth-password-toggle"
                          type="button"
                          aria-label={
                            confirmPasswordVisible ? 'Hide confirm password' : 'Show confirm password'
                          }
                          aria-pressed={confirmPasswordVisible}
                          onClick={() => setConfirmPasswordVisible((visible) => !visible)}
                        >
                          <span className="material-icons" aria-hidden="true">
                            {confirmPasswordVisible ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </span>
                      {fieldErrors.confirmPassword && (
                        <small
                          id="auth-confirm-password-error"
                          className="auth-field-error"
                          aria-live="polite"
                        >
                          {fieldErrors.confirmPassword}
                        </small>
                      )}
                      {!fieldErrors.confirmPassword && passwordMatch && (
                        <small
                          id="auth-confirm-password-match"
                          className="auth-field-success"
                          aria-live="polite"
                        >
                          <span className="material-icons" aria-hidden="true">
                            check_circle
                          </span>
                          Passwords match
                        </small>
                      )}
                    </div>
                  )}

                  {mode === 'signin' && (
                    <p className="auth-session-note">
                      <span className="material-icons" aria-hidden="true">
                        lock
                      </span>
                      Protected session stays signed in securely for 7 days on this device.
                    </p>
                  )}

                  {error && (
                    <p className="checkout-error auth-alert" role="alert">
                      <span className="material-icons" aria-hidden="true">
                        error_outline
                      </span>
                      <span>{error}</span>
                    </p>
                  )}

                  <button
                    className="button auth-gold-button auth-submit-button"
                    type="submit"
                    disabled={submitting}
                    aria-busy={submitting}
                  >
                    <span>
                      {submitting
                        ? mode === 'signup'
                          ? 'Creating account…'
                          : 'Signing in…'
                        : isCheckoutFlow && basket.itemCount > 0
                          ? mode === 'signup' ? 'Create account and continue' : 'Sign in and continue'
                          : mode === 'signup'
                          ? 'Create Account'
                          : 'Sign In'}
                    </span>
                    <span
                      className={`material-icons${submitting ? ' auth-spin' : ' auth-arrow'}`}
                      aria-hidden="true"
                    >
                      {submitting ? 'autorenew' : 'arrow_forward'}
                    </span>
                  </button>

                  <p className="auth-note">
                    By {mode === 'signup' ? 'creating an account' : 'signing in'}, you agree to our{' '}
                    <a href="#/terms">Terms &amp; Conditions</a> and{' '}
                    <a href="#/privacy-policy">Privacy Policy</a>.
                  </p>

                  <p className="auth-mode-switch">
                    {mode === 'signup' ? 'Already have an account?' : 'New to TheBeeBasket?'}{' '}
                    <button
                      type="button"
                      onClick={() => switchMode(mode === 'signup' ? 'signin' : 'signup')}
                    >
                      {mode === 'signup' ? 'Sign In.' : 'Create an Account.'}
                    </button>
                  </p>
                </form>
              </div>
            </div>
          </div>
        </div>
        <aside className="auth-account-summary co-summary-card">
          <img src="/brand/honey-basket-hero.png" alt="" />
          <div>
            <h2>{isCheckoutFlow ? 'Continue to checkout' : 'Your honey orders'}</h2>
            <p>{isCheckoutFlow
              ? 'Access your account to continue to delivery and payment.'
              : 'Track deliveries, revisit past orders and manage your contact details.'}</p>
            <a className="co-back-link" href="#/contact">Contact support
              <span className="material-icons" aria-hidden="true">arrow_forward</span>
            </a>
          </div>
        </aside>
      </section>
    </main>
  );
}
