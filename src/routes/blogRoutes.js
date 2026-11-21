const express = require('express');
const router = express.Router();
const {
  getBlogs, getBlogBySlug,
  adminGetBlogs, adminGetBlogById, createBlog, updateBlog, deleteBlog,
} = require('../controllers/blogController');
const { protect, authorize } = require('../middlewares/authMiddleware');

// Admin routes first (more specific)
router.get('/admin/all', protect, authorize('admin', 'manager'), adminGetBlogs);
router.get('/admin/:id', protect, authorize('admin', 'manager'), adminGetBlogById);
router.post('/admin', protect, authorize('admin', 'manager'), createBlog);
router.put('/admin/:id', protect, authorize('admin', 'manager'), updateBlog);
router.delete('/admin/:id', protect, authorize('admin', 'manager'), deleteBlog);

// Public routes (less specific)
router.get('/', getBlogs);
router.get('/:slug', getBlogBySlug);

module.exports = router;
