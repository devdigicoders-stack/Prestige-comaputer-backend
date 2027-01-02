const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const CategoryOfferPdf = require('../models/CategoryOfferPdf');

const ALLOWED_OFFER_CATEGORIES = {
  gaming: 'Gaming',
  'pre-owned': 'Pre-Owned',
  business: 'Business',
};

const OFFER_PDF_CACHE_DIR = path.join(__dirname, '../../uploads/offers');
const activePdfCacheDownloads = new Map();

const getCachedOfferPdfPath = (slug, gridFsFileId) => {
  if (!slug || !gridFsFileId) return null;
  return path.join(OFFER_PDF_CACHE_DIR, `cache-${slug}-${String(gridFsFileId)}.pdf`);
};

const ensureOfferPdfCachedOnDisk = async (slug, gridFsFileId) => {
  const cachePath = getCachedOfferPdfPath(slug, gridFsFileId);
  if (!cachePath) return null;
  if (fs.existsSync(cachePath)) return cachePath;

  if (activePdfCacheDownloads.has(cachePath)) {
    return activePdfCacheDownloads.get(cachePath);
  }

  const downloadPromise = (async () => {
    fs.mkdirSync(OFFER_PDF_CACHE_DIR, { recursive: true });
    const tempPath = `${cachePath}.tmp-${Date.now()}`;
    const bucket = getOfferPdfBucket();
    const fileId = new mongoose.Types.ObjectId(gridFsFileId);

    await new Promise((resolve, reject) => {
      const readStream = bucket.openDownloadStream(fileId);
      const writeStream = fs.createWriteStream(tempPath);
      readStream.on('error', reject);
      writeStream.on('error', reject);
      writeStream.on('finish', resolve);
      readStream.pipe(writeStream);
    });

    fs.renameSync(tempPath, cachePath);
    return cachePath;
  })().finally(() => {
    activePdfCacheDownloads.delete(cachePath);
  });

  activePdfCacheDownloads.set(cachePath, downloadPromise);
  return downloadPromise;
};

const getOfferPdfBucket = () => {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('Database connection is not ready');
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName: 'offerPdfs' });
};

const deleteGridFsFile = async (fileId) => {
  if (!fileId) return;
  try {
    const bucket = getOfferPdfBucket();
    await bucket.delete(new mongoose.Types.ObjectId(fileId));
  } catch (err) {
    // Ignore missing GridFS file errors when cleaning up old versions
    if (!String(err?.message || '').includes('FileNotFound')) {
      console.error('GridFS delete error:', err.message);
    }
  }
};

const removeLocalFileIfExists = (filePath) => {
  if (!filePath) return;
  const cleanPath = String(filePath).split('?')[0];
  const absolutePath = path.isAbsolute(cleanPath)
    ? cleanPath
    : path.join(__dirname, '../../', cleanPath);
  if (fs.existsSync(absolutePath)) {
    fs.unlink(absolutePath, () => {});
  }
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
  const tempFilePath = req.file?.path;
  try {
    const slug = String(req.body?.categorySlug || '').toLowerCase().trim();
    if (!ALLOWED_OFFER_CATEGORIES[slug]) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category. Only Gaming, Pre-Owned, and Business are allowed.',
      });
    }
    if (!req.file || !tempFilePath) {
      return res.status(400).json({ success: false, message: 'Please upload a PDF file.' });
    }

    const bucket = getOfferPdfBucket();
    const gridFsFileId = await new Promise((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(req.file.filename, {
        contentType: 'application/pdf',
        metadata: {
          categorySlug: slug,
          originalName: req.file.originalname,
        },
      });
      const readStream = fs.createReadStream(tempFilePath);
      readStream.on('error', reject);
      uploadStream.on('error', reject);
      uploadStream.on('finish', () => resolve(uploadStream.id));
      readStream.pipe(uploadStream);
    });

    const existing = await CategoryOfferPdf.findOne({ categorySlug: slug });
    if (existing?.gridFsFileId) {
      await deleteGridFsFile(existing.gridFsFileId);
    }
    if (existing?.pdfUrl && existing.pdfUrl.startsWith('/uploads/')) {
      removeLocalFileIfExists(existing.pdfUrl);
    }

    const pdfUrl = `/api/v1/offers/pdfs/file/${slug}?v=${Date.now()}`;
    const doc = await CategoryOfferPdf.findOneAndUpdate(
      { categorySlug: slug },
      {
        categorySlug: slug,
        categoryName: ALLOWED_OFFER_CATEGORIES[slug],
        pdfUrl,
        fileName: req.file.originalname,
        gridFsFileId,
      },
      { upsert: true, new: true }
    );

    res.json({ success: true, data: doc, message: `${ALLOWED_OFFER_CATEGORIES[slug]} offer PDF uploaded.` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  } finally {
    removeLocalFileIfExists(tempFilePath);
  }
};

