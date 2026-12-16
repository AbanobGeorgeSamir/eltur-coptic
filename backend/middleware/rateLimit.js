const crypto = require('node:crypto');
const mongoose = require('mongoose');

const MAX_CLIENTS = 50_000;
const distributedStoreEnabled = () => process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
const getRateLimitSecret = () => {
    if (process.env.RATE_LIMIT_SECRET) {
        return process.env.RATE_LIMIT_SECRET;
    }
    const baseSecret = process.env.JWT_SECRET || 'local-rate-limit-key';
    return crypto.createHash('sha256').update(`rate-limit:${baseSecret}`).digest();
};

const rateLimitSchema = new mongoose.Schema({
    _id: { type: String },
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false, collection: 'rate_limit_buckets' });
const RateLimitBucket = mongoose.models.RateLimitBucket
    || mongoose.model('RateLimitBucket', rateLimitSchema);
const incrementDistributedBucket = async (name, key, now, windowMs) => {
    const start = Math.floor(now / windowMs) * windowMs;
    const bucketKey = crypto.createHmac('sha256', getRateLimitSecret())
        .update(`${name}:${windowMs}:${key}:${start}`)
        .digest('hex');
    const update = {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: new Date(start + windowMs + 60_000) },
    };
    try {
        const entry = await RateLimitBucket.findOneAndUpdate(
            { _id: bucketKey }, update, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
        ).lean();
        return { count: entry.count, resetAt: start + windowMs };
    } catch (error) {

        if (error?.code !== 11000) throw error;
        const entry = await RateLimitBucket.findOneAndUpdate(
            { _id: bucketKey },
            update,
            { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
        ).lean();
        return { count: entry?.count ?? 1, resetAt: start + windowMs };
    }
};

const createRateLimiter = ({ name = 'default', limit, windowMs, message, keyFor, failOpen = false }) => {
    const clients = new Map();
    let lastCleanup = 0;

    return async (req, res, next) => {
        const now = Date.now();
        const key = String(keyFor ? keyFor(req) : `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`).slice(0, 128);
        let count;
        let resetAt;

        if (distributedStoreEnabled()) {
            try {
                ({ count, resetAt } = await incrementDistributedBucket(name, key, now, windowMs));
            } catch (error) {
                if (failOpen) {
                    console.warn('Rate limiter failed open due to store error:', {
                        limiter: name,
                        name: error?.name || 'Error',
                        code: error?.code,
                    });
                    return next();
                }
                return next(Object.assign(new Error('Rate limiting is temporarily unavailable.'), { statusCode: 503 }));
            }
        } else {
            if (now - lastCleanup > 60_000) {
                for (const [clientKey, entry] of clients) {
                    if (entry.resetAt <= now) clients.delete(clientKey);
                }
                lastCleanup = now;
            }

            let entry = clients.get(key);
            if (!entry || entry.resetAt <= now) {
                entry = { count: 0, resetAt: now + windowMs };
                clients.set(key, entry);
            }

            if (clients.size > MAX_CLIENTS) {
                const oldestKey = clients.keys().next().value;
                if (oldestKey !== undefined && oldestKey !== key) clients.delete(oldestKey);
            }

            count = entry.count + 1;
            resetAt = entry.resetAt;
            if (count <= limit) entry.count = count;
        }

        const remaining = Math.max(0, limit - count);
        const resetSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
        res.set({
            'RateLimit-Limit': String(limit),
            'RateLimit-Remaining': String(remaining),
            'RateLimit-Reset': String(resetSeconds),
        });

        if (count > limit) {
            res.set('Retry-After', String(resetSeconds));
            return res.status(429).json({ message });
        }

        return next();
    };
};

const apiRateLimit = createRateLimiter({
    name: 'api',
    limit: 600,
    windowMs: 60_000,
    failOpen: true,
    message: 'طلبات كثيرة خلال وقت قصير. انتظر قليلاً ثم حاول مجدداً.',
});

const loginRateLimit = createRateLimiter({
    name: 'login-ip',
    limit: 10,
    windowMs: 15 * 60_000,
    message: 'محاولات تسجيل الدخول كثيرة. انتظر قليلاً ثم حاول مجدداً.',
});

