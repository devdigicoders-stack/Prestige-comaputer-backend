const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const User = require('../models/User');
const DeviceToken = require('../models/DeviceToken');
const {
  dispatchPushForNotification,
  saveUserFcmToken,
} = require('../utils/notificationHelper');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

function buildCustomerVisibilityFilter(user) {
  const email = (user.email || '').trim().toLowerCase();
  const audienceClauses = [{ user: user._id }, { isGlobal: true }];
  if (email) {
    audienceClauses.push({ recipientEmail: email });
  }

  return {
    $or: audienceClauses,
    deletedBy: { $ne: user._id },
  };
}

function serializeForCustomer(doc, userIdStr) {
  const readBy = Array.isArray(doc.readBy) ? doc.readBy : [];
  const isRead = readBy.some((id) => String(id) === userIdStr);
  return {
    _id: doc._id,
    type: doc.type || 'admin',
    title: doc.title,
    message: doc.message,
    link: doc.link || '',
    isGlobal: Boolean(doc.isGlobal),
    isRead,
    metadata: doc.metadata || {},
    createdAt: doc.createdAt,
  };
}

/**
 * @desc    Get current user's notifications & unread count
 * @route   GET /api/v1/notifications
 * @access  Private
 */
const getMyNotifications = asyncHandler(async (req, res) => {
  const { type = 'all', limit = 50 } = req.query;
  const userIdStr = String(req.user._id);
  const baseFilter = buildCustomerVisibilityFilter(req.user);

  const query = { ...baseFilter };
  if (['order', 'product', 'admin', 'promo'].includes(type)) {
    query.type = type;
  } else if (type === 'unread') {
    query.readBy = { $ne: req.user._id };
  }

  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));

  const [rows, unreadCount] = await Promise.all([
    Notification.find(query)
      .sort({ createdAt: -1 })
      .limit(limitNum)
      .lean(),
    Notification.countDocuments({
      ...baseFilter,
      readBy: { $ne: req.user._id },
    }),
  ]);

  const notifications = rows.map((doc) => serializeForCustomer(doc, userIdStr));

  return ApiResponse.success(
    res,
    { notifications, unreadCount },
    'Notifications fetched successfully'
  );
});

/**
 * @desc    Get lightweight unread count for navbar/sidebar badge
 * @route   GET /api/v1/notifications/unread-count
 * @access  Private
 */
const getUnreadCount = asyncHandler(async (req, res) => {
  const baseFilter = buildCustomerVisibilityFilter(req.user);
  const unreadCount = await Notification.countDocuments({
    ...baseFilter,
    readBy: { $ne: req.user._id },
  });

  return ApiResponse.success(res, { unreadCount }, 'Unread count fetched');
});

/**
 * @desc    Mark a single notification as read for current user
 * @route   PATCH /api/v1/notifications/:id/read
 * @access  Private
 */
const markAsRead = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid notification ID');
  }

  const filter = {
    _id: id,
    ...buildCustomerVisibilityFilter(req.user),
  };

  const updated = await Notification.findOneAndUpdate(
    filter,
    { $addToSet: { readBy: req.user._id } },
    { new: true }
  ).lean();

  if (!updated) {
    throw new ApiError(404, 'Notification not found');
  }

  return ApiResponse.success(
    res,
    serializeForCustomer(updated, String(req.user._id)),
    'Notification marked as read'
  );
});

/**
 * @desc    Mark all visible notifications as read for current user
 * @route   PATCH /api/v1/notifications/read-all
 * @access  Private
 */
const markAllAsRead = asyncHandler(async (req, res) => {
  const baseFilter = buildCustomerVisibilityFilter(req.user);
  await Notification.updateMany(
    { ...baseFilter, readBy: { $ne: req.user._id } },
    { $addToSet: { readBy: req.user._id } }
  );

  return ApiResponse.success(res, { unreadCount: 0 }, 'All notifications marked as read');
});

/**
 * @desc    Hide or delete a notification for current user
 * @route   DELETE /api/v1/notifications/:id
 * @access  Private
 */
const deleteMyNotification = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid notification ID');
  }

  const filter = {
    _id: id,
    ...buildCustomerVisibilityFilter(req.user),
  };

  const notification = await Notification.findOne(filter);
  if (!notification) {
    throw new ApiError(404, 'Notification not found');
  }

  if (!notification.isGlobal && notification.user && String(notification.user) === String(req.user._id)) {
    await Notification.deleteOne({ _id: notification._id });
  } else {
    await Notification.updateOne(
      { _id: notification._id },
      { $addToSet: { deletedBy: req.user._id, readBy: req.user._id } }
    );
  }

  return ApiResponse.success(res, null, 'Notification removed');
});

/**
 * @desc    Admin: list all sent & auto-generated notifications
 * @route   GET /api/v1/notifications/admin
 * @access  Private/Admin
 */
