const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { sessionMaxAgeForRole, getSessionCookie, setSessionCookie } = require('../utils/sessionCookies');
const { isBrowserRequest } = require('../config/origins');

const JWT_ISSUER = 'eltor-coptic-api';
const JWT_AUDIENCE = 'eltor-coptic-client';

const AUTH_USER_FIELDS = [
    '_id', 'name', 'username', 'email', 'phone', 'interests', 'role', 'grade',
    'academicYear', 'college', 'country', 'governorate', 'city', 'meetingGroup',
    'isActive', 'fatherName', 'confessionFather', 'guardianPhone', 'address',
    'picture', 'birthDate', 'gender', 'isDeacon', 'whatsappNumber', 'assignedAdmin',
    'privacyAcceptedAt', 'sessionVersion', 'notificationPreferences', 'parentApprovedStudentIds',
].join(' ');

const authMiddleware = async (req, res, next) => {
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
            payload = jwt.verify(token, process.env.JWT_SECRET, {
                algorithms: ['HS256'],
                issuer: JWT_ISSUER,
                audience: JWT_AUDIENCE,
            });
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

    if (typeof payload.userId !== 'string' || !/^[a-f\d]{24}$/i.test(payload.userId)) {
        return res.status(401).json({ message: 'Unauthorized. Please login again.' });
    }

    try {
        const userQuery = User.findById(payload.userId);
        const user = userQuery && typeof userQuery.select === 'function'
            ? await userQuery.select(AUTH_USER_FIELDS).lean()
            : await userQuery;

        if (!user) {
            return res.status(401).json({ message: 'Unauthorized. User account not found.' });
        }
        if (user.isActive === false) {
            return res.status(403).json({ message: 'This account is disabled. Contact the church administrator.' });
        }
        if (Number(payload.sessionVersion || 0) !== Number(user.sessionVersion || 0)) {
            return res.status(401).json({ message: 'Unauthorized. Please login again.' });
        }

        const roleMaxAge = sessionMaxAgeForRole(user.role);
        const refreshThreshold = Math.floor(roleMaxAge / 2);
        const absoluteMaxSeconds = roleMaxAge * 2;

        const nowSeconds = Math.floor(Date.now() / 1000);
        const authTime = Number.isFinite(payload.authTime) ? payload.authTime : (Number.isFinite(payload.iat) ? payload.iat : nowSeconds);
        const absoluteRemaining = (authTime + absoluteMaxSeconds) - nowSeconds;
        if (absoluteRemaining <= 0) {
            return res.status(401).json({ message: 'Unauthorized. Please login again.' });
        }

        req.user = user;
        const shouldRenew = Number.isFinite(payload.exp) && (payload.exp - nowSeconds) <= refreshThreshold;
        const nextLifetime = Math.min(roleMaxAge, absoluteRemaining);
        if (authenticatedWithCookie && shouldRenew && nextLifetime > 0) {
            const renewedToken = jwt.sign(
                { userId: String(user._id), sessionVersion: Number(user.sessionVersion || 0), authTime },
                process.env.JWT_SECRET,
                { expiresIn: nextLifetime, algorithm: 'HS256', issuer: JWT_ISSUER, audience: JWT_AUDIENCE },
            );
            setSessionCookie(res, renewedToken, nextLifetime);
        } else if (authenticatedWithBearer && shouldRenew && nextLifetime > 0) {
            const renewedToken = jwt.sign(
                { userId: String(user._id), sessionVersion: Number(user.sessionVersion || 0), authTime },
                process.env.JWT_SECRET,
                { expiresIn: nextLifetime, algorithm: 'HS256', issuer: JWT_ISSUER, audience: JWT_AUDIENCE },
            );
            res.set('X-Session-Token', renewedToken);
        }
        return next();
    } catch (error) {
        return next(error);
    }
};

authMiddleware.JWT_ISSUER = JWT_ISSUER;
authMiddleware.JWT_AUDIENCE = JWT_AUDIENCE;

module.exports = authMiddleware;
