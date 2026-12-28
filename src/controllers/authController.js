const User = require('../models/User');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { saveUserFcmToken } = require('../utils/notificationHelper');
const {
  fileToDataUri,
  compressDataUriIfNeeded,
} = require('../middlewares/uploadMiddleware');

const AVATAR_IMAGE_OPTIONS = { maxWidth: 400, maxHeight: 400, quality: 80 };

/**
 * @desc    Register a new user
 * @route   POST /api/v1/auth/register
 * @access  Public
 */
const register = asyncHandler(async (req, res) => {
  const { name, email, password, phone, mobile, avatar, fcmToken } = req.body;
  const userPhone = phone || mobile || '';

  if (!name || !email || !password) {
    throw new ApiError(400, 'Please provide name, email, and password.');
  }

  const cleanEmail = email.trim().toLowerCase();
  const userExists = await User.findOne({ email: cleanEmail });
  if (userExists) {
    throw new ApiError(400, 'An account with this email address already exists. Please log in.');
  }

  let savedAvatar = '';
  if (req.file) {
    savedAvatar = await fileToDataUri(req.file, AVATAR_IMAGE_OPTIONS);
  } else if (typeof avatar === 'string' && avatar.trim() && !avatar.trim().startsWith('blob:')) {
    savedAvatar = await compressDataUriIfNeeded(avatar.trim(), AVATAR_IMAGE_OPTIONS);
  }

  const user = await User.create({
    name: name.trim(),
    email: cleanEmail,
    password,
    phone: userPhone.trim(),
    avatar: savedAvatar,
  });

  if (fcmToken) {
    await saveUserFcmToken({
      userId: user._id,
      email: user.email,
      fcmToken,
      userAgent: req.get('user-agent'),
    });
  }

  const token = user.generateAuthToken();

  const userResponse = {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    avatar: user.avatar,
    createdAt: user.createdAt,
  };

  return ApiResponse.created(res, { user: userResponse, token }, 'Registration successful');
});

/**
 * @desc    Authenticate user & get token (Login by Email or Phone)
 * @route   POST /api/v1/auth/login
 * @access  Public
 */
const login = asyncHandler(async (req, res) => {
  const { email, identifier, password, fcmToken } = req.body;
  const input = (email || identifier || '').trim();

  if (!input || !password) {
    throw new ApiError(400, 'Please provide email or phone number, and password.');
  }

  // Find registered user by either email or phone
  const user = await User.findOne({
    $or: [
      { email: input.toLowerCase() },
      { phone: input },
    ],
  }).select('+password');

  // If user is not registered in database, block login!
  if (!user) {
    throw new ApiError(401, 'No account found with this email or mobile number. Please register first.');
  }

  const isMatch = await user.matchPassword(password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid password. Please check your credentials and try again.');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'Your account has been deactivated. Please contact support.');
  }

  const token = user.generateAuthToken();

  if (fcmToken) {
    await saveUserFcmToken({
      userId: user._id,
      email: user.email,
      fcmToken,
      userAgent: req.get('user-agent'),
    });
  }

  const userResponse = {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    avatar: user.avatar,
    createdAt: user.createdAt,
  };

  return ApiResponse.success(res, { user: userResponse, token }, 'Login successful');
});

/**
 * @desc    Get currently logged in user profile
 * @route   GET /api/v1/auth/me
 * @access  Private
 */
const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  return ApiResponse.success(res, user, 'Profile fetched successfully');
});

/**
 * @desc    Get all saved addresses for logged-in user from MongoDB database
 * @route   GET /api/v1/auth/addresses
 * @access  Private
 */
const getUserAddresses = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) {
    throw new ApiError(404, 'User account not found');
  }

  // If user has no addresses yet, initialize one directly from their registered profile
  if (!user.addresses || user.addresses.length === 0) {
    user.addresses = [
      {
        name: user.name || 'Customer',
        phone: user.phone || '+974 6691 9155',
        street: user.address || 'Al-Mirqab Al Jadeed St, Zone 39',
        city: user.city || 'Doha',
        state: 'Doha',
        postalCode: 'Doha',
        country: 'Qatar',
        type: 'Home',
        isDefault: true,
      },
    ];
    await user.save();
  }

  return ApiResponse.success(res, user.addresses, 'Addresses fetched successfully');
});

/**
 * @desc    Add a new shipping address directly into MongoDB user document
 * @route   POST /api/v1/auth/addresses
 * @access  Private
 */
