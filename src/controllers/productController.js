const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const Category = require('../models/Category');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { isProductReadyForSale } = require('../utils/productEligibility');
const { createNewProductNotification } = require('../utils/notificationHelper');
const {
  fileToDataUri,
  compressDataUriIfNeeded,
  IMAGE_PRESETS,
} = require('../middlewares/uploadMiddleware');

/**
 * Helper to safely delete local uploaded image file from disk
 */
const deleteFileQuietly = (filePath) => {
  try {
    if (!filePath || !filePath.startsWith('/uploads/')) return;
    const filename = path.basename(filePath);
    const absolutePath = path.join(__dirname, '../../uploads', filename);
    if (fs.existsSync(absolutePath)) {
      fs.unlinkSync(absolutePath);
    }
  } catch (err) {
    console.warn('⚠️ Could not remove file:', filePath, err.message);
  }
};

/**
 * Generate a clean URL-friendly slug
 */
const generateSlug = (text) => {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
};

const normalizeSku = (value) => String(value || '').trim().toUpperCase();

const assertUniqueSku = async (sku, excludedId = null) => {
  const normalizedSku = normalizeSku(sku);
  if (!normalizedSku) {
    throw new ApiError(400, 'A unique SKU is required for every product listing');
  }
  const escapedSku = normalizedSku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const query = { sku: new RegExp(`^${escapedSku}$`, 'i') };
  if (excludedId) query._id = { $ne: excludedId };
  if (await Product.exists(query)) {
    throw new ApiError(409, 'This SKU is already assigned to another product');
  }
  return normalizedSku;
};

const assertValidCondition = (condition) => {
  if (!['Brand-New', 'Pre-Owned'].includes(condition)) {
    throw new ApiError(400, 'Product condition must be Brand-New or Pre-Owned');
  }
  return condition;
};

const assertProductDescription = (description) => {
  const normalized = String(description || '').trim();
  if (!normalized) {
    throw new ApiError(400, 'A verified product description is required');
  }
  return normalized;
};

const PUBLIC_PRODUCT_EXCLUSIONS = [
  '-type',
  '-stockHistory',
  '-rentPrice',
  '-rentPerMonth',
  '-deposit',
  '-onRent',
  '-isFreeDelivery',
  '-deliveryCharge',
  '-badge',
  '-badgeType',
  '-originalPrice',
  '-comparePrice',
  '-rating',
  '-reviewCount',
  '-numReviews',
  '-soldCount',
  '-emi',
  '-discount',
  '-offerName',
  '-offerPrice',
  '-offerValidTill',
  '-offerActive',
].join(' ');

const PUBLIC_PRODUCT_DETAIL_EXCLUSIONS = PUBLIC_PRODUCT_EXCLUSIONS
  .split(' ')
  .filter((field) => field !== '-type')
  .join(' ');

/**
 * Helper to keep Category productCount synced in real-time
 */
const syncCategoryCounts = async (identifiers = []) => {
  try {
    for (const val of identifiers) {
      if (!val) continue;
      const filter = mongoose.Types.ObjectId.isValid(val)
        ? { _id: val }
        : { $or: [{ slug: val }, { name: val }] };
      const cat = await Category.findOne(filter);
      if (cat) {
        const count = await Product.countDocuments({
          $or: [{ category: cat._id }, { categorySlug: cat.slug }],
        });
        await Category.updateOne({ _id: cat._id }, { $set: { productCount: count } });
      }
    }
  } catch (err) {
    console.warn('⚠️ Category product count sync error:', err.message);
  }
};

/**
 * @desc    Get all products with fast indexed filtering, search, sorting & pagination
 * @route   GET /api/v1/products
 * @access  Public
 */
