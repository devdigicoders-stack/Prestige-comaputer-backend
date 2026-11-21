const express = require('express');
const router = express.Router();
const {
  createEnquiry,
  getAllEnquiries,
  getEnquiryById,
  updateEnquiry,
  deleteEnquiry,
} = require('../controllers/enquiryController');
const { protect, authorize } = require('../middlewares/authMiddleware');

// Public route: submit contact inquiry
router.post('/', createEnquiry);

// Admin / Manager protected routes
router.get('/', protect, authorize('admin', 'manager'), getAllEnquiries);
router.get('/:id', protect, authorize('admin', 'manager'), getEnquiryById);
router.put('/:id', protect, authorize('admin', 'manager'), updateEnquiry);
router.patch('/:id', protect, authorize('admin', 'manager'), updateEnquiry);
router.delete('/:id', protect, authorize('admin'), deleteEnquiry);

module.exports = router;
