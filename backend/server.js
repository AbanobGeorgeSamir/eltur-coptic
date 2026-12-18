require('dotenv').config({ quiet: true });

const express = require('express');
const cors = require('cors');
const compression = require('compression');
const mongoose = require('mongoose');
const { connectDB, testConnection } = require('./config/db');
const { isAllowedOrigin } = require('./config/origins');
const authRoutes = require('./routes/auth');
const ministryRoutes = require('./routes/ministry');
const { apiRateLimit } = require('./middleware/rateLimit');
const { getSessionCookie } = require('./utils/sessionCookies');
const { resolveEncryptionKey } = require('./utils/fieldEncryption');

const app = express();
app.disable('x-powered-by');
const configuredTrustProxy = Number(process.env.TRUST_PROXY_HOPS);
app.set('trust proxy', Number.isInteger(configuredTrustProxy) && configuredTrustProxy >= 0 && configuredTrustProxy <= 10
    ? configuredTrustProxy
    : (process.env.VERCEL ? 1 : false));

const redactSensitiveLog = (value) => String(value || '')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s'"]+/gi, '[REDACTED_MONGO_URI]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/(password|secret|token|cookie|authorization)=([^&\s]+)/gi, '$1=[REDACTED]');

const logStructured = (level, event, details = {}) => {
    const entry = {
        timestamp: new Date().toISOString(),
        level,
        event,
        ...details,
    };
    const serialized = JSON.stringify(entry);
    if (level === 'error') {
        console.error(serialized);
    } else if (level === 'warn') {
        console.warn(serialized);
    } else {
        console.log(serialized);
    }
};

if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured.');
}

if (process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters.');
}
if (process.env.NODE_ENV === 'production' || process.env.VERCEL) resolveEncryptionKey();

if (process.env.VERCEL && !process.env.CRON_SECRET) {
    logStructured('warn', 'config_warning', { message: 'CRON_SECRET is not configured; scheduled maintenance routes will reject requests.' });
}

app.use((req, res, next) => {
    res.set({
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
        'Cross-Origin-Resource-Policy': 'same-site',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'X-Permitted-Cross-Domain-Policies': 'none',
        'Origin-Agent-Cluster': '?1',
        'X-DNS-Prefetch-Control': 'off',
        'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=(), browsing-topics=()',
    });
    if (req.secure) {
        res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    }
    next();
});
app.use(cors({
    origin(origin, callback) {
        if (!origin) return callback(null, false);
        if (isAllowedOrigin(origin)) {
            return callback(null, origin);
        }

        return callback(new Error('Origin is not allowed by CORS.'));
    },
    credentials: true,
    exposedHeaders: ['X-Session-Token', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After'],
}));
app.use(compression({ threshold: 1024 }));

app.get('/', (req, res) => res.json({
    name: 'Eltor Coptic API',
    status: 'online',
    health: '/api/health',
}));

app.get('/health', (req, res) => {
    res.set('Cache-Control', 'no-store');
    return res.json({
        status: 'ok',
        service: 'eltor-coptic-api',
        uptime: Math.floor(process.uptime()),
    });
});

const ensureDatabaseConnection = async (req, res, next) => {
    try {
        await connectDB();
        next();
    } catch (error) {
        next(Object.assign(new Error('Database connection is unavailable.'), { statusCode: 503 }));
    }
};

const dbFreeApiPaths = new Set(['/grades', '/contact', '/privacy-policy', '/mobile-app/download']);

const defaultJsonParser = express.json({ limit: '256kb' });
app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && req.path === '/media') return next();
    return defaultJsonParser(req, res, next);
});
app.use('/api', (req, res, next) => {
    const unsafeMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    if (!unsafeMethod || !getSessionCookie(req)) return next();

    const origin = req.get('origin');
    const secFetchSite = String(req.get('sec-fetch-site') || '').trim().toLowerCase();
    const hasAllowedOrigin = Boolean(origin && isAllowedOrigin(origin));
    const hasSameSiteFetch = secFetchSite === 'same-origin' || secFetchSite === 'same-site';
    if (
        secFetchSite === 'cross-site'
        || req.get('x-requested-with') !== 'XMLHttpRequest'
        || (origin && !hasAllowedOrigin)
        || (!origin && !hasSameSiteFetch)
    ) {
        return res.status(403).json({ message: 'تعذر التحقق من مصدر الطلب. أعد تحميل الصفحة وحاول مجدداً.' });
    }
    return next();
});
app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
});

