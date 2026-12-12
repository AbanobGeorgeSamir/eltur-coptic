const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const { activeGradeIds, gradeIds, isGradeAdminRole } = require('../config/grades');
const { hashPassword, verifyPassword, needsRehash } = require('../utils/passwords');
const { sanitizeUser } = require('../utils/responses');
const { deleteUserCascade, cleanupCascadeBlobs } = require('../utils/userCascade');
const { egyptGovernorates, egyptPlacesByGovernorate, egyptCountryName, isHigherEducationGrade } = require('../utils/registrationOptions');
const auth = require('../middleware/authMiddleware');
const { JWT_ISSUER, JWT_AUDIENCE } = auth;
const { loginRateLimit, loginAccountRateLimit, registrationRateLimit, sensitiveAuthRateLimit } = require('../middleware/rateLimit');
const { isBrowserRequest } = require('../config/origins');
const { sessionMaxAgeForRole, setSessionCookie, clearSessionCookie } = require('../utils/sessionCookies');
const { validEmail, validPhone, normalizePhone, hasFourPartName } = require('../utils/validation');

const router = express.Router();
const signToken = (user) => {
    const lifetime = sessionMaxAgeForRole(user.role);
    return jwt.sign(
        { userId: String(user._id), sessionVersion: Number(user.sessionVersion || 0), authTime: Math.floor(Date.now() / 1000) },
        process.env.JWT_SECRET,
        { expiresIn: lifetime, algorithm: 'HS256', issuer: JWT_ISSUER, audience: JWT_AUDIENCE },
    );
};

const respondWithSession = (req, res, statusCode, message, user) => {
    const token = signToken(user);
    const lifetime = sessionMaxAgeForRole(user.role);
    const browserRequest = isBrowserRequest(req);
    const response = { message, user: sanitizeUser(user), ...(!browserRequest ? { token } : {}) };
    if (browserRequest) {
        setSessionCookie(res, token, lifetime);
        response.authMode = 'cookie';
    }
    return res.status(statusCode).json(response);
};

const normalizeRegistration = (body = {}) => ({
    name: String(body.name || body.fullName || '').trim().replace(/\s+/g, ' '),
    username: String(body.username || body.name || body.fullName || '').trim().replace(/\s+/g, ' ').toLowerCase(),
    email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : body.email == null ? '' : String(body.email),
    phone: normalizePhone(body.phone),
    password: typeof body.password === 'string' ? body.password : '',
    fatherName: String(body.fatherName || '').trim(),
    confessionFather: String(body.confessionFather || '').trim(),
    guardianPhone: normalizePhone(body.guardianPhone || body.parentPhone),
    address: String(body.address || '').trim(),
    interests: String(body.interests || '').trim(),
    grade: String(body.grade || '').trim(),
    academicYear: String(body.academicYear || '').trim(),
    college: String(body.college || '').trim(),
    country: String(body.country || '').trim(),
    governorate: String(body.governorate || '').trim(),
    city: String(body.city || '').trim(),
    birthDate: body.birthDate,
    gender: body.gender,
    nationalId: String(body.nationalId || '').trim(),
    isDeacon: body.isDeacon === true || body.isDeacon === 'true',
    whatsappNumber: normalizePhone(body.whatsappNumber || body.whatsapp),
    privacyAccepted: body.privacyAccepted === true || body.privacyAccepted === 'true',
});

