const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const addressSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true },
    phone: { type: String, trim: true },
    street: { type: String, trim: true },
    area: { type: String, trim: true, default: '' },
    zone: { type: String, trim: true, default: '' },
    building: { type: String, trim: true, default: '' },
    unit: { type: String, trim: true, default: '' },
    instructions: { type: String, trim: true, default: '' },
    city: { type: String, trim: true },
    state: { type: String, trim: true },
    postalCode: { type: String, trim: true },
    country: { type: String, default: 'Qatar', trim: true },
    type: { type: String, default: 'Home' },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true, timestamps: true }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Please provide your full name'],
      trim: true,
      maxlength: [60, 'Name cannot exceed 60 characters'],
    },
    email: {
      type: String,
      required: [true, 'Please provide your email address'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
        'Please provide a valid email address',
      ],
    },
    password: {
      type: String,
      required: [true, 'Please provide a password'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false, // Don't return password by default
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    segment: {
      type: String,
      enum: ['Regular', 'VIP', 'Corporate'],
      default: 'Regular',
    },
    kycStatus: {
      type: String,
      enum: ['Verified', 'Pending', 'Unverified'],
      default: 'Pending',
    },
    status: {
      type: String,
      enum: ['Active', 'Blocked'],
      default: 'Active',
    },
    role: {
      type: String,
      enum: ['customer', 'admin', 'manager'],
      default: 'customer',
    },
    avatar: {
      type: String,
      default: '',
    },
    gender: {
      type: String,
      default: 'Male',
    },
    dob: {
      type: String,
      default: '',
    },
    userType: {
      type: String,
      enum: ['Individual', 'Business', 'Institution'],
      default: 'Individual',
    },
    companyName: {
      type: String,
      default: '',
      trim: true,
    },
    gstin: {
      type: String,
      default: '',
      trim: true,
    },
    wishlist: [
      {
        type: mongoose.Schema.Types.Mixed, // product _id or slug string
      },
    ],
    paymentMethods: [
      {
        type: { type: String, default: 'upi' }, // upi | card
        handle: { type: String, default: '' },
        app: { type: String, default: 'Google Pay' },
        bank: { type: String, default: '' },
        cardType: { type: String, default: 'Debit Card' },
        brand: { type: String, default: 'VISA' },
        last4: { type: String, default: '' },
        exp: { type: String, default: '' },
        isDefault: { type: Boolean, default: false },
      },
    ],
    notificationPreferences: {
      orderUpdates: { type: Boolean, default: true },
      whatsappAlerts: { type: Boolean, default: true },
      rentalReminders: { type: Boolean, default: true },
      promotionalOffers: { type: Boolean, default: false },
      priceDropAlerts: { type: Boolean, default: true },
    },
    fcmTokens: {
      type: [String],
      default: [],
    },
    addresses: [addressSchema],
    isActive: {
      type: Boolean,
      default: true,
    },
    resetPasswordOtp: {
      type: String,
      select: false,
    },
    resetPasswordToken: {
      type: String,
      select: false,
    },
    resetPasswordExpire: {
      type: Date,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) {
    return next();
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Compare password helper method
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Generate 6-digit OTP & Token for Password Reset
userSchema.methods.getResetPasswordOtp = function () {
  const crypto = require('crypto');
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  this.resetPasswordOtp = crypto.createHash('sha256').update(otp).digest('hex');
  this.resetPasswordExpire = Date.now() + 15 * 60 * 1000; // 15 minutes validity
  return otp;
};

// Generate JWT token helper method
userSchema.methods.generateAuthToken = function () {
  return jwt.sign(
    { id: this._id, role: this.role },
    process.env.JWT_SECRET || 'secret',
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    }
  );
};

const User = mongoose.model('User', userSchema);

module.exports = User;
