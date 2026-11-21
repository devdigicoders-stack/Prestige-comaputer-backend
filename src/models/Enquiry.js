const mongoose = require('mongoose');

const enquirySchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      trim: true,
      lowercase: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        'Please enter a valid email address',
      ],
    },
    phone: {
      type: String,
      required: [true, 'Contact phone number is required'],
      trim: true,
      maxlength: [25, 'Phone number cannot exceed 25 characters'],
    },
    inquiryType: {
      type: String,
      trim: true,
      default: 'General Inquiry',
      enum: {
        values: [
          'General Inquiry',
          'Product Purchase',
          'Computer & Laptop Rental',
          'Bulk & Corporate Orders',
          'Technical Support',
          'Warranty & Repair',
          'Custom PC Build',
          'Other',
        ],
        message: '{VALUE} is not a valid inquiry type',
      },
    },
    subject: {
      type: String,
      required: [true, 'Subject is required'],
      trim: true,
      maxlength: [200, 'Subject cannot exceed 200 characters'],
    },
    message: {
      type: String,
      required: [true, 'Message content is required'],
      trim: true,
      maxlength: [4000, 'Message cannot exceed 4000 characters'],
    },
    status: {
      type: String,
      enum: ['New', 'In Progress', 'Resolved', 'Archived'],
      default: 'New',
    },
    adminNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Admin notes cannot exceed 2000 characters'],
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    ipAddress: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for fast searching & status filtering
enquirySchema.index({ status: 1, createdAt: -1 });
enquirySchema.index({ email: 1 });
enquirySchema.index({ fullName: 'text', subject: 'text', message: 'text' });

module.exports = mongoose.model('Enquiry', enquirySchema);