const checkRegistration = (input, { parent = false } = {}) => {
    if (!input.name || input.name.length > 160 || (parent ? input.name.length < 7 : !hasFourPartName(input.name))) {
        return parent ? 'Full name must be between 7 and 160 characters.' : 'Please enter your full four-part name.';
    }
    if (!input.username || input.username.length > 160) return 'A valid login name is required.';
    if (!validEmail(input.email)) return 'Please enter a valid email address.';
    if (input.interests.length > 500) return 'Interests must be 500 characters or fewer.';
    if (!parent && !input.interests) return 'Enter at least one interest.';
    if (!parent && !activeGradeIds.has(input.grade)) return 'Choose a valid study grade.';
    if (!parent && isHigherEducationGrade(input.grade)) {
        if (!input.academicYear) return 'Choose your academic year.';
        if (input.academicYear.length > 80) return 'Academic year must be 80 characters or fewer.';
        if (!input.college) return 'Choose your college.';
        if (input.college.length > 160) return 'College must be 160 characters or fewer.';
        if (input.country !== egyptCountryName) return 'Choose a residence inside Egypt.';
        if (!egyptGovernorates.has(input.governorate)) return 'Choose a valid Egyptian governorate.';
        if (!egyptPlacesByGovernorate.get(input.governorate)?.has(input.city)) return 'Choose a valid locality in that governorate.';
    }
    if (!validPhone(input.phone)) return 'Phone number must use international format, such as +201001234567.';
    if (input.password.length < 8 || input.password.length > 256) return 'Password must contain between 8 and 256 characters.';
    if (!parent && (!input.fatherName || !input.confessionFather || !input.address || !input.guardianPhone)) {
        return 'Father name, confession father, guardian phone, and address are required.';
    }
    if (!parent && (input.fatherName.length > 120 || input.confessionFather.length > 160 || input.address.length > 500)) {
        return 'Father name, confession father, or address exceeds the maximum length.';
    }
    if (!parent && !validPhone(input.guardianPhone)) return 'Guardian phone must use international format.';
    if (!parent && input.whatsappNumber && !validPhone(input.whatsappNumber)) {
        return 'WhatsApp number must use international format.';
    }
    if (!parent && !/^\d{14}$/.test(input.nationalId)) return 'National ID must contain 14 digits.';
    if (!parent && !['male', 'female'].includes(input.gender)) return 'Gender must be male or female.';
    if (!parent && (typeof input.birthDate !== 'string' || !input.birthDate || Number.isNaN(Date.parse(input.birthDate)) || new Date(input.birthDate) > new Date())) {
        return 'A valid birth date in the past is required.';
    }
    if (!input.privacyAccepted) return 'You must accept the privacy policy.';
    return null;
};

const completeRegistration = async (req, res, role) => {
    const input = normalizeRegistration(req.body);
    const validation = checkRegistration(input, { parent: role === 'parent' });
    if (validation) return res.status(422).json({ message: validation });

    try {
        const user = await User.create({
            name: input.name,
            username: input.username,
            ...(input.email ? { email: input.email } : {}),
            phone: input.phone,
            interests: input.interests,
            password: await hashPassword(input.password),
            role,
            ...(role === 'student' ? { grade: input.grade, meetingGroup: null, assignedAdmin: null } : {}),
            ...(role === 'student' && isHigherEducationGrade(input.grade) ? {
                academicYear: input.academicYear,
                college: input.college,
                country: input.country,
                governorate: input.governorate || null,
                city: input.city || null,
            } : {}),
            ...(role === 'student' ? {
                fatherName: input.fatherName,
                confessionFather: input.confessionFather,
                guardianPhone: input.guardianPhone,
                address: input.address,
                birthDate: new Date(input.birthDate),
                gender: input.gender,
                nationalId: input.nationalId,
                isDeacon: input.isDeacon,
                whatsappNumber: input.whatsappNumber || input.phone,
            } : {}),
            privacyAcceptedAt: new Date(),
        });
        const message = role === 'parent'
            ? 'Account created. A church administrator must approve access to linked students.'
            : 'Registration successful.';
        return respondWithSession(req, res, 201, message, user);
    } catch (error) {
        if (error?.code === 11000) return res.status(409).json({ message: 'Name, email, or phone is already registered.' });
        throw error;
    }
};

router.post(['/register', '/auth/register'], registrationRateLimit, async (req, res, next) => {
    try {
        return await completeRegistration(req, res, 'student');
    } catch (error) {
        return next(error);
    }
});

