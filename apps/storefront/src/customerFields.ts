import type { AuthField } from './components/AuthPage';

export function normalizeIndianPhone(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  let digits = trimmed.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

export function validateCustomerAuthField(
  field: AuthField,
  value: string,
  mode: 'signin' | 'signup',
  form?: HTMLFormElement,
) {
  const trimmed = value.trim();
  if (field === 'name' && mode === 'signup') {
    if (trimmed.length < 2) return 'Enter your full name (at least 2 characters).';
    if (trimmed.length > 100) return 'Your name must be 100 characters or fewer.';
    if (!/^[\p{L}\p{M}]+(?:[ '\u2019.-][\p{L}\p{M}]+)*$/u.test(trimmed))
      return 'Use letters, spaces, and common name punctuation only.';
  }
  if (field === 'email') {
    if (!trimmed) return 'Enter your email address.';
    const [localPart, domain] = trimmed.split('@');
    const domainLabels = domain?.split('.') ?? [];
    if (
      trimmed.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ||
      trimmed.includes('..') ||
      (localPart?.length ?? 0) > 64 ||
      domainLabels.some((label) => !label || label.startsWith('-') || label.endsWith('-'))
    )
      return 'Enter a valid email address, such as name@example.com.';
  }
  if (field === 'phone' && mode === 'signup' && trimmed && normalizeIndianPhone(trimmed) === null)
    return 'Enter a valid Indian mobile number. You can include +91.';
  if (field === 'password') {
    if (!value) return 'Enter your password.';
    if (mode === 'signup') {
      if (value.length < 8) return 'Use at least 8 characters.';
      if (value.length > 200) return 'Use 200 characters or fewer.';
      if (!/[A-Za-z]/.test(value)) return 'Add at least one letter.';
      if (!/[0-9]/.test(value)) return 'Add at least one number.';
    }
  }
  if (field === 'confirmPassword' && mode === 'signup') {
    const password = String((form ? new FormData(form).get('password') : '') ?? '');
    if (!value) return 'Confirm your password.';
    if (value !== password) return 'Those passwords do not match.';
  }
  return '';
}
