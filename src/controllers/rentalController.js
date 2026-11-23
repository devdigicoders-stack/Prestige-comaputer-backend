const mongoose = require('mongoose');
const Rental = require('../models/Rental');
const Product = require('../models/Product');
const Payment = require('../models/Payment');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Submit a computer hardware rental application (Customer)
 * @route   POST /api/v1/rentals
 * @access  Private
 */
const createRentalRequest = asyncHandler(async (req, res) => {
  const {
    productId,
    productTitle,
    productImage,
    productSpecs,
    tenureType = 'monthly',
    duration = 1,
    startDate,
    rentAmountPerUnit,
    totalRentAmount,
    securityDeposit = 0,
    paymentMethod = 'Cash on Delivery',
    customer,
    kycDetails,
  } = req.body;

  if (!rentAmountPerUnit && !totalRentAmount) {
    throw new ApiError(400, 'Please provide valid rental pricing information');
  }

  // Parse dates
  const parsedStartDate = startDate ? new Date(startDate) : new Date();
  const parsedDuration = Math.max(1, Number(duration) || 1);

  const parsedEndDate = new Date(parsedStartDate);
  if (tenureType === 'daily') {
    parsedEndDate.setDate(parsedEndDate.getDate() + parsedDuration);
  } else if (tenureType === 'weekly') {
    parsedEndDate.setDate(parsedEndDate.getDate() + parsedDuration * 7);
  } else if (tenureType === 'quarterly') {
    parsedEndDate.setMonth(parsedEndDate.getMonth() + parsedDuration * 3);
  } else if (tenureType === 'yearly') {
    parsedEndDate.setFullYear(parsedEndDate.getFullYear() + parsedDuration);
  } else {
    // Default monthly
    parsedEndDate.setMonth(parsedEndDate.getMonth() + parsedDuration);
  }

  // Generate unique Rental ID
  const randNum = Math.floor(1000 + Math.random() * 9000);
  const rentalId = `RT-${randNum}`;

  // Customer snapshot
  const customerInfo = {
    name: customer?.name || req.user?.name || 'Customer',
    email: customer?.email || req.user?.email || '',
    phone: customer?.phone || req.user?.phone || req.user?.mobile || '',
    address: customer?.address || customer?.street || 'Doha',
    city: customer?.city || 'Doha',
    state: customer?.state || 'Doha',
    postalCode: customer?.postalCode || 'Doha',
  };

  // Find product if ID provided
  let productSnapshot = {
    title: productTitle || 'Prestige Rental Hardware',
    name: productTitle || 'Prestige Rental Hardware',
    image: productImage || '',
    specs: productSpecs || 'Prestige Certified Hardware',
  };

  let validProductObjId = null;
  if (productId && mongoose.Types.ObjectId.isValid(productId)) {
    validProductObjId = productId;
    const prod = await Product.findById(productId);
    if (prod) {
      productSnapshot = {
        title: prod.title || prod.name,
        name: prod.title || prod.name,
        image: prod.images?.[0] || prod.image || productImage,
        specs: prod.specs?.cpu ? `${prod.specs.cpu} | ${prod.specs.ram}` : prod.subtitle || productSpecs,
        brand: prod.brand || '',
      };
    }
  }

  const initialRent = Number(rentAmountPerUnit || totalRentAmount) || 0;
  const totalRent = Number(totalRentAmount || initialRent * parsedDuration) || 0;
  const deposit = Number(securityDeposit) || Math.round(initialRent * 1.5);

  const rental = await Rental.create({
    rentalId,
    user: req.user ? req.user._id : null,
    product: validProductObjId,
    productSnapshot,
    tenureType,
    duration: parsedDuration,
    startDate: parsedStartDate,
    endDate: parsedEndDate,
    rentAmountPerUnit: initialRent,
    totalRentAmount: totalRent,
    securityDeposit: deposit,
    depositStatus: 'pending',
    customer: customerInfo,
    paymentMethod,
    kycStatus: 'pending',
    kycDetails: {
      documentType: kycDetails?.documentType || 'Qatar ID (QID)',
      documentNumber: kycDetails?.documentNumber || 'Verified ID',
      purpose: kycDetails?.purpose || 'Personal / Professional Work',
      documentFile: kycDetails?.documentFile || '',
    },
    rentalStatus: 'pending',
    trackingTimeline: [
      {
        status: 'pending',
        title: 'Application Submitted',
        description: 'Rental booking registered. KYC verification initiated by Prestige Doha fulfillment team.',
        timestamp: new Date(),
      },
    ],
  });

  // Automatically record payment entry for Rental Fee & Security Deposit
  try {
    let paymentGatewayMethod = 'Cash on Delivery';
    if (paymentMethod.toLowerCase().includes('online') || paymentMethod.toLowerCase().includes('card')) {
      paymentGatewayMethod = 'Credit / Debit Card';
    } else if (paymentMethod.toLowerCase().includes('corporate') || paymentMethod.toLowerCase().includes('bank')) {
      paymentGatewayMethod = 'QNB Bank Transfer';
    }

    await Payment.create({
      transactionId: `TXN-${Math.floor(10000 + Math.random() * 90000)}`,
      gatewayRef: `POS_RENT_${rentalId}`,
      referenceId: rentalId,
      category: 'Rental Fee',
      rental: rental._id,
      user: req.user ? req.user._id : null,
      customer: {
        name: customerInfo.name,
        email: customerInfo.email || 'customer@pcsdoha.net',
        phone: customerInfo.phone,
      },
      method: paymentGatewayMethod,
      methodDetail: `${paymentMethod} (1st Mo: QAR ${initialRent} + Deposit: QAR ${deposit})`,
      amount: initialRent + deposit,
      currency: 'QAR',
      status: paymentGatewayMethod === 'Cash on Delivery' ? 'Pending' : 'Completed',
      notes: `Rental Agreement #${rentalId} (${parsedDuration} Months Lease)`,
      paidAt: paymentGatewayMethod === 'Cash on Delivery' ? null : new Date(),
    });
  } catch (payErr) {
    console.error('Failed to create rental payment ledger entry:', payErr.message);
  }

  return ApiResponse.created(res, rental, 'Rental application submitted successfully');
});

