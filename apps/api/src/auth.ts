import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { promisify } from 'node:util';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import type { CustomerRecord } from './customer-record.js';
import { toCustomerRecord } from './customer-record.js';
import { getPrismaClient } from './prisma.js';

 type AdminSession = { email: string; expiresAt: number };
const sessions = new Map<string, AdminSession>();
const failures = new Map<string, { count: number; resetAt: number }>();
const sessionLifetimeMs = 12 * 60 * 60 * 1000;
const failureWindowMs = 15 * 60 * 1000;
const maxFailedLogins = 8;
const customerSessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;
const customerFailures = new Map<string, { count: number; resetAt: number }>();
const customerActionLimits = new Map<string, { count: number; resetAt: number }>();
const maxMapEntries = 10_000;
const scrypt = promisify(scryptCallback);

function pruneMap<T extends { resetAt?: number; expiresAt?: number }>(map: Map<string, T>, now: number) {
  if (map.size < 250) return;
  for (const [key, entry] of map) {
    const expiry = entry.resetAt ?? entry.expiresAt ?? 0;
    if (expiry <= now) map.delete(key);
  }
  while (map.size >= maxMapEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

function customerActionIsLimited(bucket: string, request: Request, response: Response, maxAttempts = 12) {
  const key = `${bucket}:${request.ip || 'local'}`;
  const now = Date.now();
  pruneMap(customerActionLimits, now);
  const state = customerActionLimits.get(key);
  if (state && state.resetAt > now && state.count >= maxAttempts) {
    response.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait 15 minutes and try again.' },
    });
    return true;
  }
  customerActionLimits.set(
    key,
    state && state.resetAt > now
      ? { count: state.count + 1, resetAt: state.resetAt }
      : { count: 1, resetAt: now + failureWindowMs },
  );
  return false;
}
const customerCookieName = 'thebeebasket_customer';
const googleClient = new OAuth2Client();

export const authRouter = Router();
const loginSchema = z.object({
  email: z.string().trim().pipe(z.email().max(254)),
  password: z.string().min(1).max(200),
});
const customerSignupSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(100).regex(/^[\p{L}\p{M}]+(?:[ '\u2019.-][\p{L}\p{M}]+)*$/u, 'Use letters, spaces, and common name punctuation only.'),
  email: z.string().trim().pipe(z.email().max(254)).transform((email) => email.toLowerCase()),
  password: z.string().min(8, 'Use at least 8 characters.').max(200)
    .regex(/[A-Za-z]/, 'Add at least one letter.')
    .regex(/[0-9]/, 'Add at least one number.'),
  phone: z.string().trim().max(24).refine((phone) => phone === '' || /^[6-9]\d{9}$/.test(phone), 'Enter a valid 10-digit Indian mobile number.').optional().default(''),
});
const customerLoginSchema = z.object({
  email: z.string().trim().pipe(z.email().max(254)).transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(200),
});
const customerPasswordResetSchema = z.object({
  token: z.string().trim().min(16, 'This password reset link is invalid.').max(200),
  password: customerSignupSchema.shape.password,
});
const customerProfileUpdateSchema = z.object({
  name: customerSignupSchema.shape.name,
  phone: z
    .string()
    .trim()
    .max(24)
    .transform((value) => {
      if (!value) return '';
      const digits = value.replace(/\D/g, '');
      return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    })
    .refine((phone) => phone === '' || /^[6-9]\d{9}$/.test(phone), 'Enter a valid 10-digit Indian mobile number.')
    .optional()
    .default(''),
});
const customerChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(200),
  newPassword: customerSignupSchema.shape.password,
});
const passwordResetLifetimeMs = 60 * 60 * 1000;

function safeEqual(left: string, right: string) {
  const a = createHash('sha256').update(left).digest();
  const b = createHash('sha256').update(right).digest();
  return timingSafeEqual(a, b);
}

const dummyPasswordHash =
  '00000000000000000000000000000000:' + '0'.repeat(128);

