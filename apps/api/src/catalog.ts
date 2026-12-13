import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { CatalogProduct } from '@thebeebasket/types';
import {
  catalogProductInputSchema,
  catalogProductUpdateSchema,
} from '@thebeebasket/validation';
import {
  createProduct,
  findProduct,
  getAllProducts,
  listProducts,
  updateProduct,
} from './database.js';
import { getCategories } from './catalog-data.js';
import { requireAdmin } from './auth.js';

export const catalogRouter = Router();

catalogRouter.get('/categories', (_request, response) => {
  response.json({ data: getCategories(), source: 'local-database' });
});

catalogRouter.get('/products', (request, response, next) => {
  if (request.query.includeDrafts === 'true') return requireAdmin(request, response, next);
  return next();
}, async (request, response) => {
  const includeDrafts = request.query.includeDrafts === 'true';
  response.json({
    data: await listProducts(includeDrafts),
    source: 'local-database',
  });
});

catalogRouter.get('/products/:id', async (request, response) => {
  const product = await findProduct(request.params.id);
  if (!product) {
    response.status(404).json({
      error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found.' },
    });
    return;
  }
  if (product.visibility !== 'published') {
    requireAdmin(request, response, () => response.json({ data: product, source: 'local-database' }));
    return;
  }
  response.json({ data: product, source: 'local-database' });
});

catalogRouter.put('/products/:id', requireAdmin, async (request, response) => {
  const parsed = catalogProductUpdateSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Check the product and variant fields.',
        details: parsed.error.flatten(),
      },
    });
    return;
  }

  try {
    const product = await updateProduct(request.params.id.toString(), parsed.data);
    if (!product) {
      response.status(404).json({
        error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found.' },
      });
      return;
    }
    response.json({ data: product, source: 'local-database' });
  } catch (error) {
    response.status(409).json({
      error: {
        code: 'STOCK_CONFLICT',
        message:
          error instanceof Error
            ? error.message
            : 'Stock conflicts with reserved units.',
      },
    });
  }
});

catalogRouter.post('/products', requireAdmin, async (request, response) => {
  const parsed = catalogProductInputSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Check the product fields.',
        details: parsed.error.flatten(),
      },
    });
    return;
  }
  const product: CatalogProduct = {
    id: randomUUID(),
    ...parsed.data,
    variants: [],
    updatedAt: new Date().toISOString(),
  };
  response
    .status(201)
    .json({ data: await createProduct(product), source: 'local-database' });
});

export async function getInventorySummary() {
  const inventory = (await getAllProducts()).flatMap((product) =>
    product.variants.map((variant) => ({
      ...variant,
      productId: product.id,
      productName: product.name,
    })),
  );
  return {
    variants: inventory.length,
    onHand: inventory.reduce((sum, variant) => sum + variant.stock.onHand, 0),
    reserved: inventory.reduce(
      (sum, variant) => sum + variant.stock.reserved,
      0,
    ),
    available: inventory.reduce(
      (sum, variant) => sum + variant.stock.available,
      0,
    ),
    lowStockVariants: inventory.filter(
      (variant) => variant.stock.available <= variant.stock.lowStockThreshold,
    ).length,
  };
}
