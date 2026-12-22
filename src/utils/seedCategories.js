const Category = require('../models/Category');

/**
 * Initial sales categories. Catalog data and pricing are managed separately.
 */
const SEED_CATEGORIES = [
  {
    name: 'Gaming',
    slug: 'gaming',
    description: 'Gaming computers and accessories.',
    productCount: 0,
    status: 'Active',
    isActive: true,
    iconType: 'gaming',
    sortOrder: 1,
  },
  {
    name: 'Business',
    slug: 'business',
    description: 'Computers and devices for business use.',
    productCount: 0,
    status: 'Active',
    isActive: true,
    iconType: 'laptop',
    sortOrder: 2,
  },
  {
    name: 'Genuine Pre-Owned',
    slug: 'pre-owned',
    description: 'Pre-owned computers and devices.',
    productCount: 0,
    status: 'Active',
    isActive: true,
    iconType: 'laptop',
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