router.post('/auth/parents/register', registrationRateLimit, async (req, res, next) => {
    try {
        return await completeRegistration(req, res, 'parent');
    } catch (error) {
        return next(error);
    }
});

router.post(['/login', '/auth/login'], loginRateLimit, loginAccountRateLimit, async (req, res, next) => {
    try {
        const rawLogin = req.body?.name !== undefined ? req.body.name : req.body?.username;
        if (typeof rawLogin !== 'string') {
            return res.status(422).json({ message: 'A valid login name and password are required.' });
        }
        const username = rawLogin.trim().toLowerCase();
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        const selectedGrade = typeof req.body?.grade === 'string' ? req.body.grade.trim() : '';
        if (!username || username.length > 160 || !password || password.length > 256) {
            return res.status(422).json({ message: 'A valid login name and password are required.' });
        }
        if (selectedGrade && !gradeIds.has(selectedGrade) && !['legacy', 'other'].includes(selectedGrade)) {
            return res.status(422).json({ message: 'Choose a valid study grade or account type.' });
        }

        const user = await User.findOne({ $or: [{ username }, { email: username }] })
            .select('+password');
        const passwordMatches = user
            ? await verifyPassword(password, user.password)
            : (await hashPassword(password), false);
        if (!user || !passwordMatches) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }
        if (selectedGrade) {
            const matchesStoredAccount = user.role === 'student'
                ? (user.grade
                    ? selectedGrade === user.grade || (user.grade === 'primary' && ['primary_1_3', 'primary_4_6'].includes(selectedGrade))
                    : selectedGrade === 'legacy')
                : selectedGrade === 'other';
            if (!matchesStoredAccount) {
                return res.status(401).json({ message: 'Invalid credentials.' });
            }
        }
        if (user.isActive === false) {
            return res.status(403).json({ message: 'This account is disabled. Contact the church administrator.' });
        }
        if (needsRehash(user.password)) {
            user.password = await hashPassword(password);
            await user.save();
        }

        return respondWithSession(req, res, 200, 'Login successful.', user);
    } catch (error) {
        return next(error);
    }
});

router.get(['/user', '/auth/me'], auth, async (req, res, next) => {
    try {
        const response = { user: sanitizeUser(req.user) };
        if (isBrowserRequest(req)) {
            response.authMode = 'cookie';
        }
        return res.json(response);
    } catch (error) {
        return next(error);
    }
});

