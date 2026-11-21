const express = require('express');
const router = express.Router();
const upload = require('../middlewares/uploadMiddleware');
const { protect, authorize } = require('../middlewares/authMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');

// POST /api/v1/upload - upload single image
router.post('/', protect, authorize('admin'), upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'No file uploaded');
  }

  const fileUrl = `/uploads/${req.file.filename}`;
  res.json({
    success: true,
    data: fileUrl,
    message: 'File uploaded successfully',
  });
}));

module.exports = router;
