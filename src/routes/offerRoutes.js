const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { protect, authorize } = require('../middlewares/authMiddleware');
const {
  downloadOfferTemplate,
  uploadOfferExcel,
  triggerExpireOffers,
  getOfferPdfs,
  uploadOfferPdf,
  streamOfferPdf,
  deleteOfferPdf,
} = require('../controllers/offerController');

const upload = multer({ storage: multer.memoryStorage() });

const offerPdfDir = path.join(__dirname, '../../uploads/offers');
if (!fs.existsSync(offerPdfDir)) {
  fs.mkdirSync(offerPdfDir, { recursive: true });
}

const pdfStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, offerPdfDir),
  filename: (req, file, cb) => {
    const slug = String(req.body?.categorySlug || 'offer').toLowerCase().replace(/[^a-z0-9-]/g, '');
    cb(null, `offer-${slug}-${Date.now()}.pdf`);
  },
});

const pdfUpload = multer({
  storage: pdfStorage,
  limits: { fileSize: 500 * 1024 * 1024 }, // 500MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'), false);
    }
  },
});

router.get('/download', protect, authorize('admin'), downloadOfferTemplate);
router.post('/upload', protect, authorize('admin'), upload.single('file'), uploadOfferExcel);
router.get('/expire', protect, authorize('admin'), triggerExpireOffers);

// Category Offer PDF endpoints (Gaming, Pre-Owned, Business)
router.get('/pdfs', getOfferPdfs);
router.get('/pdfs/file/:categorySlug', streamOfferPdf);
router.post('/pdfs', protect, authorize('admin', 'manager'), pdfUpload.single('pdf'), uploadOfferPdf);
router.delete('/pdfs/:categorySlug', protect, authorize('admin', 'manager'), deleteOfferPdf);

module.exports = router;
