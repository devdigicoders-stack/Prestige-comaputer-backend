const path = require('path');
const fs = require('fs');
const Flyer = require('../models/Flyer');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

// Initial seed flyers matching the 3 pillars of Prestige Computers
const DEFAULT_FLYERS = [
  {
    title: 'Gaming Flier — Issue 01',
    titleAr: 'نشرة أجهزة الألعاب — العدد 01',
    issueNumber: 'Issue 01',
    category: 'Gaming Division',
    categoryAr: 'قسم الألعاب الاحترافية',
    categorySlug: 'gaming',
    dateBadge: 'Valid This Week',
    dateBadgeAr: 'ساري هذا الأسبوع',
    productCount: '48 Products Inside',
    productCountAr: '48 منتج متوفر بالنشرة',
    accentColor: '#dc1414',
    bgBorder: '#fca5a5',
    coverImage: '/banner/product.png',
    link: '/products?category=gaming',
    whatsappMessage: 'Hi Prestige Computers, I want to inquire about the Weekly Gaming Flier deals at Al Mirqab Mall.',
    isActive: true,
    sortOrder: 1,
  },
  {
    title: 'Business Flier — Issue 02',
    titleAr: 'نشرة أجهزة الشركات — العدد 02',
    issueNumber: 'Issue 02',
    category: 'Business & Workstations',
    categoryAr: 'حلول الأعمال والمؤسسات',
    categorySlug: 'business',
    dateBadge: 'Corporate & Retail',
    dateBadgeAr: 'للشركات والأفراد',
    productCount: '52 Products Inside',
    productCountAr: '52 منتج متوفر بالنشرة',
    accentColor: '#2563eb',
    bgBorder: '#93c5fd',
    coverImage: '/banner/storefront.png',
    link: '/products?category=business',
    whatsappMessage: 'Hi Prestige Computers, I want to inquire about the Weekly Business & Workstations Flier.',
    isActive: true,
    sortOrder: 2,
  },
  {
    title: 'Pre-Owned Flier — Issue 03',
    titleAr: 'نشرة الأجهزة المستعملة — العدد 03',
    issueNumber: 'Issue 03',
    category: 'Genuine Certified Deals',
    categoryAr: 'أجهزة مفحوصة ومضمونة',
    categorySlug: 'pre-owned',
    dateBadge: 'Limited Stock',
    dateBadgeAr: 'كميات محدودة',
    productCount: '44 Products Inside',
    productCountAr: '44 منتج متوفر بالنشرة',
    accentColor: '#059669',
    bgBorder: '#6ee7b7',
    coverImage: '/banner/about.png',
    link: '/products?category=pre-owned',
    whatsappMessage: 'Hi Prestige Computers, I am inquiring about the Genuine Pre-Owned Flier inventory.',
    isActive: true,
    sortOrder: 3,
  },
];

/**
 * @desc    Get all flyers (public gets active, admin gets all)
 * @route   GET /api/v1/flyers
 * @access  Public
 */
