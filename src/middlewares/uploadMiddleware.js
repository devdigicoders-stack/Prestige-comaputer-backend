const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const ApiError = require('../utils/apiError');

// Ensure uploads folder exists
const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const IMAGE_PRESETS = {
  product: { maxWidth: 1000, maxHeight: 1000, quality: 78 },
  category: { maxWidth: 800, maxHeight: 800, quality: 78 },
  banner: { maxWidth: 1600, maxHeight: 1000, quality: 82 },
};

// Multer Storage Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    cb(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
  },
});

// Image File Filter
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = [
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/png',
    'image/webp',
    'image/avif',
    'image/svg+xml',
  ];
  if (allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new ApiError(400, 'Invalid file type. Only JPG, PNG, WEBP, AVIF, and SVG images are allowed!'), false);
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: 12 * 1024 * 1024, // 12MB limit
    fieldSize: 16 * 1024 * 1024,
  },
  fileFilter,
});

// Memory storage for saving Category, Product, and Flyer images as Base64 data URIs in MongoDB
const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 12 * 1024 * 1024, // 12MB limit
    fieldSize: 16 * 1024 * 1024,
  },
  fileFilter,
});

const bufferToRawDataUri = (buffer, mimeType = 'image/jpeg') =>
  `data:${mimeType};base64,${buffer.toString('base64')}`;

/**
 * Resize and compress raster image buffers into lightweight WebP Base64 Data URIs.
 */
const compressBufferToDataUri = async (
  buffer,
  mimeType = 'image/jpeg',
  options = IMAGE_PRESETS.product
) => {
  if (!buffer || !buffer.length) return '';
  if (mimeType === 'image/svg+xml') {
    return bufferToRawDataUri(buffer, mimeType);
  }

  const { maxWidth, maxHeight, quality } = {
    ...IMAGE_PRESETS.product,
    ...options,
  };

  try {
    const compressedBuffer = await sharp(buffer)
      .rotate()
      .resize({
        width: maxWidth,
        height: maxHeight,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality, effort: 4 })
      .toBuffer();

    const canKeepOriginal = ['image/webp', 'image/avif', 'image/jpeg', 'image/jpg'].includes(
      String(mimeType || '').toLowerCase()
    );
    if (canKeepOriginal && buffer.length <= compressedBuffer.length) {
      return bufferToRawDataUri(buffer, mimeType);
    }

    return bufferToRawDataUri(compressedBuffer, 'image/webp');
  } catch (err) {
    console.warn('⚠️ Image compression fallback:', err.message);
    return bufferToRawDataUri(buffer, mimeType);
  }
};

const fileToDataUri = async (file, options = IMAGE_PRESETS.product) => {
  if (!file) return '';
  const buffer = file.buffer
    ? file.buffer
    : file.path && fs.existsSync(file.path)
      ? fs.readFileSync(file.path)
      : null;

  if (!buffer) return '';
  return compressBufferToDataUri(buffer, file.mimetype || 'image/jpeg', options);
};

/**
 * Compress oversized inline Base64 data URIs passed in JSON bodies before saving to MongoDB.
 */
const compressDataUriIfNeeded = async (value, options = IMAGE_PRESETS.product) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed.startsWith('data:image/')) return trimmed;

  const match = trimmed.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/s);
  if (!match) return trimmed;

  const mimeType = match[1].toLowerCase();
  if (mimeType === 'image/svg+xml') return trimmed;
  // Already compact (< ~85 KB binary) and in WebP/AVIF format
  if (
    (mimeType === 'image/webp' || mimeType === 'image/avif') &&
    trimmed.length < 115 * 1024
  ) {
    return trimmed;
  }

  const rawBuffer = Buffer.from(match[2], 'base64');
  return compressBufferToDataUri(rawBuffer, mimeType, options);
};

/**
 * Compress a disk-uploaded raster file into a compact .webp file in place when smaller.
 */
const compressDiskFileToWebp = async (file, options = IMAGE_PRESETS.banner) => {
  if (!file || !file.path || file.mimetype === 'image/svg+xml') {
    return file ? file.filename : '';
  }

  const { maxWidth, maxHeight, quality } = {
    ...IMAGE_PRESETS.banner,
    ...options,
  };

  try {
    const parsed = path.parse(file.path);
    const webpFilename = `${parsed.name}.webp`;
    const webpPath = path.join(parsed.dir, webpFilename);

    await sharp(file.path)
      .rotate()
      .resize({
        width: maxWidth,
        height: maxHeight,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality, effort: 4 })
      .toFile(webpPath);

    if (webpPath !== file.path && fs.existsSync(file.path)) {
      fs.unlink(file.path, () => {});
    }
    return webpFilename;
  } catch (err) {
    console.warn('⚠️ Disk image compression fallback:', err.message);
    return file.filename;
  }
};

upload.IMAGE_PRESETS = IMAGE_PRESETS;
upload.uploadMemory = uploadMemory;
upload.fileToDataUri = fileToDataUri;
upload.compressBufferToDataUri = compressBufferToDataUri;
upload.compressDataUriIfNeeded = compressDataUriIfNeeded;
upload.compressDiskFileToWebp = compressDiskFileToWebp;

module.exports = upload;
