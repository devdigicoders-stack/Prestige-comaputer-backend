const User = require('../models/User');

/**
 * Seeds default administrator with exact credentials requested by user:
 * Email: admin@gmail.com
 * Password: admin123
 */
const seedAdmin = async () => {
  try {
    const adminEmail = 'admin@gmail.com';
    let admin = await User.findOne({ email: adminEmail });

    if (!admin) {
      admin = await User.create({
        name: 'Admin',
        email: adminEmail,
        password: 'admin123',
        phone: '+974 6691 9155',
        role: 'admin',
        avatar: '',
        isActive: true,
      });
      console.log('👑 [Seed] Default Admin account created:');
      console.log(`   Email: ${admin.email}`);
      console.log('   Password: admin123');
    } else {
      // Ensure role is admin and password is updated to admin123
      admin.role = 'admin';
      admin.password = 'admin123';
      admin.isActive = true;
      await admin.save();
      console.log('👑 [Seed] Admin account updated and verified: admin@gmail.com / admin123');
    }
  } catch (error) {
    console.error('⚠️ [Seed] Admin seeding error:', error.message);
  }
};

module.exports = seedAdmin;
