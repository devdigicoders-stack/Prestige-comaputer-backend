const express = require('express');
const compression = require('compression');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const path = require('path');

const routes = require('./routes');
const { notFound, errorHandler } = require('./middlewares/errorMiddleware');

const app = express();

// ========================
// Global Middlewares
// ========================

// CORS configuration for storefront & admin panel
const allowedOrigins = [
  process.env.CLIENT_URL || 'http://localhost:3000',
  process.env.ADMIN_URL || 'http://localhost:5173',
  'http://localhost:3001',
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, postman)
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, true); // Permissive in dev
    },
    credentials: true,
    exposedHeaders: ['Accept-Ranges', 'Content-Range', 'Content-Length'],
  })
);

app.use(compression());
app.use(express.json({ limit: '16mb' }));
app.use(express.urlencoded({ extended: true, limit: '16mb' }));
app.use(cookieParser());

// HTTP request logger in development
if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

// Static folder for uploaded files (product images, receipts, etc.)
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
app.use('/banner', express.static(path.join(__dirname, '../uploads/banner')));

// ========================
// Base Health Check
// ========================
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Prestige Computers API Server is healthy and running smoothly 🚀',
    database: process.env.DB_NAME || 'prestige_computers',
    timestamp: new Date().toISOString(),
  });
});

// ========================
// API Routes Mount (/api/v1)
// ========================
app.use('/api/v1', routes);

// ========================
// Error Handling Middlewares
// ========================
app.use(notFound);
app.use(errorHandler);

module.exports = app;
