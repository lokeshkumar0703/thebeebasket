import type {
  CatalogProduct,
  HoneyCategory,
  PackSize,
} from '@thebeebasket/types';

const categories: { id: HoneyCategory; name: string; description: string }[] = [
  {
    id: 'raw-honey',
    name: 'Raw Honey',
    description: 'Raw honey from Madurai.',
  },
  {
    id: 'hill-honey',
    name: 'Hill Honey',
    description: 'Hill honey gathered around Madurai.',
  },
  {
    id: 'multifloral-honey',
    name: 'Multifloral Honey',
    description: 'Multifloral honey from Madurai.',
  },
  {
    id: 'kombu-honey',
    name: 'Kombu Honey',
    description: 'Kombu honey from Madurai.',
  },
];
categories.push(
  { id: 'natural-honey', name: 'Natural Honey', description: 'Natural honey selection.' },
  { id: 'forest-honey', name: 'Forest Honey', description: 'Forest honey selection.' },
  { id: 'honey-comb', name: 'Honey Comb', description: 'Honey comb selection.' },
);
const sizes: PackSize[] = ['250g', '500g', '1kg'];
const previewItems = [
  {
    id: 'raw-honey',
    name: 'Raw Honey',
    subtitle: categories[0].description,
    category: 'raw-honey' as const,
    story: 'A simple honey selection for your everyday table.',
    prices: [269, 499, 899],
    mrps: [299, 579, 999],
    stock: [8, 5, 2],
    skus: ['TB-RAW-250', 'TB-RAW-500', 'TB-RAW-1KG'],
  },
  {
    id: 'hill-honey',
    name: 'Hill Honey',
    subtitle: categories[1].description,
    category: 'hill-honey' as const,
    story: 'A thoughtful honey selection inspired by the hills.',
    prices: [299, 549, 999],
    mrps: [349, 629, 1149],
    stock: [7, 4, 2],
    skus: ['TB-HIL-250', 'TB-HIL-500', 'TB-HIL-1KG'],
  },
  {
    id: 'multifloral-honey',
    name: 'Multifloral Honey',
    subtitle: categories[2].description,
    category: 'multifloral-honey' as const,
    story: 'A honey selection gathered from a variety of blossoms.',
    prices: [249, 449, 799],
    mrps: [299, 529, 949],
    stock: [10, 6, 3],
    skus: ['TB-MFL-250', 'TB-MFL-500', 'TB-MFL-1KG'],
  },
  {
    id: 'kombu-honey',
    name: 'Kombu Honey',
    subtitle: categories[3].description,
    category: 'kombu-honey' as const,
    story: 'A distinctive honey selection for a little something special.',
    prices: [299, 549, 999],
    mrps: [349, 629, 1149],
    stock: [6, 4, 2],
    skus: ['TB-KOM-250', 'TB-KOM-500', 'TB-KOM-1KG'],
  },
];

export function getCategories() {
  return categories;
}

export function getPreviewProducts(): CatalogProduct[] {
  const now = new Date().toISOString();
  return previewItems.map((product) => ({
    id: product.id,
    name: product.name,
    subtitle: product.subtitle,
    category: product.category,
    story: product.story,
    visibility: 'published',
    updatedAt: now,
    variants: sizes.map((packSize, index) => ({
      id: `${product.id}-${packSize}`,
      sku: product.skus[index],
      packSize,
      price: product.prices[index],
      mrp: product.mrps[index],
      currency: 'INR',
      stock: {
        onHand: product.stock[index],
        reserved: 0,
        available: product.stock[index],
        lowStockThreshold: 10,
      },
    })),
  }));
}

