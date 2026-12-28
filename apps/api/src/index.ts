import { browserWriteGuard, proxyTrust } from './http-security.js';
import { PaymentError } from './payment-rules.js';
import { processPaymentWork } from './payment-lifecycle.js';
import { config } from 'dotenv';
import cors from 'cors';
import { processWelcomeEmails } from './welcome-worker.js';
import express, { type ErrorRequestHandler, type Request } from 'express';
import type { Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogRouter, getInventorySummary } from './catalog.js';
import { StockConflict } from './database.js';
import { engagementRouter } from './engagement.js';
import { inventoryRouter } from './inventory.js';
import { addressesRouter } from './addresses.js';
import { ordersRouter, releaseExpiredRazorpayOrders } from './orders.js';
import { authRouter, requireAdmin } from './auth.js';
import {
  connectPostgres,
  disconnectPostgres,
  isPostgresConnected,
} from './prisma.js';

config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env'),
});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', proxyTrust(process.env.TRUSTED_PROXY_CIDRS));
const isProduction = process.env.NODE_ENV === 'production';
const host = process.env.API_HOST?.trim() || (isProduction ? '0.0.0.0' : '127.0.0.1');
const port = Number(process.env.PORT ?? process.env.API_PORT ?? 5000);

const normalizeOrigin = (value: string | undefined) => value?.trim().replace(/\/+$/, '');
const deniedOrigin = new Error('Origin not allowed');
const allowedOrigins = new Set(
  [
    normalizeOrigin(process.env.STOREFRONT_ORIGIN ?? 'http://localhost:5173'),
    normalizeOrigin(process.env.ADMIN_ORIGIN ?? 'http://localhost:5174'),
    ...(isProduction
      ? []
      : ['http://127.0.0.1:5173', 'http://127.0.0.1:5174']),
  ].filter((origin): origin is string => Boolean(origin)),
);

app.use((_request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (process.env.NODE_ENV === 'production') response.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
});

app.use(
  ['/api'],
  (_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  },
);

app.use(
  cors({
    credentials: true,
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(deniedOrigin);
    },
  }),
);
app.use(browserWriteGuard(allowedOrigins));
app.use(
  express.json({
    limit: '100kb',
    verify: (request, _response, buffer) => {
      (request as Request & { rawBody?: Buffer }).rawBody = buffer;
    },
  }),
);

app.get('/health', async (_request, response) => {
  const connected = await isPostgresConnected();
  response.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'unavailable',
    app: 'thebeebasket-api',
    environment: process.env.NODE_ENV ?? 'development',
    database: connected ? 'connected' : 'disconnected',
  });
});

app.get('/api/v1', (_request, response) => {
  response.json({
    app: 'thebeebasket-api',
    version: 1,
    dataMode: isProduction ? 'postgresql' : 'local-postgresql',
    endpoints: [
      '/api/v1/auth/admin/login',
      '/api/v1/auth/customer/signup',
      '/api/v1/auth/customer/login',
      '/api/v1/auth/customer/google',
      '/api/v1/auth/customer/session',
      '/api/v1/auth/customer/logout',
      '/api/v1/catalog/categories',
      '/api/v1/catalog/products',
      '/api/v1/inventory/summary',
      '/api/v1/inventory/movements',
      '/api/v1/inventory/adjustments',
      '/api/v1/addresses',
      '/api/v1/orders/customer/razorpay',
      'GET /api/v1/orders/customer (signed-in customer order history)',
      '/api/v1/orders/track/:token',
    ],
  });
});

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/catalog', catalogRouter);
app.use('/api/v1', engagementRouter);
app.use('/api', engagementRouter);
app.use('/api/v1/inventory', inventoryRouter);
app.use('/api/v1/addresses', addressesRouter);
app.use('/api/v1/orders', ordersRouter);
app.get('/api/v1/inventory/summary', requireAdmin, async (_request, response) => {
  response.json({
    data: await getInventorySummary(),
    source: 'local-database',
  });
});

app.use((_request, response) => {
  response
    .status(404)
    .json({ error: { code: 'NOT_FOUND', message: 'API route not found.' } });
});

const handleError: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) return next(error);
  if (error instanceof PaymentError) return response.status(error.status).json({ error: { code: error.code, message: error.message } });
  if (error?.name === 'ZodError') return response.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Check the request details.' } });
  if (error === deniedOrigin) {
    return response.status(403).json({ error: { code: 'ORIGIN_DENIED', message: 'Origin not allowed.' } });
  }
  if (error instanceof StockConflict || error?.code === 'P2034' || error?.code === 'P2002') {
    const message = error instanceof StockConflict ? error.message : 'Data changed during this request. Refresh and retry.';
    const code = _request.path.startsWith('/api/v1/orders/') ? 'ORDER_CONFLICT' : 'DATA_CONFLICT';
    return response.status(409).json({ error: { code, message } });
  }
  if (error?.status >= 400 && error.status < 500) {
    return response.status(error.status).json({ error: { code: 'INVALID_REQUEST', message: 'Invalid request body.' } });
  }
  console.error('API request failed', error instanceof Error ? error.name : 'Unknown error');
  return response.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Could not complete this request.' } });
};
app.use(handleError);

let server: Server | undefined;
let expirySweepTimer: ReturnType<typeof setInterval> | undefined;
let welcomeTimer: ReturnType<typeof setInterval> | undefined;
let shuttingDown = false;
let paymentWorkRunning = false;

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(welcomeTimer);
  if (expirySweepTimer) {
    clearInterval(expirySweepTimer);
    expirySweepTimer = undefined;
  }
  if (!server) {
    await disconnectPostgres();
    return;
  }
  server.close(() => {
    void disconnectPostgres().catch(() => {
      process.exitCode = 1;
    });
  });
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

async function start() {
  await connectPostgres();
  if (shuttingDown) return disconnectPostgres();
  server = app.listen(port, host, (error?: Error) => {
    if (error) {
      console.error('TheBeeBasket API could not bind its listening address.');
      process.exitCode = 1;
      void disconnectPostgres();
      return;
    }
    const address = server?.address();
    const boundPort = typeof address === 'object' && address ? address.port : port;
    console.log(`TheBeeBasket API listening at http://${host}:${boundPort}`);
    expirySweepTimer = setInterval(() => {
      if (paymentWorkRunning) return;
      paymentWorkRunning = true;
      void processPaymentWork().then(() => releaseExpiredRazorpayOrders())
        .catch(() => console.error('Payment reconciliation worker failed.'))
        .finally(() => { paymentWorkRunning = false; });
    }, 60_000);
    expirySweepTimer.unref();
    welcomeTimer = setInterval(() => {
      void processWelcomeEmails().catch(() => console.error('Welcome email queue unavailable.'));
    }, 5_000);
    welcomeTimer.unref();
  });
}

start().catch(async () => {
  await disconnectPostgres().catch(() => undefined);
  console.error('TheBeeBasket API could not connect to PostgreSQL.');
  process.exitCode = 1;
});