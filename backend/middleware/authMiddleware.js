const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { SESSION_MAX_AGE_SECONDS, getSessionCookie, setSessionCookie } = require('../utils/sessionCookies');
const { isBrowserRequest } = require('../config/origins');
const SESSION_REFRESH_THRESHOLD_SECONDS = Math.floor(SESSION_MAX_AGE_SECONDS / 2);
const SESSION_ABSOLUTE_MAX_SECONDS = SESSION_MAX_AGE_SECONDS * 2;

module.exports = async (req, res, next) => {
    let payload;
    let authenticatedWithBearer = false;
    let authenticatedWithCookie = false;
    const browserRequest = isBrowserRequest(req);
    const authorization = req.get('authorization') || '';
    const bearerToken = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
    const cookieToken = getSessionCookie(req);
    const tokens = (browserRequest ? [cookieToken, bearerToken] : [bearerToken, cookieToken]).filter(Boolean);

    for (const token of tokens) {
        if (token.length > 4096) continue;
        try {
            payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
            authenticatedWithCookie = token === cookieToken && Boolean(cookieToken);
            authenticatedWithBearer = token === bearerToken && Boolean(bearerToken) && !authenticatedWithCookie;
            break;
        } catch {
            // An expired bearer token should not hide a valid browser session cookie.
        }
    }

    if (!payload) {
        return res.status(401).json({
            message: tokens.length ? 'Unauthorized. Please login again.' : 'Unauthorized. Please login.',
        });
    }

    try {
        const user = await User.findById(payload.userId);

        if (!user) {
            return res.status(401).json({ message: 'Unauthorized. User account not found.' });
        }
        if (user.isActive === false) {
            return res.status(403).json({ message: 'This account is disabled. Contact the church administrator.' });
        }
        if (Number(payload.sessionVersion || 0) !== Number(user.sessionVersion || 0)) {
            return res.status(401).json({ message: 'Unauthorized. Please login again.' });
        }

        const nowSeconds = Math.floor(Date.now() / 1000);
        const authTime = Number.isFinite(payload.authTime) ? payload.authTime : (Number.isFinite(payload.iat) ? payload.iat : nowSeconds);
        const absoluteRemaining = (authTime + SESSION_ABSOLUTE_MAX_SECONDS) - nowSeconds;
        if (absoluteRemaining <= 0) {
            return res.status(401).json({ message: 'Unauthorized. Please login again.' });
        }

        req.user = user;
        const shouldRenew = Number.isFinite(payload.exp) && (payload.exp - nowSeconds) <= SESSION_REFRESH_THRESHOLD_SECONDS;
        const nextLifetime = Math.min(SESSION_MAX_AGE_SECONDS, absoluteRemaining);
        if (authenticatedWithCookie && shouldRenew && nextLifetime > 0) {
            const renewedToken = jwt.sign(
                { userId: String(user._id), sessionVersion: Number(user.sessionVersion || 0), authTime },
                process.env.JWT_SECRET,
                { expiresIn: nextLifetime, algorithm: 'HS256' },
            );
            setSessionCookie(res, renewedToken);
        } else if (authenticatedWithBearer && shouldRenew && nextLifetime > 0) {
            const renewedToken = jwt.sign(
                { userId: String(user._id), sessionVersion: Number(user.sessionVersion || 0), authTime },
                process.env.JWT_SECRET,
                { expiresIn: nextLifetime, algorithm: 'HS256' },
            );
            res.set('X-Session-Token', renewedToken);
        }
        return next();
    } catch (error) {
        return next(error);
    }
};
