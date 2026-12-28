const path = require('path');
const fs = require('fs');
const Category = require('../models/Category');
const Product = require('../models/Product');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const {
  fileToDataUri,
  compressDataUriIfNeeded,
  IMAGE_PRESETS,
} = require('../middlewares/uploadMiddleware');

/**
 * Helper to slugify category name
 */
const slugify = (text) => {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
};

const serializePublicCategory = (category) => {
  const { type, rentPrice, startPrice, badge, features, ...publicCategory } = category;
  return publicCategory;
};

/**
 * @desc    Get all categories (public storefront gets active, admin gets all)
 * @route   GET /api/v1/categories
 * @access  Public
 */
const getCategories = asyncHandler(async (req, res) => {
  const { all, status, search } = req.query;

  const query = {};

  // If not explicitly requesting all (e.g. from admin panel), filter only active
  if (all !== 'true') {
    query.status = 'Active';
    query.type = { $ne: 'Rent Only' };
  } else if (status && status !== 'All Status') {
    query.status = status;
  }

  // Keyword search
  if (search) {
    const searchRegex = new RegExp(search.trim(), 'i');
    query.$or = [
      { name: searchRegex },
      { slug: searchRegex },
      { description: searchRegex },
    ];
  }

  // Sort by sortOrder, then name
  const categories = await Category.find(query)
    .sort({ sortOrder: 1, createdAt: -1 })
    .lean();

  // Dynamically count actual products per category from database
  const productCounts = await Product.aggregate([
    {
      $match: {
        status: 'Active',
        type: { $ne: 'Rent Only' },
        inStock: true,
        stock: { $gt: 0 },
      },
    },
    {
      $group: {
        _id: { $ifNull: ['$category', '$categorySlug'] },
        slugs: { $addToSet: '$categorySlug' },
        count: { $sum: 1 },
      },
    },
  ]);

  const countMap = {};
  for (const item of productCounts) {
    if (item._id) countMap[item._id.toString()] = item.count;
    if (Array.isArray(item.slugs)) {
      item.slugs.forEach((s) => {
        if (s) countMap[s.toLowerCase()] = item.count;
      });
    }
  }

  const enrichedCategories = categories.map((cat) => {
    const catId = cat._id ? cat._id.toString() : '';
    const catSlug = (cat.slug || '').toLowerCase();
    const liveCount = countMap[catId] || countMap[catSlug] || 0;
    return serializePublicCategory({
      ...cat,
      productCount: liveCount,
    });
  });

  return ApiResponse.success(res, enrichedCategories, 'Categories fetched successfully');
});

/**
 * @desc    Get single category by ID
 * @route   GET /api/v1/categories/:id
 * @access  Public
 */
const getCategoryById = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id).lean();
  if (!category || category.type === 'Rent Only') {
    throw new ApiError(404, 'Category not found');
  }
  const realCount = await Product.countDocuments({
    status: 'Active',
    type: { $ne: 'Rent Only' },
    inStock: true,
    stock: { $gt: 0 },
    $or: [{ category: category._id }, { categorySlug: category.slug }],
  });
  category.productCount = realCount;
  return ApiResponse.success(res, serializePublicCategory(category), 'Category fetched successfully');
});

/**
 * @desc    Get single category by Slug
 * @route   GET /api/v1/categories/slug/:slug
 * @access  Public
 */
const getCategoryBySlug = asyncHandler(async (req, res) => {
  const category = await Category.findOne({
    slug: req.params.slug.toLowerCase().trim(),
  }).lean();
  if (!category || category.type === 'Rent Only') {
    throw new ApiError(404, 'Category not found');
  }
  const realCount = await Product.countDocuments({
    status: 'Active',
    type: { $ne: 'Rent Only' },
    inStock: true,
    stock: { $gt: 0 },
    $or: [{ category: category._id }, { categorySlug: category.slug }],
  });
  category.productCount = realCount;
  return ApiResponse.success(res, serializePublicCategory(category), 'Category fetched successfully');
});

/**
 * @desc    Create new category (with optional image file upload)
 * @route   POST /api/v1/categories
 * @access  Private/Admin
 */
