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

const COMMON_WEAK_PASSWORDS = new Set([
    'password', 'password1', 'password123', '12345678', '123456789',
    '1234567890', 'qwerty123', 'admin123', 'letmein1', 'welcome1',
]);

const PASSWORD_REQUIREMENTS_MESSAGE = 'كلمة المرور يجب أن تكون بين 8 و256 حرفاً وتحتوي على حرف ورقم على الأقل.';

const validPassword = (password) => {
    if (typeof password !== 'string') return false;
    if (password.length < 8 || password.length > 256) return false;
    if (COMMON_WEAK_PASSWORDS.has(password.trim().toLowerCase())) return false;
    if (/^(.)\1+$/.test(password)) return false;
    return /\p{L}/u.test(password) && /\d/.test(password);
};

module.exports = {
    EMAIL_REGEX,
    PASSWORD_REQUIREMENTS_MESSAGE,
    validEmail,
    validPhone,
    validPassword,
    normalizePhone,
    hasFourPartName,
};
