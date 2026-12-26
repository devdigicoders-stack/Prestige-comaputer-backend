const dns = require('dns');
const mongoose = require('mongoose');

/**
 * MongoDB Atlas Database Connection
 * Configured specifically for Prestige Computers
 */
const connectDB = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    const dbName = process.env.DB_NAME || 'prestige_computers';

    if (!mongoUri) {
      throw new Error('MONGODB_URI is not defined in environment variables.');
    }

    if (mongoUri.startsWith('mongodb+srv://')) {
      // Use public DNS resolvers so SRV lookups do not fail on restricted local/ISP DNS
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    }

    const conn = await mongoose.connect(mongoUri, {
      dbName: dbName,
    });

    console.log(`✅ MongoDB Atlas Connected: ${conn.connection.host}`);
    console.log(`📁 Active Database: ${conn.connection.name}`);
  } catch (error) {
    console.error(`❌ MongoDB Connection Error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
