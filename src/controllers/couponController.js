const Coupon = require('../models/Coupon');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');

/**
 * Seed default store coupons if collection is empty, and auto-sanitize legacy Indian amounts to Qatar Riyals
 */
const seedInitialCoupons = async () => {
  try {
    const count = await Coupon.countDocuments();
    if (count === 0) {
      await Coupon.create([
        {
          code: 'PRESTIGE10',
          description: '10% Instant Discount on all Laptops, Desktops and Accessories',
          discountType: 'percentage',
          discountValue: 10,
          minOrderAmount: 200,
          maxDiscountAmount: 500,
          usageLimit: 1000,
          usedCount: 42,
          isActive: true,
        },
        {
          code: 'FIRSTBUY',
          description: 'Flat 100 QAR Off on your first order at Prestige Computers',
          discountType: 'flat',
          discountValue: 100,
          minOrderAmount: 500,
          maxDiscountAmount: null,
          usageLimit: 500,
          usedCount: 28,
          isActive: true,
        },
        {
          code: 'FREESHIP',
          description: '100% Free Express Delivery on all orders across Qatar',
          discountType: 'free_shipping',
          discountValue: 0,
          minOrderAmount: 150,
          maxDiscountAmount: null,
          usageLimit: null,
          usedCount: 89,
          isActive: true,
        },
        {
          code: 'GAMING2026',
          description: 'Flat 250 QAR Off on high-performance RTX Gaming Rigs & Desktops',
          discountType: 'flat',
          discountValue: 250,
          minOrderAmount: 2000,
          maxDiscountAmount: null,
          usageLimit: 200,
          usedCount: 15,
          isActive: true,
        },
      ]);
      console.log('Default Qatar coupons seeded successfully.');
    } else {
      // Auto-sanitize existing database documents from legacy Indian INR values to Qatar Riyals (QAR)
      const legacyFirstbuy = await Coupon.findOne({ code: 'FIRSTBUY', minOrderAmount: { $gt: 1000 } });
      if (legacyFirstbuy) {
        legacyFirstbuy.description = 'Flat 100 QAR Off on your first order at Prestige Computers';
        legacyFirstbuy.discountValue = 100;
        legacyFirstbuy.minOrderAmount = 500;
        await legacyFirstbuy.save();
      }

      const legacyFreeship = await Coupon.findOne({ code: 'FREESHIP', description: { $regex: /India/i } });
      if (legacyFreeship) {
        legacyFreeship.description = '100% Free Express Delivery on all orders across Qatar';
        legacyFreeship.minOrderAmount = 150;
        await legacyFreeship.save();
      }

      const legacyGaming = await Coupon.findOne({ code: 'GAMING2026', minOrderAmount: { $gt: 5000 } });
      if (legacyGaming) {
        legacyGaming.description = 'Flat 250 QAR Off on high-performance RTX Gaming Rigs & Desktops';
        legacyGaming.discountValue = 250;
        legacyGaming.minOrderAmount = 2000;
        await legacyGaming.save();
      }

      const legacyPrestige = await Coupon.findOne({ code: 'PRESTIGE10', minOrderAmount: { $gt: 2000 } });
      if (legacyPrestige) {
        legacyPrestige.minOrderAmount = 200;
        legacyPrestige.maxDiscountAmount = 500;
        await legacyPrestige.save();
      }
    }
  } catch (err) {
    console.warn('Initial coupons seed check:', err.message);
  }
};

// Run seed on initialization
seedInitialCoupons();

/**
 * @desc    Get all active public coupons for storefront cart & checkout
 * @route   GET /api/v1/coupons/active
 * @access  Public
 */
exports.getActiveCoupons = asyncHandler(async (req, res, next) => {
  const now = new Date();
  const coupons = await Coupon.find({
    isActive: true,
    $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }],
    $or: [{ startDate: null }, { startDate: { $lte: now } }],
  })
    .select('code description discountType discountValue minOrderAmount maxDiscountAmount expiryDate usedCount usageLimit')
    .sort({ createdAt: -1 })
    .limit(10);

  return res.status(200).json(
    new ApiResponse(200, coupons, 'Active coupons retrieved successfully')
  );
});

/**
 * @desc    Validate a coupon code at checkout
 * @route   POST /api/v1/coupons/validate
 * @access  Public
 */
