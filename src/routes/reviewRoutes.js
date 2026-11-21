const express = require('express');
const router = express.Router();
const {
  getProductReviews,
  getTestimonials,
  createReview,
  markHelpful,
  adminGetReviews,
  adminUpdateReview,
  adminDeleteReview,
} = require('../controllers/reviewController');
const { protect, authorize, optionalProtect } = require('../middlewares/authMiddleware');

// ── Public ──────────────────────────────────────────────────────
router.get('/testimonials', getTestimonials);
router.get('/product/:productId', getProductReviews);
router.patch('/:id/helpful', markHelpful);

// Logged-in or guest can submit
router.post('/', optionalProtect, createReview);

// ── Admin ────────────────────────────────────────────────────────
router.get('/admin', protect, authorize('admin'), adminGetReviews);
router.patch('/admin/:id', protect, authorize('admin'), adminUpdateReview);
router.delete('/admin/:id', protect, authorize('admin'), adminDeleteReview);

module.exports = router;
