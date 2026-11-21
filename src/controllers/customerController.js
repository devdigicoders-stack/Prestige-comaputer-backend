const mongoose = require('mongoose');
const User = require('../models/User');
const Order = require('../models/Order');
const Rental = require('../models/Rental');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Get all customers with orders/rentals aggregation & KPIs
 * @route   GET /api/v1/customers
 * @access  Private/Admin
 */
const getAllCustomers = asyncHandler(async (req, res) => {
  const {
    search,
    segment,
    kycStatus,
    status,
    sort = '-createdAt',
    page = 1,
    limit = 100,
  } = req.query;

  const query = { role: { $ne: 'admin' } };

  if (segment && segment !== 'All' && segment !== 'All Segments') {
    query.segment = segment;
  }

  if (kycStatus && kycStatus !== 'All KYC') {
    query.kycStatus = kycStatus;
  }

  if (status && status !== 'All') {
    query.status = status;
  }

  if (search && search.trim()) {
    const cleanSearch = search.trim();
    const searchRegex = new RegExp(cleanSearch, 'i');
    query.$or = [
      { name: searchRegex },
      { email: searchRegex },
      { phone: searchRegex },
      { city: searchRegex },
    ];
  }

  const skip = (Number(page) - 1) * Number(limit);
  const users = await User.find(query)
    .sort(sort)
    .skip(skip)
    .limit(Number(limit))
    .lean();

  const total = await User.countDocuments(query);

  // Compute stats for each customer (orders count, rentals count, total spent)
  const customers = await Promise.all(
    users.map(async (u) => {
      const orderFilter = {
        $or: [
          { user: u._id },
          { 'customer.email': u.email },
        ],
      };

      const userOrders = await Order.find(orderFilter).select('totalPrice paymentStatus orderStatus createdAt').lean();
      const userRentals = await Rental.find({
        $or: [{ user: u._id }, { 'customer.email': u.email }],
      }).countDocuments();

      const ordersCount = userOrders.length;
      const rentalsCount = userRentals;
      const totalSpent = userOrders.reduce((sum, ord) => {
        return sum + (ord.paymentStatus === 'Paid' ? (ord.totalPrice || 0) : 0);
      }, 0);

      const lastOrder = userOrders[0];
      const lastActivity = lastOrder?.createdAt
        ? new Date(lastOrder.createdAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })
        : (u.updatedAt ? new Date(u.updatedAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Recently');

      return {
        id: `CUS-${u._id.toString().slice(-4).toUpperCase()}`,
        _id: u._id,
        name: u.name,
        email: u.email,
        phone: u.phone || 'N/A',
        city: u.city || (u.addresses?.[0]?.city) || 'Kanpur',
        address: u.address || (u.addresses?.[0]?.street ? `${u.addresses[0].street}, ${u.addresses[0].city}` : 'Walk-in Store Customer'),
        segment: u.segment || (totalSpent > 100000 ? 'VIP' : totalSpent > 50000 ? 'Corporate' : 'Regular'),
        ordersCount,
        rentalsCount,
        totalSpent,
        kycStatus: u.kycStatus || 'Verified',
        status: u.status || (u.isActive !== false ? 'Active' : 'Blocked'),
        joinedAt: u.createdAt
          ? new Date(u.createdAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })
          : 'Nov 2026',
        createdAt: u.createdAt,
        rawCreatedAt: u.createdAt,
        lastActivity,
      };
    })
  );

  // Live KPI aggregation
  const allUsers = await User.find({ role: { $ne: 'admin' } }).select('status segment kycStatus isActive');
  const kpis = {
    totalCustomers: allUsers.length,
    activeCustomers: allUsers.filter((u) => (u.status || 'Active') === 'Active' && u.isActive !== false).length,
    vipCustomers: allUsers.filter((u) => u.segment === 'VIP' || u.segment === 'Corporate').length,
    verifiedKyc: allUsers.filter((u) => u.kycStatus === 'Verified').length,
  };

  return ApiResponse.success(
    res,
    {
      customers,
      total,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
      kpis,
    },
    'Customers fetched successfully'
  );
});

/**
 * @desc    Get single customer profile with full order & rental history
 * @route   GET /api/v1/customers/:id
 * @access  Private/Admin
 */
const getCustomerById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { email: id };

  const user = await User.findOne(filter);
  if (!user) {
    throw new ApiError(404, 'Customer not found');
  }

  const orders = await Order.find({
    $or: [{ user: user._id }, { 'customer.email': user.email }],
  }).sort({ createdAt: -1 });

  const rentals = await Rental.find({
    $or: [{ user: user._id }, { 'customer.email': user.email }],
  }).sort({ createdAt: -1 });

  return ApiResponse.success(
    res,
    {
      customer: user,
      orders,
      rentals,
    },
    'Customer details fetched successfully'
  );
});

/**
 * @desc    Create new customer (Admin manual creation)
 * @route   POST /api/v1/customers
 * @access  Private/Admin
 */
const createCustomer = asyncHandler(async (req, res) => {
  const { name, email, phone, city, address, segment = 'Regular', kycStatus = 'Pending', status = 'Active', password } = req.body;

  if (!name || !email) {
    throw new ApiError(400, 'Customer name and email are required');
  }

  const cleanEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: cleanEmail });
  if (existing) {
    throw new ApiError(400, 'Customer with this email address already exists');
  }

  const user = await User.create({
    name: name.trim(),
    email: cleanEmail,
    phone: (phone || '').trim(),
    city: (city || 'Kanpur').trim(),
    address: (address || 'Prestige Walk-in / Store Customer').trim(),
    segment,
    kycStatus,
    status,
    isActive: status === 'Active',
    password: password || 'Prestige@2026',
    role: 'customer',
  });

  return ApiResponse.created(res, user, 'Customer created successfully');
});

/**
 * @desc    Update customer profile, segment, KYC, or status (Admin)
 * @route   PUT /api/v1/customers/:id
 * @access  Private/Admin
 */
const updateCustomer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { segment, kycStatus, status, phone, city, address, name } = req.body;

  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { email: id };

  const user = await User.findOne(filter);
  if (!user) {
    throw new ApiError(404, 'Customer not found');
  }

  if (name) user.name = name.trim();
  if (phone !== undefined) user.phone = phone.trim();
  if (city !== undefined) user.city = city.trim();
  if (address !== undefined) user.address = address.trim();
  if (segment) user.segment = segment;
  if (kycStatus) user.kycStatus = kycStatus;
  if (status) {
    user.status = status;
    user.isActive = status === 'Active';
  }

  await user.save();

  return ApiResponse.success(res, user, 'Customer profile updated successfully');
});

/**
 * @desc    Delete a customer
 * @route   DELETE /api/v1/customers/:id
 * @access  Private/Admin
 */
const deleteCustomer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { email: id };

  const user = await User.findOneAndDelete(filter);
  if (!user) {
    throw new ApiError(404, 'Customer not found');
  }

  return ApiResponse.success(res, null, 'Customer deleted successfully');
});

module.exports = {
  getAllCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
};
