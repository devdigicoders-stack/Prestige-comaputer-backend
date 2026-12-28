const express = require('express');
const router = express.Router();
const {
  register,
  login,
  getMe,
  updateProfile,
  changePassword,
  forgotPassword,
  verifyResetCode,
  resetPassword,
  getUserAddresses,
  addUserAddress,
  updateUserAddress,
  deleteUserAddress,
  getPaymentMethods,
  addPaymentMethod,
  deletePaymentMethod,
  updateNotificationPreferences,
  getWishlist,
  syncWishlist,
  toggleWishlistItem,
  logout,
} = require('../controllers/authController');
const { protect } = require('../middlewares/authMiddleware');
const { uploadMemory } = require('../middlewares/uploadMiddleware');

router.post('/register', uploadMemory.single('avatar'), register);
router.post('/login', login);
router.post('/forgot-password', forgotPassword);
router.post('/verify-reset-code', verifyResetCode);
router.post('/reset-password', resetPassword);
router.post('/logout', protect, logout);
router.get('/me', protect, getMe);
router.put('/profile', protect, uploadMemory.single('avatar'), updateProfile);
router.put('/change-password', protect, changePassword);

// Address Management in Database (Protected)
router.get('/addresses', protect, getUserAddresses);
router.post('/addresses', protect, addUserAddress);
router.put('/addresses/:id', protect, updateUserAddress);
router.delete('/addresses/:id', protect, deleteUserAddress);

// Payment Methods (Protected)
router.get('/payment-methods', protect, getPaymentMethods);
router.post('/payment-methods', protect, addPaymentMethod);
router.delete('/payment-methods/:id', protect, deletePaymentMethod);

// Notification Preferences (Protected)
router.put('/notifications', protect, updateNotificationPreferences);

// Wishlist (Protected)
router.get('/wishlist', protect, getWishlist);
router.put('/wishlist', protect, syncWishlist);
router.post('/wishlist/toggle', protect, toggleWishlistItem);

module.exports = router;
