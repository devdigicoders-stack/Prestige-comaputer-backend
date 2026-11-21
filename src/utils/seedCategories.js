const Category = require('../models/Category');

/**
 * Initial Catalog Categories matching Prestige Computers Storefront & Admin
 */
const SEED_CATEGORIES = [
  {
    name: 'Laptops',
    slug: 'laptops',
    description: 'Business ultrabooks, student laptops, everyday laptops, and Apple MacBooks.',
    productCount: 0,
    type: 'Buy & Rent',
    status: 'Active',
    iconType: 'laptop',
    startPrice: 'From ₹29,999',
    rentPrice: 'Rent from ₹499/day',
    features: ['Intel Core & AMD Ryzen', 'Apple M2/M3 Silicon', '13" to 17" Displays', 'Up to 20h Battery'],
    badge: 'Popular',
    sortOrder: 1,
  },
  {
    name: 'Gaming PCs & Rigs',
    slug: 'gaming-pcs',
    description: 'High-FPS custom gaming towers powered by NVIDIA GeForce RTX 40-Series & liquid cooling.',
    productCount: 0,
    type: 'Buy & Rent',
    status: 'Active',
    iconType: 'gaming',
    startPrice: 'From ₹59,999',
    rentPrice: 'Rent from ₹1,299/day',
    features: ['RTX 4060 to RTX 4090', 'ARGB Liquid Cooling', 'DDR5 32GB/64GB RAM', 'Overclocked CPUs'],
    badge: 'Hot Deal',
    sortOrder: 2,
  },
  {
    name: 'Desktop Computers',
    slug: 'desktops',
    description: 'Reliable office desktops, small form factor PCs, and tower configurations for daily productivity.',
    productCount: 0,
    type: 'Buy & Rent',
    status: 'Active',
    iconType: 'desktop',
    startPrice: 'From ₹24,999',
    rentPrice: 'Rent from ₹399/day',
    features: ['Intel Core i5/i7/i9', 'Fast NVMe SSD Storage', 'Multi-Monitor Support', '3-Yr Warranty'],
    badge: null,
    sortOrder: 3,
  },
  {
    name: 'Pro Workstations',
    slug: 'workstations',
    description: 'Heavy-duty workstation rigs engineered for 3D animation, CAD, rendering, and AI model workflows.',
    productCount: 0,
    type: 'Buy & Rent',
    status: 'Active',
    iconType: 'desktop',
    startPrice: 'From ₹1,19,999',
    rentPrice: 'Rent from ₹2,499/day',
    features: ['NVIDIA RTX Ada / Quadro', 'Intel Xeon & Threadripper', 'ECC Memory Support', 'Certified ISV Drivers'],
    badge: 'Enterprise',
    sortOrder: 4,
  },
  {
    name: 'All-in-One PCs',
    slug: 'all-in-one',
    description: 'Sleek all-in-one desktop displays with integrated computing power and wireless accessories.',
    productCount: 0,
    type: 'Buy & Rent',
    status: 'Active',
    iconType: 'desktop',
    startPrice: 'From ₹34,999',
    rentPrice: 'Rent from ₹699/day',
    features: ['24" to 27" 4K IPS Screens', 'Built-in FHD Webcams', 'Clean Cable Setup', 'Integrated Audio'],
    badge: null,
    sortOrder: 5,
  },
  {
    name: 'Monitors & Displays',
    slug: 'monitors',
    description: 'High-refresh rate gaming monitors, curved ultra-wides, and color-accurate 4K creative displays.',
    productCount: 0,
    type: 'Buy & Rent',
    status: 'Active',
    iconType: 'monitor',
    startPrice: 'From ₹8,999',
    rentPrice: 'Rent from ₹199/day',
    features: ['144Hz to 360Hz Refresh', 'IPS & OLED Panels', 'G-Sync / FreeSync', 'USB-C Hub Delivery'],
    badge: null,
    sortOrder: 6,
  },
  {
    name: 'PC Components',
    slug: 'components',
    description: 'Graphics cards, processors, motherboards, DDR4/DDR5 RAM kits, NVMe SSDs, and modular PSUs.',
    productCount: 0,
    type: 'Buy Only',
    status: 'Active',
    iconType: 'components',
    startPrice: 'From ₹1,499',
    rentPrice: 'Upgrade service',
    features: ['NVIDIA & AMD GPUs', 'Intel Core & AMD AM5', 'Gen4/Gen5 M.2 SSDs', '80+ Gold/Platinum PSUs'],
    badge: null,
    sortOrder: 7,
  },
  {
    name: 'Computer Accessories',
    slug: 'accessories',
    description: 'Mechanical RGB keyboards, precision gaming mice, studio headsets, docking stations, and webcams.',
    productCount: 0,
    type: 'Buy Only',
    status: 'Active',
    iconType: 'accessories',
    startPrice: 'From ₹999',
    rentPrice: 'Add-on available',
    features: ['Hot-swap Switches', 'Ultra-low Latency 2.4G', 'Spatial 7.1 Audio', 'Thunderbolt 4 Docks'],
    badge: null,
    sortOrder: 8,
  },
  {
    name: 'Networking & WiFi',
    slug: 'networking',
    description: 'WiFi 6/6E and WiFi 7 routers, mesh systems, Gigabit switches, and network security appliances.',
    productCount: 0,
    type: 'Buy & Rent',
    status: 'Active',
    iconType: 'accessories',
    startPrice: 'From ₹1,999',
    rentPrice: 'Event rental',
    features: ['Tri-Band WiFi 6E/7', 'Mesh Whole-home Coverage', 'Multi-Gig 2.5G/10G Ports', 'Advanced Firewall'],
    badge: null,
    sortOrder: 9,
  },
  {
    name: 'Software & Licenses',
    slug: 'software',
    description: 'Genuine Windows 11 Pro licenses, Microsoft 365, antivirus security suites, and creative cloud.',
    productCount: 0,
    type: 'Buy Only',
    status: 'Active',
    iconType: 'software',
    startPrice: 'From ₹1,299',
    rentPrice: 'Bundled',
    features: ['Lifetime Digital Keys', 'Official Microsoft Partner', 'Instant Email Delivery', '24/7 Tech Activation'],
    badge: null,
    sortOrder: 10,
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
      console.log(`📦 [Seed] Seeded ${SEED_CATEGORIES.length} default product categories successfully.`);
    } else {
      console.log(`📦 [Seed] Categories verified (${count} existing).`);
    }
  } catch (error) {
    console.error('⚠️ [Seed] Category seeding error:', error.message);
  }
};

module.exports = seedCategories;
