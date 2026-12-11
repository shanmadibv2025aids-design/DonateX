import { ResourceCategory, type IResourceCategory } from '../models/ResourceCategory.model';

const DEFAULT_CATEGORIES = [
  {
    name: 'Food',
    slug: 'food',
    description: 'Packaged food, grains, dry rations, and perishable nutrition supplies',
    requiresExpiry: true,
  },
  {
    name: 'Clothes',
    slug: 'clothes',
    description: 'Clean seasonal garments, blankets, footwear, and winter wear',
    requiresExpiry: false,
  },
  {
    name: 'Books and Education',
    slug: 'books-and-education',
    description: 'Textbooks, notebooks, stationery, and learning kits',
    requiresExpiry: false,
  },
  {
    name: 'Medical Supplies',
    slug: 'medical-supplies',
    description: 'First-aid kits, PPE, hygiene packs, and approved clinical essentials',
    requiresExpiry: true,
  },
  {
    name: 'Electronics',
    slug: 'electronics',
    description: 'Working laptops, tablets, solar lamps, and educational hardware',
    requiresExpiry: false,
  },
  {
    name: 'Other',
    slug: 'other',
    description: 'Essential household, shelter, and community relief items',
    requiresExpiry: false,
  },
];

export async function ensureDefaultCategories(): Promise<IResourceCategory[]> {
  const existingCount = await ResourceCategory.countDocuments();
  if (existingCount === 0) {
    await ResourceCategory.insertMany(DEFAULT_CATEGORIES, { ordered: false }).catch(() => undefined);
  }
  return ResourceCategory.find().sort({ name: 1 });
}

export function slugifyCategoryName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
