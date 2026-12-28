const express = require('express');
const router = express.Router();
const {
  getCategories,
  getCategoryById,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  deleteCategory,
} = require('../controllers/categoryController');
const { protect, authorize } = require('../middlewares/authMiddleware');
const { uploadMemory } = require('../middlewares/uploadMiddleware');

// Public category routes
router.get('/', getCategories);
router.get('/slug/:slug', getCategoryBySlug);
router.get('/:id', getCategoryById);

// Admin-protected category routes (with dynamic Base64 image upload)
router.post(
  '/',
  protect,
  authorize('admin', 'manager'),
  uploadMemory.single('image'),
  createCategory
);

router.put(
  '/:id',
  protect,
  authorize('admin', 'manager'),
  uploadMemory.single('image'),
  updateCategory
);

router.delete(
  '/:id',
  protect,
  authorize('admin', 'manager'),
  deleteCategory
);

module.exports = router;