const getProducts = asyncHandler(async (req, res) => {
  const {
    category,
    categorySlug,
    brand,
    minPrice,
    maxPrice,
    cpu,
    processor,
    ram,
    tag,
    isFeatured,
    status,
    all,
    search,
    keyword,
    sort = 'popularity',
    page = 1,
    limit = 50,
  } = req.query;

  const query = {};
  query.type = { $ne: 'Rent Only' };

  // Status Filter: Public requests see only Active products by default; Admin with all=true sees all
  if (all === 'true') {
    if (status && status !== 'All Status') {
      query.status = status;
    }
  } else {
    query.status = status ? status : 'Active';
  }

  // Category Filter
  if (category && category !== 'all' && category !== 'All Categories') {
    if (mongoose.Types.ObjectId.isValid(category)) {
      query.category = category;
    } else {
      query.$or = [
        { categorySlug: category.toLowerCase().trim() },
        { categoryName: new RegExp(`^${category}$`, 'i') },
      ];
    }
  }

  if (categorySlug && categorySlug !== 'all') {
    query.categorySlug = categorySlug.toLowerCase().trim();
  }

  // Brand Filter (supports comma-separated list e.g. "Dell,HP,Lenovo")
  if (brand) {
    const brands = brand
      .split(',')
      .map((b) => b.trim())
      .filter(Boolean);
    if (brands.length === 1) {
      query.brand = new RegExp(`^${brands[0]}$`, 'i');
    } else if (brands.length > 1) {
      query.brand = { $in: brands.map((b) => new RegExp(`^${b}$`, 'i')) };
    }
  }

  // Tag filter
  if (tag && tag !== 'All Products') {
    query.tags = tag;
  }

  // Featured flag
  if (isFeatured === 'true') {
    query.isFeatured = true;
  }

  // Price range
  if (minPrice || maxPrice) {
    query.price = {};
    if (minPrice && !isNaN(minPrice)) query.price.$gte = Number(minPrice);
    if (maxPrice && !isNaN(maxPrice)) query.price.$lte = Number(maxPrice);
  }

  // Processor / CPU filter (supports comma-separated values)
  const cpuFilter = cpu || processor;
  if (cpuFilter) {
    const cpus = cpuFilter.split(',').map((c) => c.trim()).filter(Boolean);
    if (cpus.length === 1) {
      query.$or = [
        { 'specs.cpu': new RegExp(cpus[0], 'i') },
        { 'specs.processor': new RegExp(cpus[0], 'i') },
      ];
    } else if (cpus.length > 1) {
      const regexes = cpus.map((c) => new RegExp(c, 'i'));
      query.$or = [
        { 'specs.cpu': { $in: regexes } },
        { 'specs.processor': { $in: regexes } },
      ];
    }
  }

  // RAM filter (supports comma-separated values)
  if (ram) {
    const rams = ram.split(',').map((r) => r.trim()).filter(Boolean);
    if (rams.length === 1) {
      query['specs.ram'] = new RegExp(rams[0], 'i');
    } else if (rams.length > 1) {
      query['specs.ram'] = { $in: rams.map((r) => new RegExp(r, 'i')) };
    }
  }

  // Search keyword across name, brand, sku, description, cpu
  const searchTerm = (search || keyword || '').trim();
  if (searchTerm) {
    const searchRegex = new RegExp(searchTerm, 'i');
    query.$or = [
      { name: searchRegex },
      { brand: searchRegex },
      { sku: searchRegex },
      { description: searchRegex },
      { 'specs.cpu': searchRegex },
      { 'specs.processor': searchRegex },
      { categoryName: searchRegex },
    ];
  }

  // Sorting
  let sortOption = { sortOrder: 1, createdAt: -1 };
  if (sort === 'price-low' || sort === 'price_asc') {
    sortOption = { price: 1 };
  } else if (sort === 'price-high' || sort === 'price_desc') {
    sortOption = { price: -1 };
  } else if (sort === 'rating') {
    sortOption = { sortOrder: 1, createdAt: -1 };
  } else if (sort === 'newest') {
    sortOption = { createdAt: -1 };
  } else if (sort === 'popularity') {
    sortOption = { sortOrder: 1, createdAt: -1 };
  }

  // Pagination
  const pageNum = Math.max(1, parseInt(page, 10));
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10)));
  const skip = (pageNum - 1) * limitNum;

  // Ultra-fast lean parallel query
  const productQuery = Product.find(query);
  if (all !== 'true') productQuery.select(PUBLIC_PRODUCT_EXCLUSIONS);

  const [products, total] = await Promise.all([
    productQuery.sort(sortOption).skip(skip).limit(limitNum).lean(),
    Product.countDocuments(query),
  ]);

  return ApiResponse.success(
    res,
    {
      products,
      pagination: {
        total,
        page: pageNum,
        pages: Math.ceil(total / limitNum) || 1,
        limit: limitNum,
      },
    },
    'Products fetched successfully'
  );
});

/**
 * @desc    Get featured products for homepage tabs
 * @route   GET /api/v1/products/featured
 * @access  Public
 */