router.patch('/users/me', auth, sensitiveAuthRateLimit, async (req, res, next) => {
    try {
        if (req.body?.isDeacon !== undefined && typeof req.body.isDeacon !== 'boolean') {
            return res.status(422).json({ message: 'isDeacon must be a boolean.' });
        }
        const allowed = ['name', 'email', 'phone', 'interests', 'fatherName', 'confessionFather', 'guardianPhone', 'address', 'birthDate', 'gender', 'isDeacon', 'whatsappNumber', 'academicYear', 'college', 'country', 'governorate', 'city'];
        if (req.user.role !== 'student') {
            for (const field of ['fatherName', 'confessionFather', 'guardianPhone', 'isDeacon']) {
                allowed.splice(allowed.indexOf(field), 1);
            }
        }
        const changes = {};
        for (const key of allowed) {
            if (req.body?.[key] !== undefined) changes[key] = req.body[key];
        }
        if (req.body?.grade !== undefined || req.body?.meetingGroup !== undefined) {
            if (req.user.role !== 'student' || req.user.grade) {
                return res.status(403).json({ message: 'The study grade can only be selected once by a student account without an assigned grade.' });
            }
            const grade = String(req.body?.grade || '');
            if (!activeGradeIds.has(grade)) return res.status(422).json({ message: 'Choose a valid study grade.' });
            changes.grade = grade;
            changes.meetingGroup = null;
            changes.assignedAdmin = null;
        }
        for (const [field, max] of [['fatherName', 120], ['confessionFather', 160], ['address', 500]]) {
            if (changes[field] !== undefined) {
                if (typeof changes[field] !== 'string') {
                    return res.status(422).json({ message: `${field} must be text.` });
                }
                changes[field] = changes[field].trim();
                if (req.user.role === 'student' && !changes[field]) {
                    return res.status(422).json({ message: `${field} is required for student accounts.` });
                }
                if (changes[field].length > max) {
                    return res.status(422).json({ message: `${field} must be ${max} characters or fewer.` });
                }
            }
        }
        if (changes.gender !== undefined) {
            if (!['male', 'female'].includes(changes.gender)) {
                return res.status(422).json({ message: 'Gender must be male or female.' });
            }
        }
        const studyDetailsTouched = ['academicYear', 'college', 'country', 'governorate', 'city'].some((field) => changes[field] !== undefined);
        if (studyDetailsTouched) {
            if (req.user.role !== 'student') {
                return res.status(403).json({ message: 'Study details are only available for student accounts.' });
            }
            for (const [field, max] of [['academicYear', 80], ['college', 160], ['country', 100], ['governorate', 100], ['city', 100]]) {
                if (changes[field] !== undefined) {
                    if (typeof changes[field] !== 'string') return res.status(422).json({ message: 'Study details must be text.' });
                    changes[field] = changes[field].trim();
                    if (changes[field].length > max) return res.status(422).json({ message: 'Study details are too long.' });
                }
            }
        }
        if (req.user.role === 'student') {
            const resolvedGrade = changes.grade !== undefined ? changes.grade : req.user.grade;
            if (isHigherEducationGrade(resolvedGrade) && (studyDetailsTouched || changes.grade !== undefined)) {
                const academicYear = changes.academicYear !== undefined ? changes.academicYear : req.user.academicYear;
                const college = changes.college !== undefined ? changes.college : req.user.college;
                const country = changes.country !== undefined ? changes.country : req.user.country;
                const governorate = changes.governorate !== undefined ? changes.governorate : req.user.governorate;
                const city = changes.city !== undefined ? changes.city : req.user.city;
                if (!academicYear || !college || country !== egyptCountryName) {
                    return res.status(422).json({ message: 'Academic year, college, and an Egyptian residence are required for university students.' });
                }
                if (!egyptGovernorates.has(governorate)) {
                    return res.status(422).json({ message: 'Choose a valid Egyptian governorate.' });
                }
                if (!egyptPlacesByGovernorate.get(governorate)?.has(city)) {
                    return res.status(422).json({ message: 'Choose a valid locality in that governorate.' });
                }
                if (studyDetailsTouched) {
                    changes.country = egyptCountryName;
                    changes.governorate = governorate;
                    changes.city = city;
                }
            } else if (studyDetailsTouched || changes.grade !== undefined) {
                changes.academicYear = null;
                changes.college = null;
                changes.country = null;
                changes.governorate = null;
                changes.city = null;
            }
        }
        if (changes.email !== undefined) {
            changes.email = typeof changes.email === 'string'
                ? changes.email.trim().toLowerCase()
                : changes.email == null ? '' : String(changes.email).trim().toLowerCase();
            if (!validEmail(changes.email)) {
                return res.status(422).json({ message: 'Please enter a valid email address.' });
            }
            if (!changes.email) delete changes.email;
        }
        if (changes.interests !== undefined) {
            if (typeof changes.interests !== 'string') return res.status(422).json({ message: 'Interests must be text.' });
            changes.interests = changes.interests.trim();
            if (changes.interests.length > 500) return res.status(422).json({ message: 'Interests must be 500 characters or fewer.' });
        }
        if (changes.phone !== undefined) {
            changes.phone = normalizePhone(changes.phone);
            if (!validPhone(changes.phone)) {
                return res.status(422).json({ message: 'Phone number must use international format, such as +201001234567.' });
            }
        }
        if (changes.name !== undefined) {
            if (typeof changes.name !== 'string') {
                return res.status(422).json({ message: 'Full name must be text.' });
            }
            const normalizedName = changes.name.trim().replace(/\s+/g, ' ');
            if (!normalizedName || normalizedName.length > 160) {
                return res.status(422).json({ message: 'Full name must be between 1 and 160 characters.' });
            }
            if (req.user.role === 'student' && !hasFourPartName(normalizedName)) {
                return res.status(422).json({ message: 'Please enter your full four-part name.' });
            }
            if (req.user.role !== 'student' && normalizedName.length < 7) {
                return res.status(422).json({ message: 'Full name must be at least 7 characters.' });
            }
            changes.name = normalizedName;
            changes.username = normalizedName.toLowerCase();
        }
        if (req.user.role === 'parent' && changes.phone && changes.phone !== req.user.phone) {
            // A changed guardian phone needs fresh administrator approval before it can read linked student records.
            changes.parentApprovedStudentIds = [];
        }
        if (changes.birthDate !== undefined) {
            if (typeof changes.birthDate !== 'string' || !changes.birthDate || Number.isNaN(Date.parse(changes.birthDate)) || new Date(changes.birthDate) > new Date()) {
                return res.status(422).json({ message: 'A valid birth date in the past is required.' });
            }
            changes.birthDate = new Date(changes.birthDate);
        }
        for (const field of ['guardianPhone', 'whatsappNumber']) {
            if (changes[field] === undefined) continue;
            const normalized = normalizePhone(changes[field]);
            if (field === 'guardianPhone' && req.user.role === 'student' && !normalized) {
                return res.status(422).json({ message: 'Guardian phone is required for student accounts.' });
            }
            if (normalized && !validPhone(normalized)) {
                return res.status(422).json({ message: `${field} must use international phone format.` });
            }
            changes[field] = normalized || '';
        }
        const update = { $set: changes };
        if (req.body?.email !== undefined && !changes.email) update.$unset = { email: 1 };
        if (Object.keys(changes).length === 0 && !update.$unset) {
            return res.status(200).json({ message: 'Profile updated.', user: sanitizeUser(req.user) });
        }

        const nameChanged = changes.name !== undefined
            && (changes.name !== req.user.name || changes.username !== req.user.username);
        const emailChanged = (changes.email !== undefined && changes.email !== (req.user.email || ''))
            || (Boolean(update.$unset?.email) && Boolean(req.user.email));
        const phoneChanged = changes.phone !== undefined && changes.phone !== req.user.phone;
        const sensitiveIdentityChanged = nameChanged || emailChanged || phoneChanged;
        if (sensitiveIdentityChanged) {
            const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
            if (!currentPassword || currentPassword.length > 256) {
                return res.status(422).json({ message: 'Current password is required to update your name, email, or phone number.' });
            }
            const authUser = await User.findById(req.user._id).select('+password');
            if (!authUser) return res.status(404).json({ message: 'Account not found.' });
            if (!await verifyPassword(currentPassword, authUser.password)) {
                return res.status(401).json({ message: 'The current password is incorrect.' });
            }
            update.$inc = { sessionVersion: 1 };
        }

        const guardianPhoneChanged = req.user.role === 'student'
            && changes.guardianPhone !== undefined
            && changes.guardianPhone !== (req.user.guardianPhone || '');
        const user = await User.findByIdAndUpdate(req.user._id, update, { returnDocument: 'after', runValidators: true });
        if (guardianPhoneChanged) {
            await User.updateMany(
                { role: 'parent', parentApprovedStudentIds: req.user._id },
                { $pull: { parentApprovedStudentIds: req.user._id } },
            );
        }
        if (sensitiveIdentityChanged) {
            return respondWithSession(req, res, 200, 'Profile updated.', user);
        }
        return res.json({ message: 'Profile updated.', user: sanitizeUser(user) });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({ message: 'Email, phone, or login name is already in use.' });
        }
        return next(error);
    }
});

