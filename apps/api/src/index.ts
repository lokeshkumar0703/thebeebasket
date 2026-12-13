import { config } from 'dotenv';
import cors from 'cors';
import express from 'express';
import type { Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogRouter, getInventorySummary } from './catalog.js';
import { inventoryRouter } from './inventory.js';
import { ordersRouter } from './orders.js';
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
const host = process.env.API_HOST ?? '127.0.0.1';
const port = Number(process.env.API_PORT ?? 5000);

const allowedOrigins = new Set([
  process.env.STOREFRONT_ORIGIN ?? 'http://localhost:5173',
  process.env.ADMIN_ORIGIN ?? 'http://localhost:5174',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
]);

app.use(
  cors({
    credentials: true,
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(
        new Error('Origin is not allowed by local API CORS configuration.'),
      );
    },
  }),
);
app.use(express.json());

app.get('/health', (_request, response) => {
  response.json({
    status: 'ok',
    app: 'thebeebasket-api',
    environment: process.env.NODE_ENV ?? 'development',
    database: isPostgresConnected() ? 'connected' : 'disconnected',
  });
});

app.get('/api/v1', (_request, response) => {
  response.json({
    app: 'thebeebasket-api',
    version: 1,
    dataMode: 'local-postgresql',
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
      '/api/v1/orders/guest',
      '/api/v1/orders/customer',
      'GET /api/v1/orders/customer (signed-in customer order history)',
      '/api/v1/orders/track/:token',
    ],
  });
});

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/catalog', catalogRouter);
app.use('/api/v1/inventory', inventoryRouter);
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

let server: Server | undefined;
let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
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
  server = app.listen(port, host, () => {
    console.log(`TheBeeBasket API listening at http://${host}:${port}`);
  });
}

start().catch(() => {
  console.error('TheBeeBasket API could not connect to PostgreSQL.');
  process.exitCode = 1;
});