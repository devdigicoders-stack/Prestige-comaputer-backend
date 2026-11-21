const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const Order = require('../models/Order');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Auto-sync payments from existing and newly placed orders
 */
const syncOrdersToPayments = async () => {
  try {
    const orders = await Order.find({}).sort({ createdAt: -1 });
    if (!orders || orders.length === 0) return;

    for (const order of orders) {
      const exists = await Payment.findOne({ referenceId: order.orderNumber });
      if (!exists) {
        const isCod = order.paymentMethod === 'COD' || order.paymentMethod === 'Cash on Delivery';
        const rawDigits = (order.orderNumber || '').replace(/[^0-9]/g, '');
        const txnId = `TXN-${rawDigits.slice(-5) || Math.floor(10000 + Math.random() * 90000)}`;

        let mappedMethod = 'UPI';
        let methodDetail = 'UPI Verified';
        if (isCod) {
          mappedMethod = 'Cash / POS';
          methodDetail = 'Cash on Delivery';
        } else if (order.paymentMethod?.toLowerCase().includes('card')) {
          mappedMethod = 'Credit Card';
          methodDetail = 'Card Verified';
        } else if (order.paymentMethod?.toLowerCase().includes('netbanking')) {
          mappedMethod = 'NetBanking';
          methodDetail = 'NetBanking Verified';
        }

        const isPaid = order.paymentStatus === 'Paid';
        const isCancelled = order.orderStatus === 'Cancelled';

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
            name: order.customer?.name || order.shippingAddress?.name || 'Customer',
            email: order.customer?.email || 'customer@prestige.com',
            phone: order.customer?.phone || order.shippingAddress?.phone || '',
          },
          method: mappedMethod,
          methodDetail,
          amount: Number(order.totalPrice) || 0,
          currency: 'INR',
          status: isPaid ? 'Completed' : isCancelled ? 'Refunded' : 'Pending',
          notes: order.notes || '',
          paidAt: order.paidAt || (isPaid ? order.createdAt : null),
          createdAt: order.createdAt || new Date(),
        });
      }
    }
  } catch (err) {
    console.error('Error in syncOrdersToPayments:', err.message);
  }
};

/**
 * @desc    Get all payment transactions with KPIs, filtering & search
 * @route   GET /api/v1/payments
 * @access  Private/Admin
 */
const getAllPayments = asyncHandler(async (req, res) => {
  // 1. Sync orders to payments collection first
  await syncOrdersToPayments();

  const {
    search,
    status,
    method,
    category,
    page = 1,
    limit = 100,
  } = req.query;

  const query = {};

  if (status && status !== 'All') {
    query.status = status;
  }

  if (method && method !== 'All Methods') {
    query.method = method;
  }

  if (category && category !== 'All Types') {
    query.category = category;
  }

  if (search && search.trim()) {
    const cleanSearch = search.trim();
    const searchRegex = new RegExp(cleanSearch, 'i');
    query.$or = [
      { transactionId: searchRegex },
      { referenceId: searchRegex },
      { gatewayRef: searchRegex },
      { 'customer.name': searchRegex },
      { 'customer.email': searchRegex },
      { 'customer.phone': searchRegex },
    ];
  }

  const payments = await Payment.find(query).sort({ createdAt: -1 });

  // Calculate live KPI metrics across ALL records
  const allPayments = await Payment.find({});
  const totalRevenue = allPayments
    .filter((p) => p.status === 'Completed')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const completedCount = allPayments.filter((p) => p.status === 'Completed').length;
  const pendingAmount = allPayments
    .filter((p) => p.status === 'Pending')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const refundedAmount = allPayments
    .filter((p) => p.status === 'Refunded')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const statusCounts = {
    All: allPayments.length,
    Completed: completedCount,
    Pending: allPayments.filter((p) => p.status === 'Pending').length,
    Failed: allPayments.filter((p) => p.status === 'Failed').length,
    Refunded: allPayments.filter((p) => p.status === 'Refunded').length,
  };

  const formattedPayments = payments.map((p) => ({
    id: p.transactionId,
    _id: p._id,
    gatewayRef: p.gatewayRef || 'N/A',
    referenceId: p.referenceId,
    category: p.category,
    customer: p.customer?.name || 'Customer',
    email: p.customer?.email || 'N/A',
    phone: p.customer?.phone || '',
    method: p.method,
    methodDetail: p.methodDetail || p.method,
    amount: p.amount,
    date: p.createdAt ? new Date(p.createdAt).toLocaleDateString('en-IN', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }) : 'Today',
    time: p.createdAt ? new Date(p.createdAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    }) : 'Now',
    status: p.status,
    notes: p.notes || '',
    createdAt: p.createdAt,
  }));

  return ApiResponse.success(
    res,
    {
      payments: formattedPayments,
      kpis: {
        totalRevenue,
        completedCount,
        pendingAmount,
        refundedAmount,
      },
      statusCounts,
      totalCount: formattedPayments.length,
    },
    'Payments retrieved successfully'
  );
});

