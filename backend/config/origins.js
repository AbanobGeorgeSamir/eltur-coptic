const productionOrigins = ['https://eltur-coptic.vercel.app'];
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

// Native and server-to-server requests do not need CORS. A missing Origin must
// never turn into a wildcard CORS grant.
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
    // The web client calls the API through a same-origin hosting proxy. Some
    // proxies strip Origin, Referer, and Fetch Metadata headers, so the client
    // explicitly requests the HttpOnly cookie session transport.
    if (req.get('x-session-transport') === 'cookie') return true;

    const origin = getRequestOrigin(req);
    if (origin) return isBrowserOrigin(origin);

    // Reverse proxies can omit Origin and Referer. Fetch Metadata is browser-set
    // and lets same-site browser sessions retain their HttpOnly cookie flow.
    const site = req.get('sec-fetch-site');
    const mode = req.get('sec-fetch-mode');
    return ['same-origin', 'same-site'].includes(site)
        && ['cors', 'same-origin'].includes(mode);
};

module.exports = { allowedOrigins, isAllowedOrigin, isBrowserOrigin, isBrowserRequest, getRequestOrigin };
