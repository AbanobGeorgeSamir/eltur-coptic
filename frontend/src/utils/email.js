export const EMAIL_REGEX = /^[^\s@]+@(?:[^\s@.]+\.)+[a-z]{2,}$/i;

export const normalizeEmail = (value) => String(value || '').trim().toLowerCase();
export const isValidEmail = (value) => EMAIL_REGEX.test(normalizeEmail(value));
export const isValidComEmail = isValidEmail;
