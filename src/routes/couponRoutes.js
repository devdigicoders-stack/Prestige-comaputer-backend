const express = require('express');
const router = express.Router();
const {
  validateCoupon,
  getActiveCoupons,
  getAllCoupons,
  getCouponById,
  createCoupon,
  updateCoupon,
  toggleCouponStatus,
  deleteCoupon,
} = require('../controllers/couponController');
const { protect, authorize } = require('../middlewares/authMiddleware');

// Public route to get active coupons & validate at checkout
router.get('/active', getActiveCoupons);
router.post('/validate', validateCoupon);

// Admin & Manager protected routes
router.get('/', protect, authorize('admin', 'manager'), getAllCoupons);
router.post('/', protect, authorize('admin', 'manager'), createCoupon);
router.get('/:id', protect, authorize('admin', 'manager'), getCouponById);
router.put('/:id', protect, authorize('admin', 'manager'), updateCoupon);
router.patch('/:id/toggle', protect, authorize('admin', 'manager'), toggleCouponStatus);
router.delete('/:id', protect, authorize('admin'), deleteCoupon);

module.exports = router;