const addUserAddress = asyncHandler(async (req, res) => {
  const {
    name,
    phone,
    street,
    area = '',
    zone = '',
    building = '',
    unit = '',
    instructions = '',
    city,
    state = 'Doha',
    postalCode = 'Doha',
    country = 'Qatar',
    type = 'Home',
    isDefault = false,
  } = req.body;
  const user = await User.findById(req.user._id);
  if (!user) {
    throw new ApiError(404, 'User account not found');
  }

  const resolvedCity = (city || area || 'Doha').trim();
  const resolvedStreet = String(street || '').trim();
  if (!resolvedStreet || !resolvedCity) {
    throw new ApiError(400, 'Street address and Area / City are required');
  }

  // If new address is marked as default or it is the first address, clear other defaults
  if (isDefault || !user.addresses || user.addresses.length === 0) {
    user.addresses.forEach((a) => {
      a.isDefault = false;
    });
  }

  const newAddress = {
    name: (name || user.name || '').trim(),
    phone: (phone || user.phone || '').trim(),
    street: resolvedStreet,
    area: String(area || resolvedCity).trim(),
    zone: String(zone || '').trim(),
    building: String(building || '').trim(),
    unit: String(unit || '').trim(),
    instructions: String(instructions || '').trim(),
    city: resolvedCity,
    state: (state || resolvedCity || 'Doha').trim(),
    postalCode: (postalCode || String(zone || 'Doha')).trim(),
    country: country.trim(),
    type: type || 'Home',
    isDefault: isDefault || !user.addresses || user.addresses.length === 0,
  };

  user.addresses.push(newAddress);
  await user.save();

  const createdAddress = user.addresses[user.addresses.length - 1];
  return ApiResponse.created(res, { addresses: user.addresses, address: createdAddress }, 'Address saved to database successfully');
});

/**
 * @desc    Update an existing address in MongoDB user document
 * @route   PUT /api/v1/auth/addresses/:id
 * @access  Private
 */
const updateUserAddress = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const user = await User.findById(req.user._id);
  if (!user) {
    throw new ApiError(404, 'User account not found');
  }

  const address = user.addresses.id(id);
  if (!address) {
    throw new ApiError(404, 'Address not found in database');
  }

  if (req.body.isDefault) {
    user.addresses.forEach((a) => {
      a.isDefault = false;
    });
  }

  Object.assign(address, req.body);
  await user.save();

  return ApiResponse.success(res, { addresses: user.addresses, address }, 'Address updated in database successfully');
});

/**
 * @desc    Delete an address from MongoDB user document
 * @route   DELETE /api/v1/auth/addresses/:id
 * @access  Private
 */
const deleteUserAddress = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const user = await User.findById(req.user._id);
  if (!user) {
    throw new ApiError(404, 'User account not found');
  }

  user.addresses = user.addresses.filter((a) => a._id.toString() !== id);
  if (user.addresses.length > 0 && !user.addresses.some((a) => a.isDefault)) {
    user.addresses[0].isDefault = true;
  }
  await user.save();

  return ApiResponse.success(res, user.addresses, 'Address deleted from database successfully');
});

/**
 * @desc    Update user profile details
 * @route   PUT /api/v1/auth/profile
 * @access  Private
 */
const updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const {
    name,
    phone,
    gender,
    dob,
    userType,
    companyName,
    gstin,
    city,
    address,
    avatar,
  } = req.body;

  if (name) user.name = name.trim();
  if (phone !== undefined) user.phone = phone.trim();
  if (gender !== undefined) user.gender = gender;
  if (dob !== undefined) user.dob = dob;
  if (userType !== undefined) user.userType = userType;
  if (companyName !== undefined) user.companyName = companyName.trim();
  if (gstin !== undefined) user.gstin = gstin.trim();
  if (city !== undefined) user.city = city.trim();
  if (address !== undefined) user.address = address.trim();

  if (req.file) {
    user.avatar = await fileToDataUri(req.file, AVATAR_IMAGE_OPTIONS);
  } else if (avatar !== undefined) {
    const trimmedAvatar = typeof avatar === 'string' ? avatar.trim() : '';
    if (!trimmedAvatar) {
      user.avatar = '';
    } else if (!trimmedAvatar.startsWith('blob:')) {
      user.avatar = await compressDataUriIfNeeded(trimmedAvatar, AVATAR_IMAGE_OPTIONS);
    }
  }

  const updatedUser = await user.save();
  return ApiResponse.success(res, updatedUser, 'Profile updated successfully');
});

/**
 * @desc    Change password
 * @route   PUT /api/v1/auth/change-password
 * @access  Private
 */
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) {
    throw new ApiError(400, 'Current and new password are required');
  }

  if (newPassword.length < 6) {
    throw new ApiError(400, 'New password must be at least 6 characters');
  }

  const user = await User.findById(req.user._id).select('+password');
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const isMatch = await user.matchPassword(currentPassword);
  if (!isMatch) {
    throw new ApiError(400, 'Current password is incorrect');
  }

  user.password = newPassword;
  await user.save();

  return ApiResponse.success(res, null, 'Password updated successfully');
});