function isUniqueConflict(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

async function hashCustomerPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

async function verifyCustomerPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash || !/^[0-9a-f]{128}$/i.test(hash)) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = await scrypt(password, salt, expected.length) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function readCustomerToken(request: Request) {
  const cookie = request.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${customerCookieName}=`));
  if (!cookie) return undefined;
  try {
    return decodeURIComponent(cookie.slice(customerCookieName.length + 1));
  } catch {
    return undefined;
  }
}

function setCustomerCookie(response: Response, token: string) {
  response.cookie(customerCookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/v1',
    maxAge: customerSessionLifetimeMs,
  });
}

function toCustomerView(customer: CustomerRecord) {
  return { id: customer.id, name: customer.name, email: customer.email, phone: customer.phone ?? '' };
}

async function issueCustomerSession(customer: CustomerRecord, response: Response) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + customerSessionLifetimeMs);
  await getPrismaClient().customer.update({
    where: { id: customer.id },
    data: { sessionTokenHash: tokenHash, sessionExpiresAt: expiresAt },
  });
  setCustomerCookie(response, token);
  return toCustomerView(customer);
}

function customerLoginIsLimited(request: Request, response: Response) {
  const key = request.ip || 'local';
  const failure = customerFailures.get(key);
  const now = Date.now();
  if (failure && failure.resetAt > now && failure.count >= maxFailedLogins) {
    response.status(429).json({ error: { code: 'LOGIN_RATE_LIMITED', message: 'Too many attempts. Wait 15 minutes and try again.' } });
    return true;
  }
  return false;
}

function recordCustomerLoginFailure(request: Request) {
  const key = request.ip || 'local';
  const now = Date.now();
  pruneMap(customerFailures, now);
  const previous = customerFailures.get(key);
  customerFailures.set(key, previous && previous.resetAt > now
    ? { count: previous.count + 1, resetAt: previous.resetAt }
    : { count: 1, resetAt: now + failureWindowMs });
}

export async function requireCustomer(request: Request, response: Response, next: NextFunction) {
  const token = readCustomerToken(request);
  if (!token) {
    return response.status(401).json({ error: { code: 'CUSTOMER_AUTH_REQUIRED', message: 'Sign in to continue.' } });
  }
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const customer = await getPrismaClient().customer.findFirst({
    where: {
      sessionTokenHash: tokenHash,
      sessionExpiresAt: { gt: new Date() },
      accountType: 'registered',
    },
  });
  if (!customer) {
    return response.status(401).json({ error: { code: 'CUSTOMER_AUTH_REQUIRED', message: 'Sign in to continue.' } });
  }
  response.locals.customer = toCustomerRecord(customer);
  return next();
}

authRouter.post('/customer/signup', async (request, response) => {
  if (customerActionIsLimited('signup', request, response, 10)) return;
  const parsed = customerSignupSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: { code: 'INVALID_SIGNUP', message: parsed.error.issues[0]?.message ?? 'Check your sign-up details.' } });
  const { name, email, password, phone } = parsed.data;
  const prisma = getPrismaClient();
  const existingAccount = await prisma.customer.findFirst({
    where: { email, accountType: 'registered' },
    orderBy: { createdAt: 'asc' },
  });
  if (existingAccount) return response.status(409).json({ error: { code: 'ACCOUNT_EXISTS', message: 'An account already uses this email. Sign in instead.' } });

  const now = new Date();
  const passwordHash = await hashCustomerPassword(password);
  let customer: CustomerRecord;
  try {
    const saved = await prisma.$transaction(async (tx) => {
      const account = await tx.customer.create({
        data: {
          id: randomBytes(16).toString('hex'),
          customerKey: `registered:${email}`,
          name,
          email,
          phone,
          accountType: 'registered',
          passwordHash,
          createdAt: now,
        },
      });
      await tx.welcomeEmail.create({ data: { id: `account/${account.id}`, kind: 'account', ownerId: account.id, email, name } });
      return account;
    });
    customer = toCustomerRecord(saved);
  } catch (error) {
    if (isUniqueConflict(error)) {
      return response.status(409).json({ error: { code: 'ACCOUNT_EXISTS', message: 'An account already uses this email. Sign in instead.' } });
    }
    throw error;
  }
  customerFailures.delete(request.ip || 'local');
  return response.status(201).json({ data: { customer: await issueCustomerSession(customer, response) } });
});

authRouter.post('/customer/login', async (request, response) => {
  const parsed = customerLoginSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: { code: 'INVALID_LOGIN', message: 'Enter a valid email and password.' } });
  if (customerLoginIsLimited(request, response)) return;
  const customer = await getPrismaClient().customer.findFirst({
    where: { email: parsed.data.email, accountType: 'registered' },
    orderBy: { createdAt: 'asc' },
  });
  const passwordValid = customer?.passwordHash
    ? await verifyCustomerPassword(parsed.data.password, customer.passwordHash)
    : (await verifyCustomerPassword(parsed.data.password, dummyPasswordHash), false);
  if (!customer?.passwordHash || !passwordValid) {
    recordCustomerLoginFailure(request);
    return response.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
  }
  customerFailures.delete(request.ip || 'local');
  return response.json({ data: { customer: await issueCustomerSession(toCustomerRecord(customer), response) } });
});

authRouter.post('/customer/google', async (request, response) => {
  if (customerActionIsLimited('google', request, response, 15)) return;
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const credential = z.string().min(1).max(10_000).safeParse(request.body?.credential);
  if (!clientId) return response.status(503).json({ error: { code: 'GOOGLE_AUTH_NOT_CONFIGURED', message: 'Google sign-in is not configured. Add the Google OAuth client ID to the local .env file and restart the API.' } });
  if (!credential.success) return response.status(400).json({ error: { code: 'INVALID_GOOGLE_CREDENTIAL', message: 'Google could not verify this sign-in. Please try again.' } });

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential.data, audience: clientId });
    payload = ticket.getPayload();
  } catch {
    return response.status(401).json({ error: { code: 'INVALID_GOOGLE_CREDENTIAL', message: 'Google could not verify this sign-in. Please try again.' } });
  }
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    return response.status(401).json({ error: { code: 'UNVERIFIED_GOOGLE_ACCOUNT', message: 'Use a Google account with a verified email address.' } });
  }

  const email = payload.email.trim().toLowerCase();
  const displayName = payload.name?.trim() || email.split('@')[0] || 'Honey customer';
  const prisma = getPrismaClient();
  let customer;
  try {
    customer = await prisma.$transaction(async (transaction) => {
      const linked = await transaction.customer.findUnique({
        where: { googleSubject: payload.sub },
      });
      if (linked) return linked;

      const matchingRegistered = await transaction.customer.findFirst({
        where: { email, accountType: 'registered' },
        orderBy: { createdAt: 'asc' },
      });
      if (
        matchingRegistered?.googleSubject &&
        matchingRegistered.googleSubject !== payload.sub
      ) {
        return null;
      }
      if (matchingRegistered) {
        return transaction.customer.update({
          where: { id: matchingRegistered.id },
          data: {
            googleSubject: payload.sub,
            sessionTokenHash: null,
            sessionExpiresAt: null,
            ...(!matchingRegistered.name ? { name: displayName } : {}),
          },
        });
      }
      const account = await transaction.customer.create({
        data: {
          id: randomBytes(16).toString('hex'),
          customerKey: `google:${payload.sub}`,
          googleSubject: payload.sub,
          name: displayName,
          email,
          phone: '',
          accountType: 'registered',
          createdAt: new Date(),
        },
      });
      await transaction.welcomeEmail.create({ data: { id: `account/${account.id}`, kind: 'account', ownerId: account.id, email, name: displayName } });
      return account;
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (isUniqueConflict(error)) {
      customer = await prisma.customer.findUnique({
        where: { googleSubject: payload.sub },
      });
    } else {
      throw error;
    }
  }
  if (!customer) {
    return response.status(409).json({ error: { code: 'GOOGLE_ACCOUNT_MISMATCH', message: 'This email is already linked to a different Google account.' } });
  }
  return response.json({ data: { customer: await issueCustomerSession(toCustomerRecord(customer), response) } });
});

authRouter.get('/customer/session', async (request, response) => {
  const token = readCustomerToken(request);
  if (!token) {
    return response.json({ data: { customer: null } });
  }
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const customer = await getPrismaClient().customer.findFirst({
    where: {
      sessionTokenHash: tokenHash,
      sessionExpiresAt: { gt: new Date() },
      accountType: 'registered',
    },
  });
  return response.json({
    data: {
      customer: customer
        ? { ...toCustomerView(toCustomerRecord(customer)), hasPassword: Boolean(customer.passwordHash) }
        : null,
    },
  });
});

authRouter.patch('/customer/profile', requireCustomer, async (request, response) => {
  const parsed = customerProfileUpdateSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'INVALID_PROFILE',
        message: parsed.error.issues[0]?.message ?? 'Check your profile details.',
      },
    });
  }
  const customer = response.locals.customer as CustomerRecord;
  const updated = await getPrismaClient().customer.update({
    where: { id: customer.id },
    data: {
      name: parsed.data.name,
      phone: parsed.data.phone,
    },
  });
  return response.json({
    data: {
      customer: {
        ...toCustomerView(toCustomerRecord(updated)),
        hasPassword: Boolean(updated.passwordHash),
      },
    },
  });
});

authRouter.post('/customer/change-password', requireCustomer, async (request, response) => {
  if (customerLoginIsLimited(request, response)) return;
  const parsed = customerChangePasswordSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'INVALID_PASSWORD_CHANGE',
        message: parsed.error.issues[0]?.message ?? 'Check your password details.',
      },
    });
  }
  const customer = response.locals.customer as CustomerRecord;
  const prisma = getPrismaClient();
  const record = await prisma.customer.findUnique({ where: { id: customer.id } });
  if (!record || !record.passwordHash) {
    return response.status(400).json({
      error: {
        code: 'PASSWORD_NOT_SET',
        message: 'This account signs in with Google. Contact support to request a password setup link.',
      },
    });
  }
  const matches = await verifyCustomerPassword(parsed.data.currentPassword, record.passwordHash);
  if (!matches) {
    recordCustomerLoginFailure(request);
    return response.status(401).json({
      error: {
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Your current password is incorrect.',
      },
    });
  }
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    return response.status(400).json({
      error: {
        code: 'PASSWORD_UNCHANGED',
        message: 'Choose a new password different from your current password.',
      },
    });
  }
  const passwordHash = await hashCustomerPassword(parsed.data.newPassword);
  const updated = await prisma.customer.update({
    where: { id: record.id },
    data: { passwordHash },
  });
  customerFailures.delete(request.ip || 'local');
  // Rotate the session token so any previously stolen cookie is invalidated while keeping this user signed in.
  await issueCustomerSession(toCustomerRecord(updated), response);
  return response.json({ data: { changed: true } });
});

authRouter.post('/admin/customers/:id/password-reset', requireAdmin, async (request, response) => {
  const customer = await getPrismaClient().customer.findFirst({
    where: { id: String(request.params.id), accountType: 'registered' },
  });
  if (!customer) {
    return response.status(404).json({
      error: { code: 'CUSTOMER_NOT_FOUND', message: 'Registered customer account not found.' },
    });
  }
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + passwordResetLifetimeMs);
  await getPrismaClient().customer.update({
    where: { id: customer.id },
    data: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt },
  });
  const origin = (process.env.STOREFRONT_ORIGIN ?? 'http://127.0.0.1:5173').replace(/\/+$/, '');
  return response.status(201).json({
    data: {
      resetUrl: `${origin}/#/reset-password?token=${encodeURIComponent(token)}`,
      expiresAt: expiresAt.toISOString(),
    },
  });
});

