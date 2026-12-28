const Notification = require('../models/Notification');
const User = require('../models/User');
const DeviceToken = require('../models/DeviceToken');
const { sendPushToTokens } = require('./firebaseAdmin');

const STATUS_MESSAGES = {
  Confirmed: (order) =>
    `Your order #${order.orderNumber} has been confirmed and received by our Doha store.`,
  Processing: (order) =>
    `Our team is preparing and testing items for order #${order.orderNumber}.`,
  Shipped: (order) =>
    `Order #${order.orderNumber} has been dispatched${order.courier ? ` via ${order.courier}` : ''}${order.trackingNumber ? ` (Tracking: ${order.trackingNumber})` : ''}.`,
  'Ready for Collection': (order) =>
    `Order #${order.orderNumber} is ready for pickup at Al-Mirqab Mall Showroom, Doha.`,
  'Out for Delivery': (order) =>
    `Order #${order.orderNumber} is out for delivery to your address in Qatar.`,
  Delivered: (order) =>
    `Order #${order.orderNumber} has been delivered. Thank you for shopping with Prestige Computers!`,
  Cancelled: (order) =>
    `Order #${order.orderNumber} has been cancelled. Contact our team if you need assistance.`,
};

/**
 * Resolve recipient user ID from an order document or customer email.
 */
async function resolveOrderRecipient(order) {
  let userId = order?.user || null;
  const email = (order?.customer?.email || order?.shippingAddress?.email || '').trim().toLowerCase();

  if (!userId && email) {
    const matched = await User.findOne({ email }).select('_id').lean();
    if (matched?._id) userId = matched._id;
  }

  return { userId, email };
}

/**
 * Save or link an FCM token in both DeviceToken collection and User.fcmTokens.
 */
async function saveUserFcmToken({ userId = null, email = '', fcmToken = '', userAgent = '' }) {
  try {
    const cleanToken = String(fcmToken || '').trim();
    if (!cleanToken || cleanToken.length < 15) return false;

    const cleanEmail = String(email || '').trim().toLowerCase();
    const updateFields = {
      token: cleanToken,
      userAgent: String(userAgent || '').slice(0, 300),
      lastSeenAt: new Date(),
    };
    if (userId) updateFields.user = userId;
    if (cleanEmail) updateFields.email = cleanEmail;

    await DeviceToken.findOneAndUpdate(
      { token: cleanToken },
      { $set: updateFields },
      { upsert: true, new: true }
    );

    if (userId) {
      await User.findByIdAndUpdate(userId, {
        $addToSet: { fcmTokens: cleanToken },
      });
    }

    return true;
  } catch (err) {
    console.error('Failed to save user FCM token:', err.message);
    return false;
  }
}

/**
 * Dispatch FCM Web Push notification matching the Notification document's audience.
 */
async function dispatchPushForNotification(notif) {
  try {
    if (!notif) return;
    let tokenFilter = {};
    let userFilter = { isActive: { $ne: false }, 'fcmTokens.0': { $exists: true } };

    if (!notif.isGlobal) {
      const clauses = [];
      const userClauses = [];
      if (notif.user) {
        clauses.push({ user: notif.user });
        userClauses.push({ _id: notif.user });
      }
      if (notif.recipientEmail) {
        const cleanEmail = String(notif.recipientEmail).toLowerCase();
        clauses.push({ email: cleanEmail });
        userClauses.push({ email: cleanEmail });
      }
      if (clauses.length === 0) return;
      tokenFilter = { $or: clauses };
      userFilter = { ...userFilter, $or: userClauses };
    }

    const [docs, usersWithTokens] = await Promise.all([
      DeviceToken.find(tokenFilter).select('token').lean(),
      User.find(userFilter).select('fcmTokens').lean(),
    ]);

    const tokens = [
      ...docs.map((d) => d.token),
      ...usersWithTokens.flatMap((u) => (Array.isArray(u.fcmTokens) ? u.fcmTokens : [])),
    ].filter(Boolean);

    if (tokens.length === 0) return;

    await sendPushToTokens({
      tokens,
      title: notif.title,
      body: notif.message,
      link: notif.link || '/profile?tab=notifications',
    });
  } catch (err) {
    console.error('Failed to dispatch FCM push:', err.message);
  }
}