/**
 * @desc    Get logged in user's rental history & active leases
 * @route   GET /api/v1/rentals/my-rentals
 * @access  Private
 */
const getMyRentals = asyncHandler(async (req, res) => {
  const rentals = await Rental.find({ user: req.user._id })
    .populate('product', 'title images brand specs')
    .sort({ createdAt: -1 });

  return ApiResponse.success(res, rentals, 'User rentals fetched successfully');
});

/**
 * @desc    Get all rentals with KPI metrics, filters, and customer details (Admin)
 * @route   GET /api/v1/rentals
 * @access  Private/Admin
 */
const getAllRentals = asyncHandler(async (req, res) => {
  const { status, search } = req.query;

  const query = {};

  if (
    status &&
    status !== 'All' &&
    status !== 'undefined' &&
    status !== 'null' &&
    status.trim() !== ''
  ) {
    if (status.toLowerCase() === 'pending') {
      query.rentalStatus = { $in: ['pending', 'requested'] };
    } else {
      query.rentalStatus = status.toLowerCase();
    }
  }

  if (search && search.trim()) {
    const cleanSearch = search.trim();
    const searchRegex = new RegExp(cleanSearch, 'i');
    query.$or = [
      { rentalId: searchRegex },
      { 'customer.name': searchRegex },
      { 'customer.email': searchRegex },
      { 'customer.phone': searchRegex },
      { 'productSnapshot.title': searchRegex },
      { serialNumber: searchRegex },
    ];
  }

  const rentals = await Rental.find(query)
    .populate('user', 'name email phone')
    .populate('product', 'title brand images')
    .sort({ createdAt: -1 });

  // Calculate live KPI metrics across ALL rental records
  const allRentals = await Rental.find({});
  const activeCount = allRentals.filter((r) => r.rentalStatus === 'active').length;
  const pendingCount = allRentals.filter((r) => r.rentalStatus === 'pending' || r.rentalStatus === 'requested').length;
  const overdueCount = allRentals.filter((r) => r.rentalStatus === 'overdue').length;
  const returnedCount = allRentals.filter((r) => r.rentalStatus === 'returned').length;

  const totalDepositHeld = allRentals
    .filter((r) => r.depositStatus === 'held' || r.depositStatus === 'paid')
    .reduce((sum, r) => sum + (Number(r.securityDeposit) || 0), 0);

  const monthlyRevenue = allRentals
    .filter((r) => r.rentalStatus === 'active')
    .reduce((sum, r) => sum + (Number(r.rentAmountPerUnit) || 0), 0);

  const statusCounts = {
    All: allRentals.length,
    Active: activeCount,
    Pending: pendingCount,
    Overdue: overdueCount,
    Returned: returnedCount,
    Scheduled: allRentals.filter((r) => r.rentalStatus === 'approved').length,
    Cancelled: allRentals.filter((r) => r.rentalStatus === 'cancelled' || r.rentalStatus === 'rejected').length,
  };

  return ApiResponse.success(
    res,
    {
      rentals,
      kpis: {
        activeCount,
        pendingCount,
        totalDepositHeld,
        monthlyRevenue,
      },
      statusCounts,
      totalCount: rentals.length,
    },
    'All rentals fetched successfully'
  );
});

