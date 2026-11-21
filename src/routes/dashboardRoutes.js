const express = require('express');
const router = express.Router();
const { getDashboardStats, getReportsAnalytics } = require('../controllers/dashboardController');
const { protect, authorize } = require('../middlewares/authMiddleware');

// Dashboard statistics (Admin & Managers)
router.get('/stats', protect, authorize('admin', 'manager'), getDashboardStats);

// Reports & Analytics (Admin & Managers)
router.get('/reports', protect, authorize('admin', 'manager'), getReportsAnalytics);

module.exports = router;
