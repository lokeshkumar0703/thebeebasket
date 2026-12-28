import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { customerAddressInputSchema } from '@thebeebasket/validation';
import { requireCustomer } from './auth.js';
import type { CustomerRecord } from './customer-record.js';
import { getPrismaClient } from './prisma.js';

export const addressesRouter = Router();
const maxAddressesPerCustomer = 10;

function normalizeIndianPhone(value: string) {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits;
}

function mapAddress(record: {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  countryCode: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    label: record.label,
    fullName: record.fullName,
    phone: record.phone,
    line1: record.line1,
    ...(record.line2 ? { line2: record.line2 } : {}),
    ...(record.landmark ? { landmark: record.landmark } : {}),
    city: record.city,
    state: record.state,
    postalCode: record.postalCode,
    countryCode: record.countryCode.trim() as 'IN',
    isDefault: record.isDefault,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

addressesRouter.get('/', requireCustomer, async (_request, response) => {
  const customer = response.locals.customer as CustomerRecord;
  const rows = await getPrismaClient().customerAddress.findMany({
    where: { customerId: customer.id },
    orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
  });
  return response.json({ data: rows.map(mapAddress) });
});

addressesRouter.post('/', requireCustomer, async (request, response) => {
  const parsed = customerAddressInputSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'INVALID_ADDRESS',
        message: parsed.error.issues[0]?.message ?? 'Check your delivery address details.',
      },
    });
  }
  const customer = response.locals.customer as CustomerRecord;
  const data = parsed.data;
  const phone = normalizeIndianPhone(data.phone);

  const result = await getPrismaClient().$transaction(async (transaction) => {
    const existingCount = await transaction.customerAddress.count({
      where: { customerId: customer.id },
    });
    if (existingCount >= maxAddressesPerCustomer) {
      return {
        error: {
          status: 400,
          code: 'ADDRESS_LIMIT_REACHED',
          message: `You can save up to ${maxAddressesPerCustomer} addresses. Delete an old address before adding another.`,
        },
      } as const;
    }
    const shouldBeDefault = existingCount === 0 || Boolean(data.isDefault);
    if (shouldBeDefault) {
      await transaction.customerAddress.updateMany({
        where: { customerId: customer.id, isDefault: true },
        data: { isDefault: false },
      });
    }
    const created = await transaction.customerAddress.create({
      data: {
        id: randomUUID(),
        customerId: customer.id,
        label: data.label || 'Home',
        fullName: data.fullName,
        phone,
        line1: data.line1,
        line2: data.line2 || null,
        landmark: data.landmark || null,
        city: data.city,
        state: data.state,
        postalCode: data.postalCode,
        countryCode: data.countryCode,
        isDefault: shouldBeDefault,
        createdAt: new Date(),
      },
    });
    return { address: created } as const;
  }, { isolationLevel: 'Serializable' });

  if ('error' in result && result.error) {
    return response
      .status(result.error.status)
      .json({ error: { code: result.error.code, message: result.error.message } });
  }
  return response.status(201).json({ data: mapAddress(result.address) });
});

addressesRouter.put('/:id', requireCustomer, async (request, response) => {
  const parsed = customerAddressInputSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'INVALID_ADDRESS',
        message: parsed.error.issues[0]?.message ?? 'Check your delivery address details.',
      },
    });
  }
  const customer = response.locals.customer as CustomerRecord;
  const addressId = String(request.params.id);
  const data = parsed.data;
  const phone = normalizeIndianPhone(data.phone);

  const updated = await getPrismaClient().$transaction(async (transaction) => {
    const existing = await transaction.customerAddress.findFirst({
      where: { id: addressId, customerId: customer.id },
    });
    if (!existing) return null;

    const shouldBeDefault = existing.isDefault || Boolean(data.isDefault);
    if (shouldBeDefault && !existing.isDefault) {
      await transaction.customerAddress.updateMany({
        where: { customerId: customer.id, isDefault: true },
        data: { isDefault: false },
      });
    }
    return transaction.customerAddress.update({
      where: { id: existing.id },
      data: {
        label: data.label || existing.label,
        fullName: data.fullName,
        phone,
        line1: data.line1,
        line2: data.line2 || null,
        landmark: data.landmark || null,
        city: data.city,
        state: data.state,
        postalCode: data.postalCode,
        countryCode: data.countryCode,
        isDefault: shouldBeDefault,
      },
    });
  }, { isolationLevel: 'Serializable' });

  if (!updated) {
    return response
      .status(404)
      .json({ error: { code: 'ADDRESS_NOT_FOUND', message: 'Saved address not found.' } });
  }
  return response.json({ data: mapAddress(updated) });
});

addressesRouter.patch('/:id/default', requireCustomer, async (request, response) => {
  const customer = response.locals.customer as CustomerRecord;
  const addressId = String(request.params.id);

  const updated = await getPrismaClient().$transaction(async (transaction) => {
    const existing = await transaction.customerAddress.findFirst({
      where: { id: addressId, customerId: customer.id },
    });
    if (!existing) return null;
    await transaction.customerAddress.updateMany({
      where: { customerId: customer.id, isDefault: true },
      data: { isDefault: false },
    });
    return transaction.customerAddress.update({
      where: { id: existing.id },
      data: { isDefault: true },
    });
  }, { isolationLevel: 'Serializable' });

  if (!updated) {
    return response
      .status(404)
      .json({ error: { code: 'ADDRESS_NOT_FOUND', message: 'Saved address not found.' } });
  }
  return response.json({ data: mapAddress(updated) });
});

addressesRouter.delete('/:id', requireCustomer, async (request, response) => {
  const customer = response.locals.customer as CustomerRecord;
  const addressId = String(request.params.id);

  const deleted = await getPrismaClient().$transaction(async (transaction) => {
    const existing = await transaction.customerAddress.findFirst({
      where: { id: addressId, customerId: customer.id },
    });
    if (!existing) return false;
    await transaction.customerAddress.delete({ where: { id: existing.id } });
    if (existing.isDefault) {
      const next = await transaction.customerAddress.findFirst({
        where: { customerId: customer.id },
        orderBy: { updatedAt: 'desc' },
      });
      if (next) {
        await transaction.customerAddress.update({
          where: { id: next.id },
          data: { isDefault: true },
        });
      }
    }
    return true;
  }, { isolationLevel: 'Serializable' });

  if (!deleted) {
    return response
      .status(404)
      .json({ error: { code: 'ADDRESS_NOT_FOUND', message: 'Saved address not found.' } });
  }
  return response.status(204).end();
});
