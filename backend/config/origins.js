const productionOrigins = String(process.env.PRODUCTION_ORIGINS || 'https://eltur-coptic.vercel.app')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
const localOrigins = isProduction
    ? []
    : ['http://localhost:5173', 'http://127.0.0.1:5173'];
const configuredOrigins = [process.env.FRONTEND_URL, process.env.CLIENT_ORIGIN]
    .flatMap((value) => String(value || '').split(','));

const normalizeOrigin = (value) => {
    try {
        const parsed = new URL(String(value || '').trim());
        if (!['http:', 'https:'].includes(parsed.protocol)) return null;
        if (isProduction && parsed.protocol !== 'https:') return null;
        return parsed.origin;
    } catch {
        return null;
    }
};

const allowedOrigins = new Set([...productionOrigins, ...localOrigins, ...configuredOrigins]
    .map(normalizeOrigin)
    .filter(Boolean));

const isAllowedOrigin = (origin) => Boolean(origin && allowedOrigins.has(origin));
const isBrowserOrigin = (origin) => Boolean(origin && allowedOrigins.has(origin));
const getRequestOrigin = (req) => {
    const origin = req.get('origin');
    if (origin) return origin;
    try {
        return new URL(req.get('referer')).origin;
    } catch {
        return null;
    }
};

const isBrowserRequest = (req) => {

    if (req.get('x-session-transport') === 'cookie') return true;

    const origin = getRequestOrigin(req);
    if (origin) return isBrowserOrigin(origin);

    const site = req.get('sec-fetch-site');
    const mode = req.get('sec-fetch-mode');
    return ['same-origin', 'same-site'].includes(site)
        && ['cors', 'same-origin'].includes(mode);
};

module.exports = { allowedOrigins, isAllowedOrigin, isBrowserOrigin, isBrowserRequest, getRequestOrigin };