authRouter.post('/customer/reset-password', async (request, response) => {
  if (customerActionIsLimited('reset-password', request, response, 10)) return;
  const parsed = customerPasswordResetSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'INVALID_PASSWORD_RESET',
        message: parsed.error.issues[0]?.message ?? 'Check your password reset details.',
      },
    });
  }
  const tokenHash = createHash('sha256').update(parsed.data.token).digest('hex');
  const prisma = getPrismaClient();
  const customer = await prisma.customer.findFirst({
    where: {
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { gt: new Date() },
      accountType: 'registered',
    },
  });
  if (!customer) {
    return response.status(400).json({
      error: {
        code: 'INVALID_RESET_TOKEN',
        message: 'This password reset link is invalid or has expired. Contact support for a new link.',
      },
    });
  }
  const passwordHash = await hashCustomerPassword(parsed.data.password);
  const updated = await prisma.customer.updateMany({
    where: {
      id: customer.id,
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { gt: new Date() },
    },
    data: {
      passwordHash,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      sessionTokenHash: null,
      sessionExpiresAt: null,
    },
  });
  if (updated.count === 0) {
    return response.status(400).json({
      error: {
        code: 'INVALID_RESET_TOKEN',
        message: 'This password reset link has already been used or expired.',
      },
    });
  }
  customerFailures.delete(request.ip || 'local');
  return response.json({ data: { reset: true } });
});

