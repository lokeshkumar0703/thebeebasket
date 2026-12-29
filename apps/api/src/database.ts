import { randomUUID } from 'node:crypto';
import type {
  CatalogProduct,
  HoneyCategory,
  InventoryMovement,
  InventoryMovementType,
  PackSize,
} from '@thebeebasket/types';
import type {
  CatalogProductUpdateInput,
  InventoryAdjustmentInput,
} from '@thebeebasket/validation';
import type { Prisma } from '../generated/prisma/client.js';
import type {
  HoneyCategory as PrismaHoneyCategory,
  InventoryMovementType as PrismaMovementType,
  PackSize as PrismaPackSize,
} from '../generated/prisma/enums.js';
import { getPrismaClient } from './prisma.js';

const categoryToPrisma: Record<HoneyCategory, PrismaHoneyCategory> = {
  'raw-honey': 'rawHoney',
  'hill-honey': 'hillHoney',
  'multifloral-honey': 'multifloralHoney',
  'kombu-honey': 'kombuHoney',
  'natural-honey': 'naturalHoney',
  'forest-honey': 'forestHoney',
  'honey-comb': 'honeyComb',
};
const categoryFromPrisma: Partial<Record<PrismaHoneyCategory, HoneyCategory>> = {
  rawHoney: 'raw-honey',
  hillHoney: 'hill-honey',
  multifloralHoney: 'multifloral-honey',
  kombuHoney: 'kombu-honey',
  naturalHoney: 'natural-honey',
  forestHoney: 'forest-honey',
  honeyComb: 'honey-comb',
};
const packSizeToPrisma: Record<PackSize, PrismaPackSize> = {
  '250g': 'g250',
  '500g': 'g500',
  '1kg': 'kg1',
};
const packSizeFromPrisma: Record<PrismaPackSize, PackSize> = {
  g250: '250g',
  g500: '500g',
  kg1: '1kg',
};
const movementTypeToPrisma: Record<InventoryMovementType, PrismaMovementType> = {
  'stock-in': 'stockIn',
  'stock-out': 'stockOut',
  adjustment: 'adjustment',
  reservation: 'reservation',
  'reservation-release': 'reservationRelease',
};
const movementTypeFromPrisma: Record<PrismaMovementType, InventoryMovementType> = {
  stockIn: 'stock-in',
  stockOut: 'stock-out',
  adjustment: 'adjustment',
  reservation: 'reservation',
  reservationRelease: 'reservation-release',
};
export class StockConflict extends Error {}

// Product visibility is controlled by the database publication status.
export const hiddenProductIds: string[] = [];

type ProductWithVariants = Prisma.ProductGetPayload<{
  include: { variants: { orderBy: { packSize: 'asc' } } };
}>;

function mapVariant(variant: ProductWithVariants['variants'][number]) {
  return {
    id: variant.id,
    sku: variant.sku,
    packSize: packSizeFromPrisma[variant.packSize],
    price: Number(variant.price),
    mrp: Number(variant.mrp),
    currency: variant.currency.trim() as 'INR',
    stock: {
      onHand: variant.stockOnHand,
      reserved: variant.stockReserved,
      available: variant.stockAvailable,
      lowStockThreshold: variant.lowStockThreshold,
    },
  };
}

function mapProduct(product: ProductWithVariants): CatalogProduct {
  const category = categoryFromPrisma[product.category];
  if (!category) throw new StockConflict('Unrecognized product category.');
  return {
    id: product.id,
    name: product.name,
    subtitle: product.subtitle,
    category,
    story: product.story,
    visibility: product.visibility,
    variants: product.variants.map(mapVariant),
    updatedAt: product.updatedAt.toISOString(),
  };
}

function mapMovement(movement: {
  id: string;
  variantId: string;
  type: PrismaMovementType;
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  actorId: string;
  orderId: string | null;
  createdAt: Date;
}): InventoryMovement {
  return {
    id: movement.id,
    variantId: movement.variantId,
    type: movementTypeFromPrisma[movement.type],
    quantity: movement.quantity,
    previousStock: movement.previousStock,
    newStock: movement.newStock,
    reason: movement.reason,
    actorId: movement.actorId,
    orderId: movement.orderId ?? undefined,
    createdAt: movement.createdAt.toISOString(),
  };
}

function variantCreateData(
  variant: CatalogProduct['variants'][number],
) {
  return {
    id: variant.id,
    sku: variant.sku,
    packSize: packSizeToPrisma[variant.packSize],
    price: variant.price,
    mrp: variant.mrp,
    currency: variant.currency,
    stockOnHand: variant.stock.onHand,
    stockReserved: variant.stock.reserved,
    stockAvailable: variant.stock.available,
    lowStockThreshold: variant.stock.lowStockThreshold,
  };
}

const productInclude = { variants: { orderBy: { packSize: 'asc' as const } } };

export async function listProducts(
  includeDrafts = false,
): Promise<CatalogProduct[]> {
  const products = await getPrismaClient().product.findMany({
    where: {
      id: { notIn: hiddenProductIds },
      ...(includeDrafts ? {} : { visibility: 'published' }),
    },
    include: productInclude,
    orderBy: { name: 'asc' },
  });
  return products.map(mapProduct);
}

export async function findProduct(id: string): Promise<CatalogProduct | null> {
  if (hiddenProductIds.includes(id)) return null;
  const product = await getPrismaClient().product.findUnique({
    where: { id },
    include: productInclude,
  });
  return product ? mapProduct(product) : null;
}

