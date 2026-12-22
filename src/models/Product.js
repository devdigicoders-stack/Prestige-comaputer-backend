const mongoose = require('mongoose');

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      maxlength: [200, 'Product name cannot exceed 200 characters'],
    },
    // Supporting title alias for backwards compatibility
    title: {
      type: String,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    subtitle: {
      type: String,
      trim: true,
      default: '',
    },
    brand: {
      type: String,
      required: [true, 'Brand is required (e.g., Dell, HP, Lenovo, Apple, ASUS, PCS Custom, MSI)'],
      trim: true,
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: false,
    },
    categorySlug: {
      type: String,
      required: [true, 'Category slug is required (e.g., laptops, desktops, gaming-pcs)'],
      lowercase: true,
      trim: true,
    },
    categoryName: {
      type: String,
      trim: true,
      default: '',
    },
    sku: {
      type: String,
      trim: true,
      default: '',
    },

    // Pricing
    price: {
      type: Number,
      required: [true, 'Product price is required'],
      min: [0, 'Price must be positive'],
    },
    originalPrice: {
      type: Number,
      default: null,
    },
    comparePrice: {
      type: Number,
      default: null,
    },
    discount: {
      type: String,
      default: '',
    },
    // Badges & Status
    badge: {
      type: String,
      default: '',
    },
    badgeType: {
      type: String,
      enum: ['bestseller', 'new-arrival', 'office', 'default'],
      default: 'default',
    },
    type: {
      type: String,
      enum: ['Buy Only'],
      default: 'Buy Only',
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive', 'Out of Stock', 'Draft'],
      default: 'Active',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    inStock: {
      type: Boolean,
      default: true,
    },
    stock: {
      type: Number,
      default: 0,
      min: [0, 'Stock cannot be negative'],
    },
    lowStockThreshold: {
      type: Number,
      default: 5,
      min: [0, 'Low stock threshold cannot be negative'],
    },
    outOfStockThreshold: {
      type: Number,
      default: 0,
      min: [0, 'Out of stock threshold cannot be negative'],
    },
    warehouse: {
      type: String,
      default: 'Main Store - Section A1',
      trim: true,
    },
    stockHistory: [
      {
        previousStock: { type: Number, default: 0 },
        newStock: { type: Number, default: 0 },
        adjustment: { type: Number, default: 0 },
        type: { type: String, enum: ['add', 'remove', 'set'], default: 'set' },
        reason: { type: String, default: 'Manual Stock Audit' },
        notes: { type: String, default: '' },
        adjustedBy: { type: String, default: 'Admin' },
        date: { type: Date, default: Date.now },
      },
    ],

    // Ratings & Reviews
    rating: {
      type: Number,
      default: 0,
      min: [0, 'Rating cannot be less than 0'],
      max: [5, 'Rating cannot exceed 5'],
    },
    reviewCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    numReviews: {
      type: Number,
      default: 0,
    },
    soldCount: {
      type: String,
      default: '',
    },

    // Images
    image: {
      type: String,
      default: '',
    },
    images: [
      {
        type: String,
      },
    ],
    imageVariant: {
      type: String,
      default: '',
    },

    // Technical Hardware Specifications
    specs: {
      cpu: { type: String, default: '' },
      processor: { type: String, default: '' },
      ram: { type: String, default: '' },
      ramType: { type: String, default: '' },
      ramSpeed: { type: String, default: '' },
      storage: { type: String, default: '' },
      storageType: { type: String, default: '' },
      storageCapacity: { type: String, default: '' },
      display: { type: String, default: '' },
      screenSize: { type: String, default: '' },
      resolution: { type: String, default: '' },
      refreshRate: { type: String, default: '' },
      keyboard: { type: String, default: '' },
      battery: { type: String, default: '' },
      weight: { type: String, default: '' },
      graphics: { type: String, default: '' },
      ports: { type: String, default: '' },
      connectivity: { type: String, default: '' },
      os: { type: String, default: '' },
      motherboard: { type: String, default: '' },
      psu: { type: String, default: '' },
      case: { type: String, default: '' },
      cooling: { type: String, default: '' },
      panelType: { type: String, default: '' },
      inputs: { type: String, default: '' },
      connectors: { type: String, default: '' },
      compatibility: { type: String, default: '' },
      dimensions: { type: String, default: '' },
      includedItems: { type: String, default: '' },
    },
    condition: {
      type: String,
      enum: ['', 'Brand-New', 'Pre-Owned'],
      default: '',
    },
    preOwnedGrade: { type: String, default: '' },
    testedCondition: { type: String, default: '' },
    knownDefects: { type: String, default: '' },
    boxContents: { type: String, default: '' },
    warrantyProvider: { type: String, default: '' },
    returnsTerms: { type: String, default: '' },
    deliveryTerms: { type: String, default: '' },
    warranty: {
      type: String,
      default: '',
    },
    customSpecs: [
      {
        key: { type: String, trim: true },
        value: { type: String, trim: true },
      },
    ],

    description: {
      type: String,
      default: '',
    },

    // Homepage Featured Tabs & Tags
    tags: [
      {
        type: String,
        trim: true,
      },
    ],
    // Weekly Offer Fields
    offerName: { type: String, default: '' },
    offerPrice: { type: Number, default: null },
    offerValidTill: { type: Date, default: null },
    offerActive: { type: Boolean, default: false },

    isFeatured: {
      type: Boolean,
      default: false,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for ultra-fast query performance
productSchema.index({ status: 1, sortOrder: 1, createdAt: -1 });
productSchema.index({ categorySlug: 1, status: 1 });
productSchema.index({ brand: 1, status: 1 });
productSchema.index({ price: 1 });
productSchema.index({ isFeatured: 1, status: 1 });
productSchema.index({ tags: 1, status: 1 });
productSchema.index({ name: 'text', brand: 'text', description: 'text' });

// Keep name/title and sync helpers
productSchema.pre('save', function (next) {
  if (this.name && !this.title) {
    this.title = this.name;
  } else if (this.title && !this.name) {
    this.name = this.title;
  }

  // Keep cpu & processor synced
  if (this.specs) {
    if (this.specs.cpu && !this.specs.processor) {
      this.specs.processor = this.specs.cpu;
    } else if (this.specs.processor && !this.specs.cpu) {
      this.specs.cpu = this.specs.processor;
    }
  }

  // Synchronize isActive and status
  if (this.isModified('status')) {
    this.isActive = this.status === 'Active';
    this.inStock = this.status !== 'Out of Stock' && this.stock > 0;
  } else if (this.isModified('isActive')) {
    this.status = this.isActive ? 'Active' : 'Inactive';
  }

  // Auto calculate discount if missing
  if (this.price && this.originalPrice && this.originalPrice > this.price && !this.discount) {
    const pct = Math.round(((this.originalPrice - this.price) / this.originalPrice) * 100);
    this.discount = `${pct}% Off`;
  }

  next();
});

const Product = mongoose.model('Product', productSchema);

module.exports = Product;
