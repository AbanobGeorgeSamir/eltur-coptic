const mongoose = require('mongoose');
const { grades } = require('../config/grades');

const verseUpdateEventSchema = new mongoose.Schema({
    requestId: { type: String, required: true, unique: true, maxlength: 36 },
    grade: { type: String, enum: [...grades.map((grade) => grade.id), null], default: null },
    title: { type: String, required: true, maxlength: 120 },
    text: { type: String, required: true, maxlength: 1200 },
    reference: { type: String, required: true, maxlength: 160 },
    deepLink: { type: String, required: true, default: 'eltorcoptic://featured-verse', maxlength: 200 },
    updatedAt: { type: Date, required: true },
    notify: { type: Boolean, default: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

verseUpdateEventSchema.index({ notify: 1, createdAt: -1, _id: -1 });
verseUpdateEventSchema.index({ notify: 1, grade: 1, createdAt: -1, _id: -1 });
verseUpdateEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 86400 });

module.exports = mongoose.model('VerseUpdateEvent', verseUpdateEventSchema);
