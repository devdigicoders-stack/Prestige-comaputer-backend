const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Payment = require('../models/Payment');
const Coupon = require('../models/Coupon');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { getDeliveryQuote } = require('../utils/deliveryRates');
const sendEmail = require('../utils/sendEmail');
const { isProductReadyForSale } = require('../utils/productEligibility');
const {
  createOrderNotification,
  createAdminNewOrderNotification,
} = require('../utils/notificationHelper');

const ORDER_STATUS_AR = {
  Confirmed: 'تم تأكيد الطلب',
  Processing: 'قيد التجهيز والفحص',
  Shipped: 'تم الشحن',
  'Ready for Collection': 'جاهز للاستلام من المعرض',
  'Out for Delivery': 'في طريقه للتوصيل',
  Delivered: 'تم التوصيل',
  Cancelled: 'تم إلغاء الطلب',
};

const PAYMENT_STATUS_AR = {
  Pending: 'قيد الانتظار',
  Paid: 'مدفوع',
  Refunded: 'مسترد',
  Failed: 'فشل الدفع',
};

const buildOrderEmail = (order, isStatusUpdate = false) => {
  const isAr = order?.language === 'ar';
  const baseUrl = process.env.CLIENT_URL || 'https://pcsdoha.net';
  const trackLink = `${baseUrl}/track-order?id=${encodeURIComponent(order.orderNumber)}&email=${encodeURIComponent(order.customer?.email || '')}`;
  const statusLabel = isAr ? (ORDER_STATUS_AR[order.orderStatus] || order.orderStatus) : order.orderStatus;
  const paymentLabel = isAr ? (PAYMENT_STATUS_AR[order.paymentStatus] || order.paymentStatus) : order.paymentStatus;
  const fulfilmentLabel = order.deliveryMethod === 'pickup'
    ? (isAr ? 'الاستلام من المعرض (مول المرقاب)' : 'Showroom pickup (Al Mirqab Mall)')
    : (isAr ? 'توصيل في قطر' : 'Qatar Delivery');

  const itemLines = (order.orderItems || [])
    .map((item) => `${item.name} × ${item.quantity} — QAR ${(Number(item.price) * Number(item.quantity)).toFixed(2)}`)
    .join('\n');

  if (isStatusUpdate) {
    return {
      subject: isAr
        ? `بريستيج كمبيوترز — تحديث الطلب ${order.orderNumber}: ${statusLabel}`
        : `Prestige Computers order ${order.orderNumber}: ${statusLabel}`,
      text: isAr
        ? `رقم الطلب: ${order.orderNumber}\nحالة الطلب: ${statusLabel}\nحالة الدفع: ${paymentLabel}\nطريقة الاستلام: ${fulfilmentLabel}\nالإجمالي: QAR ${Number(order.totalPrice || 0).toFixed(2)}\nتتبع الطلب: ${trackLink}`
        : `Order: ${order.orderNumber}\nStatus: ${statusLabel}\nPayment status: ${paymentLabel}\nFulfilment: ${fulfilmentLabel}\nTotal: QAR ${Number(order.totalPrice || 0).toFixed(2)}\nTrack: ${trackLink}`,
    };
  }

  return {
    subject: isAr
      ? `تأكيد طلب بريستيج كمبيوترز ${order.orderNumber}`
      : `Prestige Computers order ${order.orderNumber}`,
    text: isAr
      ? `رقم الطلب: ${order.orderNumber}\nحالة الطلب: ${statusLabel}\nحالة الدفع: ${paymentLabel}\nطريقة الاستلام: ${fulfilmentLabel}\n\nالمنتجات:\n${itemLines}\n\nالمجموع الفرعي: QAR ${Number(order.itemsPrice || 0).toFixed(2)}\nالخصم: QAR ${Number(order.discountPrice || 0).toFixed(2)}\nالتوصيل: QAR ${Number(order.shippingPrice || 0).toFixed(2)}\nالإجمالي: QAR ${Number(order.totalPrice || 0).toFixed(2)}\n\nتتبع الطلب: ${trackLink}`
      : `Order: ${order.orderNumber}\nStatus: ${statusLabel}\nPayment: ${paymentLabel}\nFulfilment: ${fulfilmentLabel}\n\nItems:\n${itemLines}\n\nSubtotal: QAR ${Number(order.itemsPrice || 0).toFixed(2)}\nDiscount: QAR ${Number(order.discountPrice || 0).toFixed(2)}\nDelivery: QAR ${Number(order.shippingPrice || 0).toFixed(2)}\nTotal: QAR ${Number(order.totalPrice || 0).toFixed(2)}\n\nTrack: ${trackLink}`,
  };
};

