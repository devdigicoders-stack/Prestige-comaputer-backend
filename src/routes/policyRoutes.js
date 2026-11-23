const express = require('express');
const router = express.Router();
const {
  getAllPolicies,
  getPolicyBySlug,
  updatePolicy,
  createPolicy,
  deletePolicy,
} = require('../controllers/policyController');
const { protect, authorize, optionalProtect } = require('../middlewares/authMiddleware');

// Public route to list all published policies
router.get('/', optionalProtect, getAllPolicies);

// Public route to get single policy by slug (e.g. /terms, /privacy, /refund-policy)
router.get('/:slug', getPolicyBySlug);

// Admin-only management routes
router.put('/:slug', protect, authorize('admin'), updatePolicy);
router.post('/', protect, authorize('admin'), createPolicy);
router.delete('/:id', protect, authorize('admin'), deletePolicy);

module.exports = router;
