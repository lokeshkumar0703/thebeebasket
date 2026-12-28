import { useEffect, useState, type FormEvent } from 'react';
import { normalizeIndianPhone, validateCustomerAuthField } from '../customerFields';
import type { CustomerSession } from './AccountPage';

type Props = {
  mode: 'profile' | 'password';
  customer: CustomerSession;
  apiBaseUrl: string;
  onCustomerChange: (customer: CustomerSession | null) => void;
  onBusy: (saving: boolean) => void;
};
const passwords = [
  { id: 'currentPassword', label: 'Current password', autocomplete: 'current-password' },
  { id: 'newPassword', label: 'New password', autocomplete: 'new-password' },
  { id: 'confirmPassword', label: 'Confirm new password', autocomplete: 'new-password' },
] as const;

export default function AccountSettings({
  mode,
  customer,
  apiBaseUrl,
  onCustomerChange,
  onBusy,
}: Props) {
  const profile = mode === 'profile';
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [google, setGoogle] = useState(customer.hasPassword === false);
  const [serverError, setServerError] = useState('');
  const [checking, setChecking] = useState(!profile && customer.hasPassword === undefined);
  // Login responses can omit hasPassword. The session endpoint includes it.
  useEffect(() => {
    if (!checking) return;
    const controller = new AbortController();
    async function checkSession() {
      try {
        const response = await fetch(`${apiBaseUrl}/auth/customer/session`, {
          credentials: 'include',
          signal: controller.signal,
        });
        if (!response.ok) return;
        const result = await response.json();
        if (controller.signal.aborted) return;
        const current = result.data?.customer;
        if (!current || current.id !== customer.id) {
          onCustomerChange(null);
        } else {
          setGoogle(current.hasPassword === false);
          onCustomerChange(current);
        }
      } catch {
        // If the check fails, the password endpoint also reports PASSWORD_NOT_SET.
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    }
    void checkSession();
    return () => controller.abort();
  }, [checking, apiBaseUrl, customer.id, onCustomerChange]);

  function clear(field: string) {
    setSuccess(false);
    setServerError('');
    setErrors((prev) => ({
      ...prev,
      [field]: '',
      ...(field === 'newPassword' ? { confirmPassword: '' } : {}),
    }));
  }
  function fieldProps(field: string) {
    return {
      id: 'member-' + field,
      name: field,
      'aria-invalid': Boolean(errors[field]),
      'aria-describedby': errors[field]
        ? 'member-error-' + field
        : field === 'newPassword'
          ? 'member-rules'
          : undefined,
      onChange: () => clear(field),
    };
  }
  function feedback(field: string) {
    return (
      errors[field] && (
        <small className="co-field-error" id={'member-error-' + field}>
          {errors[field]}
        </small>
      )
    );
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? '');
    const name = value('name').trim().replace(/\s+/g, ' ');
    const phone = value('phone');
    const currentPassword = value('currentPassword');
    const newPassword = value('newPassword');
    const invalid: Record<string, string> = {};
    if (profile) {
      invalid.name = validateCustomerAuthField('name', name, 'signup');
      invalid.phone = validateCustomerAuthField('phone', phone, 'signup');
    } else {
      if (!currentPassword) invalid.currentPassword = 'Enter your current password.';
      invalid.newPassword =
        validateCustomerAuthField('password', newPassword, 'signup') ||
        (currentPassword === newPassword ? 'Choose a different password.' : '');
      if (value('confirmPassword') !== newPassword)
        invalid.confirmPassword = 'The new passwords don’t match.';
    }
    setErrors(invalid);
    setServerError('');
    setSuccess(false);
    const first = Object.keys(invalid).find((key) => invalid[key]);
    if (first) {
      document.getElementById('member-' + first)?.focus();
      return;
    }
    setSaving(true);
    onBusy(true);
    try {
      const response = await fetch(
        `${apiBaseUrl}/auth/customer/${profile ? 'profile' : 'change-password'}`,
        {
          method: profile ? 'PATCH' : 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            profile
              ? { name, phone: normalizeIndianPhone(phone) }
              : { currentPassword, newPassword },
          ),
        },
      );
      const result = await response.json().catch(() => null);
      if (response.status === 401) {
        if (!profile && result?.error?.code === 'INVALID_CURRENT_PASSWORD') {
          setErrors({ currentPassword: 'Your current password is incorrect.' });
          requestAnimationFrame(() => document.getElementById('member-currentPassword')?.focus());
        } else onCustomerChange(null);
        return;
      }
      if (result?.error?.code === 'PASSWORD_NOT_SET') {
        setGoogle(true);
        return;
      }
      if (!response.ok || !(profile ? result?.data?.customer : result?.data?.changed)) {
        setServerError(result?.error?.message || 'Could not save changes. Please try again.');
        return;
      }
      if (profile) {
        onCustomerChange(result.data.customer);
        (form.elements.namedItem('name') as HTMLInputElement).value = result.data.customer.name;
        (form.elements.namedItem('phone') as HTMLInputElement).value =
          result.data.customer.phone ?? '';
      } else {
        form.reset();
        setVisible({});
      }
      setSuccess(true);
    } catch {
      setServerError('We couldn’t confirm your changes. Check your connection and try again.');
    } finally {
      setSaving(false);
      onBusy(false);
    }
  }
  return (
    <>
      <div className="co-card-head">
        <div>
          <h2>{profile ? 'Edit profile' : 'Change password'}</h2>
          {profile && <p>Update the name and mobile number used at checkout.</p>}
        </div>
      </div>
      {checking ? (
        <p role="status">Checking your sign-in method…</p>
      ) : !profile && google ? (
        <div className="member-state">
          <span className="material-icons" aria-hidden="true">
            lock_outline
          </span>
          <h3>You sign in with Google</h3>
          <p>To set up a password for this account, request a setup link from our team.</p>
          <a className="button co-gold-button" href="#/contact">
            Contact support
          </a>
        </div>
      ) : (
        <form onSubmit={submit} noValidate aria-busy={saving}>
          <fieldset className="member-fields" disabled={saving}>
            {profile ? (
              <>
                <div className="co-field">
                  <label htmlFor="member-name">Full name</label>
                  <input
                    {...fieldProps('name')}
                    autoComplete="name"
                    defaultValue={customer.name}
                    required
                    maxLength={100}
                  />
                  {feedback('name')}
                </div>
                <div className="co-field">
                  <label htmlFor="member-phone">
                    Mobile number <span>Optional</span>
                  </label>
                  <input
                    {...fieldProps('phone')}
                    type="tel"
                    autoComplete="tel"
                    defaultValue={customer.phone}
                    placeholder="+91 98765 43210"
                    maxLength={18}
                  />
                  {feedback('phone')}
                </div>
                {customer.email && (
                  <div className="co-field">
                    <label htmlFor="member-email">Email address</label>
                    <input id="member-email" type="email" readOnly value={customer.email} />
                  </div>
                )}
              </>
            ) : (
              <>
                <input type="hidden" autoComplete="username" value={customer.email ?? ''} />
                {passwords.map(({ id, label, autocomplete }) => (
                  <div className="co-field" key={id}>
                    <label htmlFor={'member-' + id}>{label}</label>
                    <div className="member-password">
                      <input
                        {...fieldProps(id)}
                        type={visible[id] ? 'text' : 'password'}
                        required
                        maxLength={200}
                        autoComplete={autocomplete}
                      />
                      <button
                        type="button"
                        aria-label={`${visible[id] ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
                        onClick={() => setVisible((prev) => ({ ...prev, [id]: !prev[id] }))}
                      >
                        <span className="material-icons" aria-hidden="true">
                          {visible[id] ? 'visibility_off' : 'visibility'}
                        </span>
                      </button>
                    </div>
                    {id === 'newPassword' && (
                      <small id="member-rules">
                        Use at least 8 characters, including a letter and a number.
                      </small>
                    )}
                    {feedback(id)}
                  </div>
                ))}
              </>
            )}
            {serverError && (
              <p className="co-error-banner" role="alert">
                {serverError}
              </p>
            )}
            {success && (
              <p role="status" className="co-info-banner">
                <span className="material-icons" aria-hidden="true">
                  check_circle
                </span>
                {profile ? 'Profile saved.' : 'Password updated.'}
              </p>
            )}
            <button type="submit" className="button co-gold-button co-submit-btn">
              {saving ? 'Saving…' : profile ? 'Save profile' : 'Update password'}
              <span className="material-icons" aria-hidden="true">
                arrow_forward
              </span>
            </button>
          </fieldset>
        </form>
      )}
    </>
  );
}