app.get('/api/health', ensureDatabaseConnection, apiRateLimit, async (req, res) => {
    try {
        await testConnection();
        return res.json({ status: 'ok', database: 'mongodb' });
    } catch (error) {
        return res.status(503).json({ status: 'error', database: 'disconnected' });
    }
});

app.use('/api', (req, res, next) => {
    if (req.method === 'GET' && dbFreeApiPaths.has(req.path)) return next();
    return ensureDatabaseConnection(req, res, next);
});
app.use('/api', apiRateLimit);

app.use('/api', authRoutes);
app.use('/api', ministryRoutes);

app.use((req, res) => res.status(404).json({ message: 'Route not found.' }));

app.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    if (error?.type === 'entity.parse.failed') {
        return res.status(400).json({ message: 'The request body must contain valid JSON.' });
    }

    if (error?.type === 'entity.too.large') {
        return res.status(413).json({ message: 'The request body is too large.' });
    }

    if (error?.message === 'Origin is not allowed by CORS.') {
        return res.status(403).json({ message: error.message });
    }

    const statusCode = Number(error?.statusCode)
        || (error?.name === 'ValidationError' ? 422 : 0)
        || (error?.name === 'CastError' ? 400 : 0)
        || (error?.code === 11000 ? 409 : 0)
        || 500;
    if (statusCode >= 500) {
        const stackLines = typeof error?.stack === 'string'
            ? error.stack.split('\n').map((line) => line.trim()).filter(Boolean)
            : [];
        const topFrame = stackLines.find((line) => line.startsWith('at ')) || stackLines[1] || '';
        logStructured('error', 'unhandled_request_error', {
            name: error?.name || 'Error',
            code: error?.code,
            message: redactSensitiveLog(error?.message || ''),
            topFrame: redactSensitiveLog(topFrame),
            method: req.method,
            path: req.path,
            statusCode,
        });
    }

    const safeMessages = {
        400: error?.name === 'CastError' ? 'The request contains an invalid identifier.' : 'The request is invalid.',
        401: 'Please sign in again to continue.',
        403: 'You are not allowed to perform this action.',
        404: 'The requested resource was not found.',
        409: 'A record with these unique details already exists.',
        413: 'The request is too large.',
        422: 'The submitted data is invalid.',
        429: 'Too many requests. Wait a while and try again.',
        503: 'The service is temporarily unavailable. Please try again shortly.',
    };
    return res.status(statusCode).json({
        message: statusCode >= 500
            ? 'An unexpected server error occurred.'
            : safeMessages[statusCode] || 'The request could not be completed.',
    });
});

const registerGracefulShutdown = (server) => {
    let shuttingDown = false;
    const shutdown = (signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        logStructured('info', 'shutdown_started', { signal });
        const parsedTimeout = Number.parseInt(String(process.env.SHUTDOWN_TIMEOUT_MS || ''), 10);
        const shutdownTimeoutMs = Number.isInteger(parsedTimeout) && parsedTimeout >= 5_000 && parsedTimeout <= 120_000
            ? parsedTimeout
            : 30_000;
        const forceTimer = setTimeout(() => {
            logStructured('error', 'shutdown_forced_timeout', { signal });
            process.exit(1);
        }, shutdownTimeoutMs);
        forceTimer.unref();

        server.close(async () => {
            try {
                if (mongoose.connection.readyState !== 0) {
                    await mongoose.connection.close(false);
                }
                logStructured('info', 'shutdown_complete', { signal });
                process.exit(0);
            } catch (error) {
                logStructured('error', 'shutdown_db_close_failed', {
                    signal,
                    message: redactSensitiveLog(error?.message || ''),
                });
                process.exit(1);
            }
        });
    };

    process.once('SIGTERM', () => shutdown('SIGTERM'));
    process.once('SIGINT', () => shutdown('SIGINT'));
};

const startServer = async () => {
    await connectDB();

    if (process.env.VERCEL) {
        logStructured('info', 'db_connected', { runtime: 'vercel' });
        return app;
    }

    const port = Number(process.env.PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('PORT must be a valid port number in backend/.env.');
    }

    const server = app.listen(port, () => {
        logStructured('info', 'server_listening', { port });
    });
    registerGracefulShutdown(server);
    return server;
};

if (require.main === module) {
    startServer().catch((error) => {
        logStructured('error', 'startup_failed', {
            message: redactSensitiveLog(error?.message || 'Unknown error'),
        });
        process.exit(1);
    });
}

module.exports = app;
module.exports.default = app;
module.exports.app = app;
module.exports.startServer = startServer;
