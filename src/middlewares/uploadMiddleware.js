const multer = require('multer');
const path = require('path');
const fs = require('fs');
const ApiError = require('../utils/apiError');

// Ensure uploads folder exists
const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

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

const fileToDataUri = (file) => {
  if (!file || !file.buffer) return '';
  const mimeType = file.mimetype || 'image/jpeg';
  return `data:${mimeType};base64,${file.buffer.toString('base64')}`;
};

upload.uploadMemory = uploadMemory;
upload.fileToDataUri = fileToDataUri;

module.exports = upload;
