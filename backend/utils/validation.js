const EMAIL_REGEX = /^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/i;

const validEmail = (email) => {
    if (typeof email !== 'string') return false;
    const trimmed = email.trim();
    return trimmed === '' || (trimmed.length <= 254 && EMAIL_REGEX.test(trimmed));
};

const validPhone = (phone) => /^\+[1-9]\d{7,14}$/.test(String(phone || ''));

const normalizePhone = (value) => typeof value === 'string'
    ? value.trim().replace(/[()\s-]/g, '')
    : '';

const hasFourPartName = (name) => typeof name === 'string'
    && name.trim().split(/\s+/).filter(Boolean).length >= 4;

module.exports = { EMAIL_REGEX, validEmail, validPhone, normalizePhone, hasFourPartName };
