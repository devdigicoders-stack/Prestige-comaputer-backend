const Category = require('../models/Category');

/**
 * Initial Catalog Categories matching Prestige Computers 3 Core Pillars:
 * 1. Gaming Division (Flier 1)
 * 2. Business & Enterprise (Flier 2)
 * 3. Genuine Pre-Owned (Flier 3)
 */
const SEED_CATEGORIES = [
  {
    name: 'Gaming',
    slug: 'gaming',
    description: 'High-performance gaming laptops, custom-built RTX rigs, and esports gear in Qatar.',
    productCount: 4,
    type: 'Buy & Rent',
    status: 'Active',
    isActive: true,
    iconType: 'gaming',
    startPrice: 'From QAR 2,999',
    rentPrice: 'Rent from QAR 199/mo',
    features: ['RTX 4060 to RTX 4090', 'Liquid Cooled Rigs', 'DDR5 32GB/64GB RAM', '240Hz Gaming Displays'],
    badge: 'HOT',
    sortOrder: 1,
  },
  {
    name: 'Business',
    slug: 'business',
    description: 'Enterprise laptops, corporate workstations, and IT solutions for companies in Qatar.',
    productCount: 4,
    type: 'Buy & Rent',
    status: 'Active',
    isActive: true,
    iconType: 'laptop',
    startPrice: 'From QAR 1,499',
    rentPrice: 'Rent from QAR 99/mo',
    features: ['Intel Core & AMD Ryzen Pro', 'Apple M-Series Silicon', 'All-Day Battery', 'Enterprise Security'],
    badge: 'PRO',
    sortOrder: 2,
  },
  {
    name: 'Genuine Pre-Owned',
    slug: 'pre-owned',
    description: 'Certified genuine pre-owned devices, 100% inspected with 1-year warranty.',
    productCount: 4,
    type: 'Buy & Rent',
    status: 'Active',
    isActive: true,
    iconType: 'laptop',
    startPrice: 'From QAR 899',
    rentPrice: 'Rent from QAR 75/mo',
    features: ['Multi-Point Inspection', '100% Fully Functional', '1-Year Warranty Included', 'Unbeatable Value'],
    badge: 'DEALS',
    sortOrder: 3,
  },
];

/**
 * Seed initial categories if none exist in the database
 */
const seedCategories = async () => {
  try {
    const count = await Category.countDocuments();
    if (count === 0) {
      await Category.insertMany(SEED_CATEGORIES);
      console.log(`📦 [Seed] Seeded ${SEED_CATEGORIES.length} client product categories successfully.`);
    } else {
      console.log(`📦 [Seed] Categories verified (${count} existing).`);
    }
  } catch (error) {
    console.error('⚠️ [Seed] Category seeding error:', error.message);
  }
};

module.exports = seedCategories;
