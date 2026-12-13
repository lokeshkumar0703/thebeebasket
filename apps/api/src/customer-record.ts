import type { Customer as PrismaCustomer } from '../generated/prisma/client.js';

export interface CustomerRecord {
  id: string;
  customerKey: string;
  name: string;
  email?: string;
  phone?: string;
  accountType: 'guest' | 'registered';
  passwordHash?: string;
  googleSubject?: string;
  sessionTokenHash?: string;
  sessionExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export function toCustomerRecord(customer: PrismaCustomer): CustomerRecord {
  return {
    id: customer.id,
    customerKey: customer.customerKey,
    name: customer.name,
    email: customer.email ?? undefined,
    phone: customer.phone ?? undefined,
    accountType: customer.accountType,
    passwordHash: customer.passwordHash ?? undefined,
    googleSubject: customer.googleSubject ?? undefined,
    sessionTokenHash: customer.sessionTokenHash ?? undefined,
    sessionExpiresAt: customer.sessionExpiresAt?.toISOString(),
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
  };
}