router.patch('/users/me/password', auth, sensitiveAuthRateLimit, async (req, res, next) => {
    try {
        const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
        const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
        if (!currentPassword || currentPassword.length > 256) {
            return res.status(422).json({ message: 'Current password is required.' });
        }
        if (newPassword.length < 8 || newPassword.length > 256) {
            return res.status(422).json({ message: 'New password must contain between 8 and 256 characters.' });
        }

        const user = await User.findById(req.user._id).select('+password');
        if (!user) return res.status(404).json({ message: 'Account not found.' });
        if (!await verifyPassword(currentPassword, user.password)) {
            return res.status(401).json({ message: 'The current password is incorrect.' });
        }

        user.password = await hashPassword(newPassword);
        user.sessionVersion = Number(user.sessionVersion || 0) + 1;
        await user.save();

        return respondWithSession(req, res, 200, 'Password updated.', user);
    } catch (error) {
        return next(error);
    }
});

router.delete('/users/me', auth, sensitiveAuthRateLimit, async (req, res, next) => {
    try {
        if (req.user.role === 'admin' || isGradeAdminRole(req.user.role)) {
            return res.status(403).json({ message: 'Administrator accounts must be disabled by a public administrator.' });
        }
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        if (!password || password.length > 256) return res.status(422).json({ message: 'Enter your password to delete this account.' });
        const user = await User.findById(req.user._id).select('+password');
        if (!user) return res.status(404).json({ message: 'Account not found.' });
        if (!await verifyPassword(password, user.password)) {
            return res.status(401).json({ message: 'The password is incorrect.' });
        }

        const userId = user._id;
        let blobUrls = [];
        if (mongoose.connection.readyState === 1 && typeof mongoose.startSession === 'function') {
            const session = await mongoose.startSession();
            try {
                await session.withTransaction(async () => {
                    ({ blobUrls = [] } = await deleteUserCascade(userId, user.role, session) || {});
                });
            } finally {
                await session.endSession();
            }
        } else {
            ({ blobUrls = [] } = await deleteUserCascade(userId, user.role) || {});
        }
        if (blobUrls.length) {
            await cleanupCascadeBlobs(blobUrls);
        }

        clearSessionCookie(res);
        return res.json({ message: 'Account and associated personal records were deleted.' });
    } catch (error) {
        return next(error);
    }
});

