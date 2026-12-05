const express = require('express');
const router = express.Router();
const multer = require('multer');
const { protect, authorize } = require('../middlewares/authMiddleware');
const { downloadOfferTemplate, uploadOfferExcel, triggerExpireOffers } = require('../controllers/offerController');

const upload = multer({ storage: multer.memoryStorage() });

router.get('/download', protect, authorize('admin'), downloadOfferTemplate);
router.post('/upload', protect, authorize('admin'), upload.single('file'), uploadOfferExcel);
router.get('/expire', protect, authorize('admin'), triggerExpireOffers);

module.exports = router;