// GET /api/v1/offers/pdfs/file/:categorySlug
const streamOfferPdf = async (req, res) => {
  try {
    const slug = String(req.params.categorySlug || '').toLowerCase().trim();
    const doc = await CategoryOfferPdf.findOne({ categorySlug: slug }).lean();
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Offer PDF not found.' });
    }

    const safeName = String(doc.fileName || `${slug}.pdf`).replace(/["\r\n]/g, '');

    if (doc.gridFsFileId) {
      try {
        const cachedPath = await ensureOfferPdfCachedOnDisk(slug, doc.gridFsFileId);
        if (cachedPath && fs.existsSync(cachedPath)) {
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
          res.setHeader('Cache-Control', 'public, max-age=86400');
          return res.sendFile(cachedPath);
        }
      } catch (cacheErr) {
        console.warn('Offer PDF disk cache fallback to GridFS stream:', cacheErr.message);
      }

      const bucket = getOfferPdfBucket();
      const fileId = new mongoose.Types.ObjectId(doc.gridFsFileId);
      const files = await bucket.find({ _id: fileId }).toArray();
      if (!files.length) {
        return res.status(404).json({ success: false, message: 'Offer PDF binary not found.' });
      }

      const fileInfo = files[0];
      const totalSize = Number(fileInfo.length || 0);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
      res.setHeader('Cache-Control', 'public, max-age=86400');

      const rangeHeader = req.headers.range;
      if (rangeHeader && totalSize > 0) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (match) {
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const end = match[2] ? Math.min(parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
          if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
            res.setHeader('Content-Range', `bytes */${totalSize}`);
            return res.status(416).end();
          }

          const chunkSize = end - start + 1;
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
          res.setHeader('Content-Length', String(chunkSize));

          const rangeStream = bucket.openDownloadStream(fileId, {
            start,
            end: end + 1,
          });
          rangeStream.on('error', (streamErr) => {
            if (!res.headersSent) {
              res.status(500).json({ success: false, message: streamErr.message });
            } else {
              res.end();
            }
          });
          return rangeStream.pipe(res);
        }
      }

      if (totalSize > 0) {
        res.setHeader('Content-Length', String(totalSize));
      }

      const downloadStream = bucket.openDownloadStream(fileId);
      downloadStream.on('error', (streamErr) => {
        if (!res.headersSent) {
          res.status(500).json({ success: false, message: streamErr.message });
        } else {
          res.end();
        }
      });
      return downloadStream.pipe(res);
    }

    if (doc.pdfUrl && doc.pdfUrl.startsWith('/uploads/')) {
      const cleanPath = doc.pdfUrl.split('?')[0];
      const localPath = path.join(__dirname, '../../', cleanPath);
      if (fs.existsSync(localPath)) {
        res.setHeader('Content-Type', 'application/pdf');
        return res.sendFile(localPath);
      }
    }

    return res.status(404).json({ success: false, message: 'Offer PDF file is missing.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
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
    if (existing.gridFsFileId) {
      await deleteGridFsFile(existing.gridFsFileId);
    }
    if (existing.pdfUrl && existing.pdfUrl.startsWith('/uploads/')) {
      removeLocalFileIfExists(existing.pdfUrl);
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
  streamOfferPdf,
  deleteOfferPdf,
};