const getFeaturedProducts = asyncHandler(async (req, res) => {
  const products = await Product.find({
    status: 'Active',
    type: { $ne: 'Rent Only' },
    $or: [{ isFeatured: true }, { 'tags.0': { $exists: true } }],
  })
    .select(PUBLIC_PRODUCT_EXCLUSIONS)
    .sort({ sortOrder: 1, createdAt: -1 })
    .limit(20)
    .lean();

  return ApiResponse.success(res, products, 'Featured products fetched successfully');
});

/**
 * @desc    Get latest active products (default 8)
 * @route   GET /api/v1/products/latest
 * @access  Public
 */
const getLatestProducts = asyncHandler(async (req, res) => {
  const limitNum = Math.min(20, Math.max(1, parseInt(req.query.limit, 10) || 8));

  const products = await Product.find({
    status: 'Active',
    type: { $ne: 'Rent Only' },
  })
    .select(PUBLIC_PRODUCT_EXCLUSIONS)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limitNum)
    .lean();

  return ApiResponse.success(res, products, 'Latest products fetched successfully');
});

/**
 * @desc    Get single product by ID or Slug with related products
 * @route   GET /api/v1/products/:idOrSlug
 * @access  Public
 */
const getProductByIdOrSlug = asyncHandler(async (req, res) => {
  const { id } = req.params;

  let product = null;
  if (mongoose.Types.ObjectId.isValid(id)) {
    product = await Product.findById(id).select(PUBLIC_PRODUCT_DETAIL_EXCLUSIONS).lean();
  }

  if (!product) {
    product = await Product.findOne({ slug: id.toLowerCase().trim() })
      .select(PUBLIC_PRODUCT_DETAIL_EXCLUSIONS)
      .lean();
  }

  // Fallback check by sku or name
  if (!product) {
    product = await Product.findOne({ sku: id.trim() })
      .select(PUBLIC_PRODUCT_DETAIL_EXCLUSIONS)
      .lean();
  }

  if (!product) {
    throw new ApiError(404, 'Product not found');
  }
  if (product.type === 'Rent Only' || product.status !== 'Active') {
    throw new ApiError(404, 'Product not found');
  }
  delete product.type;

  // Fetch 4 related products in same category for recommendations
  const relatedProducts = await Product.find({
    _id: { $ne: product._id },
    categorySlug: product.categorySlug,
    status: 'Active',
    type: { $ne: 'Rent Only' },
  })
    .select(PUBLIC_PRODUCT_EXCLUSIONS)
    .sort({ sortOrder: 1, createdAt: -1 })
    .limit(4)
    .lean();

  return ApiResponse.success(
    res,
    { product, relatedProducts },
    'Product details fetched successfully'
  );
});

const isAllowedImageValue = (img) =>
  typeof img === 'string' &&
  img.trim().length > 0 &&
  !img.startsWith('blob:');

const extractUploadedImages = async (req) => {
  if (req.files && Array.isArray(req.files) && req.files.length > 0) {
    const uris = await Promise.all(
      req.files.map((file) => fileToDataUri(file, IMAGE_PRESETS.product))
    );
    return uris.filter(Boolean);
  }
  if (req.file) {
    const uri = await fileToDataUri(req.file, IMAGE_PRESETS.product);
    return uri ? [uri] : [];
  }
  return [];
};

const parsePassedImages = async (rawImages, fallbackImages = []) => {
  if (rawImages === undefined || rawImages === null) {
    return fallbackImages;
  }
  let list = [];
  if (Array.isArray(rawImages)) {
    list = rawImages;
  } else if (typeof rawImages === 'string') {
    try {
      const parsed = JSON.parse(rawImages);
      list = Array.isArray(parsed) ? parsed : [rawImages];
    } catch {
      list = [rawImages];
    }
  }
  const filtered = list
    .map((img) => (typeof img === 'object' && img?.url ? img.url : img))
    .filter(isAllowedImageValue);

  return Promise.all(
    filtered.map((img) => compressDataUriIfNeeded(img, IMAGE_PRESETS.product))
  );
};

/**
 * @desc    Create new product (supports multipart/form-data images saved as Base64 or JSON)
 * @route   POST /api/v1/products
 * @access  Private/Admin
 */
