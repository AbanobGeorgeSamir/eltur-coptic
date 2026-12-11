const crypto = require('node:crypto');

const PREFIX = 'enc:v1:';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

const resolveEncryptionKey = () => {
    const raw = String(process.env.FIELD_ENCRYPTION_KEY || '').trim();
    if (!raw) return null;
    if (/^[a-f0-9]{64}$/i.test(raw)) {
        return Buffer.from(raw, 'hex');
    }
    const decoded = Buffer.from(raw, 'base64');
    if (decoded.length === 32) {
        return decoded;
    }
    throw new Error('FIELD_ENCRYPTION_KEY must be a 32-byte hex (64 chars) or base64 key.');
};

const isEncryptedField = (value) => typeof value === 'string' && value.startsWith(PREFIX);

const encryptField = (value) => {
    if (value == null || value === '') return value;
    const text = String(value);
    if (isEncryptedField(text)) return text;

    const key = resolveEncryptionKey();
    if (!key) return text;

    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: AUTH_TAG_LENGTH });
    const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${ciphertext.toString('hex')}`;
};

const decryptField = (value) => {
    if (!isEncryptedField(value)) return value;

    const key = resolveEncryptionKey();
    if (!key) return value;

    const parts = value.slice(PREFIX.length).split(':');
    if (parts.length !== 3) return value;

    const [ivHex, tagHex, ciphertextHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const ciphertext = Buffer.from(ciphertextHex, 'hex');
    if (iv.length !== IV_LENGTH || tag.length !== AUTH_TAG_LENGTH) return value;

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: AUTH_TAG_LENGTH });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
};

module.exports = {
    encryptField,
    decryptField,
    isEncryptedField,
};
