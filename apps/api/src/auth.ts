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
const scrypt = promisify(scryptCallback);
const customerCookieName = 'thebeebasket_customer';
const googleClient = new OAuth2Client();

export const authRouter = Router();
const loginSchema = z.object({
  email: z.email().trim().max(254),
  password: z.string().min(1).max(200),
});
const customerSignupSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(100).regex(/^[\p{L}\p{M}]+(?:[ '\u2019.-][\p{L}\p{M}]+)*$/u, 'Use letters, spaces, and common name punctuation only.'),
  email: z.email().trim().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(12, 'Use at least 12 characters.').max(200)
    .regex(/[A-Z]/, 'Add at least one uppercase letter.')
    .regex(/[a-z]/, 'Add at least one lowercase letter.')
    .regex(/[0-9]/, 'Add at least one number.')
    .regex(/[^A-Za-z0-9]/, 'Add at least one special character.'),
  phone: z.string().trim().max(24).refine((phone) => phone === '' || /^[6-9]\d{9}$/.test(phone), 'Enter a valid 10-digit Indian mobile number.').optional().default(''),
});
const customerLoginSchema = z.object({
  email: z.email().trim().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(200),
});

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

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
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = await scrypt(password, salt, expected.length) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function readCustomerToken(request: Request) {
  const cookie = request.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${customerCookieName}=`));
  return cookie ? decodeURIComponent(cookie.slice(customerCookieName.length + 1)) : undefined;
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
  const previous = customerFailures.get(key);
  const now = Date.now();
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
  const parsed = customerSignupSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: { code: 'INVALID_SIGNUP', message: parsed.error.issues[0]?.message ?? 'Check your sign-up details.' } });
  const { name, email, password, phone } = parsed.data;
  const prisma = getPrismaClient();
  const existingAccount = await prisma.customer.findFirst({
    where: { email, accountType: 'registered' },
    orderBy: { createdAt: 'asc' },
  });
  if (existingAccount) return response.status(409).json({ error: { code: 'ACCOUNT_EXISTS', message: 'An account already uses this email. Sign in instead.' } });

  const existingGuest = await prisma.customer.findFirst({
    where: { email, accountType: 'guest' },
    orderBy: { createdAt: 'asc' },
  });
  const now = new Date();
  const passwordHash = await hashCustomerPassword(password);
  let customer: CustomerRecord;
  try {
    const saved = existingGuest
      ? await prisma.customer.update({
          where: { id: existingGuest.id },
          data: {
            name,
            phone: phone || existingGuest.phone || '',
            accountType: 'registered',
            passwordHash,
          },
        })
      : await prisma.customer.create({
          data: {
            id: randomBytes(16).toString('hex'),
            customerKey: `email:${email}`,
            name,
            email,
            phone,
            accountType: 'registered',
            passwordHash,
            createdAt: now,
          },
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
  if (!customer?.passwordHash || !(await verifyCustomerPassword(parsed.data.password, customer.passwordHash))) {
    recordCustomerLoginFailure(request);
    return response.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
  }
  customerFailures.delete(request.ip || 'local');
  return response.json({ data: { customer: await issueCustomerSession(toCustomerRecord(customer), response) } });
});

authRouter.post('/customer/google', async (request, response) => {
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

      const matchingEmail = await transaction.customer.findFirst({
        where: { email },
        orderBy: { createdAt: 'asc' },
      });
      if (
        matchingEmail?.accountType === 'registered' &&
        matchingEmail.googleSubject &&
        matchingEmail.googleSubject !== payload.sub
      ) {
        return null;
      }
      if (matchingEmail) {
        const wasGuest = matchingEmail.accountType === 'guest';
        return transaction.customer.update({
          where: { id: matchingEmail.id },
          data: {
            ...(wasGuest ? { accountType: 'registered' as const } : {}),
            googleSubject: payload.sub,
            ...(wasGuest || !matchingEmail.name ? { name: displayName } : {}),
          },
        });
      }
      return transaction.customer.create({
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

authRouter.get('/customer/session', requireCustomer, (_request, response) => {
  response.json({ data: { customer: toCustomerView(response.locals.customer as CustomerRecord) } });
});

authRouter.post('/customer/logout', requireCustomer, async (request, response) => {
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