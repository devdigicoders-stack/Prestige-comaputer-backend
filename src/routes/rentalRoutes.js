const express = require('express');
const router = express.Router();
const {
  createRentalRequest,
  getMyRentals,
  getAllRentals,
  getRentalById,
  updateRentalStatus,
  deleteRental,
} = require('../controllers/rentalController');
const {
  getPublicRentalPlans,
  getAdminRentalPlans,
  createRentalPlan,
  updateRentalPlan,
  deleteRentalPlan,
} = require('../controllers/rentalPlanController');
const { protect, authorize, optionalProtect } = require('../middlewares/authMiddleware');

// Public plan route
router.get('/plans', getPublicRentalPlans);

// Admin plan management routes (must be before /:id)
router.get('/admin/plans', protect, authorize('admin'), getAdminRentalPlans);
router.post('/admin/plans', protect, authorize('admin'), createRentalPlan);
router.put('/admin/plans/:id', protect, authorize('admin'), updateRentalPlan);
router.delete('/admin/plans/:id', protect, authorize('admin'), deleteRentalPlan);

// Customer rental routes (optionalProtect allows both logged-in users and guest bookings)
router.post('/', optionalProtect, createRentalRequest);
router.get('/my-rentals', protect, getMyRentals);
router.get('/:id', protect, getRentalById);

// Admin routes
router.get('/', protect, authorize('admin'), getAllRentals);
router.put('/:id/status', protect, authorize('admin'), updateRentalStatus);
router.delete('/:id', protect, authorize('admin'), deleteRental);

module.exports = router;