router.patch('/users/me/phone', auth, sensitiveAuthRateLimit, async (req, res, next) => {
    try {
        const phone = normalizePhone(req.body?.phone);
        if (!validPhone(phone)) return res.status(422).json({ message: 'Phone number must use international format.' });
        if (phone === req.user.phone) {
            return res.json({ message: 'Phone number updated.', user: sanitizeUser(req.user) });
        }
        const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
        if (!currentPassword || currentPassword.length > 256) {
            return res.status(422).json({ message: 'Current password is required to update your phone number.' });
        }
        const authUser = await User.findById(req.user._id).select('+password');
        if (!authUser) return res.status(404).json({ message: 'Account not found.' });
        if (!await verifyPassword(currentPassword, authUser.password)) {
            return res.status(401).json({ message: 'The current password is incorrect.' });
        }
        const changes = { phone };
        if (req.user.role === 'parent') changes.parentApprovedStudentIds = [];
        const user = await User.findByIdAndUpdate(req.user._id, {
            $set: changes,
            $inc: { sessionVersion: 1 },
        }, { returnDocument: 'after', runValidators: true });
        return respondWithSession(req, res, 200, 'Phone number updated.', user);
    } catch (error) {
        if (error?.code === 11000) return res.status(409).json({ message: 'Phone number is already in use.' });
        return next(error);
    }
});

router.post(['/logout', '/auth/logout'], auth, async (req, res, next) => {
    try {
        await User.updateOne({ _id: req.user._id }, { $inc: { sessionVersion: 1 } });
    } catch (error) {
        return next(error);
    }
    clearSessionCookie(res);
    return res.json({ message: 'Logout successful.' });
});

module.exports = router;
