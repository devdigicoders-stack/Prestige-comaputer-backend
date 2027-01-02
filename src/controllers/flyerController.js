const path = require('path');
const fs = require('fs');
const Flyer = require('../models/Flyer');
const Product = require('../models/Product');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const {
  fileToDataUri,
  compressDataUriIfNeeded,
  IMAGE_PRESETS,
} = require('../middlewares/uploadMiddleware');

const parseQatarDate = (value, endOfDay = false) => {
  if (!value) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const parsed = new Date(
    dateOnly
      ? `${value}T${endOfDay ? '23:59:59.999' : '00:00:00'}+03:00`
      : value
  );
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(400, 'Campaign dates must be valid dates');
  }
  return parsed;
};

const normalizeProductSkus = (value) => {
  const skus = Array.isArray(value) ? value : String(value || '').split(',');
  return [...new Set(skus.map((sku) => sku.trim()).filter(Boolean))];
};

const deriveCategorySlug = (categorySlug, category, isBannerMode = false) => {
  if (categorySlug && String(categorySlug).trim()) {
    return String(categorySlug).trim().toLowerCase();
  }
  const label = String(category || '').toLowerCase();
  if (label.includes('pre-owned') || label.includes('preowned')) return 'pre-owned';
  if (label.includes('business') || label.includes('enterprise')) return 'business';
  if (label.includes('accessor')) return 'accessories';
  if (label.includes('all')) return 'all';
  if (label.includes('gaming')) return 'gaming';
  if (isBannerMode && (!label || label === 'banner')) return 'banner';
  return label.split(' ')[0] || 'gaming';
};

const deriveFlyerLink = (link, categorySlug) => {
  const trimmed = String(link || '').trim();
  if (trimmed) return trimmed;
  if (!categorySlug || categorySlug === 'all' || categorySlug === 'banner') return '/products';
  return `/products?category=${categorySlug}`;
};

const fileToBase64DataUrl = async (file, isBannerMode = false) => {
  if (!file) return null;
  const preset = isBannerMode ? IMAGE_PRESETS.banner : IMAGE_PRESETS.product;
  const dataUri = await fileToDataUri(file, preset);

  if (file.path && fs.existsSync(file.path)) {
    fs.unlink(file.path, () => {});
  }
  return dataUri || null;
};

/**
 * @desc    Get all flyers (public gets active, admin gets all)
 * @route   GET /api/v1/flyers
 * @access  Public
 */