/**
 * @desc    Get user payment methods
 * @route   GET /api/v1/auth/payment-methods
 * @access  Private
 */
const getPaymentMethods = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('paymentMethods');
  if (!user) throw new ApiError(404, 'User not found');
  return ApiResponse.success(res, user.paymentMethods || [], 'Payment methods retrieved');
});

/**
 * @desc    Add payment method (UPI or Card)
 * @route   POST /api/v1/auth/payment-methods
 * @access  Private
 */
const addPaymentMethod = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) throw new ApiError(404, 'User not found');

  const { type, handle, app, bank, cardType, brand, last4, exp, isDefault } = req.body;

  if (!user.paymentMethods) user.paymentMethods = [];

  if (isDefault) {
    user.paymentMethods.forEach((p) => {
      p.isDefault = false;
    });
  }

  const newMethod = {
    type: type || 'card',
    handle: handle || '',
    app: app || 'Direct Transfer',
    bank: bank || 'QNB Qatar',
    cardType: cardType || 'Debit Card',
    brand: brand || 'VISA',
    last4: last4 || '',
    exp: exp || '',
    isDefault: !!isDefault || user.paymentMethods.length === 0,
  };

  user.paymentMethods.push(newMethod);
  await user.save();

  return ApiResponse.created(res, user.paymentMethods, 'Payment method added successfully');
});

/**
 * @desc    Delete payment method
 * @route   DELETE /api/v1/auth/payment-methods/:id
 * @access  Private
 */
const deletePaymentMethod = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) throw new ApiError(404, 'User not found');

  const { id } = req.params;
  user.paymentMethods = (user.paymentMethods || []).filter((p) => p._id.toString() !== id && p.id !== id);
  await user.save();

  return ApiResponse.success(res, user.paymentMethods, 'Payment method removed');
});

/**
 * @desc    Update notification preferences
 * @route   PUT /api/v1/auth/notifications
 * @access  Private
 */
const updateNotificationPreferences = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) throw new ApiError(404, 'User not found');

  user.notificationPreferences = {
    ...(user.notificationPreferences?.toObject ? user.notificationPreferences.toObject() : user.notificationPreferences),
    ...req.body,
  };

  await user.save();
  return ApiResponse.success(res, user.notificationPreferences, 'Notification preferences updated');
});

/**
 * @desc    Get user wishlist
 * @route   GET /api/v1/auth/wishlist
 * @access  Private
 */
const getWishlist = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('wishlist');
  if (!user) throw new ApiError(404, 'User not found');
  return ApiResponse.success(res, user.wishlist || [], 'Wishlist fetched successfully');
});

/**
 * @desc    Sync full wishlist array to DB
 * @route   PUT /api/v1/auth/wishlist
 * @access  Private
 */
const syncWishlist = asyncHandler(async (req, res) => {
  const { wishlist } = req.body;
  if (!Array.isArray(wishlist)) throw new ApiError(400, 'wishlist must be an array');
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { wishlist },
    { new: true, select: 'wishlist' }
  );
  if (!user) throw new ApiError(404, 'User not found');
  return ApiResponse.success(res, user.wishlist, 'Wishlist synced successfully');
});

/**
 * @desc    Toggle a product in wishlist (add if not present, remove if present)
 * @route   POST /api/v1/auth/wishlist/toggle
 * @access  Private
 */
const toggleWishlistItem = asyncHandler(async (req, res) => {
  const { productId } = req.body;
  if (!productId) throw new ApiError(400, 'productId is required');

  const user = await User.findById(req.user._id).select('wishlist');
  if (!user) throw new ApiError(404, 'User not found');

  if (!user.wishlist) user.wishlist = [];

  const idStr = String(productId);
  const exists = user.wishlist.some((id) => String(id) === idStr);

  if (exists) {
    user.wishlist = user.wishlist.filter((id) => String(id) !== idStr);
  } else {
    user.wishlist.push(productId);
  }

  await user.save();
  return ApiResponse.success(res, { wishlist: user.wishlist, action: exists ? 'removed' : 'added' }, exists ? 'Removed from wishlist' : 'Added to wishlist');
});

/**
 * @desc    Forgot Password - Request 6-digit verification code
 * @route   POST /api/v1/auth/forgot-password
 * @access  Public
 */
