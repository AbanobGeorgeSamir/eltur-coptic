const mongoose = require('mongoose');
const { gradeIds, gradeAdminRoles } = require('../config/grades');
const { roleLabelFor } = require('../utils/roleLabels');
const { EMAIL_REGEX } = require('../utils/validation');
const { encryptField, decryptField, isEncryptedField } = require('../utils/fieldEncryption');

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: 7,
        maxlength: 160,
    },
    username: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 160 },
    email: {
        type: String,
        trim: true,
        lowercase: true,
        unique: true,
        sparse: true,
        match: EMAIL_REGEX,
    },
    phone: { type: String, required: true, unique: true, trim: true },
    interests: { type: String, trim: true, maxlength: 500 },
    grade: { type: String, enum: [...gradeIds], default: null, index: true },
    academicYear: { type: String, trim: true, maxlength: 80, default: null },
    college: { type: String, trim: true, maxlength: 160, default: null },
    country: { type: String, trim: true, maxlength: 100, default: null },
    governorate: { type: String, trim: true, maxlength: 100, default: null },
    city: { type: String, trim: true, maxlength: 100, default: null },
    meetingGroup: { type: mongoose.Schema.Types.ObjectId, ref: 'MeetingGroup', default: null, index: true },
    fatherName: { type: String, trim: true, maxlength: 120 },
    confessionFather: { type: String, trim: true, maxlength: 160 },
    guardianPhone: { type: String, trim: true, maxlength: 20 },
    address: { type: String, trim: true, maxlength: 500 },
    picture: { type: String, trim: true, maxlength: 2048 },
    birthDate: { type: Date },
    gender: { type: String, enum: ['male', 'female'] },
    nationalId: {
        type: String,
        trim: true,
        select: false,
        get: decryptField,
        set(value) {
            if (value == null) {
                this.nationalIdLast4 = null;
                return value;
            }
            const trimmed = String(value).trim();
            if (!trimmed) {
                this.nationalIdLast4 = null;
                return '';
            }
            if (!isEncryptedField(trimmed)) {
                this.nationalIdLast4 = trimmed.slice(-4);
            }
            return encryptField(trimmed);
        },
    },
    nationalIdLast4: { type: String, trim: true, maxlength: 4, default: null },
    isDeacon: { type: Boolean, default: false },
    whatsappNumber: { type: String, trim: true, maxlength: 20 },
    privacyAcceptedAt: { type: Date },
    assignedAdmin: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    isActive: { type: Boolean, default: true, index: true },
    sessionVersion: { type: Number, default: 0, min: 0 },
    notificationPreferences: {
        verseUpdates: { type: Boolean, default: true },
    },
    pushTokens: { type: [String], default: [], select: false },
    pushFids: { type: [String], default: [], select: false },
    rejectedAt: { type: Date, default: null },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    parentApprovedStudentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    password: {
        type: String,
        required: true,
        select: false,
    },
    role: {
        type: String,
        enum: ['student', 'parent', 'admin', ...gradeAdminRoles],
        default: 'student',
    },
}, {
    timestamps: true,
});

userSchema.index({ role: 1, assignedAdmin: 1 });
userSchema.index({ role: 1, grade: 1, meetingGroup: 1 });
userSchema.index({ guardianPhone: 1 });
userSchema.index({ pushTokens: 1 });
userSchema.index({ pushFids: 1 });
userSchema.index({ parentApprovedStudentIds: 1 });
userSchema.index(
    { grade: 1 },
    {
        unique: true,
        name: 'one_active_admin_per_grade',
        partialFilterExpression: { isActive: true, role: { $in: gradeAdminRoles } },
    },
);
userSchema.virtual('roleLabel').get(function getRoleLabel() {
    return roleLabelFor(this.role, this.grade);
});

module.exports = mongoose.model('User', userSchema);
