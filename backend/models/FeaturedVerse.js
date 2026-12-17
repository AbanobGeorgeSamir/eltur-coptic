const mongoose = require('mongoose');
const { grades } = require('../config/grades');

const featuredVerseSchema = new mongoose.Schema({
    key: { type: String, default: 'global', unique: true, immutable: true },
    grade: { type: String, enum: [...grades.map((grade) => grade.id), null], default: null },
    text: { type: String, required: true, trim: true, maxlength: 1200 },
    reference: { type: String, required: true, trim: true, maxlength: 160 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.model('FeaturedVerse', featuredVerseSchema);