/**
 * @desc    Get single rental agreement by ID or rentalId
 * @route   GET /api/v1/rentals/:id
 * @access  Private
 */
const getRentalById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { rentalId: id };

  const rental = await Rental.findOne(filter).populate('user').populate('product');
  if (!rental) {
    throw new ApiError(404, 'Rental record not found');
  }

  return ApiResponse.success(res, rental, 'Rental agreement fetched successfully');
});

/**
 * @desc    Update rental request status, KYC, deposit & serial number (Admin)
 * @route   PUT /api/v1/rentals/:id/status
 * @access  Private/Admin
 */
const updateRentalStatus = asyncHandler(async (req, res) => {
  const { rentalStatus, depositStatus, kycStatus, serialNumber, notes } = req.body;

  const { id } = req.params;
  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { rentalId: id };

  const rental = await Rental.findOne(filter);
  if (!rental) {
    throw new ApiError(404, 'Rental record not found');
  }

  const prevStatus = rental.rentalStatus;

  if (rentalStatus) {
    rental.rentalStatus = rentalStatus.toLowerCase();

    // Append to timeline
    const timelineEntry = {
      status: rentalStatus,
      timestamp: new Date(),
    };

    if (rentalStatus === 'approved') {
      timelineEntry.title = 'Application & KYC Approved';
      timelineEntry.description = 'Rental contract approved. System prepped for dispatch.';
    } else if (rentalStatus === 'active') {
      timelineEntry.title = 'Device Delivered & Active on Lease';
      timelineEntry.description = `Hardware received by customer. Serial Tag: ${serialNumber || rental.serialNumber || 'Assigned'}.`;
    } else if (rentalStatus === 'returned') {
      timelineEntry.title = 'Device Returned & QC Verified';
      timelineEntry.description = 'Hardware returned in good condition. Security deposit clearance initiated.';
    } else if (rentalStatus === 'rejected') {
      timelineEntry.title = 'Rental Application Rejected';
      timelineEntry.description = notes || 'KYC documentation could not be verified.';
    }

    if (timelineEntry.title) {
      if (!rental.trackingTimeline) rental.trackingTimeline = [];
      rental.trackingTimeline.push(timelineEntry);
    }
  }

  if (depositStatus) rental.depositStatus = depositStatus.toLowerCase();
  if (kycStatus) rental.kycStatus = kycStatus.toLowerCase();
  if (serialNumber !== undefined) rental.serialNumber = serialNumber.trim();
  if (notes !== undefined) rental.notes = notes.trim();

  const updatedRental = await rental.save();

  // Also sync Payment status if deposit or rental marked paid/refunded
  try {
    const linkedPayment = await Payment.findOne({ referenceId: rental.rentalId });
    if (linkedPayment) {
      if (depositStatus === 'held' || depositStatus === 'paid' || rentalStatus === 'active') {
        linkedPayment.status = 'Completed';
        linkedPayment.paidAt = new Date();
      } else if (depositStatus === 'refunded' || rentalStatus === 'returned') {
        linkedPayment.status = 'Refunded';
        linkedPayment.refundedAt = new Date();
      }
      await linkedPayment.save();
    }
  } catch (syncErr) {
    console.error('Failed to sync rental payment:', syncErr.message);
  }

  return ApiResponse.success(res, updatedRental, 'Rental status updated successfully');
});

/**
 * @desc    Delete rental agreement (Admin)
 * @route   DELETE /api/v1/rentals/:id
 * @access  Private/Admin
 */
const deleteRental = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const isMongoId = mongoose.Types.ObjectId.isValid(id);
  const filter = isMongoId ? { _id: id } : { rentalId: id };

  const rental = await Rental.findOne(filter);
  if (!rental) {
    throw new ApiError(404, 'Rental record not found');
  }

  await Rental.deleteOne({ _id: rental._id });
  return ApiResponse.success(res, null, `Rental #${rental.rentalId} deleted successfully`);
});

module.exports = {
  createRentalRequest,
  getMyRentals,
  getAllRentals,
  getRentalById,
  updateRentalStatus,
  deleteRental,
};