exports.validateCoupon = asyncHandler(async (req, res, next) => {
  const { code, cartTotal = 0, deliveryCharge = 0 } = req.body;

  if (!code || !code.trim()) {
    return next(new ApiError('Please enter a coupon code', 400));
  }

  const cleanCode = code.trim().toUpperCase();
  const coupon = await Coupon.findOne({ code: cleanCode });

  if (!coupon) {
    return next(
      new ApiError('Invalid coupon code. Please check and try again.', 404)
    );
  }

  if (!coupon.isActive) {
    return next(
      new ApiError('This coupon is currently inactive or disabled.', 400)
    );
  }

  const now = new Date();
  if (coupon.startDate && new Date(coupon.startDate) > now) {
    return next(new ApiError('This coupon promotion has not started yet.', 400));
  }

  if (coupon.expiryDate && new Date(coupon.expiryDate) < now) {
    return next(
      new ApiError('This coupon has expired and can no longer be used.', 400)
    );
  }

  if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
    return next(
      new ApiError('This coupon has reached its maximum redemption limit.', 400)
    );
  }

  const totalNum = Number(cartTotal) || 0;
  if (coupon.minOrderAmount && totalNum < coupon.minOrderAmount) {
    return next(
      new ApiError(
        `Minimum order amount of QAR ${coupon.minOrderAmount.toLocaleString()} is required to apply "${coupon.code}". (Current cart: QAR ${totalNum.toLocaleString()})`,
        400
      )
    );
  }

  // Calculate discount amount
  let discountAmount = 0;
  let isFreeShipping = false;

  if (coupon.discountType === 'percentage') {
    discountAmount = Math.round((totalNum * coupon.discountValue) / 100);
    if (coupon.maxDiscountAmount && discountAmount > coupon.maxDiscountAmount) {
      discountAmount = coupon.maxDiscountAmount;
    }
  } else if (coupon.discountType === 'flat') {
    discountAmount = Math.min(totalNum, coupon.discountValue);
  } else if (coupon.discountType === 'free_shipping') {
    discountAmount = Number(deliveryCharge) || 0;
    isFreeShipping = true;
  }

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        valid: true,
        code: coupon.code,
        description: coupon.description,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        discountAmount,
        isFreeShipping,
        minOrderAmount: coupon.minOrderAmount,
        maxDiscountAmount: coupon.maxDiscountAmount,
      },
      `Coupon "${coupon.code}" applied successfully! You save ${
        isFreeShipping
          ? 'on delivery charges'
          : `QAR ${discountAmount.toLocaleString()}`
      }.`
    )
  );
});

/**
 * @desc    Get all coupons with KPI stats and filters (Admin)
 * @route   GET /api/v1/coupons
 * @access  Private (Admin / Manager)
 */
exports.getAllCoupons = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const { search, status, type, sort } = req.query;

  const filter = {};
  const now = new Date();

  if (status === 'Active') {
    filter.isActive = true;
    filter.$or = [{ expiryDate: null }, { expiryDate: { $gt: now } }];
  } else if (status === 'Inactive') {
    filter.isActive = false;
  } else if (status === 'Expired') {
    filter.expiryDate = { $ne: null, $lt: now };
  }

  if (type && type !== 'All') {
    filter.discountType = type;
  }

  if (search && search.trim()) {
    const s = search.trim();
    filter.$or = [
      { code: { $regex: s, $options: 'i' } },
      { description: { $regex: s, $options: 'i' } },
    ];
  }

  let sortOption = { createdAt: -1 };
  if (sort === 'oldest') sortOption = { createdAt: 1 };
  else if (sort === 'usage') sortOption = { usedCount: -1 };
  else if (sort === 'discount') sortOption = { discountValue: -1 };

  const [coupons, totalCount, allCoupons] = await Promise.all([
    Coupon.find(filter).sort(sortOption).skip(skip).limit(limit).lean(),
    Coupon.countDocuments(filter),
    Coupon.find({}).lean(),
  ]);

  // Calculate high-level KPIs across all coupons
  const stats = {
    total: allCoupons.length,
    activeCount: 0,
    inactiveCount: 0,
    expiredCount: 0,
    totalRedemptions: 0,
  };

  allCoupons.forEach((c) => {
    stats.totalRedemptions += c.usedCount || 0;
    const isExpired = c.expiryDate && new Date(c.expiryDate) < now;
    if (isExpired) {
      stats.expiredCount += 1;
    } else if (c.isActive) {
      stats.activeCount += 1;
    } else {
      stats.inactiveCount += 1;
    }
  });

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        coupons,
        pagination: {
          totalCount,
          currentPage: page,
          totalPages: Math.ceil(totalCount / limit) || 1,
          limit,
        },
        stats,
      },
      'Coupons retrieved successfully'
    )
  );
});

/**
 * @desc    Get single coupon by ID
 * @route   GET /api/v1/coupons/:id
 * @access  Private (Admin / Manager)
 */
exports.getCouponById = asyncHandler(async (req, res, next) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) {
    return next(new ApiError('Coupon not found', 404));
  }
  return res
    .status(200)
    .json(new ApiResponse(200, coupon, 'Coupon retrieved successfully'));
});

/**
 * @desc    Create a new coupon (Admin)
 * @route   POST /api/v1/coupons
 * @access  Private (Admin / Manager)
 */
