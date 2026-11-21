const mongoose = require('mongoose');

const rentalPlanSchema = new mongoose.Schema(
  {
    months: {
      type: Number,
      required: [true, 'Duration in months is required'],
      min: [1, 'Duration must be at least 1 month'],
    },
    label: {
      type: String,
      required: [true, 'Plan label is required'],
      trim: true,
    },
    discount: {
      type: Number,
      default: 0,
      min: [0, 'Discount percentage cannot be negative'],
      max: [90, 'Discount percentage cannot exceed 90%'],
    },
    tag: {
      type: String,
      default: '',
      trim: true,
    },
    isPopular: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

rentalPlanSchema.index({ months: 1 });
rentalPlanSchema.index({ sortOrder: 1, months: 1 });

module.exports = mongoose.model('RentalPlan', rentalPlanSchema);
