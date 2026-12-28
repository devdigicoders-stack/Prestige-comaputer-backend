const express = require('express');
const router = express.Router();
const {
  getFlyers,
  getFlyerById,
  createFlyer,
  updateFlyer,
  toggleFlyerStatus,
  renewFlyer,
  deleteFlyer,
} = require('../controllers/flyerController');
const { protect, authorize } = require('../middlewares/authMiddleware');
const { uploadMemory } = require('../middlewares/uploadMiddleware');

// Public flyer endpoints
router.get('/', getFlyers);
router.get('/:id', getFlyerById);

// Admin-protected flyer management
router.post(
  '/',
  protect,
  authorize('admin', 'manager'),
  uploadMemory.single('coverImage'),
  createFlyer
);

router.put(
  '/:id',
  protect,
  authorize('admin', 'manager'),
  uploadMemory.single('coverImage'),
  updateFlyer
);

router.patch(
  '/:id/toggle-status',
  protect,
  authorize('admin', 'manager'),
  toggleFlyerStatus
);

router.patch(
  '/:id/renew',
  protect,
  authorize('admin', 'manager'),
  renewFlyer
);

router.delete(
  '/:id',
  protect,
  authorize('admin', 'manager'),
  deleteFlyer
);

module.exports = router;
