const dotenv = require('dotenv');

// Load environment variables before anything else
dotenv.config();

const app = require('./src/app');
const connectDB = require('./src/config/db');
const seedAdmin = require('./src/utils/seedAdmin');
const seedCategories = require('./src/utils/seedCategories');
const seedProducts = require('./src/utils/seedProducts');
const cron = require('node-cron');
const { expireOffers } = require('./src/controllers/offerController');

const PORT = process.env.PORT || 5000;

// Connect to MongoDB Atlas and start Express server
const startServer = async () => {
  try {
    await connectDB();
    await seedAdmin();
    await seedCategories();
    await seedProducts();
    app.listen(PORT, () => {
      console.log(`===============================================`);
      console.log(`🚀 Prestige Computers API Server Running`);
      console.log(`🌐 Port: ${PORT}`);
      console.log(`⚙️  Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`🔗 Local URL: http://localhost:${PORT}`);
      console.log(`📦 Database: ${process.env.DB_NAME || 'prestige_computers'}`);
      console.log(`===============================================`);
    });

    // Cron: every hour check and expire offers
    cron.schedule('0 * * * *', async () => {
      const count = await expireOffers();
      if (count > 0) console.log(`⏰ Cron: ${count} expired offers reverted to sell price`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error.message);
    process.exit(1);
  }
};

startServer();
