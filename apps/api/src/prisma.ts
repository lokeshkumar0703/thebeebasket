import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

let prisma: PrismaClient | undefined;

export function getPrismaClient() {
  if (!prisma) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is required to connect to PostgreSQL.');
    }
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 5000 }),
    });
  }
  return prisma;
}

export async function connectPostgres() {
  const client = getPrismaClient();
  await client.$connect();
  await client.$queryRaw`SELECT 1`;
  return client;
}

export async function disconnectPostgres() {
  if (!prisma) return;
  await prisma.$disconnect();
  prisma = undefined;
}

export async function isPostgresConnected() {
  try {
    await getPrismaClient().$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}