const createProduct = asyncHandler(async (req, res) => {
  const payload = { ...req.body };
  payload.sku = await assertUniqueSku(payload.sku);
  payload.condition = assertValidCondition(payload.condition);
  payload.description = assertProductDescription(payload.description);

  // Parse JSON fields if coming from multipart FormData
  if (typeof payload.specs === 'string') {
    try {
      payload.specs = JSON.parse(payload.specs);
    } catch {
      payload.specs = {};
    }
  }

  if (typeof payload.customSpecs === 'string') {
    try {
      payload.customSpecs = JSON.parse(payload.customSpecs);
    } catch {
      payload.customSpecs = [];
    }
  }

  if (typeof payload.tags === 'string') {
    try {
      payload.tags = JSON.parse(payload.tags);
    } catch {
      payload.tags = payload.tags.split(',').map((t) => t.trim()).filter(Boolean);
    }
  }

  // Convert uploaded files to compressed WebP Base64 data URIs and keep any valid passed images
  const [uploadedImageUrls, existingImages] = await Promise.all([
    extractUploadedImages(req),
    parsePassedImages(payload.images, []),
  ]);

  payload.images = [...uploadedImageUrls, ...existingImages];
  if (payload.images.length > 0 && !payload.image) {
    payload.image = payload.images[0];
  } else if (payload.image) {
    payload.image = await compressDataUriIfNeeded(payload.image, IMAGE_PRESETS.product);
  }

  // Generate slug if not provided
  if (!payload.slug && payload.name) {
    let baseSlug = generateSlug(payload.name);
    let candidate = baseSlug;
    let counter = 1;
    while (await Product.exists({ slug: candidate })) {
      candidate = `${baseSlug}-${counter++}`;
    }
    payload.slug = candidate;
  }

  // Enrich category name & slug if category ObjectId or name is given
  if (payload.category) {
    if (mongoose.Types.ObjectId.isValid(payload.category)) {
      const cat = await Category.findById(payload.category);
      if (cat) {
        payload.categoryName = cat.name;
        payload.categorySlug = cat.slug;
      }
    } else {
      const cat = await Category.findOne({
        $or: [{ name: payload.category }, { slug: generateSlug(payload.category) }],
      });
      if (cat) {
        payload.category = cat._id;
        payload.categoryName = cat.name;
        payload.categorySlug = cat.slug;
      } else {
        payload.categoryName = payload.category;
        payload.categorySlug = generateSlug(payload.category);
        delete payload.category;
      }
    }
  }

  if (!payload.categorySlug && payload.categoryName) {
    payload.categorySlug = generateSlug(payload.categoryName);
  }

  payload.type = 'Buy Only';
  if (
    (payload.status || 'Active') === 'Active' &&
    Number(payload.stock || 0) > 0 &&
    !isProductReadyForSale(payload)
  ) {
    throw new ApiError(400, 'Active in-stock products require verified photos, condition, warranty, return terms and box contents');
  }

  const product = await Product.create(payload);

  // Sync category count
  syncCategoryCounts([product.category, product.categorySlug]);

  // Notify customers about new active product arrival
  await createNewProductNotification(product);

  return ApiResponse.created(res, product, 'Product created successfully');
});

/**
 * @desc    Update product
 * @route   PUT /api/v1/products/:id
 * @access  Private/Admin
 */
const updateProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existingProduct = await Product.findById(id);
  if (!existingProduct) {
    throw new ApiError(404, 'Product not found');
  }

  const payload = { ...req.body };
  payload.sku = await assertUniqueSku(payload.sku || existingProduct.sku, id);
  payload.condition = assertValidCondition(payload.condition || existingProduct.condition);
  payload.description = assertProductDescription(payload.description ?? existingProduct.description);

  // Parse JSON fields if coming from multipart FormData
  if (typeof payload.specs === 'string') {
    try {
      payload.specs = JSON.parse(payload.specs);
    } catch {
      payload.specs = existingProduct.specs;
    }
  }

  if (typeof payload.customSpecs === 'string') {
    try {
      payload.customSpecs = JSON.parse(payload.customSpecs);
    } catch {
      payload.customSpecs = existingProduct.customSpecs;
    }
  }

  if (typeof payload.tags === 'string') {
    try {
      payload.tags = JSON.parse(payload.tags);
    } catch {
      payload.tags = payload.tags.split(',').map((t) => t.trim()).filter(Boolean);
    }
  }

  // Convert newly uploaded files to compressed WebP Base64 data URIs and retain saved images
  const [newlyUploaded, retainedImages] = await Promise.all([
    extractUploadedImages(req),
    parsePassedImages(payload.images, existingProduct.images || []),
  ]);

  payload.images = [...newlyUploaded, ...retainedImages];
  payload.image = payload.images[0] || payload.image || existingProduct.image;
  if (payload.image) {
    payload.image = await compressDataUriIfNeeded(payload.image, IMAGE_PRESETS.product);
  }

  // Sync category if changed
  if (payload.category && payload.category !== existingProduct.category?.toString()) {
    if (mongoose.Types.ObjectId.isValid(payload.category)) {
      const cat = await Category.findById(payload.category);
      if (cat) {
        payload.categoryName = cat.name;
        payload.categorySlug = cat.slug;
      }
    } else {
      const cat = await Category.findOne({
        $or: [{ name: payload.category }, { slug: generateSlug(payload.category) }],
      });
      if (cat) {
        payload.category = cat._id;
        payload.categoryName = cat.name;
        payload.categorySlug = cat.slug;
      } else {
        payload.categoryName = payload.category;
        payload.categorySlug = generateSlug(payload.category);
      }
    }
  }

  // Sync isActive and inStock based on stock and outOfStockThreshold
  const effectiveOutThreshold =
    payload.outOfStockThreshold !== undefined
      ? Number(payload.outOfStockThreshold)
      : existingProduct.outOfStockThreshold ?? 0;
  const effectiveStock =
    payload.stock !== undefined ? Number(payload.stock) : existingProduct.stock;

  if (effectiveStock <= effectiveOutThreshold) {
    payload.inStock = false;
    if (!payload.status || payload.status !== 'Inactive') {
      payload.status = 'Out of Stock';
    }
  } else {
    payload.inStock = true;
    if (payload.status === 'Out of Stock') {
      payload.status = 'Active';
    }
  }

  if (payload.status) {
    payload.isActive = payload.status === 'Active';
  }

  payload.type = 'Buy Only';
  const updatedListing = {
    ...existingProduct.toObject(),
    ...payload,
    stock: effectiveStock,
  };
  if (
    (payload.status || existingProduct.status) === 'Active' &&
    effectiveStock > effectiveOutThreshold &&
    !isProductReadyForSale(updatedListing)
  ) {
    throw new ApiError(400, 'Active in-stock products require verified photos, condition, warranty, return terms and box contents');
  }

  const updatedProduct = await Product.findByIdAndUpdate(id, payload, {
    new: true,
    runValidators: true,
  });

  // Sync category counts for both old and new category
  syncCategoryCounts([
    existingProduct.category,
    existingProduct.categorySlug,
    updatedProduct?.category,
    updatedProduct?.categorySlug,
  ]);

  return ApiResponse.success(res, updatedProduct, 'Product updated successfully');
});

/**
 * @desc    Quick toggle product status (Active <-> Inactive)
 * @route   PATCH /api/v1/products/:id/status
 * @access  Private/Admin
 */
const toggleProductStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id);
  if (!product) {
    throw new ApiError(404, 'Product not found');
  }

  const nextStatus = product.status === 'Active' ? 'Inactive' : 'Active';
  if (nextStatus === 'Active' && product.stock > product.outOfStockThreshold && !isProductReadyForSale(product)) {
    throw new ApiError(400, 'This product needs verified photos, condition, warranty, return terms and box contents before activation');
  }
  product.status = nextStatus;
  product.isActive = nextStatus === 'Active';
  await product.save();

  return ApiResponse.success(
    res,
    { id: product._id, status: product.status, isActive: product.isActive },
    `Product marked as ${product.status}`
  );
});

/**
 * @desc    Delete product and clean up images
 * @route   DELETE /api/v1/products/:id
 * @access  Private/Admin
 */
const deleteProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id);
  if (!product) {
    throw new ApiError(404, 'Product not found');
  }

  // Remove local uploaded images
  if (product.images && product.images.length > 0) {
    product.images.forEach(deleteFileQuietly);
  }
  if (product.image) {
    deleteFileQuietly(product.image);
  }

  await Product.findByIdAndDelete(id);

  // Sync category count after deletion
  syncCategoryCounts([product.category, product.categorySlug]);

  return ApiResponse.success(res, null, 'Product permanently deleted');
});

/**
 * @desc    Bulk delete multiple products
 * @route   POST /api/v1/products/bulk-delete
 * @access  Private/Admin
 */
