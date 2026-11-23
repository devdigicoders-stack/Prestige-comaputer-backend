const mongoose = require('mongoose');

const sectionSchema = new mongoose.Schema(
  {
    id: { type: String, default: '' },
    heading: { type: String, required: true },
    headingAr: { type: String, default: '' },
    body: { type: String, default: '' },
    bodyAr: { type: String, default: '' },
    bullets: [{ type: String }],
    bulletsAr: [{ type: String }],
  },
  { _id: false }
);

const highlightSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    labelAr: { type: String, default: '' },
    desc: { type: String, default: '' },
    descAr: { type: String, default: '' },
  },
  { _id: false }
);

const faqSchema = new mongoose.Schema(
  {
    id: { type: String, default: '' },
    question: { type: String, required: true },
    questionAr: { type: String, default: '' },
    answer: { type: String, required: true },
    answerAr: { type: String, default: '' },
    category: { type: String, default: 'General' },
  },
  { _id: false }
);

const policySchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: [true, 'Policy slug is required'],
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'English Title is required'],
      trim: true,
    },
    titleAr: {
      type: String,
      default: '',
      trim: true,
    },
    subtitle: {
      type: String,
      default: '',
      trim: true,
    },
    subtitleAr: {
      type: String,
      default: '',
      trim: true,
    },
    badge: {
      type: String,
      default: 'Official Policy',
      trim: true,
    },
    badgeAr: {
      type: String,
      default: 'وثيقة رسمية',
      trim: true,
    },
    lastUpdated: {
      type: String,
      default: 'November 2026',
      trim: true,
    },
    content: {
      type: String,
      default: '',
    },
    contentAr: {
      type: String,
      default: '',
    },
    sections: [sectionSchema],
    highlights: [highlightSchema],
    faqs: [faqSchema],
    isPublished: {
      type: Boolean,
      default: true,
      index: true,
    },
    metaTitle: {
      type: String,
      default: '',
    },
    metaDescription: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

policySchema.index({ slug: 1, isPublished: 1 });

module.exports = mongoose.model('Policy', policySchema);
