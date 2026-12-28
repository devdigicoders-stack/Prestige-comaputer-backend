const express = require('express');
const router = express.Router();
const {
  getMyNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteMyNotification,
  adminGetNotifications,
  adminSendNotification,
  adminDeleteNotification,
  registerFcmToken,
  unregisterFcmToken,
} = require('../controllers/notificationController');
const { protect, optionalProtect, authorize } = require('../middlewares/authMiddleware');

// Public/Optional-auth FCM device token registration
router.post('/fcm-token', optionalProtect, registerFcmToken);
router.delete('/fcm-token', optionalProtect, unregisterFcmToken);

// Admin notification management routes
router.get('/admin', protect, authorize('admin'), adminGetNotifications);
router.post('/admin', protect, authorize('admin'), adminSendNotification);
router.delete('/admin/:id', protect, authorize('admin'), adminDeleteNotification);

// Customer notification inbox routes
router.get('/', protect, getMyNotifications);
router.get('/unread-count', protect, getUnreadCount);
router.patch('/read-all', protect, markAllAsRead);
router.patch('/:id/read', protect, markAsRead);
router.delete('/:id', protect, deleteMyNotification);

module.exports = router;
