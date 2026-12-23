const mongoose = require('mongoose');

const categoryOfferPdfSchema = new mongoose.Schema(
  {
    categorySlug: {
      type: String,
      required: true,
      unique: true,
      enum: ['gaming', 'pre-owned', 'business'],
      lowercase: true,
      trim: true,
    },
    categoryName: {
      type: String,
      required: true,
      trim: true,
    },
    pdfUrl: {
      type: String,
      required: true,
      trim: true,
    },
    fileName: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CategoryOfferPdf', categoryOfferPdfSchema);