const adminGetNotifications = asyncHandler(async (req, res) => {
  const { type = 'All', search = '', page = 1, limit = 20 } = req.query;

  const query = {};
  if (type && type !== 'All') {
    query.type = type.toLowerCase();
  }

  if (search && search.trim()) {
    const regex = new RegExp(search.trim(), 'i');
    query.$or = [
      { title: regex },
      { message: regex },
      { recipientEmail: regex },
    ];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;

  const [notifications, total, orderAlerts, productAlerts, adminMessages] = await Promise.all([
    Notification.find(query)
      .populate('user', 'name email phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Notification.countDocuments(query),
    Notification.countDocuments({ type: 'order' }),
    Notification.countDocuments({ type: 'product' }),
    Notification.countDocuments({ type: { $in: ['admin', 'promo'] } }),
  ]);

  return ApiResponse.success(
    res,
    {
      notifications,
      stats: {
        totalCount: orderAlerts + productAlerts + adminMessages,
        orderAlerts,
        productAlerts,
        adminMessages,
      },
      pagination: {
        currentPage: pageNum,
        totalPages: Math.ceil(total / limitNum) || 1,
        totalCount: total,
        pageSize: limitNum,
      },
    },
    'Admin notifications fetched successfully'
  );
});

/**
 * @desc    Admin: send a custom notification to all customers or selected customer
 * @route   POST /api/v1/notifications/admin
 * @access  Private/Admin
 */
const adminSendNotification = asyncHandler(async (req, res) => {
  const {
    target = 'all',
    userId = '',
    type = 'admin',
    title,
    message,
    link = '',
  } = req.body;

  if (!title || !title.trim()) {
    throw new ApiError(400, 'Notification title is required');
  }
  if (!message || !message.trim()) {
    throw new ApiError(400, 'Notification message is required');
  }

  const cleanType = ['admin', 'promo', 'product', 'order'].includes(type) ? type : 'admin';

  if (target === 'user') {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      throw new ApiError(400, 'Please select a valid customer');
    }

    const recipient = await User.findById(userId).select('_id email name').lean();
    if (!recipient) {
      throw new ApiError(404, 'Selected customer not found');
    }

    const created = await Notification.create({
      user: recipient._id,
      recipientEmail: (recipient.email || '').toLowerCase(),
      isGlobal: false,
      type: cleanType,
      title: title.trim(),
      message: message.trim(),
      link: (link || '').trim(),
      createdBy: req.user._id,
    });

    await dispatchPushForNotification(created);

    const populated = await Notification.findById(created._id)
      .populate('user', 'name email phone')
      .lean();

    return ApiResponse.created(res, populated, `Notification sent to ${recipient.name}`);
  }

  const broadcast = await Notification.create({
    user: null,
    isGlobal: true,
    type: cleanType,
    title: title.trim(),
    message: message.trim(),
    link: (link || '').trim(),
    createdBy: req.user._id,
  });

  await dispatchPushForNotification(broadcast);

  return ApiResponse.created(res, broadcast, 'Broadcast notification sent to all customers');
});

/**
 * @desc    Register or bind a browser FCM device token (supports guest visitors & logged-in users)
 * @route   POST /api/v1/notifications/fcm-token
 * @access  Public / Optional Auth
 */
const registerFcmToken = asyncHandler(async (req, res) => {
  const token = String(req.body?.token || '').trim();
  if (!token || token.length < 15) {
    throw new ApiError(400, 'A valid FCM registration token is required');
  }

  await saveUserFcmToken({
    userId: req.user?._id || null,
    email: req.user?.email || '',
    fcmToken: token,
    userAgent: req.get('user-agent'),
  });

  return ApiResponse.success(res, { registered: true }, 'FCM token registered successfully');
});

/**
 * @desc    Unregister an FCM device token
 * @route   DELETE /api/v1/notifications/fcm-token
 * @access  Public / Optional Auth
 */
const unregisterFcmToken = asyncHandler(async (req, res) => {
  const token = String(req.body?.token || '').trim();
  if (token) {
    await DeviceToken.deleteOne({ token });
    if (req.user?._id) {
      await User.findByIdAndUpdate(req.user._id, { $pull: { fcmTokens: token } });
    }
  }
  return ApiResponse.success(res, null, 'FCM token removed');
});

/**
 * @desc    Admin: delete notification record
 * @route   DELETE /api/v1/notifications/admin/:id
 * @access  Private/Admin
 */
const adminDeleteNotification = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid notification ID');
  }

  const deleted = await Notification.findByIdAndDelete(id);
  if (!deleted) {
    throw new ApiError(404, 'Notification not found');
  }

  return ApiResponse.success(res, null, 'Notification deleted permanently');
});

module.exports = {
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
};
