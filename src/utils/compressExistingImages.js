const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Flyer = require('../models/Flyer');
const {
  compressDataUriIfNeeded,
  IMAGE_PRESETS,
} = require('../middlewares/uploadMiddleware');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Compresses oversized Base64 data URIs already stored inside Product, Category,
 * and Flyer documents one document at a time to avoid fetching massive payloads at once.
 *
 * Usage: node src/utils/compressExistingImages.js
 */
async function compressExistingImages() {
  await connectDB();

  let updatedProducts = 0;
  let updatedCategories = 0;
  let updatedFlyers = 0;
  let bytesSaved = 0;

  const productIds = await Product.find({}).select('_id name').lean();
  console.log(`🔎 Checking ${productIds.length} products...`);

  for (let i = 0; i < productIds.length; i += 1) {
    const product = await Product.findById(productIds[i]._id).select('name image images').lean();
    if (!product) continue;

    let changed = false;
    let nextImage = product.image || '';
    let nextImages = Array.isArray(product.images) ? [...product.images] : [];
    let docSaved = 0;

    if (nextImages.length > 0) {
      const compressedList = [];
      for (const img of nextImages) {
        const before = typeof img === 'string' ? img.length : 0;
        const compressed = await compressDataUriIfNeeded(img, IMAGE_PRESETS.product);
        const after = typeof compressed === 'string' ? compressed.length : 0;
        if (compressed !== img && after < before) {
          docSaved += before - after;
          changed = true;
          compressedList.push(compressed);
        } else {
          compressedList.push(img);
        }
      }
      nextImages = compressedList;
      if (changed && nextImages[0]) {
        nextImage = nextImages[0];
      }
    }

    if (nextImage) {
      const before = nextImage.length;
      const compressedPrimary = await compressDataUriIfNeeded(nextImage, IMAGE_PRESETS.product);
      if (compressedPrimary !== nextImage && compressedPrimary.length < before) {
        docSaved += before - compressedPrimary.length;
        nextImage = compressedPrimary;
        changed = true;
      }
    }

    if (changed) {
      await Product.updateOne(
        { _id: product._id },
        { $set: { image: nextImage, images: nextImages } }
      );
      bytesSaved += docSaved;
      updatedProducts += 1;
      console.log(
        `  ✔ Product [${i + 1}/${productIds.length}] ${product.name}: saved ${(docSaved / 1024).toFixed(1)} KB`
      );
    }
  }

  const categoryIds = await Category.find({}).select('_id name').lean();
  console.log(`🔎 Checking ${categoryIds.length} categories...`);

  for (let i = 0; i < categoryIds.length; i += 1) {
    const category = await Category.findById(categoryIds[i]._id).select('name image').lean();
    if (!category || !category.image) continue;
    const before = category.image.length;
    const compressed = await compressDataUriIfNeeded(category.image, IMAGE_PRESETS.category);
    if (compressed !== category.image && compressed.length < before) {
      const diff = before - compressed.length;
      bytesSaved += diff;
      await Category.updateOne({ _id: category._id }, { $set: { image: compressed } });
      updatedCategories += 1;
      console.log(
        `  ✔ Category [${i + 1}/${categoryIds.length}] ${category.name}: saved ${(diff / 1024).toFixed(1)} KB`
      );
    }
  }

  const flyerIds = await Flyer.find({}).select('_id title').lean();
  console.log(`🔎 Checking ${flyerIds.length} flyers/banners...`);

  for (let i = 0; i < flyerIds.length; i += 1) {
    const flyer = await Flyer.findById(flyerIds[i]._id).select('title isBanner coverImage coverImageAr').lean();
    if (!flyer) continue;
    const preset = flyer.isBanner ? IMAGE_PRESETS.banner : IMAGE_PRESETS.product;
    const updates = {};
    let docSaved = 0;

    if (flyer.coverImage) {
      const before = flyer.coverImage.length;
      const compressed = await compressDataUriIfNeeded(flyer.coverImage, preset);
      if (compressed !== flyer.coverImage && compressed.length < before) {
        docSaved += before - compressed.length;
        updates.coverImage = compressed;
      }
    }
    if (flyer.coverImageAr) {
      const before = flyer.coverImageAr.length;
      const compressed = await compressDataUriIfNeeded(flyer.coverImageAr, preset);
      if (compressed !== flyer.coverImageAr && compressed.length < before) {
        docSaved += before - compressed.length;
        updates.coverImageAr = compressed;
      }
    }
    if (Object.keys(updates).length > 0) {
      bytesSaved += docSaved;
      await Flyer.updateOne({ _id: flyer._id }, { $set: updates });
      updatedFlyers += 1;
      console.log(
        `  ✔ Flyer [${i + 1}/${flyerIds.length}] ${flyer.title}: saved ${(docSaved / 1024).toFixed(1)} KB`
      );
    }
  }

  const mbSaved = (bytesSaved / (1024 * 1024)).toFixed(2);
  console.log(
    `✅ Compressed existing DB images: ${updatedProducts} products, ${updatedCategories} categories, ${updatedFlyers} flyers (${mbSaved} MB payload saved)`
  );

  await mongoose.disconnect();
}

compressExistingImages().catch(async (err) => {
  console.error('❌ Existing image compression failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
