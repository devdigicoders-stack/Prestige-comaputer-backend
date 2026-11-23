const mongoose = require('mongoose');

const flyerSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Flyer title is required'],
      trim: true,
      maxlength: [150, 'Flyer title cannot exceed 150 characters'],
    },
    titleAr: {
      type: String,
      trim: true,
      default: '',
    },
    issueNumber: {
      type: String,
      trim: true,
      default: 'Issue 01',
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      trim: true,
      default: 'Gaming Division',
    },
    categoryAr: {
      type: String,
      trim: true,
      default: '',
    },
    categorySlug: {
      type: String,
      trim: true,
      default: 'gaming',
    },
    dateBadge: {
      type: String,
      trim: true,
      default: 'Valid This Week',
    },
    dateBadgeAr: {
      type: String,
      trim: true,
      default: 'ساري هذا الأسبوع',
    },
    productCount: {
      type: String,
      trim: true,
      default: '48 Products Inside',
    },
    productCountAr: {
      type: String,
      trim: true,
      default: '48 منتج متوفر بالنشرة',
    },
    accentColor: {
      type: String,
      trim: true,
      default: '#dc1414',
    },
    bgBorder: {
      type: String,
      trim: true,
      default: '#fca5a5',
    },
    coverImage: {
      type: String,
      default: '/banner/product.png',
    },
    pdfUrl: {
      type: String,
      trim: true,
      default: '',
    },
    link: {
      type: String,
      trim: true,
      default: '/products?category=gaming',
    },
    whatsappMessage: {
      type: String,
      trim: true,
      default: 'Hi Prestige Computers, I want to inquire about the Weekly Flier deals.',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    validUntil: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Index for high-performance sorting
flyerSchema.index({ isActive: 1, sortOrder: 1, createdAt: -1 });

module.exports = mongoose.model('Flyer', flyerSchema);