authRouter.post('/customer/logout', async (request, response) => {
  const token = readCustomerToken(request);
  if (token) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await getPrismaClient().customer.updateMany({
      where: { sessionTokenHash: tokenHash },
      data: { sessionTokenHash: null, sessionExpiresAt: null },
    });
  }
  response.clearCookie(customerCookieName, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api/v1' });
  return response.status(204).end();
});

authRouter.post('/admin/login', (request, response) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ error: { code: 'INVALID_LOGIN', message: 'Enter a valid email and password.' } });
  }
  const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const configuredPassword = process.env.ADMIN_PASSWORD;
  if (!configuredEmail || !configuredPassword || configuredPassword.length < 12) {
    return response.status(503).json({ error: { code: 'ADMIN_NOT_CONFIGURED', message: 'Set ADMIN_EMAIL and a 12+ character ADMIN_PASSWORD in the local .env file, then restart the API.' } });
  }
  const ip = request.ip || 'local';
  const now = Date.now();
  pruneMap(failures, now);
  pruneMap(sessions, now);
  const failureState = failures.get(ip);
  if (failureState && failureState.resetAt > now && failureState.count >= maxFailedLogins) {
    return response.status(429).json({ error: { code: 'LOGIN_RATE_LIMITED', message: 'Too many attempts. Wait 15 minutes and try again.' } });
  }
  const emailMatches = safeEqual(parsed.data.email.trim().toLowerCase(), configuredEmail);
  const passwordMatches = safeEqual(parsed.data.password, configuredPassword);
  if (!emailMatches || !passwordMatches) {
    const state = failureState && failureState.resetAt > now
      ? { count: failureState.count + 1, resetAt: failureState.resetAt }
      : { count: 1, resetAt: now + failureWindowMs };
    failures.set(ip, state);
    return response.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
  }
  failures.delete(ip);
  const token = randomBytes(32).toString('base64url');
  sessions.set(token, { email: configuredEmail, expiresAt: now + sessionLifetimeMs });
  return response.json({ data: { token, email: configuredEmail, expiresAt: new Date(now + sessionLifetimeMs).toISOString() } });
});

export function requireAdmin(request: Request, response: Response, next: NextFunction) {
  const token = request.header('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  const session = token ? sessions.get(token) : undefined;
  if (!token || !session || session.expiresAt <= Date.now()) {
    if (token) sessions.delete(token);
    return response.status(401).json({ error: { code: 'ADMIN_AUTH_REQUIRED', message: 'Sign in to the local admin workspace.' } });
  }
  response.locals.adminEmail = session.email;
  return next();
}

authRouter.get('/admin/session', requireAdmin, (_request, response) => {
  response.json({ data: { email: response.locals.adminEmail } });
});

authRouter.post('/admin/logout', requireAdmin, (request, response) => {
  const token = request.header('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (token) sessions.delete(token);
  response.status(204).end();
});