const getFlyers = asyncHandler(async (req, res) => {
  const { all, category, search } = req.query;

  // Auto-seed if database collection is empty
  const count = await Flyer.countDocuments();
  if (count === 0) {
    try {
      await Flyer.insertMany(DEFAULT_FLYERS);
    } catch (e) {
      console.warn('Flyer auto-seed warning:', e.message);
    }
  }

  const query = {};

  if (all !== 'true') {
    query.isActive = true;
  }

  if (category && category !== 'All') {
    query.categorySlug = category.toLowerCase();
  }

  if (search) {
    const searchRegex = new RegExp(search.trim(), 'i');
    query.$or = [
      { title: searchRegex },
      { titleAr: searchRegex },
      { category: searchRegex },
      { issueNumber: searchRegex },
    ];
  }

  const flyers = await Flyer.find(query).sort({ sortOrder: 1, createdAt: -1 });

  const now = new Date();
  const formattedFlyers = flyers.map((f) => {
    const doc = f.toObject ? f.toObject() : { ...f };
    const validUntilDate = doc.validUntil ? new Date(doc.validUntil) : null;
    const isExpired = Boolean(validUntilDate && validUntilDate < now);
    const daysLeft = validUntilDate
      ? Math.ceil((validUntilDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
      : null;
    return {
      ...doc,
      isExpired,
      daysLeft,
    };
  });

  return res.status(200).json(
    new ApiResponse(200, {
      flyers: formattedFlyers,
      count: formattedFlyers.length,
    }, 'Flyers retrieved successfully')
  );
});

/**
 * @desc    Get single flyer by ID
 * @route   GET /api/v1/flyers/:id
 * @access  Public
 */
const getFlyerById = asyncHandler(async (req, res) => {
  const flyer = await Flyer.findById(req.params.id);
  if (!flyer) {
    throw new ApiError(404, 'Flyer not found');
  }

  const doc = flyer.toObject ? flyer.toObject() : { ...flyer };
  const now = new Date();
  const validUntilDate = doc.validUntil ? new Date(doc.validUntil) : null;
  const isExpired = Boolean(validUntilDate && validUntilDate < now);
  const daysLeft = validUntilDate
    ? Math.ceil((validUntilDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    : null;

  return res.status(200).json(
    new ApiResponse(200, {
      ...doc,
      isExpired,
      daysLeft,
    }, 'Flyer details retrieved')
  );
});

/**
 * @desc    Create a new flyer
 * @route   POST /api/v1/flyers
 * @access  Private/Admin
 */
const createFlyer = asyncHandler(async (req, res) => {
  const {
    title,
    titleAr,
    issueNumber,
    category,
    categoryAr,
    categorySlug,
    dateBadge,
    dateBadgeAr,
    productCount,
    productCountAr,
    accentColor,
    bgBorder,
    pdfUrl,
    link,
    whatsappMessage,
    isActive,
    sortOrder,
    validUntil,
  } = req.body;

  if (!title) {
    throw new ApiError(400, 'Flyer title is required');
  }

  let coverImage = req.body.coverImage || '/banner/product.png';
  if (req.file) {
    coverImage = `/uploads/${req.file.filename}`;
  }

  let parsedValidUntil = null;
  if (validUntil) {
    const d = new Date(validUntil);
    if (!isNaN(d.getTime())) {
      parsedValidUntil = d;
    }
  }

  const flyer = await Flyer.create({
    title,
    titleAr: titleAr || '',
    issueNumber: issueNumber || 'Issue 01',
    category: category || 'Gaming Division',
    categoryAr: categoryAr || '',
    categorySlug: (categorySlug || (category ? category.toLowerCase().split(' ')[0] : 'gaming')),
    dateBadge: dateBadge || 'Valid This Week',
    dateBadgeAr: dateBadgeAr || 'ساري هذا الأسبوع',
    productCount: productCount || '48 Products Inside',
    productCountAr: productCountAr || '48 منتج متوفر بالنشرة',
    accentColor: accentColor || '#dc1414',
    bgBorder: bgBorder || '#fca5a5',
    coverImage,
    pdfUrl: pdfUrl || '',
    link: link || '/products?category=gaming',
    whatsappMessage: whatsappMessage || 'Hi Prestige Computers, please send me details about this weekly flyer.',
    isActive: isActive !== undefined ? (isActive === 'true' || isActive === true) : true,
    sortOrder: sortOrder ? Number(sortOrder) : 0,
    validUntil: parsedValidUntil,
  });

  return res.status(201).json(new ApiResponse(201, flyer, 'Flyer created successfully'));
});

/**
 * @desc    Update flyer
 * @route   PUT /api/v1/flyers/:id
 * @access  Private/Admin
 */
const updateFlyer = asyncHandler(async (req, res) => {
  const flyer = await Flyer.findById(req.params.id);
  if (!flyer) {
    throw new ApiError(404, 'Flyer not found');
  }

  const updateData = { ...req.body };

  if (req.file) {
    updateData.coverImage = `/uploads/${req.file.filename}`;
  }

  if (updateData.isActive !== undefined) {
    updateData.isActive = updateData.isActive === 'true' || updateData.isActive === true;
  }
  if (updateData.sortOrder !== undefined) {
    updateData.sortOrder = Number(updateData.sortOrder);
  }
  if (updateData.validUntil !== undefined) {
    if (!updateData.validUntil || updateData.validUntil === '' || updateData.validUntil === 'null') {
      updateData.validUntil = null;
    } else {
      const d = new Date(updateData.validUntil);
      updateData.validUntil = isNaN(d.getTime()) ? null : d;
    }
  }

  const updated = await Flyer.findByIdAndUpdate(req.params.id, updateData, {
    new: true,
    runValidators: true,
  });

  return res.status(200).json(new ApiResponse(200, updated, 'Flyer updated successfully'));
});

/**
 * @desc    Renew / extend flyer validity
 * @route   PATCH /api/v1/flyers/:id/renew
 * @access  Private/Admin
 */
const renewFlyer = asyncHandler(async (req, res) => {
  const flyer = await Flyer.findById(req.params.id);
  if (!flyer) {
    throw new ApiError(404, 'Flyer not found');
  }

  const days = req.body.days ? Number(req.body.days) : 7;
  const newDate = new Date();
  newDate.setDate(newDate.getDate() + days);
  newDate.setHours(23, 59, 59, 999);

  flyer.validUntil = newDate;
  flyer.isActive = true;
  await flyer.save();

  const doc = flyer.toObject();
  return res.status(200).json(
    new ApiResponse(200, {
      ...doc,
      isExpired: false,
      daysLeft: days,
    }, `Flyer renewed for ${days} days`)
  );
});

/**
 * @desc    Toggle flyer active/inactive status
 * @route   PATCH /api/v1/flyers/:id/toggle-status
 * @access  Private/Admin
 */
const toggleFlyerStatus = asyncHandler(async (req, res) => {
  const flyer = await Flyer.findById(req.params.id);
  if (!flyer) {
    throw new ApiError(404, 'Flyer not found');
  }

  flyer.isActive = !flyer.isActive;
  await flyer.save();

  return res.status(200).json(
    new ApiResponse(200, flyer, `Flyer is now ${flyer.isActive ? 'Active' : 'Hidden'}`)
  );
});

/**
 * @desc    Delete flyer
 * @route   DELETE /api/v1/flyers/:id
 * @access  Private/Admin
 */
const deleteFlyer = asyncHandler(async (req, res) => {
  const flyer = await Flyer.findById(req.params.id);
  if (!flyer) {
    throw new ApiError(404, 'Flyer not found');
  }

  // Optional: remove local upload image file if exists
  if (flyer.coverImage && flyer.coverImage.startsWith('/uploads/')) {
    const filename = flyer.coverImage.replace('/uploads/', '');
    const filePath = path.join(__dirname, '../../uploads', filename);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (err) {
        console.warn('Could not remove flyer cover image:', err.message);
      }
    }
  }

  await flyer.deleteOne();

  return res.status(200).json(new ApiResponse(200, null, 'Flyer deleted successfully'));
});

module.exports = {
  getFlyers,
  getFlyerById,
  createFlyer,
  updateFlyer,
  toggleFlyerStatus,
  renewFlyer,
  deleteFlyer,
};
