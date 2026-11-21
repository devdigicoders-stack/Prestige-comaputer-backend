const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Category name is required'],
      trim: true,
      unique: true,
      maxlength: [100, 'Category name cannot exceed 100 characters'],
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    image: {
      type: String,
      default: '',
    },
    imageName: {
      type: String,
      default: '',
    },
    iconType: {
      type: String,
      default: 'laptop',
    },
    type: {
      type: String,
      enum: ['Buy & Rent', 'Buy Only', 'Rent Only'],
      default: 'Buy & Rent',
    },
    status: {
      type: String,
      enum: ['Active', 'Hidden'],
      default: 'Active',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    productCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    startPrice: {
      type: String,
      default: '',
    },
    rentPrice: {
      type: String,
      default: '',
    },
    features: [
      {
        type: String,
        trim: true,
      },
    ],
    badge: {
      type: String,
      default: null,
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

// Indexes for high performance and fast query response times
categorySchema.index({ status: 1, sortOrder: 1 });
categorySchema.index({ type: 1, status: 1 });

// Keep status and isActive synchronized
categorySchema.pre('save', function (next) {
  if (this.isModified('status')) {
    this.isActive = this.status === 'Active';
  } else if (this.isModified('isActive')) {
    this.status = this.isActive ? 'Active' : 'Hidden';
  }
  next();
});

const Category = mongoose.model('Category', categorySchema);

module.exports = Category;
