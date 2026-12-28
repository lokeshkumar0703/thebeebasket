import { Router } from 'express';
import { inventoryAdjustmentInputSchema } from '@thebeebasket/validation';
import { StockConflict, adjustInventory, listInventoryMovements } from './database.js';
import { requireAdmin } from './auth.js';
import { handleRestockAutomation } from './newsletter-automation.js';

export const inventoryRouter = Router();

inventoryRouter.get('/movements', requireAdmin, async (_request, response) => {
  response.json({
    data: await listInventoryMovements(),
    source: 'local-database',
  });
});

inventoryRouter.post('/adjustments', requireAdmin, async (request, response, next) => {
  const parsed = inventoryAdjustmentInputSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Check the stock adjustment fields.',
        details: parsed.error.flatten(),
      },
    });
    return;
  }

  try {
    const result = await adjustInventory(parsed.data);
    if (!result) {
      response.status(404).json({
        error: {
          code: 'VARIANT_NOT_FOUND',
          message: 'Product variant not found.',
        },
      });
      return;
    }
    if (
      result.product.visibility === 'published' &&
      result.movement.previousStock === 0 &&
      result.movement.newStock > 0
    ) {
      void handleRestockAutomation(result.product, parsed.data.variantId).catch((err) => {
        console.error('Automated restock email failed:', err instanceof Error ? err.name : 'Unknown error');
      });
    }
    response.status(201).json({
      data: result.movement,
      product: result.product,
      source: 'local-database',
    });
  } catch (error: unknown) {
    const prismaCode = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    if (error instanceof StockConflict || prismaCode === 'P2034') {
      response.status(409).json({
        error: {
          code: 'STOCK_ADJUSTMENT_CONFLICT',
          message:
            error instanceof StockConflict
              ? error.message
              : 'Could not adjust this stock.',
        },
      });
      return;
    }
    next(error);
  }
});
