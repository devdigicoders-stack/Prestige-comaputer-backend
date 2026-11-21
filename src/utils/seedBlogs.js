const mongoose = require('mongoose');
const Blog = require('../models/Blog');

const sampleBlogs = [
  {
    title: 'Ultimate Guide to Gaming PC Builds in 2024',
    slug: 'ultimate-guide-gaming-pc-builds-2024',
    excerpt: 'Learn how to build the perfect gaming PC with the latest components and best practices.',
    content: `
      <h2>Introduction</h2>
      <p>Building a gaming PC can be overwhelming, but with the right guidance, you can create a powerful machine that meets your needs and budget.</p>
      
      <h2>Choosing Your Components</h2>
      <h3>GPU (Graphics Card)</h3>
      <p>The GPU is the most important component for gaming performance. Consider NVIDIA RTX 4070 or AMD RX 7800 XT for 1440p gaming.</p>
      
      <h3>CPU (Processor)</h3>
      <p>Pair your GPU with a capable CPU like Intel i7-13700K or AMD Ryzen 7 7700X for smooth gaming.</p>
      
      <h3>RAM</h3>
      <p>32GB of DDR5 RAM is recommended for modern gaming and multitasking.</p>
      
      <h2>Assembly Tips</h2>
      <ul>
        <li>Ground yourself before touching components</li>
        <li>Install the CPU cooler before the motherboard</li>
        <li>Apply thermal paste correctly</li>
        <li>Cable management matters for airflow</li>
      </ul>
      
      <h2>Conclusion</h2>
      <p>With proper planning and quality components, you can build a gaming PC that will serve you well for years to come.</p>
    `,
    coverImage: 'https://images.unsplash.com/photo-1587829191301-4b5556b1047e?w=800&auto=format&fit=crop&q=80',
    category: 'Gaming',
    tags: ['gaming', 'pc-build', 'components', 'guide'],
    author: {
      name: 'Prestige Computers',
      role: 'Tech Expert',
      avatar: '',
    },
    status: 'published',
    isFeatured: true,
    readTime: '8 min read',
    views: 0,
  },
  {
    title: 'Laptop vs Desktop: Which Should You Choose?',
    slug: 'laptop-vs-desktop-which-should-you-choose',
    excerpt: 'Compare laptops and desktops to find the perfect computer for your needs.',
    content: `
      <h2>Portability</h2>
      <p>Laptops offer unmatched portability, allowing you to work from anywhere. Desktops are stationary but offer better performance.</p>
      
      <h2>Performance</h2>
      <p>Desktops generally provide better performance per dollar due to better cooling and larger components.</p>
      
      <h2>Cost</h2>
      <p>Laptops are more expensive for equivalent performance, but offer convenience.</p>
      
      <h2>Upgradability</h2>
      <p>Desktops are highly upgradeable, while laptops have limited upgrade options.</p>
      
      <h2>Conclusion</h2>
      <p>Choose a laptop for mobility and convenience, or a desktop for performance and value.</p>
    `,
    coverImage: 'https://images.unsplash.com/photo-1588872657840-790ff3bde08c?w=800&auto=format&fit=crop&q=80',
    category: 'Laptops',
    tags: ['laptop', 'desktop', 'comparison', 'buying-guide'],
    author: {
      name: 'Prestige Computers',
      role: 'Tech Expert',
      avatar: '',
    },
    status: 'published',
    isFeatured: false,
    readTime: '6 min read',
    views: 0,
  },
  {
    title: 'Understanding GPU Benchmarks and Performance Metrics',
    slug: 'understanding-gpu-benchmarks-performance-metrics',
    excerpt: 'Deep dive into GPU benchmarks and how to interpret performance metrics.',
    content: `
      <h2>What are Benchmarks?</h2>
      <p>GPU benchmarks are standardized tests that measure graphics card performance across different scenarios.</p>
      
      <h2>Common Benchmarks</h2>
      <ul>
        <li>3DMark - Industry standard for graphics performance</li>
        <li>GFXBench - Mobile and desktop GPU testing</li>
        <li>SpecViewPerf - Professional graphics workloads</li>
      </ul>
      
      <h2>Key Metrics</h2>
      <p>FPS (Frames Per Second), TFLOPS, and memory bandwidth are crucial metrics to understand.</p>
      
      <h2>Real-World Performance</h2>
      <p>Benchmark scores don't always translate directly to gaming performance. Consider real-world gaming tests.</p>
    `,
    coverImage: 'https://images.unsplash.com/photo-1591290621749-2c547e4e5f5e?w=800&auto=format&fit=crop&q=80',
    category: 'Components',
    tags: ['gpu', 'benchmarks', 'performance', 'graphics'],
    author: {
      name: 'Prestige Computers',
      role: 'Tech Expert',
      avatar: '',
    },
    status: 'published',
    isFeatured: false,
    readTime: '7 min read',
    views: 0,
  },
  {
    title: 'Computer Rental: The Smart Choice for Businesses',
    slug: 'computer-rental-smart-choice-businesses',
    excerpt: 'Discover why renting computers is a cost-effective solution for your business.',
    content: `
      <h2>Cost Savings</h2>
      <p>Renting eliminates large upfront capital expenses and spreads costs over time.</p>
      
      <h2>Flexibility</h2>
      <p>Easily upgrade or downgrade your equipment based on project needs.</p>
      
      <h2>Maintenance</h2>
      <p>Rental companies handle maintenance and support, reducing IT overhead.</p>
      
      <h2>Latest Technology</h2>
      <p>Always have access to the latest hardware without ownership burden.</p>
      
      <h2>Conclusion</h2>
      <p>Computer rental is ideal for businesses seeking flexibility and cost efficiency.</p>
    `,
    coverImage: 'https://images.unsplash.com/photo-1552664730-d307ca884978?w=800&auto=format&fit=crop&q=80',
    category: 'Rentals',
    tags: ['rental', 'business', 'cost-effective', 'technology'],
    author: {
      name: 'Prestige Computers',
      role: 'Business Solutions',
      avatar: '',
    },
    status: 'published',
    isFeatured: false,
    readTime: '5 min read',
    views: 0,
  },
];

async function seedBlogs() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    // Clear existing blogs
    await Blog.deleteMany({});
    console.log('Cleared existing blogs');

    // Insert sample blogs
    const result = await Blog.insertMany(sampleBlogs);
    console.log(`✅ Seeded ${result.length} sample blogs`);

    // Display created blogs
    const blogs = await Blog.find({});
    console.log('\nCreated Blogs:');
    blogs.forEach((blog) => {
      console.log(`- ${blog.title} (${blog.slug})`);
    });

    process.exit(0);
  } catch (error) {
    console.error('Error seeding blogs:', error);
    process.exit(1);
  }
}

// Run seeder
seedBlogs();
