const crypto = require('node:crypto');

const PREFIX = 'enc:v1:';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

const BASE64_32_BYTE_REGEX = /^[A-Za-z0-9+/]{42,44}={0,2}$/;

const parsedKeyCache = new Map();
let missingKeyLogged = false;

const resolveEncryptionKeyValue = (raw, envName = 'FIELD_ENCRYPTION_KEY') => {
    const cached = parsedKeyCache.get(raw);
    if (cached) return cached;
    let parsed = null;
    if (/^[a-f0-9]{64}$/i.test(raw)) {
        parsed = Buffer.from(raw, 'hex');
    } else if (BASE64_32_BYTE_REGEX.test(raw)) {
        const decoded = Buffer.from(raw, 'base64');
        if (decoded.length === 32) parsed = decoded;
    }
    if (!parsed) {
        throw new Error(`${envName} must be a 32-byte hex (64 chars) or base64 key.`);
    }
    if (parsedKeyCache.size >= 8) parsedKeyCache.clear();
    parsedKeyCache.set(raw, parsed);
    return parsed;
};

const resolveEncryptionKey = () => {
    const raw = String(process.env.FIELD_ENCRYPTION_KEY || '').trim();
    if (!raw) {
        if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
            throw new Error('FIELD_ENCRYPTION_KEY is required in production.');
        }
        if (!missingKeyLogged) {
            missingKeyLogged = true;
            console.error('Field encryption warning: FIELD_ENCRYPTION_KEY is not configured.');
        }
        return null;
    }
    missingKeyLogged = false;
    const previousRaw = String(process.env.FIELD_ENCRYPTION_KEY_PREVIOUS || '').trim();
    if (previousRaw) resolveEncryptionKeyValue(previousRaw, 'FIELD_ENCRYPTION_KEY_PREVIOUS');
    return resolveEncryptionKeyValue(raw, 'FIELD_ENCRYPTION_KEY');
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

    const parts = value.slice(PREFIX.length).split(':');
    if (parts.length !== 3) {
        console.error('Field decryption failed: encrypted payload has an invalid segment count.');
        return null;
    }

    const [ivHex, tagHex, ciphertextHex] = parts;
    if (!/^[0-9a-f]{24}$/i.test(ivHex) || !/^[0-9a-f]{32}$/i.test(tagHex) || !/^[0-9a-f]*$/i.test(ciphertextHex) || ciphertextHex.length % 2 !== 0) {
        console.error('Field decryption failed: encrypted payload contains malformed hex segments.');
        return null;
    }
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const ciphertext = Buffer.from(ciphertextHex, 'hex');
    if (iv.length !== IV_LENGTH || tag.length !== AUTH_TAG_LENGTH) {
        console.error('Field decryption failed: invalid IV or authentication tag length.');
        return null;
    }

    const tryDecrypt = (key) => {
        try {
            const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: AUTH_TAG_LENGTH });
            decipher.setAuthTag(tag);
            return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
        } catch {
            return null;
        }
    };
    const key = resolveEncryptionKey();
    if (!key) {
        console.error('Field decryption failed: FIELD_ENCRYPTION_KEY is missing.');
        return null;
    }
    const decrypted = tryDecrypt(key);
    if (decrypted !== null) return decrypted;
    const previousRaw = String(process.env.FIELD_ENCRYPTION_KEY_PREVIOUS || '').trim();
    if (previousRaw) {
        const previousKey = resolveEncryptionKeyValue(previousRaw, 'FIELD_ENCRYPTION_KEY_PREVIOUS');
        const previousDecrypted = tryDecrypt(previousKey);
        if (previousDecrypted !== null) return previousDecrypted;
    }
    console.error('Field decryption failed: ciphertext could not be decrypted with the configured FIELD_ENCRYPTION_KEY.');
    return null;
};

module.exports = {
    encryptField,
    decryptField,
    isEncryptedField,
    resolveEncryptionKey,
};