/**
 * Generate human-friendly estimated delivery date string (3-4 days from now)
 */
const getEstimatedDeliveryDate = (deliveryMethod = 'standard') => {
  const now = new Date();
  const daysToAdd = deliveryMethod === 'express' ? 1 : 2;
  now.setDate(now.getDate() + daysToAdd);
  return now.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

/**
 * Build standard 5-stage tracking timeline
 */
const buildInitialTimeline = (deliveryMethod = 'standard') => {
  return [
    {
      status: 'Confirmed',
      title: 'Order Confirmed',
      description: 'Order registered in our system and stock allocated from Doha warehouse.',
      location: 'Prestige Central Fulfillment (Al Mirqab Mall, Doha)',
      timestamp: new Date(),
      completed: true,
      current: true,
    },
    {
      status: 'Processing',
      title: 'Processing',
      description: 'Order is being prepared for dispatch.',
      location: 'Prestige Computers, Doha',
      timestamp: null,
      completed: false,
      current: false,
    },
    {
      status: 'Shipped',
      title: 'Dispatched',
      description: 'Order has been dispatched.',
      location: 'Qatar',
      timestamp: null,
      completed: false,
      current: false,
    },
    {
      status: 'Out for Delivery',
      title: 'Out for Delivery',
      description: 'Courier agent will arrive at your shipping address.',
      location: 'Qatar',
      timestamp: null,
      completed: false,
      current: false,
    },
    {
      status: 'Delivered',
      title: 'Delivered',
      description: 'Delivery status will be confirmed by the store.',
      location: 'Qatar',
      timestamp: null,
      completed: false,
      current: false,
    },
  ];
};

/**
 * @desc    Create a new customer order & automatically adjust product inventory stock
 * @route   POST /api/v1/orders
 * @access  Public / Optional Auth
 */
const createOrder = asyncHandler(async (req, res) => {
  const {
    orderItems,
    customer,
    shippingAddress,
    deliveryMethod = 'standard',
    paymentMethod = 'Credit / Debit Card',
    itemsPrice,
    taxPrice = 0,
    shippingPrice = 0,
    discountPrice = 0,
    couponCode = '',
    coupon = null,
    totalPrice,
    notes = '',
    language = 'en',
  } = req.body;

  const idempotencyKey = req.get('Idempotency-Key');
  if (!idempotencyKey || idempotencyKey.length > 200) {
    throw new ApiError(400, 'A valid Idempotency-Key header is required');
  }

  const priorOrder = await Order.findOne({ idempotencyKey });
  if (priorOrder) {
    return ApiResponse.success(res, priorOrder, 'Order already placed');
  }

  const session = await mongoose.startSession();

  if (!orderItems || !Array.isArray(orderItems) || orderItems.length === 0) {
    throw new ApiError(400, 'Order must contain at least one item');
  }

  if (!customer?.name?.trim() || !customer?.email?.trim() || !customer?.phone?.trim()) {
    throw new ApiError(400, 'Customer name, email and phone are required');
  }

  if (deliveryMethod !== 'pickup' && (!shippingAddress?.area || !shippingAddress?.zone || !shippingAddress?.street || !shippingAddress?.building)) {
    throw new ApiError(400, 'Delivery area, zone, street and building are required');
  }
  if (!['standard', 'pickup'].includes(deliveryMethod)) {
    throw new ApiError(400, 'Unsupported delivery method');
  }

  for (const item of orderItems) {
    const qty = Number(item.quantity);
    const submittedPrice = Number(item.price);
    if (!Number.isInteger(qty) || qty < 1 || !Number.isFinite(submittedPrice) || submittedPrice < 0) {
      throw new ApiError(400, 'Invalid quantity or item price');
    }

    const identifiers = [];
    if (item.productId && mongoose.Types.ObjectId.isValid(item.productId)) identifiers.push({ _id: item.productId });
    if (item.productId) identifiers.push({ slug: item.productId });
    if (item.stockCode) identifiers.push({ sku: item.stockCode });
    const product = identifiers.length ? await Product.findOne({ $or: identifiers }) : null;
    if (!product) throw new ApiError(404, `Product ${item.stockCode || item.productId || item.name} is no longer available`);
    if (item.stockCode && product.sku !== item.stockCode) {
      throw new ApiError(409, `Stock code changed for ${product.name}. Please refresh your cart.`);
    }
    if (Number(product.price) !== submittedPrice) {
      throw new ApiError(409, `Price changed for ${product.name}. Please review the updated price.`);
    }
    if (!isProductReadyForSale(product)) {
      throw new ApiError(409, `${product.name} is not ready for online ordering. Please contact the store.`);
    }
    if (!product.inStock || product.status !== 'Active' || product.stock < qty) {
      throw new ApiError(409, `${product.name} does not have enough stock. Please update your cart.`);
    }
  }

  // Fallback customer details from user or shipping address
  const customerInfo = {
    name: customer?.name || shippingAddress?.name || req.user?.name || 'Customer',
    email: customer?.email || shippingAddress?.email || req.user?.email,
    phone: customer?.phone || shippingAddress?.phone || req.user?.phone || '+974 6691 9155',
  };

  const cleanShippingAddress = {
    name: shippingAddress?.name || customerInfo.name,
    phone: shippingAddress?.phone || customerInfo.phone,
    street: shippingAddress?.street || shippingAddress?.address || 'Street Address, Doha',
    city: shippingAddress?.city || 'Doha',
    state: shippingAddress?.state || 'Doha',
    postalCode: shippingAddress?.postalCode || shippingAddress?.pincode || '',
    country: shippingAddress?.country || 'Qatar',
    addressType: shippingAddress?.type || shippingAddress?.addressType || 'Home',
    email: customerInfo.email || '',
    area: shippingAddress?.area || '',
    zone: shippingAddress?.zone || '',
    building: shippingAddress?.building || '',
    unit: shippingAddress?.unit || '',
    instructions: shippingAddress?.instructions || '',
  };

  const serverDeliveryQuote = deliveryMethod === 'pickup'
    ? null
    : getDeliveryQuote(shippingAddress?.area, shippingAddress?.zone);

  // Generate unique order number e.g. PCS-2026-89421
  const year = new Date().getFullYear();
  let orderNumber;
  let counter = 0;
  while (!orderNumber || (await Order.exists({ orderNumber }))) {
    const randomSuffix = Math.floor(10000 + Math.random() * 90000);
    orderNumber = `PCS-${year}-${randomSuffix}`;
    if (counter++ > 10) break;
  }

  // Validate the complete server-calculated total before changing inventory.
  const preflightItemTotal = orderItems.reduce(
    (sum, item) => sum + Number(item.price) * Number(item.quantity),
    0
  );
  let preflightDiscount = 0;
  let preflightShipping = deliveryMethod === 'pickup' ? 0 : Number(serverDeliveryQuote?.fee || 0);
  let preflightCouponDetails = null;
  const preflightCode = (couponCode || coupon?.code || '').trim().toUpperCase();
  if (preflightCode) {
    const foundCoupon = await Coupon.findOne({ code: preflightCode, isActive: true });
    const now = new Date();
    if (!foundCoupon || foundCoupon.startDate > now || (foundCoupon.expiryDate && foundCoupon.expiryDate < now) ||
        (foundCoupon.usageLimit && foundCoupon.usedCount >= foundCoupon.usageLimit) ||
        preflightItemTotal < foundCoupon.minOrderAmount) {
      throw new ApiError(409, 'Coupon is no longer valid. Please remove it and retry.');
    }
    if (foundCoupon.discountType === 'free_shipping') preflightShipping = 0;
    else if (foundCoupon.discountType === 'percentage') {
      preflightDiscount = Math.round(preflightItemTotal * foundCoupon.discountValue / 100);
      if (foundCoupon.maxDiscountAmount != null) {
        preflightDiscount = Math.min(preflightDiscount, foundCoupon.maxDiscountAmount);
      }
    } else {
      preflightDiscount = Math.min(preflightItemTotal, foundCoupon.discountValue);
    }
    preflightCouponDetails = {
      code: foundCoupon.code,
      discountType: foundCoupon.discountType,
      discountValue: foundCoupon.discountValue,
      description: foundCoupon.description,
    };
  }
  if (Math.abs(Number(itemsPrice) - preflightItemTotal) > 0.01 ||
      Math.abs(Number(shippingPrice) - preflightShipping) > 0.01 ||
      Math.abs(Number(discountPrice || 0) - preflightDiscount) > 0.01 ||
      Math.abs(Number(totalPrice) - (preflightItemTotal + preflightShipping - preflightDiscount)) > 0.01) {
    throw new ApiError(409, 'Cart, delivery fee or order total changed. Please review the updated checkout.');
  }

  // Process items and dynamically decrement product inventory stock in database!
  await session.startTransaction();
  const concurrentOrder = await Order.findOne({ idempotencyKey }).session(session);
  if (concurrentOrder) {
    await session.abortTransaction();
    session.endSession();
    return ApiResponse.success(res, concurrentOrder, 'Order already placed');
  }
  const processedItems = [];
  const decrementedItems = [];
  try {
  for (const item of orderItems) {
    const qty = Number(item.quantity) || 1;
    const price = Number(item.price) || 0;
    const itemData = {
      productId: item.productId || item.id || item.slug || '',
      name: item.name || item.title || 'Computer System',
      title: item.title || item.name || 'Computer System',
      image: item.image || item.imageVariant || '',
      price: price,
      quantity: qty,
      stockCode: item.stockCode || '',
      specs: item.specs || '',
    };

    // Locate product document in MongoDB Atlas
    let searchFilter = null;
    if (item.product && mongoose.Types.ObjectId.isValid(item.product)) {
      searchFilter = { _id: item.product };
    } else if (item.productId && mongoose.Types.ObjectId.isValid(item.productId)) {
      searchFilter = { _id: item.productId };
    } else if (item.productId || item.id || item.slug) {
      searchFilter = { slug: item.productId || item.id || item.slug };
    } else if (item.name) {
      searchFilter = { name: item.name };
    }

    if (searchFilter) {
      const prod = await Product.findOne(searchFilter).session(session);
      if (prod) {
        itemData.product = prod._id;
        itemData.productId = prod.slug || prod._id.toString();
        itemData.name = prod.name;
        itemData.title = prod.name;
        itemData.image = prod.image || prod.images?.[0] || '';
        itemData.stockCode = prod.sku;
        itemData.specs = prod.specs || {};
        itemData.condition = ['Brand-New', 'Pre-Owned'].includes(prod.condition) ? prod.condition : '';

        const prevStock = prod.stock || 0;
        const newStock = prevStock - qty;
        const outThreshold = prod.outOfStockThreshold ?? 0;
        const stockUpdate = await Product.findOneAndUpdate(
          { _id: prod._id, price, stock: { $gte: qty }, inStock: true, status: 'Active' },
          {
            $inc: { stock: -qty },
            $push: {
              stockHistory: {
                $each: [{
                  previousStock: prevStock,
                  newStock,
                  adjustment: -qty,
                  type: 'remove',
                  reason: 'Customer Order Placed',
                  notes: `Deducted for Order #${orderNumber}`,
                  adjustedBy: 'Online Store Checkout',
                  date: new Date(),
                }],
                $position: 0,
              },
            },
            ...(newStock <= outThreshold ? { $set: { inStock: false, status: 'Out of Stock' } } : {}),
          },
          { new: true, session }
        );
        if (!stockUpdate) {
          throw new ApiError(409, `Stock or price changed for ${prod.name}. Please retry checkout.`);
        }
        decrementedItems.push({ productId: prod._id, quantity: qty });
      }
    }

    processedItems.push(itemData);
  }
  } catch (stockError) {
    await session.abortTransaction();
    session.endSession();
    throw stockError;
  }

  const calcItemsPrice = processedItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const appliedCode = (couponCode || coupon?.code || '').trim().toUpperCase();
  let couponDetails = preflightCouponDetails;
  let calculatedDiscount = preflightDiscount;
  let calcShippingPrice = preflightShipping;
  const calcTotalPrice = Math.max(0, calcItemsPrice + calcShippingPrice - calculatedDiscount);
  if (!['standard', 'pickup'].includes(deliveryMethod)) {
    throw new ApiError(400, 'Unsupported delivery method');
  }
  const isPrepaid = false;

  let order;
  try {
  [order] = await Order.create([{
    idempotencyKey,
    orderNumber,
    language: language === 'ar' ? 'ar' : 'en',
    user: req.user?._id || null,
    customer: customerInfo,
    shippingAddress: cleanShippingAddress,
    orderItems: processedItems,
    deliveryMethod,
    paymentMethod,
    paymentStatus: isPrepaid ? 'Paid' : 'Pending',
    orderStatus: 'Confirmed',
    itemsPrice: calcItemsPrice,
    taxPrice: Number(taxPrice) || 0,
    shippingPrice: calcShippingPrice,
    discountPrice: Number(discountPrice) || 0,
    couponCode: appliedCode,
    coupon: couponDetails,
    totalPrice: calcTotalPrice,
    courier: req.body.courier || (deliveryMethod === 'pickup' ? 'Self Collection' : 'Prestige Express Logistics (Qatar)'),
    trackingNumber: req.body.trackingNumber || '',
    notes,
    isPaid: isPrepaid,
    paidAt: isPrepaid ? new Date() : null,
    estimatedDelivery: deliveryMethod === 'pickup'
      ? 'Pickup readiness will be confirmed by the store'
      : serverDeliveryQuote?.window || getEstimatedDeliveryDate(deliveryMethod),
    timeline: buildInitialTimeline(deliveryMethod),
  }], { session });
  } catch (orderError) {
    await session.abortTransaction();
    session.endSession();
    throw orderError;
  }

  // Automatically record payment transaction
  try {
    const rawDigits = (orderNumber || '').replace(/[^0-9]/g, '');
    const txnId = `TXN-${rawDigits.slice(-5) || Math.floor(10000 + Math.random() * 90000)}`;
    const isCod = !isPrepaid;

    let mappedMethod = 'Credit / Debit Card';
    let methodDetail = 'Visa / Mastercard';
    if (paymentMethod === 'Cash on Delivery' || paymentMethod === 'COD') {
      mappedMethod = 'Cash on Delivery';
      methodDetail = 'Cash on Doorstep Delivery';
    } else if (paymentMethod?.toLowerCase().includes('pos')) {
      mappedMethod = 'POS Terminal';
      methodDetail = 'Wireless POS Card Terminal';
    } else if (paymentMethod?.toLowerCase().includes('qnb') || paymentMethod?.toLowerCase().includes('bank')) {
      mappedMethod = 'QNB Transfer';
      methodDetail = 'Qatar National Bank Direct Transfer';
    } else if (paymentMethod?.toLowerCase().includes('pickup')) {
      mappedMethod = 'Showroom Collection';
      methodDetail = 'Al-Mirqab Mall Showroom';
    }

    await Payment.create([{
      transactionId: txnId,
      gatewayRef: `AWAITING_PAYMENT_${order.orderNumber}`,
      referenceId: order.orderNumber,
      category: 'Order Payment',
      order: order._id,
      user: order.user || null,
      customer: {
        name: customerInfo.name,
        email: customerInfo.email || 'customer@prestige.com',
        phone: customerInfo.phone || '',
      },
      method: mappedMethod,
      methodDetail,
      amount: calcTotalPrice,
      currency: 'QAR',
      status: isPrepaid ? 'Completed' : 'Pending',
      notes,
      paidAt: isPrepaid ? new Date() : null,
    }], { session });
  } catch (payErr) {
    console.error('Failed to auto-create payment record for order:', payErr.message);
  }

  // Increment coupon redemption count only after order creation.
  try {
    if (appliedCode) {
      await Coupon.findOneAndUpdate(
        { code: appliedCode },
        { $inc: { usedCount: 1 } },
        { session }
      );
    }
  } catch (couponErr) {
    console.warn('Coupon redemption increment error:', couponErr.message);
  }

  try {
    await session.commitTransaction();
  } catch (commitError) {
    await session.abortTransaction();
    throw commitError;
  } finally {
    session.endSession();
  }

  // Fire-and-forget confirmation email & push notifications so checkout responds immediately
  const emailPayload = buildOrderEmail(order, false);
  Promise.allSettled([
    sendEmail({
      to: customerInfo.email,
      subject: emailPayload.subject,
      text: emailPayload.text,
    }),
    createOrderNotification(order, order.orderStatus || 'Confirmed', true),
    createAdminNewOrderNotification(order),
  ]).catch((bgErr) => {
    console.warn('Background order notification error:', bgErr?.message || bgErr);
  });

  return ApiResponse.created(res, order, 'Order placed successfully');
});

/**
 * @desc    Get all orders with filtering, search, and KPI metrics (Admin)
 * @route   GET /api/v1/orders
 * @access  Private/Admin
 */
const getAllOrders = asyncHandler(async (req, res) => {
  const {
    search,
    status,
    paymentStatus,
    sort = '-createdAt',
    page = 1,
    limit = 100,
  } = req.query;

  const query = {};

  if (status && status !== 'All Status') {
    query.orderStatus = status;
  }

  if (paymentStatus && paymentStatus !== 'All Payment') {
    query.paymentStatus = paymentStatus;
  }

  if (search && search.trim()) {
    const cleanSearch = search.trim();
    const searchRegex = new RegExp(cleanSearch, 'i');
    query.$or = [
      { orderNumber: searchRegex },
      { 'customer.name': searchRegex },
      { 'customer.email': searchRegex },
      { 'customer.phone': searchRegex },
      { trackingNumber: searchRegex },
    ];
  }

  const skip = (Number(page) - 1) * Number(limit);
  const orders = await Order.find(query)
    .populate('user', 'name email phone')
    .sort(sort)
    .skip(skip)
    .limit(Number(limit));

  const total = await Order.countDocuments(query);

  // Compute live KPI metrics across all orders in database
  const allOrders = await Order.find().select('totalPrice orderStatus paymentStatus');
  const kpis = {
    totalOrders: allOrders.length,
    pendingOrders: allOrders.filter((o) => o.orderStatus === 'Pending' || o.orderStatus === 'Confirmed').length,
    inTransitOrders: allOrders.filter(
      (o) => o.orderStatus === 'Processing' || o.orderStatus === 'Shipped' || o.orderStatus === 'Out for Delivery'
    ).length,
    deliveredOrders: allOrders.filter((o) => o.orderStatus === 'Delivered').length,
    totalRevenue: allOrders.reduce((sum, o) => sum + (o.paymentStatus === 'Paid' ? (o.totalPrice || 0) : 0), 0),
  };

  return ApiResponse.success(
    res,
    {
      orders,
      total,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
      kpis,
    },
    'All orders fetched successfully'
  );
});

/**
 * @desc    Public Track Order by Order Number or Tracking ID (Customer)
 * @route   GET /api/v1/orders/track/:orderNumber
 * @access  Public
 */
const trackOrderPublic = asyncHandler(async (req, res) => {
  const { orderNumber } = req.params;
  if (!orderNumber) {
    throw new ApiError(400, 'Order number or tracking number is required');
  }

  const cleanInput = orderNumber.trim();
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!email) throw new ApiError(400, 'Checkout email is required to verify this order');
  const order = await Order.findOne({
    $or: [
      { orderNumber: new RegExp(`^${cleanInput}$`, 'i') },
      { trackingNumber: new RegExp(`^${cleanInput}$`, 'i') },
    ],
  });

  if (!order) {
    throw new ApiError(404, `No order found with ID or tracking number "${cleanInput}"`);
  }
  if (order.customer.email.toLowerCase() !== email) {
    throw new ApiError(404, 'No order found with those verification details');
  }

  // Determine active step index (1 to 5)
  const statusMap = {
    Pending: 1,
    Confirmed: 1,
    Processing: 2,
    'Ready for Collection': 3,
    'Ready for Collection': 3,
    Shipped: 3,
    'Out for Delivery': 4,
    Delivered: 5,
    Cancelled: 0,
  };

  const statusStep = statusMap[order.orderStatus] !== undefined ? statusMap[order.orderStatus] : 1;

  return ApiResponse.success(
    res,
    {
      orderId: order.orderNumber,
      orderNumber: order.orderNumber,
      placedDate: order.createdAt ? new Date(order.createdAt).toLocaleString('en-QA', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }) : 'Recently',
      estimatedDelivery: order.estimatedDelivery || getEstimatedDeliveryDate(order.deliveryMethod),
      status: order.orderStatus,
      statusStep,
      deliveryMethod: order.deliveryMethod || 'standard',
      courier: order.courier || '',
      trackingNumber: order.trackingNumber || '',
      recipient: {
        name: order.customer?.name || order.shippingAddress?.name || 'Customer',
        phone: order.customer?.phone || order.shippingAddress?.phone || '',
        address: [
          order.shippingAddress?.street,
          order.shippingAddress?.city,
          order.shippingAddress?.state ? `${order.shippingAddress.state} - ${order.shippingAddress.postalCode || ''}` : '',
        ].filter(Boolean).join(', '),
        city: order.shippingAddress?.city || '',
        state: order.shippingAddress?.state || '',
        postalCode: order.shippingAddress?.postalCode || '',
        addressType: order.shippingAddress?.addressType || 'Home',
      },
      payment: {
        method: order.paymentMethod,
        status: order.paymentStatus === 'Paid' ? 'Paid Verified' : order.paymentStatus,
        amount: `QAR ${Number(order.totalPrice).toLocaleString('en-US')}`,
        rawAmount: order.totalPrice,
      },
      pricing: {
        itemsPrice: order.itemsPrice || 0,
        shippingPrice: order.shippingPrice || 0,
        discountPrice: order.discountPrice || 0,
        totalPrice: order.totalPrice || 0,
      },
      items: (order.orderItems || []).map((it) => ({
        id: it.productId || it.product,
        name: it.name,
        specs: typeof it.specs === 'string' ? it.specs : (it.specs?.cpu ? `${it.specs.cpu} | ${it.specs.ram}` : ''),
        price: `QAR ${Number(it.price).toLocaleString('en-US')}`,
        rawPrice: it.price,
        qty: it.quantity,
        image: it.image,
      })),
      timeline: order.timeline || [],
      notes: order.notes || '',
    },
    'Order tracking information retrieved successfully'
  );
});

