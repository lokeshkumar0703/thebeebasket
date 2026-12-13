import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

let prisma: PrismaClient | undefined;
let connected = false;

export function getPrismaClient() {
  if (!prisma) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is required to connect to PostgreSQL.');
    }
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString }),
    });
  }
  return prisma;
}

export async function connectPostgres() {
  const client = getPrismaClient();
  await client.$connect();
  connected = true;
  return client;
}

export async function disconnectPostgres() {
  if (!prisma) return;
  await prisma.$disconnect();
  prisma = undefined;
  connected = false;
}

export function isPostgresConnected() {
  return connected;
}