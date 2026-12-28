const express = require('express');
const router = express.Router();

const authRoutes = require('./authRoutes');
const adminAuthRoutes = require('./adminAuthRoutes');
const productRoutes = require('./productRoutes');
const categoryRoutes = require('./categoryRoutes');
const orderRoutes = require('./orderRoutes');
const customerRoutes = require('./customerRoutes');
const paymentRoutes = require('./paymentRoutes');
const reviewRoutes = require('./reviewRoutes');
const blogRoutes = require('./blogRoutes');
const uploadRoutes = require('./uploadRoutes');
const enquiryRoutes = require('./enquiryRoutes');
const couponRoutes = require('./couponRoutes');
const flyerRoutes = require('./flyerRoutes');
const policyRoutes = require('./policyRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const reportRoutes = require('./reportRoutes');
const offerRoutes = require('./offerRoutes');
const deliveryRoutes = require('./deliveryRoutes');
const notificationRoutes = require('./notificationRoutes');

// Mount sub-routes
router.use('/dashboard', dashboardRoutes);
router.use('/reports', reportRoutes);
router.use('/auth', authRoutes);
router.use('/admin/auth', adminAuthRoutes);
router.use('/products', productRoutes);
router.use('/categories', categoryRoutes);
router.use('/flyers', flyerRoutes);
router.use('/orders', orderRoutes);
router.use('/customers', customerRoutes);
router.use('/payments', paymentRoutes);
router.use('/reviews', reviewRoutes);
router.use('/blogs', blogRoutes);
router.use('/upload', uploadRoutes);
router.use('/enquiries', enquiryRoutes);
router.use('/coupons', couponRoutes);
router.use('/policies', policyRoutes);
router.use('/offers', offerRoutes);
router.use('/delivery', deliveryRoutes);
router.use('/notifications', notificationRoutes);

module.exports = router;
