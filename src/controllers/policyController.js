const Policy = require('../models/Policy');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const DEFAULT_POLICIES_DATA = require('../utils/defaultPoliciesData');

/**
 * Helper: Ensure default policies exist in database
 */
async function ensureDefaultPolicies() {
  const count = await Policy.countDocuments();
  if (count === 0) {
    try {
      await Policy.insertMany(DEFAULT_POLICIES_DATA);
      console.log('Seeded default CMS policies & info pages successfully.');
    } catch (err) {
      console.warn('Could not auto-seed policies:', err.message);
    }
  }
}

/**
 * @desc    Get all CMS policies & info pages
 * @route   GET /api/v1/policies
 * @access  Public
 */
const getAllPolicies = asyncHandler(async (req, res) => {
  await ensureDefaultPolicies();

  const query = {};
  // If not admin, only show published
  if (!req.user || req.user.role !== 'admin') {
    query.isPublished = true;
  }

  const policies = await Policy.find(query).sort({ updatedAt: -1 });
  return ApiResponse.success(res, policies, 'Policies fetched successfully');
});

/**
 * @desc    Get a single CMS policy by slug
 * @route   GET /api/v1/policies/:slug
 * @access  Public
 */
const getPolicyBySlug = asyncHandler(async (req, res) => {
  const { slug } = req.params;
  const cleanSlug = slug.toLowerCase().trim();

  let policy = await Policy.findOne({ slug: cleanSlug });

  // If not found in DB, check if it's one of our default policies and seed it on-demand
  if (!policy) {
    const defaultItem = DEFAULT_POLICIES_DATA.find((p) => p.slug === cleanSlug);
    if (defaultItem) {
      try {
        policy = await Policy.create(defaultItem);
      } catch {
        policy = defaultItem;
      }
    }
  }

  if (!policy) {
    throw new ApiError(404, `Policy page '${slug}' not found`);
  }

  return ApiResponse.success(res, policy, 'Policy details fetched');
});

/**
 * @desc    Update a CMS policy or info page
 * @route   PUT /api/v1/policies/:slug
 * @access  Private/Admin
 */
const updatePolicy = asyncHandler(async (req, res) => {
  const { slug } = req.params;
  const cleanSlug = slug.toLowerCase().trim();

  let policy = await Policy.findOne({ slug: cleanSlug });

  // If not yet in database, initialize from default seed
  if (!policy) {
    const defaultItem = DEFAULT_POLICIES_DATA.find((p) => p.slug === cleanSlug) || {
      slug: cleanSlug,
      title: cleanSlug.replace(/-/g, ' ').toUpperCase(),
    };
    policy = await Policy.create(defaultItem);
  }

  const {
    title,
    titleAr,
    subtitle,
    subtitleAr,
    badge,
    badgeAr,
    lastUpdated,
    content,
    contentAr,
    sections,
    highlights,
    faqs,
    isPublished,
    metaTitle,
    metaDescription,
  } = req.body;

  if (title !== undefined) policy.title = title;
  if (titleAr !== undefined) policy.titleAr = titleAr;
  if (subtitle !== undefined) policy.subtitle = subtitle;
  if (subtitleAr !== undefined) policy.subtitleAr = subtitleAr;
  if (badge !== undefined) policy.badge = badge;
  if (badgeAr !== undefined) policy.badgeAr = badgeAr;
  if (lastUpdated !== undefined) policy.lastUpdated = lastUpdated;
  if (content !== undefined) policy.content = content;
  if (contentAr !== undefined) policy.contentAr = contentAr;
  if (sections !== undefined) policy.sections = sections;
  if (highlights !== undefined) policy.highlights = highlights;
  if (faqs !== undefined) policy.faqs = faqs;
  if (isPublished !== undefined) policy.isPublished = Boolean(isPublished);
  if (metaTitle !== undefined) policy.metaTitle = metaTitle;
  if (metaDescription !== undefined) policy.metaDescription = metaDescription;

  await policy.save();

  return ApiResponse.success(res, policy, 'Policy page updated successfully');
});

/**
 * @desc    Create a new CMS content page
 * @route   POST /api/v1/policies
 * @access  Private/Admin
 */
const createPolicy = asyncHandler(async (req, res) => {
  const { slug, title } = req.body;

  if (!slug || !title) {
    throw new ApiError(400, 'Page slug and title are required');
  }

  const cleanSlug = slug.toLowerCase().trim();
  const existing = await Policy.findOne({ slug: cleanSlug });
  if (existing) {
    throw new ApiError(400, `Page with slug '${cleanSlug}' already exists`);
  }

  const policy = await Policy.create({
    ...req.body,
    slug: cleanSlug,
  });

  return ApiResponse.created(res, policy, 'New content policy page created');
});

/**
 * @desc    Delete a CMS policy page
 * @route   DELETE /api/v1/policies/:id
 * @access  Private/Admin
 */
const deletePolicy = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const policy = await Policy.findById(id);
  if (!policy) {
    throw new ApiError(404, 'Policy page not found');
  }

  await Policy.findByIdAndDelete(id);
  return ApiResponse.success(res, null, 'Policy page deleted successfully');
});

module.exports = {
  getAllPolicies,
  getPolicyBySlug,
  updatePolicy,
  createPolicy,
  deletePolicy,
};
