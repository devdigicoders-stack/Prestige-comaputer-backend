const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Review must belong to a product'],
    },
    productName: { type: String, default: '' }, // denormalized for fast testimonial queries
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false, // allow guest reviews too
    },
    userName: {
      type: String,
      required: [true, 'Reviewer name is required'],
      trim: true,
      maxlength: [80, 'Name cannot exceed 80 characters'],
    },
    userEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Rating must be at least 1'],
      max: [5, 'Rating cannot exceed 5'],
    },
    title: {
      type: String,
      trim: true,
      maxlength: [120, 'Review title cannot exceed 120 characters'],
      default: '',
    },
    body: {
      type: String,
      required: [true, 'Review text is required'],
      trim: true,
      maxlength: [2000, 'Review cannot exceed 2000 characters'],
    },
    // is this person a verified buyer? checked via Order collection
    isVerifiedBuyer: {
      type: Boolean,
      default: false,
    },
    // admin approval gate
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    // show on homepage testimonial carousel
    isFeatured: {
      type: Boolean,
      default: false,
    },
    // admin notes
    adminNote: {
      type: String,
      default: '',
    },
    // helpful votes
    helpfulCount: {
      type: Number,
      default: 0,
    },
    // avatar color seed for SVG avatar
    avatarSeed: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// One review per user per product
reviewSchema.index({ product: 1, user: 1 }, { unique: false });
reviewSchema.index({ status: 1, isFeatured: 1, createdAt: -1 });
reviewSchema.index({ product: 1, status: 1, createdAt: -1 });

// After saving a review, recalculate product aggregate rating
reviewSchema.post('save', async function () {
  await recalcProductRating(this.product);
});

reviewSchema.post('findOneAndUpdate', async function (doc) {
  if (doc) await recalcProductRating(doc.product);
});

reviewSchema.post('findOneAndDelete', async function (doc) {
  if (doc) await recalcProductRating(doc.product);
});

async function recalcProductRating(productId) {
  try {
    const Review = mongoose.model('Review');
    const Product = mongoose.model('Product');
    const stats = await Review.aggregate([
      { $match: { product: productId, status: 'approved' } },
      {
        $group: {
          _id: '$product',
          avgRating: { $avg: '$rating' },
          count: { $sum: 1 },
        },
      },
    ]);
    if (stats.length > 0) {
      await Product.findByIdAndUpdate(productId, {
        rating: Math.round(stats[0].avgRating * 10) / 10,
        reviewCount: stats[0].count,
        numReviews: stats[0].count,
      });
    }
  } catch (err) {
    console.warn('Could not recalculate product rating:', err.message);
  }
}

const Review = mongoose.model('Review', reviewSchema);
module.exports = Review;