/**
 * @desc    Get order by MongoDB ID or orderNumber
 * @route   GET /api/v1/orders/:id
 * @access  Private
 */
const getOrderById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { orderNumber: id };

  const order = await Order.findOne(filter).populate('user', 'name email phone');

  if (!order) {
    throw new ApiError(404, 'Order not found');
  }

  // Ensure customer can only view their own order unless admin
  if (req.user?.role !== 'admin' && order.user && order.user._id.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'Not authorized to view this order');
  }

  return ApiResponse.success(res, order, 'Order fetched successfully');
});

/**
 * @desc    Get logged in user's orders
 * @route   GET /api/v1/orders/my-orders
 * @access  Private
 */
const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 });
  return ApiResponse.success(res, orders, 'User orders fetched successfully');
});

/**
 * @desc    Update order status, courier info & payment status (Admin)
 * @route   PUT /api/v1/orders/:id/status
 * @access  Private/Admin
 */
const updateOrderStatus = asyncHandler(async (req, res) => {
  const { orderStatus, paymentStatus, courier, trackingNumber, notes } = req.body;

  const { id } = req.params;
  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { orderNumber: id };

  const order = await Order.findOne(filter);
  if (!order) {
    throw new ApiError(404, 'Order not found');
  }

  const prevStatus = order.orderStatus;

  if (orderStatus) {
    order.orderStatus = orderStatus;

    // If order was cancelled, auto-restore product stock!
    if (orderStatus === 'Cancelled' && prevStatus !== 'Cancelled') {
      for (const item of order.orderItems) {
        if (item.product) {
          const prod = await Product.findById(item.product);
          if (prod) {
            const prevStock = prod.stock || 0;
            const incQty = item.quantity || 1;
            const newStock = prevStock + incQty;
            prod.stock = newStock;

            const outThreshold = prod.outOfStockThreshold ?? 0;
            if (newStock > outThreshold && prod.status === 'Out of Stock') {
              prod.inStock = true;
              prod.status = 'Active';
            }

            if (!prod.stockHistory) prod.stockHistory = [];
            prod.stockHistory.unshift({
              previousStock: prevStock,
              newStock,
              adjustment: incQty,
              type: 'add',
              reason: 'Customer Order Cancelled',
              notes: `Restocked from Order #${order.orderNumber}`,
              adjustedBy: req.user?.name || 'Admin',
              date: new Date(),
            });

            await prod.save();
          }
        }
      }
    }

    // Status timeline step update
    const statusIndices = {
      Confirmed: 0,
      Processing: 1,
      Shipped: 2,
      'Ready for Collection': 3,
      'Out for Delivery': 3,
      Delivered: 4,
    };

    if (order.timeline && statusIndices[orderStatus] !== undefined) {
      const activeIdx = statusIndices[orderStatus];
      order.timeline = order.timeline.map((step, idx) => ({
        ...step.toObject(),
        completed: idx <= activeIdx,
        current: idx === activeIdx,
        timestamp: idx === activeIdx && !step.timestamp ? new Date() : step.timestamp,
      }));
    }

    if (orderStatus === 'Delivered') {
      order.isDelivered = true;
      order.deliveredAt = new Date();
    }
  }

  if (paymentStatus) {
    order.paymentStatus = paymentStatus;
    if (paymentStatus === 'Paid') {
      order.isPaid = true;
      order.paidAt = new Date();
    }

    // Sync linked Payment transaction record
    try {
      const linkedPayment = await Payment.findOne({ referenceId: order.orderNumber });
      if (linkedPayment) {
        if (paymentStatus === 'Paid') {
          linkedPayment.status = 'Completed';
          linkedPayment.paidAt = new Date();
        } else if (paymentStatus === 'Refunded') {
          linkedPayment.status = 'Refunded';
          linkedPayment.refundedAt = new Date();
        } else if (paymentStatus === 'Pending') {
          linkedPayment.status = 'Pending';
        }
        await linkedPayment.save();
      }
    } catch (paySyncErr) {
      console.error('Failed to sync linked payment:', paySyncErr.message);
    }
  }

  if (courier !== undefined) order.courier = courier.trim();
  if (trackingNumber !== undefined) order.trackingNumber = trackingNumber.trim();
  if (notes !== undefined) order.notes = notes.trim();

  const updatedOrder = await order.save();
  if (orderStatus && orderStatus !== prevStatus) {
    const statusEmail = buildOrderEmail(updatedOrder, true);
    await sendEmail({
      to: updatedOrder.customer?.email,
      subject: statusEmail.subject,
      text: statusEmail.text,
    });
    await createOrderNotification(updatedOrder, orderStatus, false);
  }
  return ApiResponse.success(res, updatedOrder, 'Order status updated successfully');
});

/**
 * @desc    Delete order (Admin)
 * @route   DELETE /api/v1/orders/:id
 * @access  Private/Admin
 */
const deleteOrder = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { orderNumber: id };

  const order = await Order.findOne(filter);
  if (!order) {
    throw new ApiError(404, 'Order not found');
  }

  await Order.deleteOne({ _id: order._id });
  return ApiResponse.success(res, null, `Order #${order.orderNumber} deleted successfully`);
});

module.exports = {
  createOrder,
  getAllOrders,
  getOrderById,
  trackOrderPublic,
  getMyOrders,
  updateOrderStatus,
  deleteOrder,
};