const loginAccountLimiter = createRateLimiter({
    name: 'login-account',
    limit: 15,
    windowMs: 15 * 60_000,
    keyFor: (req) => {
        const rawIdentifier = typeof req.body?.name === 'string'
            ? req.body.name
            : (typeof req.body?.username === 'string' ? req.body.username : '');
        const identifier = rawIdentifier.trim().replace(/\s+/g, ' ').toLowerCase();
        const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
        return `account:${crypto.createHmac('sha256', getRateLimitSecret()).update(`${clientIp}:${identifier}`).digest('hex')}`;
    },
    message: 'Too many login attempts for this account. Wait a while and try again.',
});

const sensitiveAuthRateLimit = createRateLimiter({
    name: 'sensitive-auth',
    limit: 10,
    windowMs: 15 * 60_000,
    keyFor: (req) => `auth-action:${req.user?._id || req.ip || 'unknown'}`,
    message: 'Too many password verification attempts. Wait a while and try again.',
});

const loginAccountRateLimit = (req, res, next) => {
    const rawName = req.body?.name;
    const rawUsername = req.body?.username;
    if ((rawName !== undefined && typeof rawName !== 'string')
        || (rawUsername !== undefined && typeof rawUsername !== 'string')) {
        return res.status(422).json({ message: 'A valid login name and password are required.' });
    }
    const normalizedIdentifier = (typeof rawName === 'string' && rawName.trim())
        || (typeof rawUsername === 'string' && rawUsername.trim())
        || '';
    if (!normalizedIdentifier) {
        return res.status(422).json({ message: 'A valid login name and password are required.' });
    }
    return loginAccountLimiter(req, res, next);
};

const registrationRateLimit = createRateLimiter({
    name: 'register',
    limit: 30,
    windowMs: 60 * 60_000,
    message: 'تم تجاوز عدد محاولات إنشاء الحساب. حاول مجدداً بعد قليل.',
});

const mediaUploadRateLimit = createRateLimiter({
    name: 'media-upload',
    limit: 8,
    windowMs: 10 * 60_000,
    keyFor: (req) => `media:${req.user?._id || req.ip || req.socket?.remoteAddress || 'unknown'}`,
    message: 'Too many uploads. Wait a while and try again.',
});

const bulkWriteRateLimit = createRateLimiter({
    name: 'bulk-write',
    limit: 30,
    windowMs: 60_000,
    keyFor: (req) => `bulk:${req.user?._id || req.ip || req.socket?.remoteAddress || 'unknown'}`,
    message: 'Too many bulk updates. Wait a while and try again.',
});

const adminSearchRateLimit = createRateLimiter({
    name: 'admin-search',
    limit: 30,
    windowMs: 60_000,
    keyFor: (req) => `admin-search:${req.user?._id || req.ip || 'unknown'}`,
    message: 'Too many search requests. Wait a moment and try again.',
});

const mediaReadRateLimit = createRateLimiter({
    name: 'media-read',
    limit: 60,
    windowMs: 60_000,
    keyFor: (req) => `media-read:${req.user?._id || req.ip || 'unknown'}`,
    message: 'Too many media requests. Wait a moment and try again.',
});

const broadcastWriteRateLimit = createRateLimiter({
    name: 'broadcast-write',
    limit: 10,
    windowMs: 15 * 60_000,
    keyFor: (req) => `broadcast:${req.user?._id || req.ip || 'unknown'}`,
    message: 'Too many broadcast updates. Wait a while and try again.',
});

const pushTokenRateLimit = createRateLimiter({
    name: 'push-token',
    limit: 10,
    windowMs: 15 * 60_000,
    keyFor: (req) => `push-token:${req.user?._id || req.ip || 'unknown'}`,
    message: 'Too many notification token updates. Wait a while and try again.',
});

module.exports = {
    apiRateLimit,
    loginRateLimit,
    loginAccountRateLimit,
    sensitiveAuthRateLimit,
    registrationRateLimit,
    mediaUploadRateLimit,
    bulkWriteRateLimit,
    adminSearchRateLimit,
    mediaReadRateLimit,
    broadcastWriteRateLimit,
    pushTokenRateLimit,
    createRateLimiter,
};
