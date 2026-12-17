const mongoose = require('mongoose');
const { grades } = require('../config/grades');

const dailyReadingSchema = new mongoose.Schema({
    key: { type: String, default: 'global', unique: true, immutable: true },
    grade: { type: String, enum: [...grades.map((grade) => grade.id), null], default: null },
    bookId: { type: String, required: true, trim: true, maxlength: 12 },
    bookName: { type: String, required: true, trim: true, maxlength: 100 },
    chapter: { type: Number, required: true, min: 1, max: 200 },
    startVerse: { type: Number, required: true, min: 1, max: 300 },
    endVerse: {
        type: Number,
        required: true,
        min: 1,
        max: 300,
        validate: {
            validator(value) {
                const update = typeof this.getUpdate === 'function' ? this.getUpdate() : null;
                const startVerse = update ? (update.$set?.startVerse ?? update.startVerse) : this.startVerse;
                return startVerse == null || value >= startVerse;
            },
            message: 'endVerse must be greater than or equal to startVerse.',
        },
    },
    reference: { type: String, required: true, trim: true, maxlength: 200 },
    text: { type: String, required: true, trim: true, maxlength: 20000 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

dailyReadingSchema.pre(['findOneAndUpdate', 'updateOne'], async function validateVerseRange() {
    const update = this.getUpdate();
    if (!update || Array.isArray(update)) return;

    const nextStart = update.$set?.startVerse ?? update.startVerse;
    const nextEnd = update.$set?.endVerse ?? update.endVerse;
    if (nextStart === undefined && nextEnd === undefined) return;

    let resolvedStart = nextStart;
    let resolvedEnd = nextEnd;
    if (resolvedStart === undefined || resolvedEnd === undefined) {
        const existing = await this.model.findOne(this.getQuery()).select('startVerse endVerse').lean();
        if (!existing) return;
        if (resolvedStart === undefined) resolvedStart = existing.startVerse;
        if (resolvedEnd === undefined) resolvedEnd = existing.endVerse;
    }

    if (resolvedStart != null && resolvedEnd != null && Number(resolvedEnd) < Number(resolvedStart)) {
        const error = new Error('endVerse must be greater than or equal to startVerse.');
        error.name = 'ValidationError';
        error.statusCode = 422;
        throw error;
    }
});

module.exports = mongoose.model('DailyReading', dailyReadingSchema);