/**
 * Notify all Admin / Manager users via FCM when a new customer order is placed.
 */
async function createAdminNewOrderNotification(order) {
  try {
    if (!order?.orderNumber) return null;
    const admins = await User.find({
      role: { $in: ['admin', 'manager'] },
      isActive: { $ne: false },
    })
      .select('_id fcmTokens')
      .lean();

    if (!admins.length) return null;

    const adminIds = admins.map((a) => a._id);
    const adminDeviceDocs = await DeviceToken.find({ user: { $in: adminIds } })
      .select('token')
      .lean();

    const tokens = [
      ...adminDeviceDocs.map((d) => d.token),
      ...admins.flatMap((a) => (Array.isArray(a.fcmTokens) ? a.fcmTokens : [])),
    ].filter(Boolean);

    if (tokens.length === 0) return null;

    const adminBase = (process.env.ADMIN_URL || 'http://localhost:5173').replace(/\/$/, '');
    const customerName = order.customer?.name || 'Customer';
    const totalAmount = Number(order.totalPrice || 0).toLocaleString('en-US');

    return await sendPushToTokens({
      tokens,
      title: `New Order #${order.orderNumber}`,
      body: `${customerName} placed an order worth QAR ${totalAmount}.`,
      link: `${adminBase}/orders`,
    });
  } catch (err) {
    console.error('Failed to notify admins for new order:', err.message);
    return null;
  }
}

/**
 * Create an order status or placement notification for a customer.
 */
async function createOrderNotification(order, statusLabel, isNewOrder = false) {
  try {
    if (!order?.orderNumber) return null;
    const { userId, email } = await resolveOrderRecipient(order);
    if (!userId && !email) return null;

    const status = statusLabel || order.orderStatus || 'Confirmed';
    const buildMsg = STATUS_MESSAGES[status];
    const message = buildMsg
      ? buildMsg(order)
      : `Status for order #${order.orderNumber} has been updated to ${status}.`;

    const title = isNewOrder
      ? `Order Placed — #${order.orderNumber}`
      : `Order #${order.orderNumber}: ${status}`;

    const notif = await Notification.create({
      user: userId,
      recipientEmail: email,
      isGlobal: false,
      type: 'order',
      title,
      message,
      link: '/profile?tab=orders',
      metadata: {
        orderId: order._id,
        orderNumber: order.orderNumber,
        orderStatus: status,
        totalPrice: order.totalPrice,
      },
    });

    await dispatchPushForNotification(notif);
    return notif;
  } catch (err) {
    console.error('Failed to create order notification:', err.message);
    return null;
  }
}

/**
 * Broadcast a notification to all customers when a new active product is added.
 */
async function createNewProductNotification(product) {
  try {
    if (!product || product.status !== 'Active' || product.type === 'Rent Only') {
      return null;
    }

    const priceText = Number(product.price) > 0
      ? ` starting at QAR ${Number(product.price).toLocaleString('en-US')}`
      : '';
    const categoryText = product.categoryName ? `${product.categoryName} ` : '';

    const notif = await Notification.create({
      user: null,
      isGlobal: true,
      type: 'product',
      title: `New Product Added: ${product.name}`,
      message: `Explore our latest ${categoryText}arrival — ${product.name}${priceText}.`,
      link: `/products/${product.slug || product._id}`,
      metadata: {
        productId: product._id,
        productSlug: product.slug || '',
        productName: product.name,
        price: product.price,
      },
    });

    await dispatchPushForNotification(notif);
    return notif;
  } catch (err) {
    console.error('Failed to create product notification:', err.message);
    return null;
  }
}

module.exports = {
  saveUserFcmToken,
  createOrderNotification,
  createNewProductNotification,
  createAdminNewOrderNotification,
  dispatchPushForNotification,
};
