const mongoose = require('mongoose');

const blogSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    excerpt: { type: String, trim: true, maxlength: 500, default: '' },
    content: { type: String, default: '' },
    coverImage: { type: String, default: '' },
    category: { type: String, trim: true, default: 'General' },
    tags: [{ type: String, trim: true }],
    author: {
      name: { type: String, default: 'Prestige Computers' },
      role: { type: String, default: 'Tech Expert' },
      avatar: { type: String, default: '' },
    },
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    isFeatured: { type: Boolean, default: false },
    readTime: { type: String, default: '5 min read' },
    views: { type: Number, default: 0 },
    faqs: [
      {
        question: { type: String, trim: true, default: '' },
        answer: { type: String, trim: true, default: '' },
      },
    ],
  },
  { timestamps: true }
);

blogSchema.index({ status: 1, createdAt: -1 });
blogSchema.index({ slug: 1 });
blogSchema.index({ category: 1, status: 1 });

const Blog = mongoose.model('Blog', blogSchema);
module.exports = Blog;
