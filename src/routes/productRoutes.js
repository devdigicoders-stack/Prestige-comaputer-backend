const express = require('express');
const router = express.Router();
const {
  getProducts,
  getFeaturedProducts,
  getLatestProducts,
  getProductByIdOrSlug,
  createProduct,
  updateProduct,
  toggleProductStatus,
  adjustProductStock,
  getProductStockHistory,
  deleteProduct,
  bulkDeleteProducts,
} = require('../controllers/productController');
const { protect, authorize } = require('../middlewares/authMiddleware');
const { uploadMemory } = require('../middlewares/uploadMiddleware');

// Public routes
router.get('/', getProducts);
router.get('/featured', getFeaturedProducts);
router.get('/latest', getLatestProducts);
router.get('/:id', getProductByIdOrSlug);
router.get('/slug/:id', getProductByIdOrSlug);

// Admin-only management routes
router.post('/', protect, authorize('admin'), uploadMemory.array('images', 5), createProduct);
router.put('/:id', protect, authorize('admin'), uploadMemory.array('images', 5), updateProduct);
router.patch('/:id/status', protect, authorize('admin'), toggleProductStatus);
router.post('/:id/adjust-stock', protect, authorize('admin'), adjustProductStock);
router.get('/:id/stock-history', protect, authorize('admin'), getProductStockHistory);
router.delete('/:id', protect, authorize('admin'), deleteProduct);
router.post('/bulk-delete', protect, authorize('admin'), bulkDeleteProducts);

module.exports = router;