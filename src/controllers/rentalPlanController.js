const RentalPlan = require('../models/RentalPlan');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

const DEFAULT_PLANS = [
  { months: 1, label: '1 Month', discount: 0, tag: 'Short Term', isPopular: false, isActive: true, sortOrder: 1 },
  { months: 3, label: '3 Months', discount: 5, tag: '5% OFF', isPopular: false, isActive: true, sortOrder: 2 },
  { months: 6, label: '6 Months', discount: 10, tag: '10% OFF - Popular', isPopular: true, isActive: true, sortOrder: 3 },
  { months: 12, label: '12 Months', discount: 15, tag: '15% OFF - Best Value', isPopular: false, isActive: true, sortOrder: 4 },
];

/**
 * Seed default plans if none exist
 */
async function ensureDefaultPlans() {
  const count = await RentalPlan.countDocuments();
  if (count === 0) {
    await RentalPlan.insertMany(DEFAULT_PLANS);
  }
}

/**
 * @desc    Get active rental plans for website/storefront
 * @route   GET /api/v1/rentals/plans
 * @access  Public
 */
const getPublicRentalPlans = asyncHandler(async (req, res) => {
  await ensureDefaultPlans();
  const plans = await RentalPlan.find({ isActive: true }).sort({ sortOrder: 1, months: 1 });
  return ApiResponse.success(res, plans, 'Rental plans retrieved successfully');
});

/**
 * @desc    Get all rental plans (active & inactive) for Admin Panel
 * @route   GET /api/v1/rentals/admin/plans
 * @access  Private (Admin)
 */
const getAdminRentalPlans = asyncHandler(async (req, res) => {
  await ensureDefaultPlans();
  const plans = await RentalPlan.find().sort({ sortOrder: 1, months: 1 });
  return ApiResponse.success(res, plans, 'All rental plans retrieved successfully');
});

/**
 * @desc    Create a new rental duration plan
 * @route   POST /api/v1/rentals/admin/plans
 * @access  Private (Admin)
 */
const createRentalPlan = asyncHandler(async (req, res) => {
  const { months, label, discount = 0, tag = '', isPopular = false, isActive = true, sortOrder = 0, description = '' } = req.body;

  if (!months || Number(months) < 1) {
    throw new ApiError(400, 'Duration in months must be at least 1');
  }

  const existing = await RentalPlan.findOne({ months: Number(months) });
  if (existing) {
    throw new ApiError(400, `A rental plan for ${months} months already exists (${existing.label})`);
  }

  const plan = await RentalPlan.create({
    months: Number(months),
    label: label || `${months} Month${months > 1 ? 's' : ''}`,
    discount: Math.min(90, Math.max(0, Number(discount) || 0)),
    tag: tag.trim(),
    isPopular: Boolean(isPopular),
    isActive: Boolean(isActive),
    sortOrder: Number(sortOrder) || Number(months),
    description: description.trim(),
  });

  return ApiResponse.created(res, plan, 'Rental duration plan created successfully');
});

/**
 * @desc    Update an existing rental duration plan
 * @route   PUT /api/v1/rentals/admin/plans/:id
 * @access  Private (Admin)
 */
const updateRentalPlan = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const plan = await RentalPlan.findById(id);

  if (!plan) {
    throw new ApiError(404, 'Rental duration plan not found');
  }

  const { months, label, discount, tag, isPopular, isActive, sortOrder, description } = req.body;

  if (months !== undefined) {
    const numMonths = Number(months);
    if (numMonths < 1) throw new ApiError(400, 'Duration in months must be at least 1');
    // Check if another plan with this duration already exists
    const clash = await RentalPlan.findOne({ months: numMonths, _id: { $ne: plan._id } });
    if (clash) {
      throw new ApiError(400, `Another rental plan for ${numMonths} months already exists (${clash.label})`);
    }
    plan.months = numMonths;
  }

  if (label !== undefined) plan.label = String(label).trim();
  if (discount !== undefined) plan.discount = Math.min(90, Math.max(0, Number(discount) || 0));
  if (tag !== undefined) plan.tag = String(tag).trim();
  if (isPopular !== undefined) plan.isPopular = Boolean(isPopular);
  if (isActive !== undefined) plan.isActive = Boolean(isActive);
  if (sortOrder !== undefined) plan.sortOrder = Number(sortOrder);
  if (description !== undefined) plan.description = String(description).trim();

  await plan.save();

  return ApiResponse.success(res, plan, 'Rental duration plan updated successfully');
});

/**
 * @desc    Delete a rental duration plan
 * @route   DELETE /api/v1/rentals/admin/plans/:id
 * @access  Private (Admin)
 */
const deleteRentalPlan = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const plan = await RentalPlan.findById(id);

  if (!plan) {
    throw new ApiError(404, 'Rental duration plan not found');
  }

  // Ensure at least one plan remains in system
  const totalCount = await RentalPlan.countDocuments();
  if (totalCount <= 1) {
    throw new ApiError(400, 'Cannot delete the only remaining rental duration plan. The system requires at least one plan.');
  }

  await plan.deleteOne();
  return ApiResponse.success(res, { deletedId: id }, 'Rental duration plan deleted successfully');
});

module.exports = {
  getPublicRentalPlans,
  getAdminRentalPlans,
  createRentalPlan,
  updateRentalPlan,
  deleteRentalPlan,
};