const createCategory = asyncHandler(async (req, res) => {
  const {
    name,
    slug,
    description,
    status = 'Active',
    iconType = 'laptop',
    productCount = 0,
    features = [],
    badge = null,
    sortOrder = 0,
  } = req.body;

  if (!name || !name.trim()) {
    throw new ApiError(400, 'Category name is required.');
  }

  const cleanSlug = slugify(slug || name);

  // Check unique slug or name
  const exists = await Category.findOne({
    $or: [{ slug: cleanSlug }, { name: name.trim() }],
  });
  if (exists) {
    throw new ApiError(409, 'A category with this name or slug already exists.');
  }

  // Dynamic Base64 image upload handling (saved directly in MongoDB)
  let imagePath = req.body.image || '';
  let imageName = req.body.imageName || '';

  if (req.file) {
    imagePath = await fileToDataUri(req.file, IMAGE_PRESETS.category);
    imageName = req.file.originalname;
  } else if (imagePath) {
    imagePath = await compressDataUriIfNeeded(imagePath, IMAGE_PRESETS.category);
  }

  // Parse features if passed as JSON string from multipart form
  let parsedFeatures = features;
  if (typeof features === 'string') {
    try {
      parsedFeatures = JSON.parse(features);
    } catch {
      parsedFeatures = features.split(',').map((f) => f.trim()).filter(Boolean);
    }
  }

  const category = await Category.create({
    name: name.trim(),
    slug: cleanSlug,
    description: description ? description.trim() : '',
    image: imagePath,
    imageName,
    iconType,
    status,
    isActive: status === 'Active',
    productCount: Number(productCount) || 0,
    features: Array.isArray(parsedFeatures) ? parsedFeatures : [],
    badge: badge || null,
    sortOrder: Number(sortOrder) || 0,
  });

  return ApiResponse.created(res, category, 'Category created successfully');
});

/**
 * @desc    Update category (with optional new image file)
 * @route   PUT /api/v1/categories/:id
 * @access  Private/Admin
 */
const updateCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) {
    throw new ApiError(404, 'Category not found');
  }

  const {
    name,
    slug,
    description,
    status,
    iconType,
    productCount,
    features,
    badge,
    sortOrder,
  } = req.body;

  // If name changed, check uniqueness
  if (name && name.trim() !== category.name) {
    const nameExists = await Category.findOne({
      name: name.trim(),
      _id: { $ne: category._id },
    });
    if (nameExists) {
      throw new ApiError(409, 'Category with this name already exists.');
    }
    category.name = name.trim();
  }

  if (slug) {
    category.slug = slugify(slug);
  }

  if (description !== undefined) category.description = description.trim();
  if (status) {
    category.status = status;
    category.isActive = status === 'Active';
  }
  if (iconType) category.iconType = iconType;
  if (productCount !== undefined) category.productCount = Number(productCount) || 0;
  if (badge !== undefined) category.badge = badge || null;
  if (sortOrder !== undefined) category.sortOrder = Number(sortOrder) || 0;

  if (features !== undefined) {
    let parsedFeatures = features;
    if (typeof features === 'string') {
      try {
        parsedFeatures = JSON.parse(features);
      } catch {
        parsedFeatures = features.split(',').map((f) => f.trim()).filter(Boolean);
      }
    }
    category.features = Array.isArray(parsedFeatures) ? parsedFeatures : [];
  }

  // Dynamic Base64 Image Replacement
  if (req.file) {
    if (category.image && category.image.startsWith('/uploads/')) {
      const oldPath = path.join(__dirname, '../../', category.image);
      if (fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch (err) {
          console.warn('Could not remove previous category image:', err.message);
        }
      }
    }
    category.image = await fileToDataUri(req.file, IMAGE_PRESETS.category);
    category.imageName = req.file.originalname;
  } else if (req.body.image !== undefined) {
    category.image = await compressDataUriIfNeeded(req.body.image, IMAGE_PRESETS.category);
    if (req.body.imageName !== undefined) {
      category.imageName = req.body.imageName;
    }
  }

  const updatedCategory = await category.save();

  return ApiResponse.success(res, updatedCategory, 'Category updated successfully');
});

/**
 * @desc    Delete category
 * @route   DELETE /api/v1/categories/:id
 * @access  Private/Admin
 */
const deleteCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) {
    throw new ApiError(404, 'Category not found');
  }

  // Delete uploaded file if present
  if (category.image && category.image.startsWith('/uploads/')) {
    const filePath = path.join(__dirname, '../../', category.image);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (err) {
        console.warn('Could not delete category image:', err.message);
      }
    }
  }

  await Category.findByIdAndDelete(req.params.id);

  return ApiResponse.success(res, null, 'Category removed successfully');
});

module.exports = {
  getCategories,
  getCategoryById,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  deleteCategory,
};
