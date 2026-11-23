const mongoose = require('mongoose');

const rentalSchema = new mongoose.Schema(
  {
    rentalId: {
      type: String,
      unique: true,
      index: true,
      trim: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
    },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: false,
    },
    productSnapshot: {
      title: { type: String, default: '' },
      name: { type: String, default: '' },
      image: { type: String, default: '' },
      specs: { type: String, default: '' },
      brand: { type: String, default: '' },
    },
    tenureType: {
      type: String,
      enum: ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'],
      default: 'monthly',
    },
    duration: {
      type: Number,
      required: true,
      default: 1, // e.g. 1 month, 3 months
    },
    startDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    endDate: {
      type: Date,
      required: true,
    },
    rentAmountPerUnit: {
      type: Number,
      required: true,
      default: 0,
    },
    totalRentAmount: {
      type: Number,
      required: true,
      default: 0,
    },
    securityDeposit: {
      type: Number,
      default: 0,
    },
    depositStatus: {
      type: String,
      enum: ['pending', 'paid', 'held', 'refunded', 'forfeited'],
      default: 'pending',
    },
    customer: {
      name: { type: String, default: '' },
      email: { type: String, default: '' },
      phone: { type: String, default: '' },
      address: { type: String, default: '' },
      city: { type: String, default: 'Doha' },
      state: { type: String, default: 'Doha' },
      postalCode: { type: String, default: 'Doha' },
      country: { type: String, default: 'Qatar' },
    },
    kycStatus: {
      type: String,
      enum: ['pending', 'verified', 'rejected'],
      default: 'pending',
    },
    kycDetails: {
      documentType: { type: String, default: 'Qatar ID (QID)' },
      documentNumber: { type: String, default: '' },
      purpose: { type: String, default: 'Personal Use' },
      documentFile: { type: String, default: '' },
    },
    paymentMethod: {
      type: String,
      default: 'Cash on Delivery',
    },
    rentalStatus: {
      type: String,
      enum: [
        'pending',
        'requested',
        'approved',
        'active',
        'return_requested',
        'returned',
        'overdue',
        'cancelled',
        'rejected',
      ],
      default: 'pending',
      index: true,
    },
    serialNumber: {
      type: String,
      default: '',
      trim: true,
    },
    deliveryMethod: {
      type: String,
      default: 'Free Doorstep Delivery & Setup',
    },
    notes: {
      type: String,
      default: '',
    },
    trackingTimeline: [
      {
        status: { type: String, default: '' },
        title: { type: String, default: '' },
        description: { type: String, default: '' },
        timestamp: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  }
);

rentalSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Rental', rentalSchema);