export async function createProduct(
  product: CatalogProduct,
): Promise<CatalogProduct> {
  const created = await getPrismaClient().product.create({
    data: {
      id: product.id,
      name: product.name,
      subtitle: product.subtitle,
      category: categoryToPrisma[product.category],
      story: product.story,
      visibility: product.visibility,
      updatedAt: new Date(product.updatedAt),
      variants: {
        create: product.variants.map(variantCreateData),
      },
    },
    include: productInclude,
  });
  return mapProduct(created);
}

export async function updateProduct(
  id: string,
  input: CatalogProductUpdateInput,
): Promise<CatalogProduct | null> {
  return getPrismaClient().$transaction(
    async (transaction) => {
      const existing = await transaction.product.findUnique({
        where: { id },
        include: { variants: true },
      });
      if (!existing || hiddenProductIds.includes(id)) return null;
      for (const current of existing.variants) {
        if (!input.variants.some((item) =>
          item.id === current.id && item.packSize === packSizeFromPrisma[current.packSize]
        )) {
          throw new StockConflict('Keep the original variant ID and pack size for each existing pack.');
        }
      }

      const previousBySize = new Map(
        existing.variants.map((variant) => [
          packSizeFromPrisma[variant.packSize],
          variant,
        ]),
      );
      const variants = input.variants.map((variant) => {
        const previous = previousBySize.get(variant.packSize);
        const reserved = previous?.stockReserved ?? 0;
        if (previous && variant.onHand !== previous.stockOnHand) {
          throw new StockConflict(
            'Use Inventory adjustments to change on-hand stock so the movement history stays complete.',
          );
        }
        if (variant.onHand < reserved) {
          throw new StockConflict(
            `On-hand stock for ${variant.packSize} cannot be lower than its ${reserved} reserved units.`,
          );
        }
        return {
          id: variant.id,
          sku: variant.sku,
          packSize: packSizeToPrisma[variant.packSize],
          price: variant.price,
          mrp: variant.mrp,
          currency: 'INR',
          stockOnHand: variant.onHand,
          stockReserved: reserved,
          stockAvailable: variant.onHand - reserved,
          lowStockThreshold: variant.lowStockThreshold,
        };
      });

      const updated = await transaction.product.update({
        where: { id },
        data: {
          name: input.name,
          subtitle: input.subtitle,
          category: categoryToPrisma[input.category],
          story: input.story,
          visibility: input.visibility,
          variants: {
            update: variants.filter((item) => previousBySize.has(packSizeFromPrisma[item.packSize]))
              .map(({ id, price, mrp, sku, lowStockThreshold }) => ({
                where: { id },
                data: { price, mrp, sku, lowStockThreshold },
              })),
            create: variants.filter((item) => !previousBySize.has(packSizeFromPrisma[item.packSize])),
          },
        },
        include: productInclude,
      });
      return mapProduct(updated);
    },
    { isolationLevel: 'Serializable' },
  );
}

export async function getAllProducts(): Promise<CatalogProduct[]> {
  const products = await getPrismaClient().product.findMany({
    where: { id: { notIn: hiddenProductIds } },
    include: productInclude,
    orderBy: { name: 'asc' },
  });
  return products.map(mapProduct);
}

export async function adjustInventory(input: InventoryAdjustmentInput) {
  return getPrismaClient().$transaction(
    async (transaction) => {
      const variant = await transaction.productVariant.findUnique({
        where: { id: input.variantId },
        include: { product: true },
      });
      if (!variant || hiddenProductIds.includes(variant.productId)) return null;

      const previousStock = variant.stockOnHand;
      const newStock =
        input.type === 'stock-in'
          ? previousStock + input.quantity
          : input.type === 'stock-out'
            ? previousStock - input.quantity
            : input.quantity;
      if (newStock > 2147483647) throw new StockConflict('Stock exceeds the supported quantity.');
      if (newStock < variant.stockReserved) {
        throw new StockConflict(
          `Only ${variant.stockAvailable} units are available; reserved stock cannot be removed.`,
        );
      }
      const difference = newStock - previousStock;
      if (difference === 0) {
        throw new StockConflict('The adjustment matches the current stock.');
      }

      const update = await transaction.productVariant.updateMany({
        where: {
          id: variant.id,
          stockOnHand: previousStock,
          stockReserved: variant.stockReserved,
        },
        data: {
          stockOnHand: newStock,
          stockAvailable: newStock - variant.stockReserved,
        },
      });
      if (update.count === 0) {
        throw new StockConflict(
          'Stock changed while saving. Refresh inventory and try again.',
        );
      }

      const createdMovement = await transaction.inventoryMovement.create({
        data: {
          id: randomUUID(),
          productId: variant.productId,
          variantId: variant.id,
          type: movementTypeToPrisma[input.type],
          quantity: difference,
          previousStock,
          newStock,
          reason: input.reason,
          actorId: 'local-admin',
          createdAt: new Date(),
        },
      });
      const updatedProduct = await transaction.product.findUniqueOrThrow({
        where: { id: variant.productId },
        include: productInclude,
      });

      return {
        movement: mapMovement(createdMovement),
        product: mapProduct(updatedProduct),
      };
    },
    { isolationLevel: 'Serializable' },
  );
}

export async function listInventoryMovements() {
  const movements = await getPrismaClient().inventoryMovement.findMany({
    include: { product: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return movements.map((movement) => ({
    ...mapMovement(movement),
    productId: movement.product.id,
    productName: movement.product.name,
  }));
}