const Blog = require('../models/Blog');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');

function generateSlug(title) {
  return title.toString().toLowerCase().trim()
    .replace(/\s+/g, '-').replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-').replace(/^-+|-+$/g, '');
}

// GET /api/v1/blogs - public, published only
exports.getBlogs = asyncHandler(async (req, res) => {
  const { category, search, featured, page: p = 1, limit: l = 10 } = req.query;
  const page = Math.max(1, parseInt(p));
  const limit = Math.min(50, parseInt(l));
  const skip = (page - 1) * limit;

  const filter = { status: 'published' };
  if (category && category !== 'All') filter.category = category;
  if (featured === 'true') filter.isFeatured = true;
  if (search) {
    const re = new RegExp(search, 'i');
    filter.$or = [{ title: re }, { excerpt: re }, { tags: re }, { category: re }];
  }

  const [blogs, total] = await Promise.all([
    Blog.find(filter).sort({ isFeatured: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    Blog.countDocuments(filter),
  ]);

  const categories = await Blog.distinct('category', { status: 'published' });

  res.json({ success: true, data: { blogs, total, page, pages: Math.ceil(total / limit), categories } });
});

function normalizeFaqs(rawFaqs) {
  if (!Array.isArray(rawFaqs)) return [];
  return rawFaqs
    .map((item) => ({
      question: String(item?.question || '').trim(),
      answer: String(item?.answer || '').trim(),
    }))
    .filter((item) => item.question && item.answer);
}

// GET /api/v1/blogs/:slug - public
exports.getBlogBySlug = asyncHandler(async (req, res) => {
  const blog = await Blog.findOneAndUpdate(
    { slug: req.params.slug, status: 'published' },
    { $inc: { views: 1 } },
    { new: true }
  ).lean();
  if (!blog) throw new ApiError(404, 'Blog post not found');

  const sameCategory = await Blog.find({
    status: 'published', category: blog.category, _id: { $ne: blog._id }
  }).sort({ createdAt: -1 }).limit(4).lean();

  let related = sameCategory;
  if (related.length < 4) {
    const excludeIds = [blog._id, ...related.map((b) => b._id)];
    const extra = await Blog.find({
      status: 'published',
      _id: { $nin: excludeIds },
    })
      .sort({ createdAt: -1 })
      .limit(4 - related.length)
      .lean();
    related = [...related, ...extra];
  }

  res.json({ success: true, data: { blog, related } });
});

// GET /api/v1/blogs/admin - admin all
exports.adminGetBlogs = asyncHandler(async (req, res) => {
  const { status, page: p = 1, limit: l = 15, search } = req.query;
  const page = Math.max(1, parseInt(p));
  const limit = Math.min(100, parseInt(l));
  const skip = (page - 1) * limit;

  const filter = {};
  if (status && status !== 'all') filter.status = status;
  if (search) {
    const re = new RegExp(search, 'i');
    filter.$or = [{ title: re }, { category: re }];
  }

  const [blogs, total] = await Promise.all([
    Blog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Blog.countDocuments(filter),
  ]);

  const counts = await Blog.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
  const statusCounts = { all: 0, draft: 0, published: 0 };
  counts.forEach((c) => { statusCounts[c._id] = c.count; statusCounts.all += c.count; });

  res.json({ success: true, data: { blogs, total, page, pages: Math.ceil(total / limit), statusCounts } });
});

// GET /api/v1/blogs/admin/:id - single for editing
exports.adminGetBlogById = asyncHandler(async (req, res) => {
  const blog = await Blog.findById(req.params.id).lean();
  if (!blog) throw new ApiError(404, 'Blog not found');
  res.json({ success: true, data: blog });
});

// POST /api/v1/blogs/admin - create
exports.createBlog = asyncHandler(async (req, res) => {
  const payload = { ...req.body };
  if (!payload.slug && payload.title) {
    let base = generateSlug(payload.title);
    let candidate = base;
    let i = 1;
    while (await Blog.exists({ slug: candidate })) candidate = `${base}-${i++}`;
    payload.slug = candidate;
  }
  if (typeof payload.tags === 'string') {
    payload.tags = payload.tags.split(',').map((t) => t.trim()).filter(Boolean);
  }
  if (payload.faqs !== undefined) {
    payload.faqs = normalizeFaqs(payload.faqs);
  }
  const blog = await Blog.create(payload);
  res.status(201).json({ success: true, data: blog, message: 'Blog created successfully' });
});

// PUT /api/v1/blogs/admin/:id - update
exports.updateBlog = asyncHandler(async (req, res) => {
  const payload = { ...req.body };
  if (typeof payload.tags === 'string') {
    payload.tags = payload.tags.split(',').map((t) => t.trim()).filter(Boolean);
  }
  if (payload.faqs !== undefined) {
    payload.faqs = normalizeFaqs(payload.faqs);
  }
  const blog = await Blog.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true });
  if (!blog) throw new ApiError(404, 'Blog not found');
  res.json({ success: true, data: blog, message: 'Blog updated successfully' });
});

// DELETE /api/v1/blogs/admin/:id
exports.deleteBlog = asyncHandler(async (req, res) => {
  const blog = await Blog.findByIdAndDelete(req.params.id);
  if (!blog) throw new ApiError(404, 'Blog not found');
  res.json({ success: true, message: 'Blog deleted successfully' });
});