const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (!email || !email.trim()) {
    throw new ApiError(400, 'Please provide your registered email address');
  }

  const cleanEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: cleanEmail });
  if (!user) {
    throw new ApiError(404, 'No account found with this email address.');
  }

  if (user.status === 'Blocked' || user.isActive === false) {
    throw new ApiError(403, 'Your account is disabled. Please contact customer support.');
  }

  // Generate 6-digit OTP & expiry
  const otp = user.getResetPasswordOtp();
  await user.save({ validateBeforeSave: false });

  // Send real email if SMTP is configured, or log to console
  const sendEmail = require('../utils/sendEmail');
  const messageText = `Hello ${user.name},\n\nYour Prestige Computers password reset code is: ${otp}\n\nThis verification code will expire in 15 minutes. If you did not request this, please ignore this email.\n\nBest regards,\nPrestige Computers Team`;
  const messageHtml = `
    <div style="font-family: Arial, sans-serif; max-width: 550px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 20px;">
        <h2 style="color: #dc1414; margin: 0;">Prestige Computers</h2>
        <p style="color: #6b7280; font-size: 13px; margin: 4px 0 0 0;">Password Reset Verification</p>
      </div>
      <p style="color: #1f2937; font-size: 14px;">Hello <strong>${user.name}</strong>,</p>
      <p style="color: #4b5563; font-size: 13.5px; line-height: 1.6;">We received a request to reset your password. Use the verification code below to set a new password:</p>
      <div style="text-align: center; margin: 24px 0;">
        <span style="display: inline-block; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #dc1414; background-color: #fef2f2; padding: 12px 28px; border-radius: 12px; border: 1px dashed #f87171;">${otp}</span>
      </div>
      <p style="color: #6b7280; font-size: 12px;">This code is valid for <strong>15 minutes</strong>. If you did not request a password reset, please secure your account immediately.</p>
    </div>
  `;

  await sendEmail({
    to: user.email,
    subject: 'Prestige Computers - Password Reset Code',
    text: messageText,
    html: messageHtml,
    otp,
  });

  return ApiResponse.success(
    res,
    {
      email: user.email,
      resetCode: otp, // available in response for instant developer testing
    },
    'A 6-digit password reset verification code has been sent to your email.'
  );
});

/**
 * @desc    Verify 6-digit reset code
 * @route   POST /api/v1/auth/verify-reset-code
 * @access  Public
 */
const verifyResetCode = asyncHandler(async (req, res) => {
  const { email, code } = req.body;
  if (!email || !code) {
    throw new ApiError(400, 'Email and verification code are required');
  }

  const crypto = require('crypto');
  const hashed = crypto.createHash('sha256').update(String(code).trim()).digest('hex');

  const user = await User.findOne({
    email: email.trim().toLowerCase(),
    resetPasswordOtp: hashed,
    resetPasswordExpire: { $gt: Date.now() },
  });

  if (!user) {
    throw new ApiError(400, 'Invalid or expired verification code. Please request a new one.');
  }

  return ApiResponse.success(res, { valid: true }, 'Verification code is valid.');
});

/**
 * @desc    Reset password with verified code
 * @route   POST /api/v1/auth/reset-password
 * @access  Public
 */
const resetPassword = asyncHandler(async (req, res) => {
  const { email, code, newPassword } = req.body;
  if (!email || !code || !newPassword) {
    throw new ApiError(400, 'Email, verification code, and new password are required');
  }

  if (newPassword.length < 6) {
    throw new ApiError(400, 'New password must be at least 6 characters long');
  }

  const crypto = require('crypto');
  const hashed = crypto.createHash('sha256').update(String(code).trim()).digest('hex');

  const user = await User.findOne({
    email: email.trim().toLowerCase(),
    resetPasswordOtp: hashed,
    resetPasswordExpire: { $gt: Date.now() },
  });

  if (!user) {
    throw new ApiError(400, 'Invalid or expired verification code. Please request a new code.');
  }

  // Update password and clear reset fields
  user.password = newPassword;
  user.resetPasswordOtp = undefined;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  await user.save();

  return ApiResponse.success(
    res,
    null,
    'Your password has been reset successfully! You can now log in with your new password.'
  );
});

/**
 * @desc    Logout user / clear session
 * @route   POST /api/v1/auth/logout
 * @access  Private
 */
const logout = asyncHandler(async (req, res) => {
  res.clearCookie('token');
  return ApiResponse.success(res, null, 'Logged out successfully');
});

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
  changePassword,
  forgotPassword,
  verifyResetCode,
  resetPassword,
  getUserAddresses,
  addUserAddress,
  updateUserAddress,
  deleteUserAddress,
  getPaymentMethods,
  addPaymentMethod,
  deletePaymentMethod,
  updateNotificationPreferences,
  getWishlist,
  syncWishlist,
  toggleWishlistItem,
  logout,
};