exports.createCoupon = asyncHandler(async (req, res, next) => {
  const {
    code,
    description,
    discountType = 'percentage',
    discountValue,
    minOrderAmount = 0,
    maxDiscountAmount = null,
    startDate,
    expiryDate,
    usageLimit = null,
    isActive = true,
  } = req.body;

  if (!code || !code.trim()) {
    return next(new ApiError('Coupon code is required', 400));
  }
  if (!description || !description.trim()) {
    return next(new ApiError('Coupon description is required', 400));
  }
  if (discountValue === undefined || discountValue === null || isNaN(discountValue)) {
    return next(new ApiError('Valid discount value is required', 400));
  }

  const cleanCode = code.trim().toUpperCase();

  const existing = await Coupon.findOne({ code: cleanCode });
  if (existing) {
    return next(
      new ApiError(`A coupon with code "${cleanCode}" already exists.`, 409)
    );
  }

  if (discountType === 'percentage' && (discountValue <= 0 || discountValue > 100)) {
    return next(new ApiError('Percentage discount must be between 1 and 100%', 400));
  }

  const coupon = await Coupon.create({
    code: cleanCode,
    description: description.trim(),
    discountType,
    discountValue: Number(discountValue),
    minOrderAmount: Number(minOrderAmount) || 0,
    maxDiscountAmount: maxDiscountAmount ? Number(maxDiscountAmount) : null,
    startDate: startDate ? new Date(startDate) : new Date(),
    expiryDate: expiryDate ? new Date(expiryDate) : null,
    usageLimit: usageLimit ? Number(usageLimit) : null,
    isActive: Boolean(isActive),
  });

  return res
    .status(201)
    .json(new ApiResponse(201, coupon, 'Coupon created successfully'));
});

/**
 * @desc    Update a coupon (Admin)
 * @route   PUT /api/v1/coupons/:id
 * @access  Private (Admin / Manager)
 */
exports.updateCoupon = asyncHandler(async (req, res, next) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) {
    return next(new ApiError('Coupon not found', 404));
  }

  const {
    code,
    description,
    discountType,
    discountValue,
    minOrderAmount,
    maxDiscountAmount,
    startDate,
    expiryDate,
    usageLimit,
    isActive,
  } = req.body;

  if (code && code.trim().toUpperCase() !== coupon.code) {
    const cleanCode = code.trim().toUpperCase();
    const existing = await Coupon.findOne({ code: cleanCode });
    if (existing && existing._id.toString() !== coupon._id.toString()) {
      return next(
        new ApiError(`Another coupon with code "${cleanCode}" already exists.`, 409)
      );
    }
    coupon.code = cleanCode;
  }

  if (description !== undefined) coupon.description = description.trim();
  if (discountType !== undefined) coupon.discountType = discountType;
  if (discountValue !== undefined) coupon.discountValue = Number(discountValue);
  if (minOrderAmount !== undefined) coupon.minOrderAmount = Number(minOrderAmount);
  if (maxDiscountAmount !== undefined)
    coupon.maxDiscountAmount = maxDiscountAmount ? Number(maxDiscountAmount) : null;
  if (startDate !== undefined)
    coupon.startDate = startDate ? new Date(startDate) : coupon.startDate;
  if (expiryDate !== undefined)
    coupon.expiryDate = expiryDate ? new Date(expiryDate) : null;
  if (usageLimit !== undefined)
    coupon.usageLimit = usageLimit ? Number(usageLimit) : null;
  if (isActive !== undefined) coupon.isActive = Boolean(isActive);

  await coupon.save();

  return res
    .status(200)
    .json(new ApiResponse(200, coupon, 'Coupon updated successfully'));
});

/**
 * @desc    Toggle coupon active status (Admin)
 * @route   PATCH /api/v1/coupons/:id/toggle
 * @access  Private (Admin / Manager)
 */
exports.toggleCouponStatus = asyncHandler(async (req, res, next) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) {
    return next(new ApiError('Coupon not found', 404));
  }

  coupon.isActive = !coupon.isActive;
  await coupon.save();

  return res.status(200).json(
    new ApiResponse(
      200,
      { id: coupon._id, code: coupon.code, isActive: coupon.isActive },
      `Coupon "${coupon.code}" is now ${coupon.isActive ? 'Active' : 'Disabled'}.`
    )
  );
});

/**
 * @desc    Delete a coupon (Admin)
 * @route   DELETE /api/v1/coupons/:id
 * @access  Private (Admin)
 */
exports.deleteCoupon = asyncHandler(async (req, res, next) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) {
    return next(new ApiError('Coupon not found', 404));
  }

  await coupon.deleteOne();

  return res
    .status(200)
    .json(new ApiResponse(200, null, 'Coupon deleted successfully'));
});