const getFlyers = asyncHandler(async (req, res) => {
  const { all, category, search } = req.query;

  const query = {};

  if (all !== 'true') {
    query.isActive = true;
    const now = new Date();
    query.$and = [
      {
        $or: [
          { isBanner: true },
          {
            validUntil: { $gte: now },
            $or: [{ validFrom: null }, { validFrom: { $exists: false } }, { validFrom: { $lte: now } }],
          },
        ],
      },
    ];
  }

  if (category && category !== 'All') {
    query.categorySlug = category.toLowerCase();
  }

  if (search) {
    const searchRegex = new RegExp(search.trim(), 'i');
    const searchPredicate = {
      $or: [
        { title: searchRegex },
        { titleAr: searchRegex },
        { category: searchRegex },
        { issueNumber: searchRegex },
      ],
    };
    query.$and = query.$and ? [...query.$and, searchPredicate] : [searchPredicate];
  }

  const flyers = await Flyer.find(query).sort({ sortOrder: 1, createdAt: -1 }).lean();

  const now = new Date();
  const formattedFlyers = flyers.map((doc) => {
    if (doc.isBanner) {
      return {
        ...doc,
        isExpired: false,
        daysLeft: null,
      };
    }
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
  const doc = await Flyer.findById(req.params.id).lean();
  if (!doc) {
    throw new ApiError(404, 'Flyer not found');
  }

  const now = new Date();
  const validUntilDate = doc.validUntil ? new Date(doc.validUntil) : null;
  const validFromDate = doc.validFrom ? new Date(doc.validFrom) : null;
  if (
    !doc.isActive ||
    !validUntilDate ||
    validUntilDate < now ||
    (validFromDate && validFromDate > now)
  ) {
    throw new ApiError(404, 'Active flyer not found');
  }
  const isExpired = Boolean(validUntilDate && validUntilDate < now);
  const daysLeft = validUntilDate
    ? Math.ceil((validUntilDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    : null;

  let products;
  if (req.query.includeProducts === 'true') {
    const productFilter = {
      status: 'Active',
      stock: { $gt: 0 },
      type: { $ne: 'Rent Only' },
    };

    if (Array.isArray(doc.productSkus) && doc.productSkus.length > 0) {
      productFilter.sku = { $in: doc.productSkus };
    } else if (doc.categorySlug && doc.categorySlug !== 'all' && doc.categorySlug !== 'banner') {
      productFilter.categorySlug = doc.categorySlug.toLowerCase();
    }

    const matchedProducts = await Product.find(productFilter)
      .select('name title slug sku price originalPrice comparePrice stock inStock status category categorySlug brand image images isFeatured')
      .limit(48)
      .lean();

    if (Array.isArray(doc.productSkus) && doc.productSkus.length > 0) {
      const bySku = new Map(matchedProducts.map((p) => [p.sku, p]));
      products = doc.productSkus.map((sku) => bySku.get(sku)).filter(Boolean);
    } else {
      products = matchedProducts;
    }
  }

  return res.status(200).json(
    new ApiResponse(200, {
      ...doc,
      isExpired,
      daysLeft,
      ...(products !== undefined ? { products } : {}),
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
    subtitle,
    subtitleAr,
    issueNumber,
    category,
    categoryAr,
    categorySlug,
    accentColor,
    bgBorder,
    pdfUrl,
    link,
    productSkus,
    coverImageAr,
    whatsappMessage,
    isActive,
    isBanner,
    sortOrder,
    validUntil,
    validFrom,
  } = req.body;

  const isBannerMode = isBanner === true || isBanner === 'true';

  if (!isBannerMode && !title) {
    throw new ApiError(400, 'Flyer title is required');
  }

  const imagePreset = isBannerMode ? IMAGE_PRESETS.banner : IMAGE_PRESETS.product;
  let coverImage = req.body.coverImage || '/banner/product.png';
  if (req.file) {
    const base64Image = await fileToBase64DataUrl(req.file, isBannerMode);
    if (base64Image) {
      coverImage = base64Image;
    }
  } else if (isBannerMode && !req.body.coverImage) {
    throw new ApiError(400, 'Banner image is required');
  } else if (coverImage) {
    coverImage = await compressDataUriIfNeeded(coverImage, imagePreset);
  }
  const compressedCoverImageAr = coverImageAr
    ? await compressDataUriIfNeeded(coverImageAr, imagePreset)
    : '';

  let parsedValidUntil = null;
  let parsedValidFrom = null;
  if (!isBannerMode) {
    if (!validUntil) {
      throw new ApiError(400, 'Campaign expiry date is required');
    }
    parsedValidUntil = parseQatarDate(validUntil, true);
    parsedValidFrom = parseQatarDate(validFrom, false);
    if (parsedValidFrom && parsedValidFrom > parsedValidUntil) {
      throw new ApiError(400, 'Campaign start date must be on or before its expiry date');
    }
  }
  const normalizedSkus = normalizeProductSkus(productSkus);
  if (normalizedSkus.length) {
    const activeProducts = await Product.countDocuments({
      sku: { $in: normalizedSkus },
      status: 'Active',
      stock: { $gt: 0 },
      type: { $ne: 'Rent Only' },
    });
    if (activeProducts !== normalizedSkus.length) {
      throw new ApiError(400, 'Every campaign SKU must identify an active, in-stock product');
    }
  }

  const resolvedCategorySlug = deriveCategorySlug(categorySlug, category, isBannerMode);
  const resolvedLink = deriveFlyerLink(link, resolvedCategorySlug);

  const flyer = await Flyer.create({
    title: title ? String(title).trim() : (isBannerMode ? 'Home Banner' : ''),
    isBanner: isBannerMode,
    titleAr: titleAr || '',
    subtitle: subtitle || '',
    subtitleAr: subtitleAr || '',
    issueNumber: issueNumber || (isBannerMode ? 'Banner' : 'Issue 01'),
    category: category || (isBannerMode ? 'Banner' : 'Gaming Division'),
    categoryAr: categoryAr || '',
    categorySlug: resolvedCategorySlug,
    accentColor: accentColor || '#C51630',
    bgBorder: bgBorder || '#fca5a5',
    coverImage,
    coverImageAr: compressedCoverImageAr,
    pdfUrl: pdfUrl || '',
    link: resolvedLink,
    productSkus: normalizedSkus,
    whatsappMessage: whatsappMessage || 'Hi Prestige Computers, I want information about this campaign.',
    isActive: isActive !== undefined ? (isActive === 'true' || isActive === true) : true,
    sortOrder: sortOrder ? Number(sortOrder) : 0,
    validUntil: parsedValidUntil,
    validFrom: parsedValidFrom,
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

  const targetIsBannerPre =
    updateData.isBanner !== undefined
      ? updateData.isBanner === 'true' || updateData.isBanner === true
      : Boolean(flyer.isBanner);
  const imagePreset = targetIsBannerPre ? IMAGE_PRESETS.banner : IMAGE_PRESETS.product;

  if (req.file) {
    const base64Image = await fileToBase64DataUrl(req.file, targetIsBannerPre);
    if (base64Image) {
      updateData.coverImage = base64Image;
    }
  } else if (updateData.coverImage) {
    updateData.coverImage = await compressDataUriIfNeeded(updateData.coverImage, imagePreset);
  }
  if (updateData.coverImageAr) {
    updateData.coverImageAr = await compressDataUriIfNeeded(updateData.coverImageAr, imagePreset);
  }

  if (updateData.isBanner !== undefined) {
    updateData.isBanner = updateData.isBanner === 'true' || updateData.isBanner === true;
  }
  const targetIsBanner = updateData.isBanner !== undefined ? updateData.isBanner : flyer.isBanner;

  if (updateData.isActive !== undefined) {
    updateData.isActive = updateData.isActive === 'true' || updateData.isActive === true;
  }
  if (updateData.sortOrder !== undefined) {
    updateData.sortOrder = Number(updateData.sortOrder);
  }
  if (targetIsBanner) {
    updateData.validUntil = null;
    updateData.validFrom = null;
    if (!updateData.title) updateData.title = flyer.title || 'Home Banner';
  } else {
    if (updateData.validUntil !== undefined) {
      if (!updateData.validUntil || updateData.validUntil === 'null') {
        throw new ApiError(400, 'Campaign expiry date is required');
      }
      updateData.validUntil = parseQatarDate(updateData.validUntil, true);
    }
    if (updateData.validFrom !== undefined) {
      updateData.validFrom =
        !updateData.validFrom || updateData.validFrom === 'null'
          ? null
          : parseQatarDate(updateData.validFrom, false);
    }
  }
  if (updateData.productSkus !== undefined) {
    updateData.productSkus = normalizeProductSkus(updateData.productSkus);
    if (updateData.productSkus.length) {
      const activeProducts = await Product.countDocuments({
        sku: { $in: updateData.productSkus },
        status: 'Active',
        stock: { $gt: 0 },
        type: { $ne: 'Rent Only' },
      });
      if (activeProducts !== updateData.productSkus.length) {
        throw new ApiError(400, 'Every campaign SKU must identify an active, in-stock product');
      }
    }
    const effectiveValidFrom =
      updateData.validFrom === undefined ? flyer.validFrom : updateData.validFrom;
    const effectiveValidUntil =
      updateData.validUntil === undefined ? flyer.validUntil : updateData.validUntil;
    if (effectiveValidFrom && effectiveValidUntil && effectiveValidFrom > effectiveValidUntil) {
      throw new ApiError(400, 'Campaign start date must be on or before its expiry date');
    }
  }

  if (updateData.category !== undefined || updateData.categorySlug !== undefined) {
    updateData.categorySlug = deriveCategorySlug(
      updateData.categorySlug ?? flyer.categorySlug,
      updateData.category ?? flyer.category,
      targetIsBanner
    );
  }
  if (updateData.link !== undefined && !String(updateData.link || '').trim()) {
    updateData.link = deriveFlyerLink('', updateData.categorySlug ?? flyer.categorySlug);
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
  const newDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  newDate.setUTCHours(20, 59, 59, 999);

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
