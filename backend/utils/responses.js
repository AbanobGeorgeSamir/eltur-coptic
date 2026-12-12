const { roleLabelFor } = require('./roleLabels');
const { decryptField } = require('./fieldEncryption');

const getId = (value) => {
    if (!value) return null;
    if (typeof value === 'object' && value._id) return String(value._id);
    return String(value);
};

const maskNationalIdValue = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return null;
    if (raw.length <= 4) return '*'.repeat(raw.length);
    return `${'*'.repeat(raw.length - 4)}${raw.slice(-4)}`;
};

const sanitizeUser = (user, { includeNationalId = false, maskNationalId = false } = {}) => {
    if (!user) return null;
    const result = {
        id: getId(user._id || user.id),
        name: user.name,
        username: user.username,
        email: user.email || null,
        phone: user.phone,
        interests: user.interests || '',
        role: user.role || null,
        roleLabel: roleLabelFor(user.role, user.grade),
        grade: user.grade || null,
        academicYear: user.academicYear || null,
        college: user.college || null,
        country: user.country || null,
        governorate: user.governorate || null,
        city: user.city || null,
        meetingGroup: getId(user.meetingGroup),
        meetingGroupName: user.meetingGroup && typeof user.meetingGroup === 'object' ? user.meetingGroup.name || null : null,
        isActive: user.isActive !== false,
        fatherName: user.fatherName || null,
        confessionFather: user.confessionFather || null,
        guardianPhone: user.guardianPhone || null,
        address: user.address || null,
        picture: user.picture || null,
        birthDate: user.birthDate || null,
        gender: user.gender || null,
        isDeacon: Boolean(user.isDeacon),
        whatsappNumber: user.whatsappNumber || null,
        assignedAdmin: getId(user.assignedAdmin),
    };
    if (includeNationalId && user.nationalId) {
        result.nationalId = decryptField(user.nationalId);
    } else if (maskNationalId) {
        if (user.nationalId) {
            result.nationalId = maskNationalIdValue(decryptField(user.nationalId));
        } else if (user.nationalIdLast4) {
            result.nationalId = `**********${user.nationalIdLast4}`;
        }
    }
    if (user.privacyAcceptedAt) result.privacyAcceptedAt = user.privacyAcceptedAt;
    return result;
};

module.exports = { sanitizeUser, maskNationalIdValue };
