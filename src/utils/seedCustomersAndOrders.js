const User = require('../models/User');
const Order = require('../models/Order');
const Product = require('../models/Product');

/**
 * Seed realistic Customers and Orders directly into MongoDB Atlas
 * Ensures that Admin Panel Orders and Customers pages are 100% dynamic
 * and powered by live MongoDB database records.
 */
const seedCustomersAndOrders = async () => {
  try {
    // 1. Seed Customer Users
    const CUSTOMER_SEEDS = [
      {
        name: 'Aarav Sharma',
        email: 'aarav.sharma@gmail.com',
        password: 'Password@123',
        phone: '+91 98204 51230',
        city: 'Mumbai',
        address: '402 Tech Park Ave, Bandra West, Mumbai 400050',
        segment: 'VIP',
        kycStatus: 'Verified',
        status: 'Active',
        role: 'customer',
        isActive: true,
      },
      {
        name: 'Priya Verma',
        email: 'priya.v@outlook.com',
        password: 'Password@123',
        phone: '+91 98112 34901',
        city: 'Gurugram',
        address: '18 Cyber Hub Tower B, DLF Phase 2, Gurugram 122002',
        segment: 'Corporate',
        kycStatus: 'Verified',
        status: 'Active',
        role: 'customer',
        isActive: true,
      },
      {
        name: 'Rohan Mehta',
        email: 'rohan.mehta@techcorp.in',
        password: 'Password@123',
        phone: '+91 99001 77421',
        city: 'Bengaluru',
        address: '75 Indiranagar 100ft Rd, Stage 2, Bengaluru 560038',
        segment: 'Corporate',
        kycStatus: 'Verified',
        status: 'Active',
        role: 'customer',
        isActive: true,
      },
      {
        name: 'Neha Kapoor',
        email: 'neha.kapoor@studio.co',
        password: 'Password@123',
        phone: '+91 98765 40129',
        city: 'Pune',
        address: '12 Koregaon Park Lane 5, Pune 411001',
        segment: 'VIP',
        kycStatus: 'Verified',
        status: 'Active',
        role: 'customer',
        isActive: true,
      },
      {
        name: 'Vikram Singh',
        email: 'vikram.s@gmail.com',
        password: 'Password@123',
        phone: '+91 97170 88214',
        city: 'New Delhi',
        address: '29 Connaught Circus, New Delhi 110001',
        segment: 'Regular',
        kycStatus: 'Pending',
        status: 'Active',
        role: 'customer',
        isActive: true,
      },
      {
        name: 'Ananya Iyer',
        email: 'ananya.iyer@gmail.com',
        password: 'Password@123',
        phone: '+91 99401 23456',
        city: 'Chennai',
        address: '54 T. Nagar North Usman Rd, Chennai 600017',
        segment: 'Regular',
        kycStatus: 'Verified',
        status: 'Active',
        role: 'customer',
        isActive: true,
      },
    ];

    const customerMap = {};
    for (const cData of CUSTOMER_SEEDS) {
      let existing = await User.findOne({ email: cData.email });
      if (!existing) {
        existing = await User.create(cData);
        console.log(`👤 [Seed] Customer created: ${existing.name} (${existing.email})`);
      } else {
        // Ensure role & properties are up to date
        existing.city = cData.city;
        existing.address = cData.address;
        existing.segment = cData.segment;
        existing.kycStatus = cData.kycStatus;
        existing.status = cData.status;
        existing.role = 'customer';
        await existing.save();
      }
      customerMap[cData.email] = existing;
    }

    // 2. Lookup products from database to link real product IDs
    const products = await Product.find().limit(10);
    const getProduct = (index) => (products.length > index ? products[index] : null);

    // 3. Seed Orders if not already seeded
    const ORDER_SEEDS = [
      {
        orderNumber: 'PCS-2026-89421',
        customerEmail: 'aarav.sharma@gmail.com',
        itemIndex: 0,
        defaultName: 'Dell Inspiron 15 (2025)',
        price: 52999,
        specs: '13th Gen Intel Core i5 | 16GB RAM | 512GB NVMe SSD',
        type: 'Buy',
        paymentMethod: 'UPI (PhonePe / GPay)',
        paymentStatus: 'Paid',
        orderStatus: 'Processing',
        courier: 'BlueDart Express',
        trackingNumber: 'BLUEDT-9920148192',
        isPaid: true,
      },
      {
        orderNumber: 'PCS-2026-77312',
        customerEmail: 'priya.v@outlook.com',
        itemIndex: 3,
        defaultName: 'HP EliteBook 840 G10 Enterprise',
        price: 89999,
        specs: 'Intel Core i7-1355U vPro | 16GB RAM | 512GB SSD',
        type: 'Buy',
        paymentMethod: 'Credit Card (Visa)',
        paymentStatus: 'Paid',
        orderStatus: 'Shipped',
        courier: 'Delhivery Surface',
        trackingNumber: 'DELHIV-441829104',
        isPaid: true,
      },
      {
        orderNumber: 'PCS-2026-65490',
        customerEmail: 'rohan.mehta@techcorp.in',
        itemIndex: 1,
        defaultName: 'ASUS ROG Strix G16 (2024)',
        price: 154999,
        specs: 'Intel Core i9-14900HX | 32GB RAM | 1TB SSD | RTX 4080',
        type: 'Buy',
        paymentMethod: 'NetBanking (HDFC)',
        paymentStatus: 'Paid',
        orderStatus: 'Delivered',
        courier: 'BlueDart Express',
        trackingNumber: 'BLUEDT-8812903841',
        isPaid: true,
        isDelivered: true,
      },
      {
        orderNumber: 'PCS-2026-54128',
        customerEmail: 'neha.kapoor@studio.co',
        itemIndex: 2,
        defaultName: 'Apple MacBook Air M2 (13.6-inch)',
        price: 3499,
        specs: 'Apple M2 Chip 8-Core | 16GB Unified Memory | 512GB SSD (Monthly Rental)',
        type: 'Rent',
        paymentMethod: 'Credit Card (Mastercard)',
        paymentStatus: 'Paid',
        orderStatus: 'Confirmed',
        courier: 'BlueDart Express',
        trackingNumber: 'BLUEDT-6712049182',
        isPaid: true,
      },
      {
        orderNumber: 'PCS-2026-43912',
        customerEmail: 'vikram.s@gmail.com',
        itemIndex: 4,
        defaultName: 'Lenovo ThinkPad T14 Gen 4',
        price: 74999,
        specs: 'AMD Ryzen 7 PRO 7840U | 16GB RAM | 512GB Opal SSD',
        type: 'Buy',
        paymentMethod: 'Cash on Delivery',
        paymentStatus: 'Pending',
        orderStatus: 'Pending',
        courier: 'DTDC Express',
        trackingNumber: 'DTDC-310948120',
        isPaid: false,
      },
      {
        orderNumber: 'PCS-2026-32091',
        customerEmail: 'ananya.iyer@gmail.com',
        itemIndex: 5,
        defaultName: 'Dell OptiPlex All-in-One Desktop',
        price: 64999,
        specs: 'Intel Core i5-13500 | 16GB RAM | 512GB SSD | 23.8" FHD',
        type: 'Buy',
        paymentMethod: 'Credit Card',
        paymentStatus: 'Refunded',
        orderStatus: 'Cancelled',
        courier: 'Cancelled',
        trackingNumber: 'N/A',
        isPaid: false,
      },
    ];

    for (const ord of ORDER_SEEDS) {
      const existing = await Order.findOne({ orderNumber: ord.orderNumber });
      if (!existing) {
        const customerUser = customerMap[ord.customerEmail];
        const linkedProduct = getProduct(ord.itemIndex);

        const orderItem = {
          product: linkedProduct ? linkedProduct._id : undefined,
          productId: linkedProduct ? linkedProduct._id.toString() : `prod_${ord.itemIndex}`,
          name: linkedProduct ? linkedProduct.name : ord.defaultName,
          title: linkedProduct ? linkedProduct.name : ord.defaultName,
          image: linkedProduct ? (linkedProduct.image || linkedProduct.images?.[0] || '') : '',
          price: ord.price,
          quantity: 1,
          specs: ord.specs,
          type: ord.type,
        };

        const city = customerUser ? customerUser.city : 'Mumbai';
        const address = customerUser ? customerUser.address : 'Bandra West, Mumbai';

        await Order.create({
          orderNumber: ord.orderNumber,
          user: customerUser ? customerUser._id : undefined,
          customer: {
            name: customerUser ? customerUser.name : 'Customer',
            email: ord.customerEmail,
            phone: customerUser ? customerUser.phone : '+91 98765 43210',
          },
          shippingAddress: {
            name: customerUser ? customerUser.name : 'Customer',
            phone: customerUser ? customerUser.phone : '+91 98765 43210',
            street: address,
            city,
            state: 'Maharashtra',
            postalCode: '400050',
            country: 'India',
          },
          orderItems: [orderItem],
          deliveryMethod: 'standard',
          paymentMethod: ord.paymentMethod,
          paymentStatus: ord.paymentStatus,
          orderStatus: ord.orderStatus,
          itemsPrice: ord.price,
          totalPrice: ord.price,
          courier: ord.courier,
          trackingNumber: ord.trackingNumber,
          isPaid: ord.isPaid,
          paidAt: ord.isPaid ? new Date() : undefined,
          isDelivered: ord.isDelivered || false,
          deliveredAt: ord.isDelivered ? new Date() : undefined,
          timeline: [
            {
              status: 'Confirmed',
              title: 'Order Confirmed',
              description: 'Order registered in our system and stock allocated.',
              location: 'Prestige Central Fulfillment',
              timestamp: new Date(Date.now() - 86400000 * 2),
              completed: true,
              current: ord.orderStatus === 'Confirmed',
            },
            {
              status: 'Processing',
              title: 'QC Passed & Packed',
              description: 'Hardware diagnostics passed 100%. Sealed in anti-static tamper-proof packaging.',
              location: 'Prestige Central Hub',
              timestamp: new Date(Date.now() - 86400000 * 1),
              completed: ['Processing', 'Shipped', 'Out for Delivery', 'Delivered'].includes(ord.orderStatus),
              current: ord.orderStatus === 'Processing',
            },
            {
              status: 'Shipped',
              title: 'In Transit with Courier',
              description: `Handed over to ${ord.courier}. Tracking ID: ${ord.trackingNumber}`,
              location: 'Regional Logistics Center',
              timestamp: ord.orderStatus === 'Shipped' || ord.orderStatus === 'Delivered' ? new Date() : null,
              completed: ['Shipped', 'Out for Delivery', 'Delivered'].includes(ord.orderStatus),
              current: ord.orderStatus === 'Shipped',
            },
            {
              status: 'Delivered',
              title: 'Delivered Successfully',
              description: 'Delivered to customer address with OTP verification.',
              location: customerUser ? customerUser.city : 'Destination City',
              timestamp: ord.orderStatus === 'Delivered' ? new Date() : null,
              completed: ord.orderStatus === 'Delivered',
              current: ord.orderStatus === 'Delivered',
            },
          ],
        });
        console.log(`📦 [Seed] Order created: ${ord.orderNumber} for ${ord.customerEmail}`);
      }
    }

    console.log('✅ [Seed] Customers & Orders seeding verified successfully.');
  } catch (error) {
    console.error('⚠️ [Seed] Customers/Orders seeding error:', error.message);
  }
};

module.exports = seedCustomersAndOrders;