const bulkDeleteProducts = asyncHandler(async (req, res) => {
  const { ids } = req.body;
  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    throw new ApiError(400, 'Please provide an array of product IDs to delete');
  }

  const products = await Product.find({ _id: { $in: ids } });
  for (const prod of products) {
    if (prod.images && prod.images.length > 0) {
      prod.images.forEach(deleteFileQuietly);
    }
    if (prod.image) {
      deleteFileQuietly(prod.image);
    }
  }

  await Product.deleteMany({ _id: { $in: ids } });

  return ApiResponse.success(
    res,
    { deletedCount: products.length },
    `${products.length} products deleted successfully`
  );
});

/**
 * @desc    Adjust product stock quantity with advanced audit trail & custom threshold
 * @route   POST /api/v1/products/:id/adjust-stock
 * @access  Private/Admin
 */
const adjustProductStock = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id);
  if (!product) {
    throw new ApiError(404, 'Product not found');
  }

  const {
    adjustmentType = 'set', // 'add' | 'remove' | 'set'
    quantity = 0,
    reason = 'Manual Stock Audit',
    notes = '',
    lowStockThreshold,
    outOfStockThreshold,
    warehouse,
  } = req.body;

  const numQty = Number(quantity);
  if (isNaN(numQty) || numQty < 0) {
    throw new ApiError(400, 'Valid quantity is required');
  }

  const previousStock = product.stock || 0;
  let newStock = previousStock;

  if (adjustmentType === 'add') {
    newStock = previousStock + numQty;
  } else if (adjustmentType === 'remove') {
    newStock = Math.max(0, previousStock - numQty);
  } else {
    // 'set' exact
    newStock = numQty;
  }

  product.stock = newStock;

  if (lowStockThreshold !== undefined && !isNaN(Number(lowStockThreshold))) {
    product.lowStockThreshold = Math.max(0, Number(lowStockThreshold));
  }
  if (outOfStockThreshold !== undefined && !isNaN(Number(outOfStockThreshold))) {
    product.outOfStockThreshold = Math.max(0, Number(outOfStockThreshold));
  }
  if (warehouse && typeof warehouse === 'string') {
    product.warehouse = warehouse.trim();
  }

  const effectiveOutOfStockThreshold = product.outOfStockThreshold ?? 0;

  // Determine inStock and status based on threshold set by admin
  if (newStock <= effectiveOutOfStockThreshold) {
    product.inStock = false;
    if (product.status !== 'Inactive') {
      product.status = 'Out of Stock';
    }
  } else {
    product.inStock = true;
    if (product.status === 'Out of Stock') {
      product.status = 'Active';
    }
  }

  // Record audit history entry
  const historyEntry = {
    previousStock,
    newStock,
    adjustment: newStock - previousStock,
    type: adjustmentType,
    reason: reason || 'Manual Stock Audit',
    notes: notes || '',
    adjustedBy: req.user?.name || req.user?.email || 'Admin',
    date: new Date(),
  };

  if (!product.stockHistory) {
    product.stockHistory = [];
  }
  product.stockHistory.unshift(historyEntry);

  // Keep stockHistory to last 50 entries
  if (product.stockHistory.length > 50) {
    product.stockHistory = product.stockHistory.slice(0, 50);
  }

  await product.save();

  return ApiResponse.success(res, product, 'Product stock adjusted successfully');
});

/**
 * @desc    Get stock adjustment history for a product
 * @route   GET /api/v1/products/:id/stock-history
 * @access  Private/Admin
 */
const getProductStockHistory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id).select(
    'name sku stock lowStockThreshold outOfStockThreshold warehouse stockHistory'
  );
  if (!product) {
    throw new ApiError(404, 'Product not found');
  }

  return ApiResponse.success(
    res,
    {
      product: {
        _id: product._id,
        name: product.name,
        sku: product.sku,
        stock: product.stock,
        lowStockThreshold: product.lowStockThreshold ?? 5,
        outOfStockThreshold: product.outOfStockThreshold ?? 0,
        warehouse: product.warehouse,
      },
      history: product.stockHistory || [],
    },
    'Stock history retrieved successfully'
  );
});

module.exports = {
  getProducts,
  getFeaturedProducts,
  getLatestProducts,
  getProductByIdOrSlug,
  createProduct,
  updateProduct,
  toggleProductStatus,
  adjustProductStock,
  getProductStockHistory,
  deleteProduct,
  bulkDeleteProducts,
};