const mongoose = require('mongoose');

const tripRegistrationSchema = new mongoose.Schema({
    trip: { type: mongoose.Schema.Types.ObjectId, ref: 'MinistryPost', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    admin: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    amountDue: { type: Number, required: true, min: 0, max: 1000000, default: 0 },
    amountPaid: {
        type: Number,
        required: true,
        min: 0,
        max: 1000000,
        default: 0,
        validate: {
            validator(value) {
                const update = typeof this.getUpdate === 'function' ? this.getUpdate() : null;
                const amountDue = update ? (update.$set?.amountDue ?? update.amountDue) : this.amountDue;
                return amountDue == null || value <= amountDue;
            },
            message: 'amountPaid cannot exceed amountDue.',
        },
    },
}, { timestamps: true });

tripRegistrationSchema.pre(['findOneAndUpdate', 'updateOne'], async function validateAmountPair() {
    const update = this.getUpdate();
    if (!update || Array.isArray(update)) return;

    const nextPaid = update.$set?.amountPaid ?? update.amountPaid;
    const nextDue = update.$set?.amountDue ?? update.amountDue;
    if (nextPaid === undefined && nextDue === undefined) return;

    let resolvedPaid = nextPaid;
    let resolvedDue = nextDue;
    if (resolvedPaid === undefined || resolvedDue === undefined) {
        const existing = await this.model.findOne(this.getQuery()).select('amountPaid amountDue').lean();
        if (!existing) return;
        if (resolvedPaid === undefined) resolvedPaid = existing.amountPaid;
        if (resolvedDue === undefined) resolvedDue = existing.amountDue;
    }

    if (resolvedPaid != null && resolvedDue != null && Number(resolvedPaid) > Number(resolvedDue)) {
        const error = new Error('amountPaid cannot exceed amountDue.');
        error.name = 'ValidationError';
        error.statusCode = 422;
        throw error;
    }
});

tripRegistrationSchema.index({ trip: 1, student: 1 }, { unique: true });
tripRegistrationSchema.index({ admin: 1, createdAt: -1 });

tripRegistrationSchema.index({ student: 1, createdAt: -1 });

module.exports = mongoose.model('TripRegistration', tripRegistrationSchema);
