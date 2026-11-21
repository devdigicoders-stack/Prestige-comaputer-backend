const express = require('express');
const router = express.Router();
const { getReportsAnalytics } = require('../controllers/dashboardController');
const { protect, authorize } = require('../middlewares/authMiddleware');

// Reports & Analytics endpoint (Admin & Manager)
router.get('/', protect, authorize('admin', 'manager'), getReportsAnalytics);
router.get('/analytics', protect, authorize('admin', 'manager'), getReportsAnalytics);

module.exports = router;
