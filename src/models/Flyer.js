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
    subtitle: {
      type: String,
      trim: true,
      default: '',
    },
    subtitleAr: {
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
    accentColor: {
      type: String,
      trim: true,
      default: '#C51630',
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
    coverImageAr: {
      type: String,
      trim: true,
      default: '',
    },
    pdfUrl: {
      type: String,
      trim: true,
      default: '',
    },
    link: {
      type: String,
      trim: true,
      default: '/products',
    },
    productSkus: {
      type: [String],
      default: [],
    },
    whatsappMessage: {
      type: String,
      trim: true,
      default: 'Hi Prestige Computers, I want information about this campaign.',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    validFrom: {
      type: Date,
      default: null,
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
