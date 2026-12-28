const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: false,
    },
    productId: { type: String, default: '' },
    stockCode: { type: String, default: '' },
    name: { type: String, required: true },
    title: { type: String },
    image: { type: String, default: '' },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true, default: 1 },
    specs: { type: mongoose.Schema.Types.Mixed, default: '' },
    condition: { type: String, enum: ['', 'Brand-New', 'Pre-Owned'], default: '' },
  },
  { _id: false }
);

const timelineStepSchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    location: { type: String, default: 'Prestige Central Fulfillment' },
    timestamp: { type: Date, default: Date.now },
    completed: { type: Boolean, default: true },
    current: { type: Boolean, default: false },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    language: { type: String, enum: ['en', 'ar'], default: 'en' },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
    },
    customer: {
      name: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, required: true },
    },
    shippingAddress: {
      name: { type: String, default: '' },
      phone: { type: String, default: '' },
      street: { type: String, required: true },
      city: { type: String, required: true },
      state: { type: String, required: true },
      postalCode: { type: String, default: '' },
      country: { type: String, default: 'Qatar' },
      addressType: { type: String, default: 'Home' },
      area: { type: String, default: '' },
      zone: { type: String, default: '' },
      building: { type: String, default: '' },
      unit: { type: String, default: '' },
      instructions: { type: String, default: '' },
    },
    orderItems: [orderItemSchema],
    deliveryMethod: {
      type: String,
      enum: ['standard', 'express', 'pickup'],
      default: 'standard',
    },
    paymentMethod: {
      type: String,
      default: 'Credit / Debit Card',
    },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Paid', 'Failed', 'Refunded'],
      default: 'Pending',
    },
    orderStatus: {
      type: String,
      enum: [
        'Pending',
        'Confirmed',
        'Processing',
        'Ready for Collection',
        'Shipped',
        'Out for Delivery',
        'Delivered',
        'Cancelled',
      ],
      default: 'Confirmed',
    },
    itemsPrice: { type: Number, required: true, default: 0 },
    taxPrice: { type: Number, default: 0 },
    shippingPrice: { type: Number, default: 0 },
    discountPrice: { type: Number, default: 0 },
    couponCode: { type: String, default: '', trim: true, uppercase: true },
    coupon: {
      code: { type: String, default: '' },
      discountType: { type: String, default: '' },
      discountValue: { type: Number, default: 0 },
      description: { type: String, default: '' },
    },
    totalPrice: { type: Number, required: true, default: 0 },
    courier: { type: String, default: 'Prestige Express Logistics (Doha)' },
    trackingNumber: { type: String, default: '' },
    notes: { type: String, default: '' },
    isPaid: { type: Boolean, default: false },
    paidAt: { type: Date },
    isDelivered: { type: Boolean, default: false },
    deliveredAt: { type: Date },
    estimatedDelivery: { type: String, default: '' },
    timeline: [timelineStepSchema],
  },
  {
    timestamps: true,
  }
);

const Order = mongoose.model('Order', orderSchema);

module.exports = Order;
