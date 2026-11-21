const express = require('express');
const router = express.Router();
const {
  adminRegister,
  adminLogin,
  getAdminProfile,
  updateAdminProfile,
  changeAdminPassword,
} = require('../controllers/adminAuthController');
const { protect, authorize } = require('../middlewares/authMiddleware');
const upload = require('../middlewares/uploadMiddleware');

// Public Admin Auth Routes
router.post('/register', adminRegister);
router.post('/login', adminLogin);

// Protected Admin Auth Routes
router.get('/profile', protect, authorize('admin', 'manager'), getAdminProfile);
router.put(
  '/profile',
  protect,
  authorize('admin', 'manager'),
  upload.single('avatar'),
  updateAdminProfile
);
router.put(
  '/change-password',
  protect,
  authorize('admin', 'manager'),
  changeAdminPassword
);

module.exports = router;
