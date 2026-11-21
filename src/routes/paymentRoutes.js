const express = require('express');
const router = express.Router();
const {
  getAllPayments,
  getPaymentById,
  createPayment,
  updatePaymentStatus,
  deletePayment,
} = require('../controllers/paymentController');
const { protect, authorize } = require('../middlewares/authMiddleware');

// All payment routes are admin protected
router.use(protect);
router.use(authorize('admin'));

router.route('/')
  .get(getAllPayments)
  .post(createPayment);

router.route('/:id')
  .get(getPaymentById)
  .delete(deletePayment);

router.route('/:id/status')
  .put(updatePaymentStatus);

module.exports = router;
