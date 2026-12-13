import { Router } from 'express';
import { inventoryAdjustmentInputSchema } from '@thebeebasket/validation';
import { adjustInventory, listInventoryMovements } from './database.js';
import { requireAdmin } from './auth.js';

export const inventoryRouter = Router();

inventoryRouter.get('/movements', requireAdmin, async (_request, response) => {
  response.json({
    data: await listInventoryMovements(),
    source: 'local-database',
  });
});

inventoryRouter.post('/adjustments', requireAdmin, async (request, response) => {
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
    response.status(201).json({
      data: result.movement,
      product: result.product,
      source: 'local-database',
    });
  } catch (error) {
    response.status(409).json({
      error: {
        code: 'STOCK_ADJUSTMENT_CONFLICT',
        message:
          error instanceof Error
            ? error.message
            : 'Could not adjust this stock.',
      },
    });
  }
});
