const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const Review = require('../models/Review');
const Product = require('../models/Product');
const Order = require('../models/Order');

/* ─────────────────────────── helpers ──────────────────────────── */

function getAvatarSeed(name) {
  // Simple seed from first letters of name
  return (name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

async function checkVerifiedBuyer(userId, productId) {
  if (!userId) return false;
  try {
    const order = await Order.findOne({
      user: userId,
      'items.product': productId,
      status: { $in: ['Delivered', 'Completed'] },
    });
    return !!order;
  } catch {
    return false;
  }
}

/* ─────────────────────────── PUBLIC ───────────────────────────── */

/**
 * GET /api/v1/reviews/product/:productId
 * Fetch approved reviews for a product (paginated)
 */
exports.getProductReviews = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(50, parseInt(req.query.limit) || 10);
  const skip = (page - 1) * limit;
  const sort = req.query.sort || '-createdAt'; // newest first

  const filter = { product: productId, status: 'approved' };

  const [reviews, total] = await Promise.all([
    Review.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Review.countDocuments(filter),
  ]);

  // Rating breakdown
  const breakdown = await Review.aggregate([
    { $match: filter },
    { $group: { _id: '$rating', count: { $sum: 1 } } },
    { $sort: { _id: -1 } },
  ]);

  res.json({
    success: true,
    data: {
      reviews,
      total,
      page,
      pages: Math.ceil(total / limit),
      ratingBreakdown: breakdown,
    },
  });
});

/**
 * GET /api/v1/reviews/testimonials
 * Fetch featured approved reviews for homepage testimonials
 * Admin marks isFeatured=true to show on homepage
 */
exports.getTestimonials = asyncHandler(async (req, res) => {
  const limit = Math.min(20, parseInt(req.query.limit) || 6);

  // Only show admin-featured approved reviews on homepage
  const reviews = await Review.find({ status: 'approved', isFeatured: true })
    .sort({ helpfulCount: -1, rating: -1, createdAt: -1 })
    .limit(limit)
    .lean();

  res.json({ success: true, data: reviews });
});

/**
 * POST /api/v1/reviews
 * Submit a new review (logged in user OR guest with name/email)
 */
exports.createReview = asyncHandler(async (req, res) => {
  const { productId, rating, title, body, userName, userEmail } = req.body;

  if (!productId) throw new ApiError(400, 'productId is required');
  if (!rating || rating < 1 || rating > 5) throw new ApiError(400, 'Rating must be between 1 and 5');
  if (!body || body.trim().length < 10) throw new ApiError(400, 'Review must be at least 10 characters');

  const product = await Product.findById(productId);
  if (!product) throw new ApiError(404, 'Product not found');

  // Determine reviewer identity
  const reviewerName = req.user
    ? req.user.name || req.user.firstName || 'User'
    : (userName || '').trim();
  if (!reviewerName) throw new ApiError(400, 'Reviewer name is required');

  const reviewerEmail = req.user ? req.user.email : (userEmail || '').trim();

  // Check for duplicate (logged-in user)
  if (req.user) {
    const existing = await Review.findOne({ product: productId, user: req.user._id });
    if (existing) {
      throw new ApiError(409, 'You have already reviewed this product. You can edit your existing review.');
    }
  }

  const isVerifiedBuyer = req.user ? await checkVerifiedBuyer(req.user._id, productId) : false;

  // Auto-approve if verified buyer, otherwise pending for admin
  const status = isVerifiedBuyer ? 'approved' : 'pending';

  const review = await Review.create({
    product: productId,
    productName: product.name || product.title,
    user: req.user?._id || undefined,
    userName: reviewerName,
    userEmail: reviewerEmail,
    rating: Number(rating),
    title: (title || '').trim(),
    body: body.trim(),
    isVerifiedBuyer,
    status,
    avatarSeed: getAvatarSeed(reviewerName),
  });

  res.status(201).json({
    success: true,
    message: isVerifiedBuyer
      ? 'Review published! Thank you for your feedback.'
      : 'Review submitted! It will appear after admin approval.',
    data: review,
    isVerifiedBuyer,
  });
});

/**
 * PATCH /api/v1/reviews/:id/helpful
 * Mark a review as helpful (+1 vote)
 */
exports.markHelpful = asyncHandler(async (req, res) => {
  const review = await Review.findByIdAndUpdate(
    req.params.id,
    { $inc: { helpfulCount: 1 } },
    { new: true }
  );
  if (!review) throw new ApiError(404, 'Review not found');
  res.json({ success: true, data: { helpfulCount: review.helpfulCount } });
});

/* ─────────────────────────── ADMIN ────────────────────────────── */

/**
 * GET /api/v1/reviews/admin
 * List all reviews with filters: status, productId, page, limit
 */
exports.adminGetReviews = asyncHandler(async (req, res) => {
  const { status, productId, featured, page: p, limit: l } = req.query;
  const page = Math.max(1, parseInt(p) || 1);
  const limit = Math.min(100, parseInt(l) || 20);
  const skip = (page - 1) * limit;

  const filter = {};
  if (status && status !== 'all') filter.status = status;
  if (productId) filter.product = productId;
  if (featured === 'true') filter.isFeatured = true;

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate('product', 'name slug image')
      .populate('user', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter),
  ]);

  const counts = await Review.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const statusCounts = { all: 0, pending: 0, approved: 0, rejected: 0 };
  counts.forEach((c) => {
    statusCounts[c._id] = c.count;
    statusCounts.all += c.count;
  });

  res.json({
    success: true,
    data: {
      reviews,
      total,
      page,
      pages: Math.ceil(total / limit),
      statusCounts,
    },
  });
});

/**
 * PATCH /api/v1/reviews/admin/:id
 * Approve / reject / feature a review
 */
exports.adminUpdateReview = asyncHandler(async (req, res) => {
  const { status, isFeatured, adminNote } = req.body;

  const update = {};
  if (status) update.status = status;
  if (isFeatured !== undefined) update.isFeatured = isFeatured;
  if (adminNote !== undefined) update.adminNote = adminNote;

  const review = await Review.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!review) throw new ApiError(404, 'Review not found');

  res.json({ success: true, data: review, message: 'Review updated successfully' });
});

/**
 * DELETE /api/v1/reviews/admin/:id
 * Permanently delete a review
 */
exports.adminDeleteReview = asyncHandler(async (req, res) => {
  const review = await Review.findByIdAndDelete(req.params.id);
  if (!review) throw new ApiError(404, 'Review not found');
  res.json({ success: true, message: 'Review deleted successfully' });
});
