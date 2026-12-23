const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');
const Product = require('../models/Product');
const CategoryOfferPdf = require('../models/CategoryOfferPdf');

const ALLOWED_OFFER_CATEGORIES = {
  gaming: 'Gaming',
  'pre-owned': 'Pre-Owned',
  business: 'Business',
};

// GET /api/v1/offers/download
const downloadOfferTemplate = async (req, res) => {
  try {
    const products = await Product.find({ status: 'Active' }).select(
      'sku name price originalPrice offerName offerPrice offerValidTill'
    );

    const rows = products.map((p) => ({
      'Product Code (SKU)': p.sku || '',
      'Product Name': p.name,
      'Price (QAR)': p.price,
      'Sell Price (QAR)': p.originalPrice || '',
      'Offer Name': p.offerName || '',
      'Offer Price (QAR)': p.offerPrice || '',
      'Offer Valid Till (YYYY-MM-DD)': p.offerValidTill
        ? new Date(p.offerValidTill).toISOString().split('T')[0]
        : '',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 18 }, { wch: 40 }, { wch: 14 }, { wch: 16 },
      { wch: 20 }, { wch: 16 }, { wch: 24 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Offers');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', 'attachment; filename="offers_template.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/v1/offers/upload
const uploadOfferExcel = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' });

    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws);

    let updated = 0;
    let skipped = 0;
    const errors = [];

    for (const row of rows) {
      const sku = row['Product Code (SKU)']?.toString().trim();
      const offerName = row['Offer Name']?.toString().trim();
      const offerPrice = parseFloat(row['Offer Price (QAR)']);
      const validTill = row['Offer Valid Till (YYYY-MM-DD)']?.toString().trim();

      if (!sku) { skipped++; continue; }
      if (!offerName || !offerPrice || !validTill) { skipped++; continue; }

      const validDate = new Date(validTill);
      if (isNaN(validDate.getTime())) {
        errors.push(`Invalid date for SKU: ${sku}`);
        continue;
      }

      const product = await Product.findOne({ sku });
      if (!product) {
        errors.push(`Product not found for SKU: ${sku}`);
        continue;
      }

      product.offerName = offerName;
      product.offerPrice = offerPrice;
      product.offerValidTill = validDate;
      product.offerActive = true;
      await product.save();
      updated++;
    }

    res.json({
      success: true,
      message: `Offers applied: ${updated}, Skipped: ${skipped}`,
      errors,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/v1/offers/expire  (called by cron)
const expireOffers = async () => {
  const now = new Date();
  const result = await Product.updateMany(
    { offerActive: true, offerValidTill: { $lt: now } },
    { $set: { offerActive: false, offerName: '', offerPrice: null, offerValidTill: null } }
  );
  return result.modifiedCount;
};

// GET /api/v1/offers/expire (manual trigger from admin)
const triggerExpireOffers = async (req, res) => {
  try {
    const count = await expireOffers();
    res.json({ success: true, message: `${count} expired offers reverted to sell price` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/v1/offers/pdfs
const getOfferPdfs = async (req, res) => {
  try {
    const pdfs = await CategoryOfferPdf.find().sort({ categorySlug: 1 });
    res.json({ success: true, data: pdfs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/v1/offers/pdfs
const uploadOfferPdf = async (req, res) => {
  try {
    const slug = String(req.body?.categorySlug || '').toLowerCase().trim();
    if (!ALLOWED_OFFER_CATEGORIES[slug]) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category. Only Gaming, Pre-Owned, and Business are allowed.',
      });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please upload a PDF file.' });
    }

    const existing = await CategoryOfferPdf.findOne({ categorySlug: slug });
    if (existing?.pdfUrl) {
      const oldPath = path.join(__dirname, '../../', existing.pdfUrl);
      if (fs.existsSync(oldPath)) {
        fs.unlink(oldPath, () => {});
      }
    }

    const pdfUrl = `/uploads/offers/${req.file.filename}`;
    const doc = await CategoryOfferPdf.findOneAndUpdate(
      { categorySlug: slug },
      {
        categorySlug: slug,
        categoryName: ALLOWED_OFFER_CATEGORIES[slug],
        pdfUrl,
        fileName: req.file.originalname,
      },
      { upsert: true, new: true }
    );

    res.json({ success: true, data: doc, message: `${ALLOWED_OFFER_CATEGORIES[slug]} offer PDF uploaded.` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE /api/v1/offers/pdfs/:categorySlug
const deleteOfferPdf = async (req, res) => {
  try {
    const slug = String(req.params.categorySlug || '').toLowerCase().trim();
    const existing = await CategoryOfferPdf.findOneAndDelete({ categorySlug: slug });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Offer PDF not found for this category.' });
    }
    if (existing.pdfUrl) {
      const oldPath = path.join(__dirname, '../../', existing.pdfUrl);
      if (fs.existsSync(oldPath)) {
        fs.unlink(oldPath, () => {});
      }
    }
    res.json({ success: true, message: 'Offer PDF removed.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  downloadOfferTemplate,
  uploadOfferExcel,
  triggerExpireOffers,
  expireOffers,
  getOfferPdfs,
  uploadOfferPdf,
  deleteOfferPdf,
};
