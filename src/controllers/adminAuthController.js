const path = require('path');
const fs = require('fs');
const User = require('../models/User');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { saveUserFcmToken } = require('../utils/notificationHelper');

/**
 * Format admin user object for response (stripping sensitive data)
 */
const formatAdminResponse = (user) => {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    role: user.role,
    avatar: user.avatar || '',
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
};

/**
 * @desc    Register a new Admin
 * @route   POST /api/v1/admin/auth/register
 * @access  Public (or protected by master secret in production)
 */
const adminRegister = asyncHandler(async (req, res) => {
  const { name, email, password, phone, role = 'admin', fcmToken } = req.body;

  // Basic validation
  if (!name || !email || !password) {
    throw new ApiError(400, 'Please provide name, email, and password.');
  }

  if (password.length < 6) {
    throw new ApiError(400, 'Password must be at least 6 characters long.');
  }

  // Check if admin email already exists
  const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
  if (existingUser) {
    throw new ApiError(409, 'An account with this email address already exists.');
  }

  // Create admin account
  const newAdmin = await User.create({
    name: name.trim(),
    email: email.toLowerCase().trim(),
    password,
    phone: phone ? phone.trim() : '',
    role: ['admin', 'manager'].includes(role) ? role : 'admin',
    isActive: true,
  });

  const token = newAdmin.generateAuthToken();

  if (fcmToken) {
    await saveUserFcmToken({
      userId: newAdmin._id,
      email: newAdmin.email,
      fcmToken,
      userAgent: req.get('user-agent'),
    });
  }

  return ApiResponse.created(
    res,
    {
      user: formatAdminResponse(newAdmin),
      token,
    },
    'Admin registered successfully'
  );
});

/**
 * @desc    Admin Login
 * @route   POST /api/v1/admin/auth/login
 * @access  Public
 */
const adminLogin = asyncHandler(async (req, res) => {
  const { email, password, fcmToken } = req.body;

  if (!email || !password) {
    throw new ApiError(400, 'Please provide both email and password.');
  }

  // Find user with password
  const user = await User.findOne({
    email: email.toLowerCase().trim(),
  }).select('+password');

  if (!user) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  // Verify role
  if (!['admin', 'manager'].includes(user.role)) {
    throw new ApiError(403, 'Access denied. You do not have administrator permissions.');
  }

  // Verify account status
  if (!user.isActive) {
    throw new ApiError(403, 'Your administrator account has been deactivated. Please contact support.');
  }

  // Match password
  const isMatch = await user.matchPassword(password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  // Generate JWT token
  const token = user.generateAuthToken();

  if (fcmToken) {
    await saveUserFcmToken({
      userId: user._id,
      email: user.email,
      fcmToken,
      userAgent: req.get('user-agent'),
    });
  }

  // Set HTTP-only cookie for secure browser access
  const cookieOptions = {
    expires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  };
  res.cookie('token', token, cookieOptions);

  return ApiResponse.success(
    res,
    {
      user: formatAdminResponse(user),
      token,
    },
    'Admin logged in successfully'
  );
});

/**
 * @desc    Get Current Logged-in Admin Profile
 * @route   GET /api/v1/admin/auth/profile
 * @access  Private (Admin / Manager)
 */
const getAdminProfile = asyncHandler(async (req, res) => {
  const admin = await User.findById(req.user._id).select('-password');
  if (!admin) {
    throw new ApiError(404, 'Admin profile not found.');
  }

  return ApiResponse.success(
    res,
    formatAdminResponse(admin),
    'Admin profile retrieved successfully'
  );
});

/**
 * @desc    Update Admin Profile (Name, Email, Phone, and Dynamic Avatar Image)
 * @route   PUT /api/v1/admin/auth/profile
 * @access  Private (Admin / Manager)
 */
const updateAdminProfile = asyncHandler(async (req, res) => {
  const admin = await User.findById(req.user._id);
  if (!admin) {
    throw new ApiError(404, 'Admin not found.');
  }

  const { name, email, phone } = req.body;

  // If email is changing, check uniqueness
  if (email && email.toLowerCase().trim() !== admin.email) {
    const emailExists = await User.findOne({
      email: email.toLowerCase().trim(),
      _id: { $ne: admin._id },
    });
    if (emailExists) {
      throw new ApiError(409, 'This email is already in use by another account.');
    }
    admin.email = email.toLowerCase().trim();
  }

  if (name) {
    admin.name = name.trim();
  }

  if (phone !== undefined) {
    admin.phone = phone.trim();
  }

  // Dynamic Avatar Upload Handling
  if (req.file) {
    // If previous avatar exists in uploads folder, remove it to prevent orphaned files
    if (admin.avatar && admin.avatar.startsWith('/uploads/')) {
      const oldPath = path.join(__dirname, '../../', admin.avatar);
      if (fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch (err) {
          console.warn('Could not remove previous avatar file:', err.message);
        }
      }
    }

    // Save relative URL path to backend static folder
    admin.avatar = `/uploads/${req.file.filename}`;
  }

  const updatedAdmin = await admin.save();

  return ApiResponse.success(
    res,
    formatAdminResponse(updatedAdmin),
    'Admin profile updated successfully'
  );
});

/**
 * @desc    Change Admin Password
 * @route   PUT /api/v1/admin/auth/change-password
 * @access  Private (Admin / Manager)
 */
const changeAdminPassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    throw new ApiError(400, 'Please provide both current and new passwords.');
  }

  if (newPassword.length < 6) {
    throw new ApiError(400, 'New password must be at least 6 characters long.');
  }

  // Fetch admin with password
  const admin = await User.findById(req.user._id).select('+password');
  if (!admin) {
    throw new ApiError(404, 'Admin not found.');
  }

  // Verify current password
  const isMatch = await admin.matchPassword(currentPassword);
  if (!isMatch) {
    throw new ApiError(401, 'Current password is incorrect.');
  }

  // Set new password (pre('save') hook handles hashing)
  admin.password = newPassword;
  await admin.save();

  return ApiResponse.success(
    res,
    null,
    'Password has been updated successfully. Please use your new password next time.'
  );
});

module.exports = {
  adminRegister,
  adminLogin,
  getAdminProfile,
  updateAdminProfile,
  changeAdminPassword,
};
