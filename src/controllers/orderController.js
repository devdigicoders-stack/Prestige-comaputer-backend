const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Payment = require('../models/Payment');
const Coupon = require('../models/Coupon');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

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
      title: 'QC Passed & Packed',
      description: 'Hardware diagnostics passed 100%. Sealed in anti-static tamper-proof packaging.',
      location: 'Prestige Tech Lab (Doha)',
      timestamp: null,
      completed: false,
      current: false,
    },
    {
      status: 'Shipped',
      title: 'Shipped & In Transit',
      description: 'Package handed over to Prestige Express Dispatch.',
      location: 'Doha Regional Logistics Hub',
      timestamp: null,
      completed: false,
      current: false,
    },
    {
      status: 'Out for Delivery',
      title: 'Out for Delivery',
      description: 'Courier agent will arrive at your shipping address.',
      location: 'Local Qatar Courier Hub',
      timestamp: null,
      completed: false,
      current: false,
    },
    {
      status: 'Delivered',
      title: 'Delivered',
      description: 'Secure doorstep delivery with receipt verification.',
      location: 'Customer Address',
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
  } = req.body;

  if (!orderItems || !Array.isArray(orderItems) || orderItems.length === 0) {
    throw new ApiError(400, 'Order must contain at least one item');
  }

  // Fallback customer details from user or shipping address
  const customerInfo = {
    name: customer?.name || shippingAddress?.name || req.user?.name || 'Customer',
    email: customer?.email || shippingAddress?.email || req.user?.email || 'info@pcsdoha.net',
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
  };

  // Generate unique order number e.g. PCS-2026-89421
  const year = new Date().getFullYear();
  let orderNumber;
  let counter = 0;
  while (!orderNumber || (await Order.exists({ orderNumber }))) {
    const randomSuffix = Math.floor(10000 + Math.random() * 90000);
    orderNumber = `PCS-${year}-${randomSuffix}`;
    if (counter++ > 10) break;
  }

  // Process items and dynamically decrement product inventory stock in database!
  const processedItems = [];
  for (const item of orderItems) {
    const qty = Number(item.quantity) || 1;
    const price = Number(item.price) || 0;
    const itemData = {
      productId: item.productId || item.id || item.slug || '',
      name: item.name || item.title || 'Computer System',
      title: item.title || item.name || 'Computer System',
      image: item.image || item.imageVariant || '',
      price: price,
      originalPrice: Number(item.originalPrice) || Math.round(price * 1.13),
      quantity: qty,
      specs: item.specs || '',
      type: item.type === 'Rental' || item.type === 'Rent' ? 'Rent' : 'Buy',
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
      const prod = await Product.findOne(searchFilter);
      if (prod) {
        itemData.product = prod._id;
        itemData.image = itemData.image || prod.image || '';

        // Decrement product stock
        const prevStock = prod.stock || 0;
        const newStock = Math.max(0, prevStock - qty);
        prod.stock = newStock;

        // Check if item should be marked Out of Stock based on admin cutoff threshold
        const outThreshold = prod.outOfStockThreshold ?? 0;
        if (newStock <= outThreshold) {
          prod.inStock = false;
          if (prod.status !== 'Inactive') {
            prod.status = 'Out of Stock';
          }
        }

        if (!prod.stockHistory) prod.stockHistory = [];
        prod.stockHistory.unshift({
          previousStock: prevStock,
          newStock,
          adjustment: -qty,
          type: 'remove',
          reason: 'Customer Order Placed',
          notes: `Deducted for Order #${orderNumber}`,
          adjustedBy: 'Online Store Checkout',
          date: new Date(),
        });

        await prod.save();
      }
    }

    processedItems.push(itemData);
  }

  // Calculate pricing (Standard: Free, Express Same-Day: 25 QAR)
  const calcItemsPrice = itemsPrice !== undefined ? Number(itemsPrice) : processedItems.reduce((acc, it) => acc + it.price * it.quantity, 0);
  const calcShippingPrice = shippingPrice !== undefined ? Number(shippingPrice) : (deliveryMethod === 'express' ? 25 : 0);
  const calcTotalPrice = totalPrice !== undefined ? Number(totalPrice) : Math.max(0, calcItemsPrice + calcShippingPrice - Number(discountPrice));

  const isPrepaid = paymentMethod !== 'COD' && paymentMethod !== 'Cash on Delivery' && paymentMethod !== 'POS Terminal' && paymentMethod !== 'Showroom Pickup & Pay';

  // Verify and increment coupon usage if a promo code was applied
  let appliedCode = (couponCode || coupon?.code || '').trim().toUpperCase();
  let couponDetails = null;

  if (appliedCode) {
    try {
      const foundCoupon = await Coupon.findOne({ code: appliedCode });
      if (foundCoupon) {
        couponDetails = {
          code: foundCoupon.code,
          discountType: foundCoupon.discountType,
          discountValue: foundCoupon.discountValue,
          description: foundCoupon.description,
        };
        // Safely increment coupon used count
        foundCoupon.usedCount = (foundCoupon.usedCount || 0) + 1;
        await foundCoupon.save();
      }
    } catch (couponErr) {
      console.warn('Coupon usage tracking error:', couponErr.message);
    }
  }

  const order = await Order.create({
    orderNumber,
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
    estimatedDelivery: getEstimatedDeliveryDate(deliveryMethod),
    timeline: buildInitialTimeline(deliveryMethod),
  });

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

    await Payment.create({
      transactionId: txnId,
      gatewayRef: isCod
        ? `POS_COD_${Math.floor(100000 + Math.random() * 900000)}`
        : `PAY_LIVE_${Math.floor(100000 + Math.random() * 900000)}`,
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
    });
  } catch (payErr) {
    console.error('Failed to auto-create payment record for order:', payErr.message);
  }

  // Increment coupon redemption count if applied
  try {
    const rawCoupon = req.body.couponCode || (notes?.match(/Coupon applied:\s*([A-Za-z0-9_-]+)/i)?.[1]);
    if (rawCoupon) {
      await Coupon.findOneAndUpdate(
        { code: rawCoupon.trim().toUpperCase() },
        { $inc: { usedCount: 1 } }
      );
    }
  } catch (couponErr) {
    console.warn('Coupon redemption increment error:', couponErr.message);
  }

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
  const order = await Order.findOne({
    $or: [
      { orderNumber: new RegExp(`^${cleanInput}$`, 'i') },
      { trackingNumber: new RegExp(`^${cleanInput}$`, 'i') },
    ],
  });

  if (!order) {
    throw new ApiError(404, `No order found with ID or tracking number "${cleanInput}"`);
  }

  // Determine active step index (1 to 5)
  const statusMap = {
    Pending: 1,
    Confirmed: 1,
    Processing: 2,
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
      placedDate: order.createdAt ? new Date(order.createdAt).toLocaleString('en-IN', {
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
