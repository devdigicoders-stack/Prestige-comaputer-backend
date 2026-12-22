const express = require('express');
const router = express.Router();
const {
  createOrder,
  getAllOrders,
  getOrderById,
  trackOrderPublic,
  getMyOrders,
  updateOrderStatus,
  deleteOrder,
} = require('../controllers/orderController');
const { protect, optionalProtect, authorize } = require('../middlewares/authMiddleware');

// Public tracking route (Zero auth required)
router.get('/track/:orderNumber', trackOrderPublic);

// Customer order routes - STRICTLY REQUIRES USER LOGIN
router.post('/', optionalProtect, createOrder);
router.get('/my-orders', protect, getMyOrders);

// Admin-only management routes
router.get('/', protect, authorize('admin'), getAllOrders);
router.get('/:id', protect, getOrderById);
router.put('/:id/status', protect, authorize('admin'), updateOrderStatus);
router.delete('/:id', protect, authorize('admin'), deleteOrder);

module.exports = router;