/**
 * @desc    Get single payment by transactionId or MongoDB _id
 * @route   GET /api/v1/payments/:id
 * @access  Private/Admin
 */
const getPaymentById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { transactionId: id };

  const payment = await Payment.findOne(filter).populate('order').populate('user');
  if (!payment) {
    throw new ApiError(404, 'Payment transaction not found');
  }

  return ApiResponse.success(res, payment, 'Payment transaction fetched successfully');
});

/**
 * @desc    Record a new payment transaction manually (Admin)
 * @route   POST /api/v1/payments
 * @access  Private/Admin
 */
const createPayment = asyncHandler(async (req, res) => {
  const {
    customerName,
    customerEmail = '',
    customerPhone = '',
    referenceId,
    category = 'Order Payment',
    method = 'UPI',
    methodDetail = '',
    amount,
    status = 'Completed',
    notes = '',
  } = req.body;

  if (!customerName || !customerName.trim()) {
    throw new ApiError(400, 'Customer name is required');
  }

  const parsedAmount = Number(amount);
  if (isNaN(parsedAmount) || parsedAmount <= 0) {
    throw new ApiError(400, 'A valid positive payment amount is required');
  }

  // Generate unique transactionId
  const randNum = Math.floor(10000 + Math.random() * 90000);
  const transactionId = `TXN-${randNum}`;
  const gatewayRef = `POS_MAN_${Date.now().toString().slice(-6)}`;

  const finalDetail = methodDetail || (method === 'Cash / POS' ? 'In-Store Counter' : `${method} Verified`);

  const payment = await Payment.create({
    transactionId,
    gatewayRef,
    referenceId: referenceId && referenceId.trim() ? referenceId.trim() : `#PC${Math.floor(10000 + Math.random() * 90000)}`,
    category,
    customer: {
      name: customerName.trim(),
      email: customerEmail.trim() || `${customerName.trim().toLowerCase().replace(/\s+/g, '.')}@gmail.com`,
      phone: customerPhone.trim(),
    },
    method,
    methodDetail: finalDetail,
    amount: parsedAmount,
    currency: 'INR',
    status,
    notes: notes.trim(),
    paidAt: status === 'Completed' ? new Date() : null,
  });

  return ApiResponse.created(res, payment, 'Payment recorded successfully');
});

/**
 * @desc    Update payment status (Completed, Pending, Refunded, Failed)
 * @route   PUT /api/v1/payments/:id/status
 * @access  Private/Admin
 */
const updatePaymentStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, notes } = req.body;

  if (!status) {
    throw new ApiError(400, 'Payment status is required');
  }

  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { transactionId: id };

  const payment = await Payment.findOne(filter);
  if (!payment) {
    throw new ApiError(404, 'Payment transaction not found');
  }

  payment.status = status;
  if (notes !== undefined) payment.notes = notes;

  if (status === 'Completed' && !payment.paidAt) {
    payment.paidAt = new Date();
  }
  if (status === 'Refunded') {
    payment.refundedAt = new Date();
  }

  await payment.save();

  // If this payment is linked to an order, keep the Order's paymentStatus in sync!
  if (payment.referenceId) {
    const linkedOrder = await Order.findOne({ orderNumber: payment.referenceId });
    if (linkedOrder) {
      if (status === 'Completed') {
        linkedOrder.paymentStatus = 'Paid';
        linkedOrder.isPaid = true;
        linkedOrder.paidAt = new Date();
      } else if (status === 'Refunded') {
        linkedOrder.paymentStatus = 'Refunded';
      } else if (status === 'Pending') {
        linkedOrder.paymentStatus = 'Pending';
        linkedOrder.isPaid = false;
      }
      await linkedOrder.save();
    }
  }

  return ApiResponse.success(res, payment, 'Payment status updated successfully');
});

/**
 * @desc    Delete a payment transaction (Admin)
 * @route   DELETE /api/v1/payments/:id
 * @access  Private/Admin
 */
const deletePayment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { transactionId: id };

  const payment = await Payment.findOne(filter);
  if (!payment) {
    throw new ApiError(404, 'Payment transaction not found');
  }

  await Payment.deleteOne({ _id: payment._id });
  return ApiResponse.success(res, null, `Payment ${payment.transactionId} deleted successfully`);
});

module.exports = {
  getAllPayments,
  getPaymentById,
  createPayment,
  updatePaymentStatus,
  deletePayment,
  syncOrdersToPayments,
};
