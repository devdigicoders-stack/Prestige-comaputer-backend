const Enquiry = require('../models/Enquiry');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');

/**
 * @desc    Submit a new contact / customer inquiry (Public)
 * @route   POST /api/v1/enquiries
 * @access  Public
 */
exports.createEnquiry = asyncHandler(async (req, res, next) => {
  const { fullName, email, phone, inquiryType, subject, message } = req.body;

  if (!fullName || !fullName.trim()) {
    return next(new ApiError('Please enter your full name', 400));
  }
  if (!email || !email.trim()) {
    return next(new ApiError('Please enter your email address', 400));
  }
  if (!phone || !phone.trim()) {
    return next(new ApiError('Please enter your phone number', 400));
  }
  if (!subject || !subject.trim()) {
    return next(new ApiError('Please enter the subject of your inquiry', 400));
  }
  if (!message || !message.trim()) {
    return next(new ApiError('Please write your message', 400));
  }

  const clientIp =
    req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '';

  const enquiry = await Enquiry.create({
    fullName: fullName.trim(),
    email: email.trim().toLowerCase(),
    phone: phone.trim(),
    inquiryType: inquiryType?.trim() || 'General Inquiry',
    subject: subject.trim(),
    message: message.trim(),
    status: 'New',
    ipAddress: String(clientIp).split(',')[0],
  });

  return res.status(201).json(
    new ApiResponse(
      201,
      {
        id: enquiry._id,
        fullName: enquiry.fullName,
        email: enquiry.email,
        subject: enquiry.subject,
        createdAt: enquiry.createdAt,
      },
      'Thank you! Your inquiry has been submitted successfully. Our team will contact you shortly.'
    )
  );
});

/**
 * @desc    Get all enquiries with filters, pagination and KPIs (Admin)
 * @route   GET /api/v1/enquiries
 * @access  Private (Admin / Manager)
 */
exports.getAllEnquiries = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const { status, inquiryType, search, sort } = req.query;

  const filter = {};

  if (status && status !== 'All') {
    filter.status = status;
  }

  if (inquiryType && inquiryType !== 'All') {
    filter.inquiryType = inquiryType;
  }

  if (search && search.trim()) {
    const s = search.trim();
    filter.$or = [
      { fullName: { $regex: s, $options: 'i' } },
      { email: { $regex: s, $options: 'i' } },
      { phone: { $regex: s, $options: 'i' } },
      { subject: { $regex: s, $options: 'i' } },
      { message: { $regex: s, $options: 'i' } },
    ];
  }

  let sortOption = { createdAt: -1 };
  if (sort === 'oldest') {
    sortOption = { createdAt: 1 };
  } else if (sort === 'status') {
    sortOption = { status: 1, createdAt: -1 };
  }

  const [enquiries, totalCount, statsAgg] = await Promise.all([
    Enquiry.find(filter).sort(sortOption).skip(skip).limit(limit).lean(),
    Enquiry.countDocuments(filter),
    Enquiry.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  // Map aggregate stats for top KPIs
  const stats = {
    total: 0,
    newCount: 0,
    inProgressCount: 0,
    resolvedCount: 0,
    archivedCount: 0,
  };

  statsAgg.forEach((item) => {
    stats.total += item.count;
    if (item._id === 'New') stats.newCount = item.count;
    else if (item._id === 'In Progress') stats.inProgressCount = item.count;
    else if (item._id === 'Resolved') stats.resolvedCount = item.count;
    else if (item._id === 'Archived') stats.archivedCount = item.count;
  });

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        enquiries,
        pagination: {
          totalCount,
          currentPage: page,
          totalPages: Math.ceil(totalCount / limit) || 1,
          limit,
        },
        stats,
      },
      'Enquiries retrieved successfully'
    )
  );
});

/**
 * @desc    Get single enquiry by ID (Admin)
 * @route   GET /api/v1/enquiries/:id
 * @access  Private (Admin / Manager)
 */
exports.getEnquiryById = asyncHandler(async (req, res, next) => {
  const enquiry = await Enquiry.findById(req.params.id);
  if (!enquiry) {
    return next(new ApiError('Enquiry not found', 404));
  }

  return res
    .status(200)
    .json(new ApiResponse(200, enquiry, 'Enquiry retrieved successfully'));
});

/**
 * @desc    Update enquiry status and admin notes (Admin)
 * @route   PUT /api/v1/enquiries/:id
 * @access  Private (Admin / Manager)
 */
exports.updateEnquiry = asyncHandler(async (req, res, next) => {
  const { status, adminNotes } = req.body;

  const enquiry = await Enquiry.findById(req.params.id);
  if (!enquiry) {
    return next(new ApiError('Enquiry not found', 404));
  }

  if (status) {
    enquiry.status = status;
    if (status === 'Resolved' && !enquiry.resolvedAt) {
      enquiry.resolvedAt = new Date();
    } else if (status !== 'Resolved') {
      enquiry.resolvedAt = null;
    }
  }

  if (adminNotes !== undefined) {
    enquiry.adminNotes = adminNotes;
  }

  await enquiry.save();

  return res
    .status(200)
    .json(new ApiResponse(200, enquiry, 'Enquiry updated successfully'));
});

/**
 * @desc    Delete an enquiry (Admin)
 * @route   DELETE /api/v1/enquiries/:id
 * @access  Private (Admin)
 */
exports.deleteEnquiry = asyncHandler(async (req, res, next) => {
  const enquiry = await Enquiry.findById(req.params.id);
  if (!enquiry) {
    return next(new ApiError('Enquiry not found', 404));
  }

  await enquiry.deleteOne();

  return res
    .status(200)
    .json(new ApiResponse(200, null, 'Enquiry deleted successfully'));
});
