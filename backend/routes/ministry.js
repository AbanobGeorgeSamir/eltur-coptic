const express = require('express');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const mongoose = require('mongoose');
const multer = require('multer');
const { del: deleteBlob, get: getBlob, head: headBlob, issueSignedToken, presignUrl } = require('@vercel/blob');
const { handleUploadPresigned } = require('@vercel/blob/client');
const User = require('../models/User');
const Attendance = require('../models/Attendance');
const Confession = require('../models/Confession');
const MinistryPost = require('../models/MinistryPost');
const Task = require('../models/Task');
const PrayerChecklist = require('../models/PrayerChecklist');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const FeaturedVerse = require('../models/FeaturedVerse');
const DailyReading = require('../models/DailyReading');
const VerseUpdateEvent = require('../models/VerseUpdateEvent');
const { sendFeaturedVerseUpdate } = require('../services/push_notifications');
const PhotoAsset = require('../models/PhotoAsset');
const TripRegistration = require('../models/TripRegistration');
const auth = require('../middleware/authMiddleware');
const adminOnly = require('../middleware/adminMiddleware');
const { sanitizeUser } = require('../utils/responses');
const { deleteUserCascade, cleanupCascadeBlobs } = require('../utils/userCascade');
const { egyptGovernorates, egyptPlacesByGovernorate, egyptCountryName, isHigherEducationGrade } = require('../utils/registrationOptions');
const { validEmail, validPhone, normalizePhone, hasFourPartName } = require('../utils/validation');
const { hashPassword } = require('../utils/passwords');
const { roleLabelFor } = require('../utils/roleLabels');
const { mediaUploadRateLimit, bulkWriteRateLimit, adminSearchRateLimit, mediaReadRateLimit, broadcastWriteRateLimit, pushTokenRateLimit } = require('../middleware/rateLimit');
const {
    grades, gradeIds, gradeAdminRoles, isGradeAdminRole, normalizeGradeId, adminRoleForGrade, adminRoleMatchesGrade,
} = require('../config/grades');

const router = express.Router();
const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
const receiveMediaUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_MEDIA_BYTES, files: 1, fields: 0, parts: 1 },
}).single('file');
const postTypes = new Set(['bible', 'psalm', 'agpeya', 'sunday_lesson', 'liturgy', 'newsletter', 'gallery', 'trip']);
const liturgyWeekdayOrder = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
const cairoWeekdayTime = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
});
const objectId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isGlobalAdmin = (user) => user?.role === 'admin';
const isAdmin = (user) => isGlobalAdmin(user) || isGradeAdminRole(user?.role);
const isPermanentLiturgy = (post) => post.liturgyType === 'permanent' || (!post.liturgyType && !post.eventAt);
const nextLiturgyOffsetMinutes = (post, now) => {
    if (isPermanentLiturgy(post)) {
        const parts = Object.fromEntries(cairoWeekdayTime.formatToParts(now)
            .map(({ type, value }) => [type, value]));
        const currentDay = liturgyWeekdayOrder.indexOf(parts.weekday.toLowerCase());
        const targetDay = liturgyWeekdayOrder.indexOf(post.dayOfWeek || 'friday');
        if (currentDay < 0 || targetDay < 0) return Number.POSITIVE_INFINITY;

        const currentMinute = Number(parts.hour) * 60 + Number(parts.minute);
        const startMatch = /^(?:([01]\d|2[0-3])):([0-5]\d)$/.exec(post.startTime || '00:00');
        const startMinute = startMatch ? Number(startMatch[1]) * 60 + Number(startMatch[2]) : 0;
        const endMatch = /^(?:([01]\d|2[0-3])):([0-5]\d)$/.exec(post.endTime || '');
        const endMinute = endMatch ? Number(endMatch[1]) * 60 + Number(endMatch[2]) : -1;
        let daysAhead = (targetDay - currentDay + liturgyWeekdayOrder.length) % liturgyWeekdayOrder.length;
        if (daysAhead === 0 && startMinute < currentMinute) {
            if (endMinute > currentMinute) return 0;
            daysAhead = liturgyWeekdayOrder.length;
        }
        return daysAhead * 24 * 60 + startMinute - currentMinute;
    }

    const eventTime = new Date(post.startAt || post.eventAt || '').getTime();
    return Number.isFinite(eventTime) ? (eventTime - now.getTime()) / 60_000 : Number.POSITIVE_INFINITY;
};
const productionMediaApiOrigin = 'https://eltur-coptic-api-server.vercel.app';
const requestOrigin = (req) => {
    const configured = String(process.env.PUBLIC_API_URL || '').trim();
    if (configured) {
        try {
            const parsed = new URL(configured);
            const production = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
            if (parsed.host && (parsed.protocol === 'https:' || !production && parsed.protocol === 'http:')) {
                return parsed.origin;
            }
        } catch {

        }
    }
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
        return productionMediaApiOrigin;
    }
    const requestHost = String(req.get('host') || '').trim();
    if (!requestHost) return '';
    const requestProtocol = String(req.protocol || 'http').toLowerCase();
    return `${requestProtocol === 'https' ? 'https' : 'http'}://${requestHost}`;
};
const mediaAssetUrl = (req, id) => {
    const origin = requestOrigin(req);
    if (!origin) return '';
    const apiPath = String(req.baseUrl || '').replace(/\/$/, '');
    return new URL(`${apiPath}/media/${id}`, origin).toString();
};
const extractOwnedMediaAssetId = (value, req) => {
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
        const origin = requestOrigin(req);
        const parsed = new URL(value.trim(), origin);
        if (!origin || parsed.origin !== origin) return null;
        return parsed.pathname.match(/(?:^|\/)media\/([a-f\d]{24})\/?$/i)?.[1] || null;
    } catch {
        return null;
    }
};
const adminScope = (user) => isGlobalAdmin(user) ? {} : {
    grade: user?.grade || '__invalid_grade__',
};
const applyAdminScope = (filter, user) => Object.assign(filter, adminScope(user));

const audienceForStudents = (students) => {
    const scopes = [];
    for (const student of students) {
        if (!student.assignedAdmin) continue;
        if (!gradeIds.has(student.grade)) continue;
        scopes.push({
            audienceMode: 'grade',
            grade: student.grade,
        });
    }
    if (!scopes.length) {
        return { _id: null };
    }
    scopes.push({ audienceMode: 'shared' });
    return { $or: scopes };
};

const studentScope = (user) => isGlobalAdmin(user) ? {
    role: 'student',
    isActive: { $ne: false },
    assignedAdmin: { $ne: null },
} : {
    role: 'student',
    isActive: { $ne: false },
    assignedAdmin: { $ne: null },
    ...adminScope(user),
};
const pendingStudentScope = (user) => isGlobalAdmin(user) ? { role: 'student', isActive: { $ne: false } } : {
    role: 'student',
    isActive: { $ne: false },
    grade: user?.grade || '__invalid_grade__',
};

const validAudience = async (user, input = {}) => {
    const requestedGrade = input.grade || null;
    const grade = isGlobalAdmin(user) ? requestedGrade : user.grade;
    if (!isGlobalAdmin(user) && requestedGrade && requestedGrade !== user.grade) {
        return { error: 'يمكنك إدارة المحتوى الخاص بمرحلتك فقط.' };
    }
    if (grade && !gradeIds.has(grade)) return { error: 'اختر مرحلة دراسية صالحة.' };
    return { grade };
};

const readLiturgySchedule = (input, fallback = {}) => {
    const liturgyType = input.liturgyType ?? fallback.liturgyType ?? 'permanent';
    if (!['permanent', 'temporary'].includes(liturgyType)) {
        return { error: 'Liturgy type must be permanent or temporary.' };
    }
    const parseDate = (value) => {
        const parsed = value ? new Date(value) : null;
        return parsed && Number.isFinite(parsed.getTime()) ? parsed : null;
    };
    const timeFromDate = (value) => {
        const parsed = parseDate(value);
        return parsed ? new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Africa/Cairo',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
        }).format(parsed) : null;
    };
    const startTime = input.startTime ?? fallback.startTime ?? timeFromDate(input.startAt ?? fallback.startAt ?? fallback.eventAt);
    const endTime = input.endTime ?? fallback.endTime ?? timeFromDate(input.endAt ?? fallback.endAt);
    const validTime = (value) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
    const startAt = parseDate(input.startAt ?? fallback.startAt ?? fallback.eventAt);
    const endAt = parseDate(input.endAt ?? fallback.endAt);
    if (liturgyType === 'permanent') {
        if (!validTime(startTime) || !validTime(endTime)) return { error: 'Permanent liturgies require valid start and end times.' };
        if (endTime <= startTime) return { error: 'The end time must be later than the start time.' };
        const fallbackDay = fallback.dayOfWeek;
        const dayOfWeek = input.dayOfWeek ?? fallbackDay ?? 'friday';
        if (!['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'].includes(dayOfWeek)) {
            return { error: 'Choose a valid weekday for the permanent liturgy.' };
        }
        return {
            liturgyType,
            dayOfWeek,
            startTime,
            endTime,
            eventAt: undefined,
            startAt: undefined,
            endAt: undefined,
            autoDeleteAt: undefined,
            expiredAt: undefined,
        };
    }
    if (!startAt || !endAt) {
        return { error: 'Temporary liturgies require a valid date, start time, and end time.' };
    }
    if (endAt <= startAt) return { error: 'The end time must be later than the start time.' };
    return { liturgyType, dayOfWeek: undefined, startAt, endAt, autoDeleteAt: endAt, eventAt: startAt, expiredAt: undefined };
};

const getConfiguredCronSecrets = () => [process.env.CRON_SECRET, process.env.CRON_SECRET_PREVIOUS]
    .flatMap((value) => String(value || '').split(','))
    .map((value) => value.trim())
    .filter(Boolean);

const cronAuthorized = (req) => {
    const secrets = getConfiguredCronSecrets();
    const authorization = req.get('authorization') || '';
    if (!secrets.length || !authorization.startsWith('Bearer ')) return false;
    const providedHash = crypto.createHash('sha256').update(authorization.slice(7)).digest();
    let authorized = false;
    for (const secret of secrets) {
        const expectedHash = crypto.createHash('sha256').update(secret).digest();
        if (crypto.timingSafeEqual(providedHash, expectedHash)) {
            authorized = true;
        }
    }
    return authorized;
};

const getAccessibleStudentIds = async (user) => {
    if (isAdmin(user)) {
        const students = await User.find(studentScope(user)).select('_id').lean();
        return students.map((student) => student._id);
    }
    if (user.role === 'student' && !user.assignedAdmin) {
        return [];
    }
    return [user._id];
};

const cairoDay = (value) => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(value);

const scopedReadCache = new Map();
const SCOPED_CACHE_TTL_MS = 30 * 1000;

function readCachedScoped(key) {
    const entry = scopedReadCache.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
        scopedReadCache.delete(key);
        return undefined;
    }
    return entry.value;
}

function writeCachedScoped(key, value) {
    if (scopedReadCache.size > 200) scopedReadCache.clear();
    scopedReadCache.set(key, { value, expiresAt: Date.now() + SCOPED_CACHE_TTL_MS });
}

function invalidateScopedCache(prefix) {
    for (const key of scopedReadCache.keys()) {
        if (key.startsWith(prefix)) scopedReadCache.delete(key);
    }
}

router.get('/grades', (req, res) => {
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    return res.json({ data: grades });
});

router.get('/administrator-candidates', auth, adminSearchRateLimit, async (req, res) => {
    if (!isGlobalAdmin(req.user)) return res.status(403).json({ message: 'Public administrator access required.' });
    const query = String(req.query.q || '').trim();
    if (query.length > 100) return res.status(422).json({ message: 'Search text must be 100 characters or fewer.' });
    if (!query) return res.json({ data: [], hasMore: false });
    const offset = Number(req.query.offset || 0);
    if (!Number.isInteger(offset) || offset < 0 || offset > 100000) {
        return res.status(422).json({ message: 'Search result offset is invalid.' });
    }
    const limit = 40;
    const search = new RegExp(escapeRegex(query), 'i');
    const filter = {
        role: 'student',
        $or: [{ name: search }, { username: search }, { email: search }, { phone: search }],
    };
    const exactUsername = await User.findOne({ role: 'student', username: query.toLowerCase() })
        .select('name username email phone role grade isActive')
        .lean();
    const resultsFilter = exactUsername
        ? { ...filter, _id: { $ne: exactUsername._id } }
        : filter;
    const resultsOffset = Math.max(0, offset - (exactUsername ? 1 : 0));
    const resultLimit = limit + 1 - (offset === 0 && exactUsername ? 1 : 0);
    const results = await User.find(resultsFilter)
        .select('name username email phone role grade isActive')
        .sort({ username: 1, name: 1, _id: 1 })
        .skip(resultsOffset)
        .limit(resultLimit)
        .lean();
    const candidates = offset === 0 && exactUsername ? [exactUsername, ...results] : results;
    const hasMore = candidates.length > limit;
    const page = candidates.slice(0, limit);
    return res.json({ data: page.map((item) => ({
        id: String(item._id), name: item.name, username: item.username, email: item.email || '',
        phone: item.phone, role: item.role, grade: item.grade || null, isActive: item.isActive !== false,
    })), hasMore });
});

router.get('/administrators', auth, async (req, res) => {
    if (!isGlobalAdmin(req.user)) return res.status(403).json({ message: 'Public administrator access required.' });
    const admins = await User.find({ role: { $in: ['admin', ...gradeAdminRoles] } })
        .select('name username email phone role grade isActive')
        .sort({ role: 1, grade: 1, name: 1 })
        .limit(200)
        .lean();
    return res.json({ data: admins.map((item) => ({
        id: String(item._id), name: item.name, username: item.username, email: item.email || '', phone: item.phone,
        role: item.role, roleLabel: roleLabelFor(item.role, item.grade), grade: item.grade || null, stage: item.grade || null,
        isActive: item.isActive !== false,
    })) });
});

router.post('/administrators', auth, async (req, res, next) => {
    if (!isGlobalAdmin(req.user)) return res.status(403).json({ message: 'Public administrator access required.' });
    try {
        const name = String(req.body?.name || '').trim().replace(/\s+/g, ' ');
        const username = String(req.body?.username || name).trim().toLowerCase();
        const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const phone = normalizePhone(req.body?.phone);
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        const stageInput = req.body?.stage ?? req.body?.stageId ?? req.body?.studyStage;
        const gradeInput = req.body?.gradeId ?? req.body?.grade;
        const requestedStage = normalizeGradeId(stageInput);
        const legacyGrade = normalizeGradeId(gradeInput);
        if (requestedStage && legacyGrade && requestedStage !== legacyGrade) {
            return res.status(422).json({ message: 'The selected stage does not match the administrator grade.' });
        }
        const grade = requestedStage || legacyGrade;
        const role = adminRoleForGrade(grade);
        const accountInput = req.body?.userId ?? req.body?.user;
        const userId = String(accountInput && typeof accountInput === 'object'
            ? accountInput.id ?? accountInput._id ?? ''
            : accountInput || '').trim();
        if (!gradeIds.has(grade) || !role || role === 'grade_admin') {
            return res.status(422).json({ message: 'اختر مرحلة صالحة للمسؤول.' });
        }
        if (userId) {
            if (!objectId(userId)) return res.status(422).json({ message: 'اختر حساباً مسجلاً صالحاً.' });
            const admin = await User.findOne({
                _id: userId,
                role: 'student',
                isActive: { $ne: false },
            });
            if (!admin) return res.status(404).json({ message: 'لم يتم العثور على هذا الحساب النشط.' });
            admin.role = role;
            admin.grade = grade;
            admin.assignedAdmin = null;
            admin.sessionVersion = Number(admin.sessionVersion || 0) + 1;
            await admin.save();
            return res.status(201).json({
                message: 'تم تعيين الحساب كمسؤول مرحلة.',
                data: { id: String(admin._id), name: admin.name, username: admin.username, role: admin.role, roleLabel: roleLabelFor(admin.role, admin.grade), grade: admin.grade, stage: admin.grade, isActive: admin.isActive },
            });
        }
        if (name.length < 7 || name.length > 160 || !username || username.length > 160
            || !validPhone(phone) || (email && !validEmail(email)) || password.length < 8 || password.length > 256) {
            return res.status(422).json({ message: 'أدخل اسماً من 7 إلى 160 حرفاً ورقم هاتف دولي مثل +201001234567 وبريداً إلكترونياً اختيارياً صالحاً وكلمة مرور من 8 إلى 256 حرفاً.' });
        }
        const admin = await User.create({
            name, username, ...(email ? { email } : {}), phone, password: await hashPassword(password),
            role, grade, privacyAcceptedAt: new Date(),
        });
        return res.status(201).json({ message: 'تم إنشاء حساب مسؤول المرحلة.', data: { id: String(admin._id), name: admin.name, username: admin.username, role: admin.role, roleLabel: roleLabelFor(admin.role, admin.grade), grade: admin.grade, stage: admin.grade, isActive: admin.isActive } });
    } catch (error) {
        if (error?.code === 11000) return res.status(409).json({ message: 'That username, phone, or email is already registered.' });
        return next(error);
    }
});

router.patch('/administrators/:id', auth, async (req, res, next) => {
    if (!isGlobalAdmin(req.user)) return res.status(403).json({ message: 'Public administrator access required.' });
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Administrator not found.' });
        const admin = await User.findOne({ _id: req.params.id, role: { $in: ['admin', ...gradeAdminRoles] } });
        if (!admin) return res.status(404).json({ message: 'Administrator not found.' });
        const requestedRole = req.body?.role ?? admin.role;
        const grade = req.body?.grade === undefined ? admin.grade : normalizeGradeId(req.body.grade);
        const isStageRole = requestedRole === 'grade_admin' || isGradeAdminRole(requestedRole);
        const role = requestedRole === 'admin' ? 'admin' : isStageRole ? adminRoleForGrade(grade) : null;
        if (!role || (isGradeAdminRole(requestedRole) && requestedRole !== 'grade_admin'
            && requestedRole !== role && !adminRoleMatchesGrade(requestedRole, grade))) {
            return res.status(422).json({ message: 'Administrator role is invalid for the selected grade.' });
        }
        if (String(admin._id) === String(req.user._id) && role !== admin.role) {
            return res.status(422).json({ message: 'You cannot change your own administrator role.' });
        }
        if (req.body?.isActive !== undefined) {
            if (typeof req.body.isActive !== 'boolean') return res.status(422).json({ message: 'Administrator status is invalid.' });
            if (String(admin._id) === String(req.user._id) && !req.body.isActive) return res.status(422).json({ message: 'You cannot disable your own account.' });
        }
        const remainsActive = req.body?.isActive === undefined ? admin.isActive !== false : req.body.isActive === true;
        const promotesGlobalAdmin = role === 'admin' && remainsActive && (admin.role !== 'admin' || admin.isActive === false);
        const previousRole = admin.role;
        const previousGrade = admin.grade || null;
        const previousIsActive = admin.isActive !== false;
        if (isGradeAdminRole(role)) {
            if (!gradeIds.has(grade)) return res.status(422).json({ message: 'المرحلة الدراسية مطلوبة لمسؤول المرحلة.' });
            admin.grade = grade;
        } else {
            admin.grade = null;
        }
        admin.role = role;
        if (req.body?.isActive !== undefined) {
            admin.isActive = req.body.isActive;
        }
        const scopeOrStatusChanged = admin.role !== previousRole
            || (admin.grade || null) !== previousGrade
            || (admin.isActive !== false) !== previousIsActive;
        if (scopeOrStatusChanged) {
            admin.sessionVersion = Number(admin.sessionVersion || 0) + 1;
        }
        let adminCapExceeded = false;
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                if (promotesGlobalAdmin) {
                    await mongoose.connection.collection('system_locks').findOneAndUpdate(
                        { _id: 'global_admin_promotion' },
                        { $inc: { seq: 1 } },
                        { upsert: true, session },
                    );
                    const parsedAdminCap = Number.parseInt(String(process.env.MAX_GLOBAL_ADMINS || ''), 10);
                    const maxGlobalAdmins = Number.isInteger(parsedAdminCap) && parsedAdminCap >= 1 && parsedAdminCap <= 20
                        ? parsedAdminCap
                        : 4;
                    const activeGlobalAdmins = await User.countDocuments({ _id: { $ne: admin._id }, role: 'admin', isActive: { $ne: false } }).session(session);
                    if (activeGlobalAdmins >= maxGlobalAdmins) {
                        adminCapExceeded = true;
                        return;
                    }
                }
                await admin.save({ session });
            });
        } finally {
            await session.endSession();
        }
        if (adminCapExceeded) {
            return res.status(409).json({ message: 'Eltor Coptic supports a maximum of four global administrators.' });
        }
        return res.json({ message: 'Administrator updated.', data: sanitizeUser(admin) });
    } catch (error) {
        if (error?.code === 11000) return res.status(409).json({ message: 'An active administrator is already assigned to that stage.' });
        return next(error);
    }
});

router.delete('/administrators/:id', auth, async (req, res, next) => {
    if (!isGlobalAdmin(req.user)) return res.status(403).json({ message: 'Public administrator access required.' });
    if (!objectId(req.params.id)) return res.status(404).json({ message: 'Administrator not found.' });

    let session;
    let removedAdministratorId = '';
    let removalError = '';
    try {
        session = await mongoose.startSession();
        await session.withTransaction(async () => {
            const administrator = await User.findOne({
                _id: req.params.id,
                role: { $in: ['admin', ...gradeAdminRoles] },
            }).session(session);
            if (!administrator) return;
            if (String(administrator._id) === String(req.user._id)) {
                removalError = 'You cannot delete your own administrator account.';
                return;
            }
            if (administrator.role === 'admin' && administrator.isActive !== false) {
                const activeGlobalAdmins = await User.countDocuments({ role: 'admin', isActive: { $ne: false } }).session(session);
                if (activeGlobalAdmins <= 1) {
                    removalError = 'The last active global administrator cannot be deleted.';
                    return;
                }
            }

            const administratorId = administrator._id;
            const replacementAdminId = req.user._id;
            await Attendance.updateMany({ admin: administratorId }, { $set: { admin: replacementAdminId } }, { session });
            await Confession.updateMany({ admin: administratorId }, { $set: { admin: replacementAdminId } }, { session });
            await MinistryPost.updateMany({ admin: administratorId }, { $set: { admin: replacementAdminId } }, { session });
            await Task.updateMany({ admin: administratorId }, { $set: { admin: replacementAdminId } }, { session });
            await PrayerChecklist.updateMany({ admin: administratorId }, { $set: { admin: replacementAdminId } }, { session });
            await Quiz.updateMany({ admin: administratorId }, { $set: { admin: replacementAdminId } }, { session });
            await TripRegistration.updateMany({ admin: administratorId }, { $set: { admin: replacementAdminId } }, { session });
            await FeaturedVerse.updateMany({ updatedBy: administratorId }, { $set: { updatedBy: replacementAdminId } }, { session });
            await DailyReading.updateMany({ updatedBy: administratorId }, { $set: { updatedBy: replacementAdminId } }, { session });
            await PhotoAsset.updateMany({ owner: administratorId }, { $set: { owner: replacementAdminId } }, { session });
            await User.updateMany({ assignedAdmin: administratorId }, { $set: { assignedAdmin: replacementAdminId } }, { session });
            await User.updateMany({ rejectedBy: administratorId }, { $set: { rejectedBy: replacementAdminId } }, { session });
            const result = await User.deleteOne({ _id: administratorId }, { session });
            if (result.deletedCount) removedAdministratorId = String(administratorId);
        });

        if (removalError) return res.status(409).json({ message: removalError });
        if (!removedAdministratorId) return res.status(404).json({ message: 'Administrator not found.' });
        return res.json({
            message: 'Administrator account deleted. Existing administrative records were retained.',
            id: removedAdministratorId,
        });
    } catch (error) {
        return next(error);
    } finally {
        if (session) await session.endSession();
    }
});

router.get('/maintenance/expire-liturgies', async (req, res, next) => {
    if (!cronAuthorized(req)) return res.status(401).json({ message: 'Unauthorized.' });
    try {
        const now = new Date();
        const result = await MinistryPost.updateMany({
            type: 'liturgy',
            published: true,
            $or: [
                { liturgyType: 'temporary', endAt: { $lte: now } },
                { liturgyType: 'temporary', endAt: { $exists: false }, autoDeleteAt: { $lte: now } },
                { liturgyType: { $exists: false }, eventAt: { $exists: true }, endAt: { $lte: now } },
                { liturgyType: { $exists: false }, eventAt: { $exists: true }, endAt: { $exists: false }, autoDeleteAt: { $lte: now } },
            ],
        }, {
            $set: { published: false, expiredAt: now },
        });
        return res.json({ hidden: result.modifiedCount, checkedAt: now.toISOString() });
    } catch (error) {
        return next(error);
    }
});

router.get('/maintenance/cleanup-pending-media', async (req, res, next) => {
    if (!cronAuthorized(req)) return res.status(401).json({ message: 'Unauthorized.' });
    try {
        const now = new Date();
        const cutoff = new Date(now.getTime() - 60_000);
        const expired = await PhotoAsset.find({ pending: true, uploadExpiresAt: { $lte: cutoff } })
            .select('_id blobPath blobUrl')
            .sort({ uploadExpiresAt: 1 })
            .limit(50)
            .lean();
        let cleaned = 0;
        let failed = 0;
        for (let i = 0; i < expired.length; i += 10) {
            const results = await Promise.allSettled(expired.slice(i, i + 10).map(async (asset) => {
                const target = asset.blobUrl || asset.blobPath;
                if (target) {
                    try {
                        await deleteBlob(target);
                    } catch (blobError) {
                        if (blobError?.name !== 'BlobNotFoundError' && blobError?.status !== 404) {
                            throw blobError;
                        }
                    }
                }
                await PhotoAsset.deleteOne({ _id: asset._id, pending: true });
            }));
            for (const outcome of results) {
                if (outcome.status === 'fulfilled') {
                    cleaned += 1;
                } else {
                    failed += 1;
                    console.warn('Pending media cleanup item failed:', {
                        reason: outcome.reason?.name || 'Error',
                        code: outcome.reason?.code,
                    });
                }
            }
        }
        return res.json({ cleaned, failed, checkedAt: now.toISOString() });
    } catch (error) {
        return next(error);
    }
});

const prayerFields = ['morning', 'third', 'sixth', 'ninth', 'sleep'];
const validPrayerDate = (value) => typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const parsePrayerChecks = (checks) => {
    if (!checks || typeof checks !== 'object' || Array.isArray(checks)) return null;
    const values = {};
    for (const field of prayerFields) {
        if (typeof checks[field] !== 'boolean') return null;
        values[field] = checks[field];
    }
    return values;
};

const hideQuizAnswers = (quiz) => ({
    id: String(quiz._id),
    title: quiz.title,
    description: quiz.description || '',
    published: quiz.published !== false,
    audienceMode: quiz.audienceMode || 'shared',
    grade: quiz.grade || null,
    questions: quiz.questions.map(({ prompt, options }) => ({ prompt, options })),
    createdAt: quiz.createdAt,
});

const imageMimeFromBuffer = (buffer) => {
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    if (buffer.length >= 6 && /^GIF8[79]a$/.test(buffer.toString('ascii', 0, 6))) return 'image/gif';
    return null;
};

const supportedMediaFromBuffer = (buffer) => {
    const imageType = imageMimeFromBuffer(buffer);
    if (imageType) return imageType;
    if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
    return null;
};

const mediaExtensions = new Map([
    ['image/jpeg', 'jpg'],
    ['image/png', 'png'],
    ['image/webp', 'webp'],
    ['image/gif', 'gif'],
    ['application/pdf', 'pdf'],
]);
const sanitizeMediaFilename = (value, contentType) => {
    const extension = mediaExtensions.get(contentType);
    const input = String(value || 'church-file').split(/[\\/]/).pop();
    const stem = input.replace(/\.[a-z\d]{1,8}$/i, '')
        .replace(/[^a-z\d_.-]+/gi, '-')
        .replace(/^\.+|\.+$/g, '')
        .slice(0, 100) || 'church-file';
    return `${stem}.${extension}`;
};
const validBlobUrlForAsset = (value, asset) => {
    try {
        const parsed = new URL(value);
        const configuredBlobHost = String(process.env.BLOB_STORE_HOST || '').trim().toLowerCase();
        if (!configuredBlobHost) return false;
        return parsed.protocol === 'https:'
            && !parsed.username
            && !parsed.password
            && !parsed.port
            && parsed.hostname.toLowerCase() === configuredBlobHost
            && parsed.pathname === `/${asset.blobPath}`
            && !parsed.search
            && !parsed.hash;
    } catch {
        return false;
    }
};
const readBlobSignature = async (url) => {
    const response = await fetch(url, {
        headers: { Range: 'bytes=0-31' },
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
    });
    if (response.status !== 206 || !/^bytes 0-\d+\/\d+$/i.test(response.headers.get('content-range') || '')) {
        await response.body?.cancel();
        return null;
    }
    const reader = response.body?.getReader();
    if (!reader) return null;
    const chunks = [];
    let size = 0;
    try {
        while (size < 32) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = Buffer.from(value).subarray(0, 32 - size);
            chunks.push(chunk);
            size += chunk.length;
        }
    } finally {
        await reader.cancel().catch(() => {});
    }
    return supportedMediaFromBuffer(Buffer.concat(chunks));
};

const dateKeyFor = (date) => cairoDay(date);
const dateFromKey = (key) => new Date(`${key}T00:00:00.000Z`);

const taskCompletionFor = (task, studentId) => (task.completions || []).find(
    (completion) => String(completion.student?._id || completion.student) === String(studentId),
);

const validMediaUrl = async (value, req) => {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value !== 'string') return false;
    if (!value.trim()) return true;
    try {
        const origin = requestOrigin(req);
        if (!origin) return false;
        const parsed = new URL(value.trim(), origin);
        if (!['http:', 'https:'].includes(parsed.protocol)) return false;
        if (parsed.origin !== origin) return false;
        const assetId = parsed.pathname.match(/(?:^|\/)media\/([a-f\d]{24})\/?$/i)?.[1] || null;
        return Boolean(assetId && await PhotoAsset.exists({ _id: assetId, owner: req.user._id, pending: { $ne: true } }));
    } catch {
        return false;
    }
};

router.post('/media/upload-session', auth, adminOnly, mediaUploadRateLimit, async (req, res, next) => {
    const contentType = String(req.body?.contentType || '').trim().toLowerCase();
    if (!mediaExtensions.has(contentType)) {
        return res.status(422).json({ message: 'Choose a JPEG, PNG, WebP, GIF, or PDF file.' });
    }

    const validUntil = Date.now() + 10 * 60_000;
    const id = new mongoose.Types.ObjectId();
    const filename = sanitizeMediaFilename(req.body?.filename, contentType);
    const blobPath = `ministry/${id}/${crypto.randomBytes(16).toString('hex')}/${filename}`;
    const asset = new PhotoAsset({
        _id: id,
        filename,
        contentType,
        owner: req.user._id,
        blobPath,
        pending: true,
        uploadExpiresAt: new Date(validUntil),
    });

    try {
        const token = await issueSignedToken({
            pathname: blobPath,
            operations: ['put'],
            allowedContentTypes: [contentType],
            maximumSizeInBytes: MAX_MEDIA_BYTES,
            validUntil,
        });
        const blobAccess = process.env.BLOB_ACCESS === 'public' ? 'public' : 'private';
        const { presignedUrl } = await presignUrl(token, {
            operation: 'put',
            pathname: blobPath,
            access: blobAccess,
            allowedContentTypes: [contentType],
            maximumSizeInBytes: MAX_MEDIA_BYTES,
            validUntil,
            addRandomSuffix: false,
            allowOverwrite: false,
            cacheControlMaxAge: 2_592_000,
        });
        await asset.save();
        return res.status(201).json({
            data: {
                id: String(asset._id),
                pathname: blobPath,
                uploadUrl: presignedUrl,
                contentType,
                filename,
                validUntil: new Date(validUntil).toISOString(),
            },
        });
    } catch (error) {
        await PhotoAsset.deleteOne({ _id: id, owner: req.user._id }).catch(() => {});
        if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.VERCEL_OIDC_TOKEN) {
            return res.status(503).json({ message: 'Connect a Vercel Blob store to enable file uploads.' });
        }
        return next(error);
    }
});

router.post('/media/:id/presigned', auth, adminOnly, mediaUploadRateLimit, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Upload session not found.' });
        const asset = await PhotoAsset.findOne({
            _id: req.params.id,
            owner: req.user._id,
            pending: true,
            uploadExpiresAt: { $gt: new Date() },
        });
        if (!asset) return res.status(404).json({ message: 'Upload session expired. Choose the file again.' });

        const response = await handleUploadPresigned({
            body: req.body,
            request: req,
            getSignedToken: async (pathname, clientPayload) => {
                if (pathname !== asset.blobPath || clientPayload !== String(asset._id)) {
                    throw new Error('Upload session does not match this file.');
                }
                const validUntil = asset.uploadExpiresAt.getTime();
                const token = await issueSignedToken({
                    pathname: asset.blobPath,
                    operations: ['put'],
                    allowedContentTypes: [asset.contentType],
                    maximumSizeInBytes: MAX_MEDIA_BYTES,
                    validUntil,
                });
                return {
                    token,
                    urlOptions: {
                        allowedContentTypes: [asset.contentType],
                        maximumSizeInBytes: MAX_MEDIA_BYTES,
                        validUntil,
                        addRandomSuffix: false,
                        allowOverwrite: false,
                        cacheControlMaxAge: 2_592_000,
                    },
                };
            },
        });
        return res.json(response);
    } catch (error) {
        return next(error);
    }
});

router.post('/media/:id/complete', auth, adminOnly, mediaUploadRateLimit, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Upload session not found.' });
        const asset = await PhotoAsset.findOne({ _id: req.params.id, owner: req.user._id, pending: true });
        if (!asset) return res.status(404).json({ message: 'Upload session not found or already completed.' });
        if (!asset.uploadExpiresAt || asset.uploadExpiresAt <= new Date()) {
            return res.status(410).json({ message: 'Upload session expired. Choose the file again.' });
        }

        const blobUrl = typeof req.body?.blobUrl === 'string' ? req.body.blobUrl.trim() : '';
        if (!validBlobUrlForAsset(blobUrl, asset)) {
            return res.status(422).json({ message: 'The uploaded file could not be verified.' });
        }

        let blob;
        try {
            blob = await headBlob(blobUrl);
        } catch (blobError) {
            if (blobError?.name === 'BlobNotFoundError' || blobError?.status === 404) {
                return res.status(422).json({ message: 'The uploaded file could not be found in storage.' });
            }
            throw blobError;
        }
        if (!blob.size || blob.size > MAX_MEDIA_BYTES) {
            await deleteBlob(blobUrl).catch(() => {});
            return res.status(413).json({ message: 'Choose a valid file smaller than 5 MB.' });
        }
        if (blob.contentType !== asset.contentType || blob.pathname !== asset.blobPath) {
            await deleteBlob(blobUrl).catch(() => {});
            return res.status(422).json({ message: 'The uploaded file type could not be verified.' });
        }
        const signatureType = await readBlobSignature(blobUrl);
        if (signatureType !== asset.contentType) {
            await deleteBlob(blobUrl).catch(() => {});
            return res.status(422).json({ message: 'The uploaded file is not a valid supported image or PDF.' });
        }

        asset.blobUrl = blobUrl;
        asset.byteSize = blob.size;
        asset.pending = false;
        asset.uploadExpiresAt = undefined;
        await asset.save();

        const url = mediaAssetUrl(req, String(asset._id));
        if (!url) return res.status(400).json({ message: 'The upload URL could not be created securely.' });
        return res.status(201).json({
            data: {
                id: String(asset._id),
                url,
                contentType: asset.contentType,
                filename: asset.filename,
                size: blob.size,
            },
        });
    } catch (error) {
        return next(error);
    }
});

router.post('/media', auth, adminOnly, mediaUploadRateLimit, express.json({ limit: '7mb' }), (req, res, next) => receiveMediaUpload(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Choose a file smaller than 5 MB.' });
    return res.status(422).json({ message: 'Upload exactly one supported image or PDF file.' });
}), async (req, res, next) => {
    try {
        const file = req.file;
        let data = file?.buffer;
        let filenameInput = file?.originalname;
        if (!file && typeof req.body?.data === 'string') {
            const encoded = req.body.data;
            if (encoded.length > 7_000_000 || !/^[a-z\d+/]*={0,2}$/i.test(encoded)) {
                return res.status(422).json({ message: 'Supported files are JPEG, PNG, WebP, GIF, and PDF.' });
            }
            data = Buffer.from(encoded, 'base64');
            filenameInput = req.body.filename;
            if (data.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')) {
                return res.status(422).json({ message: 'Choose a valid image or PDF file smaller than 5 MB.' });
            }
        }
        if (!data?.length || data.length > 5 * 1024 * 1024) {
            return res.status(422).json({ message: 'Choose a valid image or PDF file smaller than 5 MB.' });
        }
        const contentType = supportedMediaFromBuffer(data);
        if (!contentType) {
            return res.status(422).json({ message: 'صيغة الملف غير مدعومة. استخدم JPEG أو PNG أو WebP أو GIF أو PDF.' });
        }
        const filename = sanitizeMediaFilename(filenameInput, contentType);
        if (!requestOrigin(req)) {
            return res.status(400).json({ message: 'The upload URL could not be created securely.' });
        }
        const asset = await PhotoAsset.create({ data, contentType, filename, owner: req.user._id });
        const id = String(asset._id);
        const url = mediaAssetUrl(req, id);
        if (!url) return res.status(400).json({ message: 'The upload URL could not be created securely.' });
        return res.status(201).json({ data: { id, url, contentType, filename } });
    } catch (error) {
        return next(error);
    }
});

const canAccessMediaAsset = async (user, asset) => {
    if (isGlobalAdmin(user)) return { allowed: true };
    if (asset.owner && String(asset.owner) === String(user._id)) return { allowed: true };

    const mediaUrlRegex = new RegExp(`(?:^|/)media/${String(asset._id)}/?$`, 'i');
    const hasAccessiblePost = async (scopeFilter) => {
        if (await MinistryPost.exists({ mediaAssetId: asset._id, ...scopeFilter })) {
            return true;
        }
        return Boolean(await MinistryPost.exists({
            mediaAssetId: null,
            mediaUrl: mediaUrlRegex,
            ...scopeFilter,
        }));
    };
    if (isGradeAdminRole(user.role)) {
        const accessible = await hasAccessiblePost({
            $or: [adminScope(user), { audienceMode: 'shared' }, { grade: null }],
        });
        return { allowed: accessible, status: 403 };
    }
    if (user.role === 'student') {
        if (!user.assignedAdmin) {
            return { allowed: false, status: 403, message: 'Account pending administrator approval.' };
        }
        const accessible = await hasAccessiblePost({
            published: true,
            $and: [
                audienceForStudents([user]),
                { $or: [{ type: { $ne: 'trip' } }, { assignToGroup: { $ne: false } }, { assignedStudents: user._id }] },
            ],
        });
        return { allowed: accessible, status: 403 };
    }
    return { allowed: false, status: 403 };
};

router.get('/media/:id', auth, mediaReadRateLimit, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'الصورة غير موجودة.' });
        const asset = await PhotoAsset.findById(req.params.id)
            .select('owner pending contentType filename blobPath blobUrl')
            .lean();
        if (!asset || asset.pending) return res.status(404).json({ message: 'Media not found.' });
        const access = await canAccessMediaAsset(req.user, asset);
        if (!access.allowed) {
            return res.status(access.status || 403).json({
                message: access.message || 'You are not allowed to access this media file.',
            });
        }
        if (asset.blobUrl) {
            if (!validBlobUrlForAsset(asset.blobUrl, asset)) {
                return res.status(502).json({ message: 'Media could not be retrieved.' });
            }
            let webStream = null;
            let contentLength = null;
            const blobAccess = process.env.BLOB_ACCESS === 'public' ? 'public' : 'private';
            if (blobAccess === 'private' && (process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL_OIDC_TOKEN)) {
                try {
                    const privateResult = await getBlob(asset.blobUrl, { access: 'private' });
                    if (privateResult?.stream) {
                        webStream = privateResult.stream;
                        if (privateResult.blob?.size) contentLength = String(privateResult.blob.size);
                    }
                } catch {

                }
            }
            if (!webStream) {
                const upstream = await fetch(asset.blobUrl, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
                if (!upstream.ok || !upstream.body) {
                    await upstream.body?.cancel().catch(() => {});
                    return res.status(502).json({ message: 'Media could not be retrieved.' });
                }
                webStream = upstream.body;
                contentLength = upstream.headers.get('content-length');
            }
            const safeFilename = String(asset.filename || 'media').replace(/[\r\n"\\]/g, '_').slice(0, 120);
            const forceAttachment = req.query.download === '1' || asset.contentType === 'application/pdf';
            res.set({
                'Content-Type': asset.contentType,
                ...(contentLength ? { 'Content-Length': contentLength } : {}),
                'Cache-Control': 'private, max-age=3600',
                Vary: 'Cookie, Authorization',
                'Content-Disposition': `${forceAttachment ? 'attachment' : 'inline'}; filename="${safeFilename}"`,
            });
            try {
                await pipeline(Readable.fromWeb(webStream), res);
            } catch {
                if (!res.headersSent) return res.status(502).json({ message: 'Media could not be retrieved.' });
                res.destroy();
            }
            return undefined;
        }
        const binaryAsset = await PhotoAsset.findById(req.params.id).select('+data').lean();
        if (!binaryAsset?.data) return res.status(404).json({ message: 'Media not found.' });
        const buffer = Buffer.isBuffer(binaryAsset.data) ? binaryAsset.data : Buffer.from(binaryAsset.data.buffer);
        const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf' }[asset.contentType] || 'bin';
        const baseName = String(asset.filename || 'media').replace(/[\r\n"\\]/g, '_').slice(0, 110);
        const safeFilename = /\.[a-z\d]{1,8}$/i.test(baseName) ? baseName : `${baseName}.${extension}`;
        const forceAttachment = req.query.download === '1' || asset.contentType === 'application/pdf';
        res.set({
            'Content-Type': asset.contentType,
            'Content-Length': buffer.length,
            'Cache-Control': 'private, max-age=3600',
            Vary: 'Cookie, Authorization',
            'Content-Disposition': `${forceAttachment ? 'attachment' : 'inline'}; filename="${safeFilename}"`,
        });
        return res.send(buffer);
    } catch (error) {
        return next(error);
    }
});

const scopedContentKey = (grade) => (grade ? `grade:${grade}` : 'global');

async function resolveScopedRecord(Model, req, selectFields) {
    if (isGlobalAdmin(req.user) && req.query.grade !== undefined) {
        const requestedGrade = String(req.query.grade || '').trim();
        if (requestedGrade && !gradeIds.has(requestedGrade)) {
            return { errorStatus: 422, errorMessage: 'اختر مرحلة دراسية صالحة.' };
        }
        const record = await Model.findOne({ key: scopedContentKey(requestedGrade || null) })
            .select(selectFields)
            .lean();
        return { data: record || null };
    }

    if (req.user && !isGlobalAdmin(req.user) && req.user.grade && gradeIds.has(req.user.grade)) {
        const gradeRecord = await Model.findOne({ key: scopedContentKey(req.user.grade) })
            .select(selectFields)
            .lean();
        if (gradeRecord) return { data: gradeRecord };
    }

    const globalRecord = await Model.findOne({ key: 'global' })
        .select(selectFields)
        .lean();
    return { data: globalRecord || null };
}

router.get('/featured-verse', auth.optionalAuth, async (req, res, next) => {
    try {
        const scopeTag = req.query.grade !== undefined
            ? 'q:' + String(req.query.grade || '')
            : (req.user?.grade ? 'u:' + req.user.grade : 'global');
        const cacheKey = 'verse:' + scopeTag;
        if (!req.user || req.user.role === 'student') {
            const cached = readCachedScoped(cacheKey);
            if (cached !== undefined) {
                res.set('Cache-Control', req.user ? 'private, max-age=30, stale-while-revalidate=60' : 'public, max-age=60, stale-while-revalidate=120');
                return res.json({ data: cached });
            }
        }
        const result = await resolveScopedRecord(FeaturedVerse, req, 'text reference grade updatedAt');
        if (result.errorStatus) return res.status(result.errorStatus).json({ message: result.errorMessage });
        if (!req.user || req.user.role === 'student') writeCachedScoped(cacheKey, result.data);
        res.set('Cache-Control', req.user ? 'private, max-age=30, stale-while-revalidate=60' : 'public, max-age=60, stale-while-revalidate=120');
        return res.json({ data: result.data });
    } catch (error) {
        return next(error);
    }
});

router.get('/daily-reading', auth.optionalAuth, async (req, res, next) => {
    try {
        const scopeTag = req.query.grade !== undefined
            ? 'q:' + String(req.query.grade || '')
            : (req.user?.grade ? 'u:' + req.user.grade : 'global');
        const cacheKey = 'reading:' + scopeTag;
        if (!req.user || req.user.role === 'student') {
            const cached = readCachedScoped(cacheKey);
            if (cached !== undefined) {
                res.set('Cache-Control', req.user ? 'private, max-age=30, stale-while-revalidate=60' : 'public, max-age=60, stale-while-revalidate=120');
                return res.json({ data: cached });
            }
        }
        const result = await resolveScopedRecord(DailyReading, req, 'bookId bookName chapter startVerse endVerse reference text grade updatedAt');
        if (result.errorStatus) return res.status(result.errorStatus).json({ message: result.errorMessage });
        if (!req.user || req.user.role === 'student') writeCachedScoped(cacheKey, result.data);
        res.set('Cache-Control', req.user ? 'private, max-age=30, stale-while-revalidate=60' : 'public, max-age=60, stale-while-revalidate=120');
        return res.json({ data: result.data });
    } catch (error) {
        return next(error);
    }
});

router.put('/daily-reading', auth, adminOnly, async (req, res, next) => {
    if (!isGlobalAdmin(req.user)) return res.status(403).json({ message: 'Only the public administrator can edit the shared daily reading.' });
    try {
        const requestedGrade = typeof req.body?.grade === 'string' ? req.body.grade.trim() : '';
        if (requestedGrade && !gradeIds.has(requestedGrade)) {
            return res.status(422).json({ message: 'Choose a valid grade.' });
        }
        const targetGrade = requestedGrade || null;
        const targetKey = scopedContentKey(targetGrade);
        const bookId = typeof req.body?.bookId === 'string' ? req.body.bookId.trim() : '';
        const bookName = typeof req.body?.bookName === 'string' ? req.body.bookName.trim() : '';
        const chapter = Number(req.body?.chapter);
        const startVerse = Number(req.body?.startVerse);
        const endVerse = Number(req.body?.endVerse);
        const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim() : '';
        const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
        if (!/^[A-Za-z0-9]{1,12}$/.test(bookId)
            || !bookName || bookName.length > 100
            || !Number.isInteger(chapter) || chapter < 1 || chapter > 200
            || !Number.isInteger(startVerse) || startVerse < 1 || startVerse > 300
            || !Number.isInteger(endVerse) || endVerse < startVerse || endVerse > 300
            || !reference || reference.length > 200
            || !text || text.length > 20000) {
            return res.status(422).json({ message: 'تحقق من السفر والإصحاح ونطاق الآيات ونص القراءة.' });
        }

        invalidateScopedCache('reading:'); const reading = await DailyReading.findOneAndUpdate(
            { key: targetKey },
            { $set: { grade: targetGrade, bookId, bookName, chapter, startVerse, endVerse, reference, text, updatedBy: req.user._id } },
            { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
        ).select('bookId bookName chapter startVerse endVerse reference text grade updatedAt').lean();
        return res.json({ message: 'تم تحديث القراءة اليومية.', data: reading });
    } catch (error) {
        return next(error);
    }
});

router.delete('/daily-reading', auth, adminOnly, async (req, res, next) => {
    if (!isGlobalAdmin(req.user)) return res.status(403).json({ message: 'هذا الإجراء متاح للأدمن العام فقط.' });
    try {
        const requestedGrade = typeof req.query?.grade === 'string' ? req.query.grade.trim() : '';
        if (!requestedGrade || !gradeIds.has(requestedGrade)) {
            return res.status(422).json({ message: 'اختر مرحلة صالحة لإلغاء تخصيصها.' });
        }
        const deleted = await DailyReading.findOneAndDelete({ key: scopedContentKey(requestedGrade) }).lean();
        invalidateScopedCache('reading:');
        return res.json({
            message: 'تم إلغاء تخصيص المرحلة والعودة للقراءة اليومية العامة.',
            deleted: Boolean(deleted),
        });
    } catch (error) {
        return next(error);
    }
});

router.delete('/featured-verse', auth, adminOnly, async (req, res, next) => {
    if (!isGlobalAdmin(req.user)) return res.status(403).json({ message: 'هذا الإجراء متاح للأدمن العام فقط.' });
    try {
        const requestedGrade = typeof req.query?.grade === 'string' ? req.query.grade.trim() : '';
        if (!requestedGrade || !gradeIds.has(requestedGrade)) {
            return res.status(422).json({ message: 'اختر مرحلة صالحة لإلغاء تخصيصها.' });
        }
        const deleted = await FeaturedVerse.findOneAndDelete({ key: scopedContentKey(requestedGrade) }).lean();
        invalidateScopedCache('verse:');
        return res.json({
            message: 'تم إلغاء تخصيص المرحلة والعودة لآية اليوم العامة.',
            deleted: Boolean(deleted),
        });
    } catch (error) {
        return next(error);
    }
});

router.put('/featured-verse', auth, adminOnly, broadcastWriteRateLimit, async (req, res, next) => {
    if (!isGlobalAdmin(req.user)) return res.status(403).json({ message: 'Only the public administrator can edit the shared featured verse.' });
    try {
        const requestedGrade = typeof req.body?.grade === 'string' ? req.body.grade.trim() : '';
        if (requestedGrade && !gradeIds.has(requestedGrade)) {
            return res.status(422).json({ message: 'Choose a valid grade.' });
        }
        const targetGrade = requestedGrade || null;
        const targetKey = scopedContentKey(targetGrade);
        const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
        const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim() : '';
        const requestIdInput = typeof req.body?.requestId === 'string' ? req.body.requestId.trim() : '';
        const requestId = requestIdInput || crypto.randomUUID();
        if (!text || text.length > 1200 || !reference || reference.length > 160) {
            return res.status(422).json({ message: 'Enter a verse (up to 1200 characters) and its reference (up to 160 characters).' });
        }
        if (requestIdInput && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
            return res.status(422).json({ message: 'A valid update request ID is required.' });
        }

        const priorEvent = await VerseUpdateEvent.findOne({ requestId }).lean();
        if (priorEvent) {
            if (priorEvent.text !== text || priorEvent.reference !== reference || (priorEvent.grade || null) !== targetGrade) {
                return res.status(409).json({ message: 'This update request ID was already used for different content.' });
            }
            return res.json({ message: 'The featured verse was already updated.', data: {
                text: priorEvent.text,
                reference: priorEvent.reference,
                grade: priorEvent.grade || null,
                updatedAt: priorEvent.updatedAt,
            } });
        }

        const session = await mongoose.startSession();
        let savedVerse;
        let verseChanged = false;
        try {
            await session.withTransaction(async () => {
                const current = await FeaturedVerse.findOne({ key: targetKey }).session(session).lean();
                if (current?.text === text && current?.reference === reference) {
                    savedVerse = {
                        text: current.text,
                        reference: current.reference,
                        grade: current.grade || targetGrade,
                        updatedAt: current.updatedAt,
                    };
                    await VerseUpdateEvent.create([{
                        requestId,
                        grade: targetGrade,
                        title: 'The featured ayah was updated',
                        text: current.text,
                        reference: current.reference,
                        deepLink: 'eltorcoptic://featured-verse',
                        updatedAt: current.updatedAt,
                        notify: false,
                    }], { session });
                    return;
                }
                invalidateScopedCache('verse:'); const verse = await FeaturedVerse.findOneAndUpdate(
                    { key: targetKey },
                    { $set: { grade: targetGrade, text, reference, updatedBy: req.user._id } },
                    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true, session },
                ).select('text reference grade updatedAt').lean();
                verseChanged = true;
                await VerseUpdateEvent.create([{
                    requestId,
                    grade: targetGrade,
                    title: 'The featured ayah was updated',
                    text: verse.text,
                    reference: verse.reference,
                    deepLink: 'eltorcoptic://featured-verse',
                    updatedAt: verse.updatedAt,
                }], { session });
                savedVerse = verse;
            });
        } catch (error) {
            if (error?.code === 11000) {
                const existing = await VerseUpdateEvent.findOne({ requestId }).lean();
                if (existing?.text === text && existing?.reference === reference && (existing.grade || null) === targetGrade) {
                    return res.json({ message: 'The featured verse was already updated.', data: {
                        text: existing.text,
                        reference: existing.reference,
                        grade: existing.grade || null,
                        updatedAt: existing.updatedAt,
                    } });
                }
            }
            throw error;
        } finally {
            await session.endSession();
        }
        if (verseChanged) {
            try {
                await sendFeaturedVerseUpdate(savedVerse);
            } catch (pushError) {
                console.error('Featured ayah push delivery failed:', pushError.message);
            }
        }
        return res.json({ message: 'The featured verse was updated.', data: savedVerse });
    } catch (error) {
        return next(error);
    }
});

router.get('/notifications', auth, async (req, res, next) => {
    try {
        if (req.user?.notificationPreferences?.verseUpdates === false) return res.json({ data: [] });
        const filter = { notify: true };
        if (!isGlobalAdmin(req.user)) {
            const allowedGrades = [];
            if (req.user.grade && gradeIds.has(req.user.grade)) {
                allowedGrades.push(req.user.grade);
            }
            const uniqueGrades = [...new Set(allowedGrades)];
            filter.$or = [
                { grade: null },
                { grade: { $exists: false } },
                ...(uniqueGrades.length ? [{ grade: { $in: uniqueGrades } }] : []),
            ];
        }
        const paginationRequested = req.query.page !== undefined || req.query.limit !== undefined;
        const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
        const limit = Math.max(1, Math.min(50, Number.parseInt(req.query.limit, 10) || 20));
        let query = VerseUpdateEvent.find(filter)
            .select('title text reference grade deepLink updatedAt createdAt')
            .sort({ createdAt: -1, _id: -1 });
        query = paginationRequested ? query.skip((page - 1) * limit).limit(limit + 1) : query.limit(50);
        const events = await query.lean();
        if (!paginationRequested) return res.json({ data: events });
        const hasMore = events.length > limit;
        return res.json({
            data: events.slice(0, limit),
            pagination: { page, limit, hasMore },
        });
    } catch (error) {
        return next(error);
    }
});

router.get('/notification-preferences', auth, async (req, res, next) => {
    try {
        return res.json({ data: { verseUpdates: req.user?.notificationPreferences?.verseUpdates !== false } });
    } catch (error) {
        return next(error);
    }
});

router.patch('/notification-preferences', auth, async (req, res, next) => {
    if (typeof req.body?.verseUpdates !== 'boolean') {
        return res.status(422).json({ message: 'Choose whether to receive featured ayah updates.' });
    }
    try {
        const user = await User.findByIdAndUpdate(
            req.user._id,
            { $set: { 'notificationPreferences.verseUpdates': req.body.verseUpdates } },
            { returnDocument: 'after', runValidators: true },
        ).select('notificationPreferences').lean();
        return res.json({ data: { verseUpdates: user?.notificationPreferences?.verseUpdates !== false } });
    } catch (error) {
        return next(error);
    }
});

router.post('/push-token', auth, pushTokenRateLimit, async (req, res, next) => {
    if (req.user.role === 'student' && !req.user.assignedAdmin) {
        return res.status(403).json({ message: 'Account pending administrator approval.' });
    }
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!/^[A-Za-z0-9:_-]{64,512}$/.test(token)) {
        return res.status(422).json({ message: 'A valid phone notification token is required.' });
    }
    try {
        await User.updateOne({ _id: req.user._id }, { $pull: { pushTokens: token } });
        await User.updateOne({ _id: req.user._id }, { $push: { pushTokens: { $each: [token], $slice: -5 } } });
        return res.json({ message: 'Phone notifications are enabled for this device.' });
    } catch (error) {
        return next(error);
    }
});

router.delete('/push-token', auth, pushTokenRateLimit, async (req, res, next) => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token || token.length > 4096) {
        return res.status(422).json({ message: 'A valid phone notification token is required.' });
    }
    try {
        await User.updateOne({ _id: req.user._id }, { $pull: { pushTokens: token } });
        return res.json({ message: 'Phone notifications were disabled for this device.' });
    } catch (error) {
        return next(error);
    }
});

router.post('/push-fid', auth, pushTokenRateLimit, async (req, res, next) => {
    if (req.user.role === 'student' && !req.user.assignedAdmin) {
        return res.status(403).json({ message: 'Account pending administrator approval.' });
    }
    const fid = typeof req.body?.fid === 'string' ? req.body.fid.trim() : '';
    if (!/^[A-Za-z0-9:_-]{20,512}$/.test(fid)) {
        return res.status(422).json({ message: 'A valid phone notification installation ID is required.' });
    }
    try {
        await User.updateOne({ _id: req.user._id }, { $pull: { pushFids: fid } });
        await User.updateOne({ _id: req.user._id }, { $push: { pushFids: { $each: [fid], $slice: -5 } } });
        return res.json({ message: 'Phone notifications are enabled for this device.' });
    } catch (error) {
        return next(error);
    }
});

router.delete('/push-fid', auth, pushTokenRateLimit, async (req, res, next) => {
    const fid = typeof req.body?.fid === 'string' ? req.body.fid.trim() : '';
    if (!fid || fid.length > 4096) {
        return res.status(422).json({ message: 'A valid phone notification installation ID is required.' });
    }
    try {
        await User.updateOne({ _id: req.user._id }, { $pull: { pushFids: fid } });
        return res.json({ message: 'Phone notifications were disabled for this device.' });
    } catch (error) {
        return next(error);
    }
});

router.get('/students', auth, adminOnly, async (req, res, next) => {
    try {
        const paginationRequested = req.query.page !== undefined || req.query.limit !== undefined;
        const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
        const limit = Math.max(1, Math.min(200, Number.parseInt(req.query.limit, 10) || 50));
        let query = User.find(studentScope(req.user))
            .select('-password -pushTokens -pushFids +nationalId')
            .sort({ name: 1 });
        query = paginationRequested ? query.skip((page - 1) * limit).limit(limit + 1) : query.limit(500);
        const students = await query.lean();
        if (!paginationRequested) {
            return res.json({ data: students.map((student) => sanitizeUser(student, { includeNationalId: true })) });
        }
        const hasMore = students.length > limit;
        return res.json({
            data: students.slice(0, limit).map((student) => sanitizeUser(student, { includeNationalId: true })),
            pagination: { page, limit, hasMore },
        });
    } catch (error) {
        return next(error);
    }
});

router.get('/students/unassigned', auth, adminOnly, async (req, res, next) => {
    try {
        const students = await User.find({ ...pendingStudentScope(req.user), assignedAdmin: null })
            .select('-password -pushTokens -pushFids +nationalId')
            .sort({ createdAt: -1 })
            .limit(200)
            .lean();
        return res.json({ data: students.map((student) => sanitizeUser(student, { includeNationalId: true })) });
    } catch (error) {
        return next(error);
    }
});

router.get('/students/:id', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Student not found.' });
        const query = isGlobalAdmin(req.user)
            ? { _id: req.params.id, role: 'student' }
            : {
                _id: req.params.id,
                role: 'student',
                $or: [
                    studentScope(req.user),
                    { ...pendingStudentScope(req.user), assignedAdmin: null },
                ],
            };
        const student = await User.findOne(query)
            .select('-password -pushTokens -pushFids +nationalId')
            .lean();
        if (!student) return res.status(404).json({ message: 'Student not found.' });
        return res.json({ data: sanitizeUser(student, { includeNationalId: true }) });
    } catch (error) {
        return next(error);
    }
});

router.post('/students/:id/reject', auth, adminOnly, async (req, res, next) => {
    let session;
    let deletedStudentId = '';
    let blobUrls = [];
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Student not found.' });
        session = await mongoose.startSession();
        await session.withTransaction(async () => {
            const student = await User.findOne({
                _id: req.params.id,
                ...pendingStudentScope(req.user),
                assignedAdmin: null,
            }).select('_id').session(session);
            if (!student) return;

            const userId = student._id;
            ({ blobUrls = [] } = await deleteUserCascade(userId, 'student', session) || {});
            deletedStudentId = String(userId);
        });
        if (!deletedStudentId) {
            return res.status(409).json({ message: 'This student is already assigned, rejected, or outside your management scope.' });
        }
        if (blobUrls.length) {
            await cleanupCascadeBlobs(blobUrls);
        }
        return res.json({ message: 'Student registration rejected and the account with its personal records was deleted.', id: deletedStudentId });
    } catch (error) {
        return next(error);
    } finally {
        if (session) await session.endSession();
    }
});

const deleteStudentHandler = async (req, res, next) => {
    let session;
    let deletedStudentId = '';
    let blobUrls = [];
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'User not found.' });
        session = await mongoose.startSession();
        await session.withTransaction(async () => {
            const query = { _id: req.params.id };
            if (!isGlobalAdmin(req.user)) {
                query.role = 'student';
                query.$or = [
                    studentScope(req.user),
                    { ...pendingStudentScope(req.user), assignedAdmin: null },
                ];
            } else {
                if (String(req.user._id) === String(req.params.id)) {
                    throw new Error('SELF_DELETE');
                }
            }
            const targetUser = await User.findOne(query).session(session);
            if (!targetUser) return;

            if (isAdmin(targetUser)) {
                throw new Error('USE_ADMIN_DELETE');
            }

            const userId = targetUser._id;
            ({ blobUrls = [] } = await deleteUserCascade(userId, targetUser.role, session) || {});
            deletedStudentId = String(userId);
        });

        if (!deletedStudentId) {
            return res.status(404).json({ message: 'User not found or outside your management scope.' });
        }
        if (blobUrls.length) {
            await cleanupCascadeBlobs(blobUrls);
        }
        return res.json({ message: 'User and associated personal records were deleted.', id: deletedStudentId });
    } catch (error) {
        if (error.message === 'SELF_DELETE') {
            return res.status(403).json({ message: 'You cannot delete your own account from here.' });
        }
        if (error.message === 'USE_ADMIN_DELETE') {
            return res.status(409).json({ message: 'Administrator accounts must be deleted through the administrators endpoint.' });
        }
        return next(error);
    } finally {
        if (session) await session.endSession();
    }
};

router.delete('/students/:id', auth, adminOnly, deleteStudentHandler);
router.delete('/users/:id', auth, adminOnly, deleteStudentHandler);

router.patch('/students/:id', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Student not found.' });
        const student = await User.findOne({ _id: req.params.id, ...studentScope(req.user) }).select('+nationalId');
        if (!student) return res.status(404).json({ message: 'Student not found.' });
        const previousGuardianPhone = student.guardianPhone || '';

        for (const [field, max] of [['fatherName', 120], ['confessionFather', 160], ['address', 500]]) {
            if (req.body?.[field] !== undefined) {
                if (typeof req.body[field] !== 'string') {
                    return res.status(422).json({ message: `${field} must be text.` });
                }
                const trimmed = req.body[field].trim();
                if (trimmed.length > max) {
                    return res.status(422).json({ message: `${field} must be ${max} characters or fewer.` });
                }
                student[field] = trimmed;
            }
        }
        if (req.body?.birthDate !== undefined) {
            if (typeof req.body.birthDate !== 'string' || req.body.birthDate.trim().length === 0 || Number.isNaN(Date.parse(req.body.birthDate)) || new Date(req.body.birthDate) > new Date()) {
                return res.status(422).json({ message: 'A valid birth date in the past is required.' });
            }
            student.birthDate = new Date(req.body.birthDate);
        }
        if (req.body?.gender !== undefined) {
            if (!['male', 'female'].includes(req.body.gender)) {
                return res.status(422).json({ message: 'Gender must be male or female.' });
            }
            student.gender = req.body.gender;
        }
        if (req.body?.isDeacon !== undefined) {
            if (typeof req.body.isDeacon !== 'boolean') {
                return res.status(422).json({ message: 'isDeacon must be a boolean.' });
            }
            student.isDeacon = req.body.isDeacon;
        }
        for (const field of ['academicYear', 'college', 'country', 'governorate', 'city']) {
            if (req.body?.[field] !== undefined) {
                if (typeof req.body[field] !== 'string') {
                    return res.status(422).json({ message: 'Study details must be text.' });
                }
                student[field] = req.body[field].trim();
            }
        }
        if (req.body?.grade !== undefined) {
            const grade = String(req.body.grade || '');
            const scopeChanged = grade !== student.grade;
            if (!gradeIds.has(grade)) return res.status(422).json({ message: 'Choose a valid study grade.' });
            if (isGradeAdminRole(req.user.role) && grade !== req.user.grade) {
                return res.status(403).json({ message: 'You can only assign students within your grade.' });
            }
            student.grade = grade;
            if (scopeChanged) {
                const gradeAdmins = await User.find({ role: { $in: gradeAdminRoles }, grade, isActive: true })
                    .select('_id')
                    .lean();
                student.assignedAdmin = gradeAdmins[0]?._id
                    || student.assignedAdmin
                    || req.user._id;
            }
        }
        const studyDetailsTouched = ['academicYear', 'college', 'country', 'governorate', 'city'].some((field) => req.body?.[field] !== undefined);
        const movedToHigherEducation = req.body?.grade !== undefined && isHigherEducationGrade(student.grade);
        if (studyDetailsTouched || movedToHigherEducation) {
            student.academicYear = String(student.academicYear || '').trim();
            student.college = String(student.college || '').trim();
            student.country = String(student.country || '').trim();
            student.governorate = String(student.governorate || '').trim();
            student.city = String(student.city || '').trim();
            if (student.academicYear.length > 80 || student.college.length > 160 || student.country.length > 100 || student.governorate.length > 100 || student.city.length > 100) {
                return res.status(422).json({ message: 'Study details are too long.' });
            }
            if (isHigherEducationGrade(student.grade) && (!student.academicYear || !student.college || student.country !== egyptCountryName)) {
                return res.status(422).json({ message: 'Academic year, college, and an Egyptian residence are required for university students.' });
            }
            if (isHigherEducationGrade(student.grade) && !egyptGovernorates.has(student.governorate)) {
                return res.status(422).json({ message: 'Choose a valid Egyptian governorate.' });
            }
            if (isHigherEducationGrade(student.grade) && !egyptPlacesByGovernorate.get(student.governorate)?.has(student.city)) {
                return res.status(422).json({ message: 'Choose a valid locality in that governorate.' });
            }
        }
        if (req.body?.grade !== undefined && !isHigherEducationGrade(student.grade)) {
            student.academicYear = null;
            student.college = null;
            student.country = null;
            student.governorate = null;
            student.city = null;
        }
        const email = req.body?.email === undefined
            ? undefined
            : typeof req.body.email === 'string'
                ? req.body.email.trim().toLowerCase()
                : req.body.email == null ? '' : String(req.body.email).trim().toLowerCase();
        if (email !== undefined && !validEmail(email)) {
            return res.status(422).json({ message: 'Email must be a valid address without spaces.' });
        }
        if (email !== undefined) student.email = email || undefined;
        if (req.body?.interests !== undefined) {
            student.interests = String(req.body.interests || '').trim();
            if (student.interests.length > 500) return res.status(422).json({ message: 'Interests must be 500 characters or fewer.' });
        }
        for (const field of ['phone', 'guardianPhone', 'whatsappNumber']) {
            if (req.body?.[field] === undefined) continue;
            const normalized = normalizePhone(req.body[field]);
            if ((field === 'phone' || field === 'guardianPhone') && !normalized) {
                return res.status(422).json({ message: `${field} is required and cannot be empty.` });
            }
            if (normalized && !validPhone(normalized)) {
                return res.status(422).json({ message: `${field} must use international phone format.` });
            }
            student[field] = normalized || '';
        }
        if (req.body?.nationalId !== undefined) {
            if (typeof req.body.nationalId !== 'string' || !/^\d{14}$/.test(req.body.nationalId.trim())) {
                return res.status(422).json({ message: 'National ID must contain 14 digits.' });
            }
            student.nationalId = req.body.nationalId.trim();
        }
        if (req.body?.name !== undefined) {
            if (!hasFourPartName(req.body.name)) {
                return res.status(422).json({ message: 'Please enter the student full four-part name.' });
            }
            student.name = req.body.name.trim().replace(/\s+/g, ' ');
        }
        if (req.body?.password !== undefined) {
            if (typeof req.body.password !== 'string' || req.body.password.length < 8 || req.body.password.length > 256) {
                return res.status(422).json({ message: 'Password must contain between 8 and 256 characters.' });
            }
            student.password = await hashPassword(req.body.password);
            student.sessionVersion = Number(student.sessionVersion || 0) + 1;
        }
        await student.save();
        return res.json({ message: 'تم تحديث بيانات المخدوم.', user: sanitizeUser(student) });
    } catch (error) {
        if (error?.code === 11000) return res.status(409).json({ message: 'Email, phone, or login name is already in use.' });
        return next(error);
    }
});

router.post('/students/:id/assign', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Student not found.' });
        const student = await User.findOne({
            _id: req.params.id,
            ...pendingStudentScope(req.user),
            assignedAdmin: null,
        });
        if (!student) return res.status(409).json({ message: 'This student is already assigned or outside your management scope.' });
        const grade = String(req.body?.grade || student.grade || '');
        if (!gradeIds.has(grade)) return res.status(422).json({ message: 'The student needs a valid study stage before assignment.' });
        if (isGradeAdminRole(req.user.role) && grade !== req.user.grade) {
            return res.status(403).json({ message: 'You can only assign students within your grade.' });
        }
        student.grade = grade;

        const updated = await User.findOneAndUpdate(
            { _id: student._id, ...pendingStudentScope(req.user), assignedAdmin: null },
            { $set: { grade, assignedAdmin: req.user._id } },
            { returnDocument: 'after', runValidators: true },
        );
        if (!updated) {
            return res.status(409).json({ message: 'تم قبول هذا المخدوم مسبقاً أو أنه خارج نطاق إدارتك.' });
        }
        return res.json({
            message: 'تم قبول تسجيل المخدوم بنجاح.',
            user: sanitizeUser(updated),
        });
    } catch (error) {
        return next(error);
    }
});

router.get('/ministry/posts', auth, async (req, res, next) => {
    try {
        const type = req.query.type;
        if (type && !postTypes.has(type)) return res.status(422).json({ message: 'Unknown ministry content type.' });
        const includeUnpublished = req.query.includeUnpublished === '1';
        if (req.query.includeUnpublished !== undefined && !includeUnpublished) {
            return res.status(422).json({ message: 'The unpublished filter must be 1.' });
        }
        if (includeUnpublished && (!isAdmin(req.user) || !['liturgy', 'trip'].includes(type))) {
            return res.status(403).json({ message: 'Only admins can view archived liturgies.' });
        }
        const upcomingOnly = req.query.upcoming === '1';
        if (req.query.upcoming !== undefined && !upcomingOnly) {
            return res.status(422).json({ message: 'The upcoming filter must be 1.' });
        }
        if (upcomingOnly && type !== 'liturgy') {
            return res.status(422).json({ message: 'Upcoming filtering is only available for liturgies.' });
        }
        const paginationRequested = req.query.page !== undefined || req.query.limit !== undefined || upcomingOnly;
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 18);
        if (paginationRequested && (!Number.isInteger(page) || page < 1 || page > 1000
            || !Number.isInteger(limit) || limit < 1 || limit > 30)) {
            return res.status(422).json({ message: 'Page must be 1–1000 and limit must be 1–30.' });
        }
        const filter = { published: true };
        if (type) filter.type = type;
        if (upcomingOnly) {
            const now = new Date();
            filter.$and = [{
                $or: [
                    { liturgyType: 'permanent' },
                    { liturgyType: { $exists: false }, eventAt: { $exists: false } },
                    { liturgyType: 'temporary', eventAt: { $gte: now } },
                    { liturgyType: { $exists: false }, eventAt: { $gte: now } },
                ],
            }];
        }
        if (isAdmin(req.user)) {
            if (type === 'trip') delete filter.published;
            if (type === 'liturgy' && includeUnpublished) delete filter.published;
            if (isGlobalAdmin(req.user)) {
                if (req.query.grade !== undefined) {
                    const grade = String(req.query.grade || '');
                    if (grade && !gradeIds.has(grade)) return res.status(422).json({ message: 'اختر مرحلة دراسية صالحة.' });
                    filter.grade = grade || null;
                }
            } else {
                applyAdminScope(filter, req.user);
            }
        } else {
            const students = req.user.assignedAdmin ? [req.user] : [];
            const studentIds = students.map((student) => student._id);
            if (type === 'trip') {
                filter.$and ||= [];
                filter.$and.push({
                    $or: [
                        { $and: [{ assignToGroup: { $ne: false } }, audienceForStudents(students)] },
                        { assignedStudents: { $in: studentIds } },
                    ],
                });
            } else {
                filter.$and ||= [];
                filter.$and.push(audienceForStudents(students));
            }
        }
        if (type === 'liturgy' && !includeUnpublished) {
            filter.$and ||= [];
            filter.$and.push({
                $or: [
                    { liturgyType: 'permanent' },
                    { liturgyType: { $exists: false }, eventAt: { $exists: false } },
                    { liturgyType: 'temporary', endAt: { $gt: new Date() } },
                    { liturgyType: 'temporary', endAt: { $exists: false }, autoDeleteAt: { $gt: new Date() } },
                    { liturgyType: { $exists: false }, eventAt: { $exists: true }, endAt: { $gt: new Date() } },
                    { liturgyType: { $exists: false }, eventAt: { $exists: true }, endAt: { $exists: false }, autoDeleteAt: { $gt: new Date() } },
                ],
            });
        }
        let postsQuery = MinistryPost.find(filter).sort(upcomingOnly
            ? { eventAt: 1, _id: 1 }
            : { createdAt: -1, _id: -1 });
        if (upcomingOnly) {
            postsQuery = postsQuery.limit(200);
        } else if (paginationRequested) {
            postsQuery = postsQuery.skip((page - 1) * limit).limit(limit + 1);
        } else {
            postsQuery = postsQuery.limit(200);
        }
        const results = await postsQuery.lean();
        const normalizedResults = type === 'liturgy' ? results.map((post) => {
            const isPermanent = post.liturgyType === 'permanent' || (!post.liturgyType && !post.eventAt);
            return isPermanent ? { ...post, dayOfWeek: post.dayOfWeek || 'friday' } : post;
        }) : results;
        if (!paginationRequested) return res.json({ data: normalizedResults });

        let orderedResults = normalizedResults;
        if (upcomingOnly) {
            const now = new Date();
            orderedResults = normalizedResults
                .map((post) => ({ post, offset: nextLiturgyOffsetMinutes(post, now) }))
                .sort((a, b) => a.offset - b.offset)
                .map(({ post }) => post);
        }
        const startIndex = upcomingOnly ? (page - 1) * limit : 0;
        const hasMore = orderedResults.length > startIndex + limit;
        return res.json({
            data: orderedResults.slice(startIndex, startIndex + limit),
            pagination: { page, limit, hasMore },
        });
    } catch (error) {
        return next(error);
    }
});

router.post('/ministry/posts', auth, adminOnly, async (req, res, next) => {
    try {
        const { type, title, body, mediaUrl, mediaKind = 'image', eventAt, published } = req.body || {};
        if (!postTypes.has(type) || typeof title !== 'string' || !title.trim()) {
            return res.status(422).json({ message: 'A supported content type and title are required.' });
        }
        if (eventAt != null && eventAt !== '' && (typeof eventAt !== 'string' || Number.isNaN(Date.parse(eventAt)))) {
            return res.status(422).json({ message: 'Event date must be valid.' });
        }
        if (!await validMediaUrl(mediaUrl, req)) {
            return res.status(422).json({ message: 'يرجى رفع الملف من خلال المنصة.' });
        }
        if (!['image', 'pdf'].includes(mediaKind)) {
            return res.status(422).json({ message: 'نوع المرفق المسموح هو صورة أو ملف PDF فقط.' });
        }
        const audience = await validAudience(req.user, req.body || {});
        if (audience.error) return res.status(422).json({ message: audience.error });
        const liturgySchedule = type === 'liturgy' ? readLiturgySchedule(req.body || {}) : null;
        if (liturgySchedule?.error) return res.status(422).json({ message: liturgySchedule.error });
        const feeAmount = type === 'trip' ? Number(req.body?.feeAmount ?? 0) : 0;
        if (!Number.isFinite(feeAmount) || feeAmount < 0 || feeAmount > 1000000) {
            return res.status(422).json({ message: 'Trip fee must be a non-negative amount.' });
        }
        const assignToGroup = req.body?.assignToGroup !== false;
        const assignedStudents = !assignToGroup && Array.isArray(req.body?.studentIds)
            ? [...new Set(req.body.studentIds.map(String))]
            : [];
        if (type === 'trip' && !assignToGroup && (!assignedStudents.length || assignedStudents.length > 200)) {
            return res.status(422).json({ message: 'Select 1 to 200 students or assign the trip to the group.' });
        }
        if (type === 'trip') {
            if (assignedStudents.some((id) => !objectId(id))) {
                return res.status(422).json({ message: 'Every studentId must be valid.' });
            }
            if (assignedStudents.length) {
                const targetedStudents = await User.find({ _id: { $in: assignedStudents }, ...studentScope(req.user) })
                    .select('_id grade').lean();
                if (targetedStudents.length !== assignedStudents.length) {
                    return res.status(422).json({ message: 'يجب أن تكون كل الحسابات المختارة لمخدومين مقبولين.' });
                }
                if (audience.grade && targetedStudents.some((student) => student.grade !== audience.grade)) {
                    return res.status(422).json({ message: 'يجب أن ينتمي المخدومون المختارون إلى مرحلة الرحلة.' });
                }
            }
        }
        const normalizedMediaUrl = typeof mediaUrl === 'string' ? mediaUrl.trim() : '';
        const post = await MinistryPost.create({
            type,
            title: title.trim(),
            body: typeof body === 'string' ? body : '',
            mediaUrl: normalizedMediaUrl,
            mediaAssetId: extractOwnedMediaAssetId(normalizedMediaUrl, req) || null,
            mediaKind,
            audienceMode: audience.grade ? 'grade' : 'shared',
            grade: audience.grade,
            eventAt: type === 'liturgy' ? liturgySchedule.eventAt : (eventAt || undefined),
            ...(type === 'liturgy' ? liturgySchedule : {}),
            feeAmount,
            assignToGroup: type === 'trip' ? assignToGroup : true,
            assignedStudents: type === 'trip' && !assignToGroup ? assignedStudents : [],
            published: published !== false,
            admin: req.user._id,
        });
        return res.status(201).json({ message: 'Content created.', data: post });
    } catch (error) {
        return next(error);
    }
});

router.patch('/ministry/posts/:id', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Content not found.' });
        const post = await MinistryPost.findOne({ _id: req.params.id, ...adminScope(req.user) });
        if (!post) return res.status(404).json({ message: 'Content not found.' });
        if (post.type === 'trip' && req.body?.type !== undefined && req.body.type !== 'trip') {
            return res.status(422).json({ message: 'A trip cannot be changed into another content type.' });
        }
        const previousMediaUrl = post.mediaUrl;
        if (req.body?.title !== undefined) {
            if (typeof req.body.title !== 'string' || !req.body.title.trim() || req.body.title.trim().length > 200) {
                return res.status(422).json({ message: 'Title must be a non-empty string up to 200 characters.' });
            }
            post.title = req.body.title.trim();
        }
        if (req.body?.body !== undefined) {
            if (typeof req.body.body !== 'string' || req.body.body.length > 20000) {
                return res.status(422).json({ message: 'Body must be text up to 20000 characters.' });
            }
            post.body = req.body.body;
        }
        if (req.body?.published !== undefined) {
            if (typeof req.body.published !== 'boolean') {
                return res.status(422).json({ message: 'Published must be a boolean.' });
            }
            post.published = req.body.published;
        }
        if (req.body?.mediaUrl !== undefined) {
            if (req.body.mediaUrl !== null && typeof req.body.mediaUrl !== 'string') {
                return res.status(422).json({ message: 'Media URL must use HTTPS.' });
            }
            post.mediaUrl = typeof req.body.mediaUrl === 'string' ? req.body.mediaUrl.trim() : '';
        }
        if (req.body?.eventAt !== undefined && post.type !== 'liturgy') {
            if (req.body.eventAt != null && req.body.eventAt !== ''
                && (typeof req.body.eventAt !== 'string' || Number.isNaN(Date.parse(req.body.eventAt)))) {
                return res.status(422).json({ message: 'Event date must be valid.' });
            }
            post.eventAt = req.body.eventAt || undefined;
        }
        if (req.body?.mediaKind !== undefined) {
            if (!['image', 'pdf'].includes(req.body.mediaKind)) {
                return res.status(422).json({ message: 'نوع المرفق المسموح هو صورة أو ملف PDF فقط.' });
            }
            post.mediaKind = req.body.mediaKind;
        }
        if (req.body?.type !== undefined) {
            if (!postTypes.has(req.body.type)) return res.status(422).json({ message: 'Unknown ministry content type.' });
            post.type = req.body.type;
        }
        if (req.body?.grade !== undefined) {
            const audience = await validAudience(req.user, {
                grade: req.body.grade === undefined ? post.grade : req.body.grade,
            });
            if (audience.error) return res.status(422).json({ message: audience.error });
            post.grade = audience.grade;
            post.audienceMode = audience.grade ? 'grade' : 'shared';
        }
        const liturgyScheduleSubmitted = ['liturgyType', 'dayOfWeek', 'startTime', 'endTime', 'startAt', 'endAt', 'autoDeleteAt'].some((key) => req.body?.[key] !== undefined);
        if (post.type === 'liturgy' && (liturgyScheduleSubmitted || req.body?.type === 'liturgy')) {
            const liturgySchedule = readLiturgySchedule(req.body || {}, post);
            if (liturgySchedule.error) return res.status(422).json({ message: liturgySchedule.error });
            Object.assign(post, liturgySchedule);
            post.published = liturgySchedule.liturgyType === 'permanent'
                || liturgySchedule.autoDeleteAt > new Date();
        } else if (post.type !== 'liturgy') {
            post.liturgyType = undefined;
            post.dayOfWeek = undefined;
            post.startTime = undefined;
            post.endTime = undefined;
            post.startAt = undefined;
            post.endAt = undefined;
            post.autoDeleteAt = undefined;
            post.expiredAt = undefined;
        }
        if (req.body?.feeAmount !== undefined) {
            const feeAmount = Number(req.body.feeAmount);
            if (!Number.isFinite(feeAmount) || feeAmount < 0 || feeAmount > 1000000) {
                return res.status(422).json({ message: 'Trip fee must be a non-negative amount.' });
            }
            post.feeAmount = feeAmount;
        }
        if (post.type === 'trip' && req.body?.assignToGroup !== undefined) {
            if (typeof req.body.assignToGroup !== 'boolean') {
                return res.status(422).json({ message: 'Trip audience selection is invalid.' });
            }
            post.assignToGroup = req.body.assignToGroup;
        }
        if (post.type === 'trip' && req.body?.studentIds !== undefined) {
            if (!Array.isArray(req.body.studentIds) || req.body.studentIds.length > 200) {
                return res.status(422).json({ message: 'Select up to 200 students.' });
            }
            const studentIds = [...new Set(req.body.studentIds.map(String))];
            if (studentIds.some((id) => !objectId(id))) {
                return res.status(422).json({ message: 'Every studentId must be valid.' });
            }
            const studentCount = studentIds.length
                ? await User.countDocuments({ _id: { $in: studentIds }, ...studentScope(req.user) })
                : 0;
            if (studentCount !== studentIds.length) {
                return res.status(422).json({ message: 'Every selected account must be a student.' });
            }
            post.assignedStudents = studentIds;
        }
        if (post.type === 'trip' && post.assignToGroup === true) {
            post.assignedStudents = [];
        }
        if (post.type === 'trip' && post.assignToGroup === false && !post.assignedStudents.length) {
            return res.status(422).json({ message: 'Select at least one student for this trip.' });
        }
        if (post.type === 'trip' && post.grade && post.assignedStudents.length) {
            const matchingTargets = await User.countDocuments({
                _id: { $in: post.assignedStudents },
                role: 'student',
                grade: post.grade,
            });
            if (matchingTargets !== post.assignedStudents.length) {
                return res.status(422).json({ message: 'يجب أن ينتمي المخدومون المختارون إلى مرحلة الرحلة.' });
            }
        }
        if (req.body?.mediaUrl !== undefined && post.mediaUrl !== previousMediaUrl && !await validMediaUrl(post.mediaUrl, req)) {
            return res.status(422).json({ message: 'Media URL must use HTTPS.' });
        }
        if (req.body?.mediaUrl !== undefined) {
            post.mediaAssetId = extractOwnedMediaAssetId(post.mediaUrl, req) || null;
        }
        await post.save();
        if (previousMediaUrl && post.mediaUrl !== previousMediaUrl) {
            const previousAssetId = extractOwnedMediaAssetId(previousMediaUrl, req);
            if (previousAssetId) {
                const stillReferenced = await MinistryPost.exists({
                    $or: [
                        { mediaAssetId: previousAssetId },
                        { mediaUrl: new RegExp(`^${escapeRegex(mediaAssetUrl(req, previousAssetId))}/?$`, 'i') },
                    ],
                });
                if (!stillReferenced) {
                    const ownerFilter = isGlobalAdmin(req.user) ? {} : { owner: req.user._id };
                    const oldAsset = await PhotoAsset.findOneAndDelete({ _id: previousAssetId, ...ownerFilter }).lean();
                    if (oldAsset?.blobUrl) {
                        await deleteBlob(oldAsset.blobUrl).catch(() => {});
                    }
                }
            }
        }
        return res.json({ message: 'Content updated.', data: post });
    } catch (error) {
        return next(error);
    }
});

router.delete('/ministry/posts/:id', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Content not found.' });
        let post = null;
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                post = await MinistryPost.findOneAndDelete({ _id: req.params.id, ...adminScope(req.user) }, { session });
                if (!post) return;
                if (post.type === 'trip') await TripRegistration.deleteMany({ trip: post._id }, { session });
            });
        } finally {
            await session.endSession();
        }
        if (!post) return res.status(404).json({ message: 'Content not found.' });
        const assetId = post.mediaAssetId ? String(post.mediaAssetId) : extractOwnedMediaAssetId(post.mediaUrl, req);
        if (assetId) {
            const stillReferenced = await MinistryPost.exists({
                $or: [
                    { mediaAssetId: assetId },
                    { mediaUrl: new RegExp(`^${escapeRegex(mediaAssetUrl(req, assetId))}/?$`, 'i') },
                ],
            });
            if (!stillReferenced) {
                const ownerFilter = isGlobalAdmin(req.user) ? {} : { owner: req.user._id };
                const asset = await PhotoAsset.findOneAndDelete({ _id: assetId, ...ownerFilter }).lean();
                if (asset?.blobUrl) {
                    await deleteBlob(asset.blobUrl).catch(() => {});
                }
            }
        }
        return res.json({ message: 'Content deleted.' });
    } catch (error) {
        return next(error);
    }
});

router.post('/trips/:id/register', auth, async (req, res, next) => {
    try {
        if (req.user.role !== 'student') {
            return res.status(403).json({ message: 'Only student accounts can register for trips.' });
        }
        if (!req.user.assignedAdmin) {
            return res.status(403).json({ message: 'Account pending administrator approval.' });
        }
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Trip not found.' });
        const trip = await MinistryPost.findOne({ _id: req.params.id, type: 'trip', published: true }).lean();
        const gradeVisible = Boolean(trip && (
            trip.audienceMode === 'shared'
            || (trip.audienceMode === 'grade' && trip.grade === req.user.grade)
        ));
        const canSeeTrip = Boolean(trip && (
            (trip.assignToGroup !== false && gradeVisible)
            || (trip.assignedStudents || []).some((studentId) => String(studentId) === String(req.user._id))
        ));
        if (!canSeeTrip) {
            return res.status(404).json({ message: 'Trip not found.' });
        }
        const existing = await TripRegistration.findOne({ trip: trip._id, student: req.user._id });
        if (existing) return res.json({ message: 'You are already registered for this trip.', data: existing });
        const registration = await TripRegistration.create({
            trip: trip._id,
            student: req.user._id,
            admin: trip.admin || req.user.assignedAdmin || null,
            amountDue: Number(trip.feeAmount) || 0,
            amountPaid: 0,
        });
        return res.status(201).json({ message: 'Trip registration received.', data: registration });
    } catch (error) {
        if (error?.code === 11000) {
            const registration = await TripRegistration.findOne({ trip: req.params.id, student: req.user._id });
            if (registration) return res.json({ message: 'You are already registered for this trip.', data: registration });
        }
        return next(error);
    }
});

router.get('/trip-registrations', auth, async (req, res, next) => {
    try {
        let filter;
        if (isAdmin(req.user)) {
            if (isGlobalAdmin(req.user)) {
                filter = {};
            } else {
                const tripIds = await MinistryPost.find({ type: 'trip', ...adminScope(req.user) }).distinct('_id');
                filter = {
                    trip: { $in: tripIds },
                    student: { $in: await getAccessibleStudentIds(req.user) },
                };
            }
        } else if (req.user.role === 'student') {
            filter = { student: req.user._id };
        } else {
            return res.status(403).json({ message: 'غير مصرح لك بعرض تسجيلات الرحلات.' });
        }
        let registrationsQuery = TripRegistration.find(filter)
            .populate('trip', 'title body eventAt feeAmount grade')
            .populate('student', 'name username phone')
            .sort({ createdAt: -1 });
        registrationsQuery = registrationsQuery.limit(1000);
        const registrations = await registrationsQuery.lean();
        return res.json({ data: registrations });
    } catch (error) {
        return next(error);
    }
});

router.patch('/trip-registrations/:id/payment', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Trip registration not found.' });
        const amountPaid = Number(req.body?.amountPaid);
        if (!Number.isFinite(amountPaid) || amountPaid < 0 || amountPaid > 1000000) {
            return res.status(422).json({ message: 'Enter a valid payment amount.' });
        }
        const registration = await TripRegistration.findById(req.params.id).populate('trip', 'grade');
        if (!registration || (!isGlobalAdmin(req.user) && registration.trip?.grade !== req.user.grade)
            || (!isGlobalAdmin(req.user) && !await User.exists({ _id: registration.student, ...studentScope(req.user) }))) {
            return res.status(404).json({ message: 'Trip registration not found.' });
        }
        if (amountPaid > registration.amountDue) {
            return res.status(422).json({ message: 'Paid amount cannot exceed the trip fee.' });
        }
        registration.amountPaid = Math.round(amountPaid * 100) / 100;
        await registration.save();
        return res.json({ message: 'Trip payment updated.', data: registration });
    } catch (error) {
        return next(error);
    }
});

router.delete('/trip-registrations/:id', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Trip registration not found.' });
        const registration = await TripRegistration.findById(req.params.id).populate('trip', 'grade');
        if (!registration || (!isGlobalAdmin(req.user) && registration.trip?.grade !== req.user.grade)
            || (!isGlobalAdmin(req.user) && !await User.exists({ _id: registration.student, ...studentScope(req.user) }))) {
            return res.status(404).json({ message: 'Trip registration not found.' });
        }
        await registration.deleteOne();
        return res.json({ message: 'Trip registration deleted.' });
    } catch (error) {
        return next(error);
    }
});

const CANONICAL_ATTENDANCE_SERVICE = 'Sunday service';

router.get('/attendance', auth, async (req, res, next) => {
    try {
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 200);
        if (!Number.isInteger(page) || page < 1 || page > 1000
            || !Number.isInteger(limit) || limit < 1 || limit > 200) {
            return res.status(422).json({ message: 'Page must be 1–1000 and limit must be 1–200.' });
        }
        const requestedDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
        let dateFilter = null;
        if (requestedDate) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
                return res.status(422).json({ message: 'صيغة التاريخ يجب أن تكون YYYY-MM-DD.' });
            }
            const start = new Date(`${requestedDate}T00:00:00.000Z`);
            if (Number.isNaN(start.getTime())) {
                return res.status(422).json({ message: 'تاريخ الحضور غير صالح.' });
            }
            const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
            dateFilter = { $gte: start, $lt: end };
        }
        let accessibleIds = isGlobalAdmin(req.user) ? null : await getAccessibleStudentIds(req.user);
        const requestedGrade = typeof req.query.grade === 'string' ? req.query.grade.trim() : '';
        if (requestedGrade && isGlobalAdmin(req.user)) {
            if (!gradeIds.has(requestedGrade)) {
                return res.status(422).json({ message: 'اختر مرحلة دراسية صالحة.' });
            }
            const gradeStudents = await User.find({
                role: 'student',
                isActive: { $ne: false },
                assignedAdmin: { $ne: null },
                grade: requestedGrade,
            }).select('_id').lean();
            accessibleIds = gradeStudents.map((s) => s._id);
        }
        const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
        if (requestedStudentId && !objectId(requestedStudentId)) {
            return res.status(422).json({ message: 'معرّف المخدوم غير صالح.' });
        }
        if (requestedStudentId && accessibleIds && !accessibleIds.some((id) => String(id) === requestedStudentId)) {
            return res.json({ data: [], pagination: { page, limit, hasMore: false } });
        }
        const matchFilter = {
            ...(requestedStudentId
                ? { student: new mongoose.Types.ObjectId(requestedStudentId) }
                : (accessibleIds
                    ? { student: { $in: accessibleIds.map((id) => new mongoose.Types.ObjectId(String(id))) } }
                    : {})),
            ...(dateFilter ? { date: dateFilter } : {}),
        };
        const skip = (page - 1) * limit;
        const rows = await Attendance.aggregate([
            { $match: matchFilter },
            { $sort: { date: -1, updatedAt: -1, createdAt: -1 } },
            {
                $group: {
                    _id: {
                        student: '$student',
                        day: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: 'UTC', onNull: '' } },
                    },
                    docId: { $first: '$_id' },
                    student: { $first: '$student' },
                    admin: { $first: '$admin' },
                    date: { $first: '$date' },
                    status: { $first: '$status' },
                    note: { $first: '$note' },
                    updatedAt: { $first: '$updatedAt' },
                    createdAt: { $first: '$createdAt' },
                },
            },
            { $sort: { date: -1, updatedAt: -1, createdAt: -1 } },
            { $skip: skip },
            { $limit: limit + 1 },
            {
                $lookup: {
                    from: User.collection.name,
                    localField: 'student',
                    foreignField: '_id',
                    as: 'studentDoc',
                    pipeline: [{ $project: { name: 1, username: 1 } }],
                },
            },
            {
                $project: {
                    _id: '$docId',
                    student: { $ifNull: [{ $arrayElemAt: ['$studentDoc', 0] }, '$student'] },
                    admin: 1,
                    date: 1,
                    status: 1,
                    note: { $ifNull: ['$note', ''] },
                },
            },
        ]);
        const hasMore = rows.length > limit;
        const pageRecords = rows.slice(0, limit).map((record) => ({
            _id: record._id,
            student: record.student,
            admin: record.admin,
            date: record.date,
            service: CANONICAL_ATTENDANCE_SERVICE,
            status: record.status,
            note: record.note || '',
        }));
        return res.json({
            data: pageRecords,
            pagination: { page, limit, hasMore },
        });
    } catch (error) {
        return next(error);
    }
});

router.get('/attendance/summary', auth, async (req, res, next) => {
    try {
        const filter = isGlobalAdmin(req.user)
            ? {}
            : { student: { $in: await getAccessibleStudentIds(req.user) } };
        const studentSummaries = await Attendance.aggregate([
            { $match: filter },
            { $sort: { updatedAt: -1, createdAt: -1 } },
            {
                $group: {
                    _id: { student: '$student', date: '$date' },
                    status: { $first: '$status' },
                },
            },
            {
                $group: {
                    _id: '$_id.student',
                    attended: {
                        $sum: {
                            $cond: [{ $in: ['$status', ['present', 'late']] }, 1, 0],
                        },
                    },
                    total: {
                        $sum: {
                            $cond: [{ $in: ['$status', ['present', 'absent', 'late']] }, 1, 0],
                        },
                    },
                },
            },
        ]);

        const percentage = (attended, total) => total ? Math.round((attended / total) * 1000) / 10 : null;
        const students = studentSummaries.map(({ _id, attended, total }) => ({
            studentId: String(_id),
            attended,
            total,
            percentage: percentage(attended, total),
        }));
        const totals = students.reduce((result, item) => ({
            attended: result.attended + item.attended,
            total: result.total + item.total,
        }), { attended: 0, total: 0 });

        return res.json({
            data: {
                overall: { ...totals, percentage: percentage(totals.attended, totals.total) },
                students,
            },
        });
    } catch (error) {
        return next(error);
    }
});

router.post('/attendance', auth, adminOnly, bulkWriteRateLimit, async (req, res, next) => {
    try {
        const entries = Array.isArray(req.body?.records) ? req.body.records : [req.body || {}];
        if (!entries.length || entries.length > 200) return res.status(422).json({ message: 'Submit 1 to 200 attendance records.' });
        const preparedMap = new Map();
        for (const item of entries) {
            if (!item || typeof item !== 'object' || Array.isArray(item)
                || !objectId(item.studentId) || !['present', 'absent', 'late', 'excused'].includes(item.status)) {
                return res.status(422).json({ message: 'Each record needs a valid studentId and attendance status.' });
            }
            if (item.date !== undefined && typeof item.date !== 'string') {
                return res.status(422).json({ message: 'Attendance date is invalid.' });
            }
            const parsedDate = item.date ? new Date(item.date) : new Date();
            if (Number.isNaN(parsedDate.getTime())) return res.status(422).json({ message: 'Attendance date is invalid.' });
            const dateKey = dateKeyFor(parsedDate);
            const date = dateFromKey(dateKey);
            preparedMap.set(`${item.studentId}:${dateKey}`, {
                student: item.studentId,
                date,
                service: CANONICAL_ATTENDANCE_SERVICE,
                status: item.status,
                note: typeof item.note === 'string' ? item.note.slice(0, 500) : '',
            });
        }
        const prepared = [...preparedMap.values()];
        const studentIds = [...new Set(prepared.map((record) => record.student))];
        const ownedCount = await User.countDocuments({
            _id: { $in: studentIds },
            ...studentScope(req.user),
        });
        if (ownedCount !== studentIds.length) {
            return res.status(403).json({ message: 'Attendance can only be recorded for student accounts.' });
        }
        const ops = [];
        for (const record of prepared) {
            ops.push({
                deleteMany: {
                    filter: {
                        student: record.student,
                        date: record.date,
                        service: { $ne: CANONICAL_ATTENDANCE_SERVICE },
                    },
                },
            });
            ops.push({
                updateOne: {
                    filter: { student: record.student, date: record.date, service: CANONICAL_ATTENDANCE_SERVICE },
                    update: { $set: { ...record, admin: req.user._id } },
                    upsert: true,
                },
            });
        }
        await Attendance.bulkWrite(ops);
        const records = await Attendance.find({
            $or: prepared.map(({ student, date }) => ({ student, date, service: CANONICAL_ATTENDANCE_SERVICE })),
        }).populate('student', 'name username').lean();
        return res.status(201).json({ message: 'Attendance saved.', data: records });
    } catch (error) {
        return next(error);
    }
});

router.get('/prayer-checklists', auth, async (req, res, next) => {
    try {
        const date = req.query.date || cairoDay(new Date());
        if (!validPrayerDate(date)) return res.status(422).json({ message: 'A valid prayer checklist date is required.' });
        const studentIds = isGlobalAdmin(req.user) ? [] : await getAccessibleStudentIds(req.user);
        const students = await User.find(
            isGlobalAdmin(req.user)
                ? studentScope(req.user)
                : { _id: { $in: studentIds }, role: 'student', isActive: { $ne: false } },
        ).select('name').sort({ name: 1 }).limit(500).lean();
        const fetchedStudentIds = students.map((student) => student._id);
        const records = fetchedStudentIds.length
            ? await PrayerChecklist.find({ student: { $in: fetchedStudentIds }, date }).lean()
            : [];
        const recordsByStudent = new Map(records.map((record) => [String(record.student), record]));
        const data = students.map((student) => {
            const record = recordsByStudent.get(String(student._id));
            return {
                id: record ? String(record._id) : null,
                date,
                studentId: String(student._id),
                studentName: student.name,
                checks: prayerFields.reduce((checks, field) => ({ ...checks, [field]: record?.checks?.[field] === true }), {}),
                updatedAt: record?.updatedAt || null,
            };
        });
        return res.json({ data });
    } catch (error) {
        return next(error);
    }
});

router.post('/prayer-checklists', auth, async (req, res, next) => {
    try {
        if (req.user.role !== 'student') return res.status(403).json({ message: 'Only a student can submit their own prayer checklist.' });
        if (!req.user.assignedAdmin) return res.status(403).json({ message: 'Account pending administrator approval.' });
        const date = req.body?.date || cairoDay(new Date());
        const checks = parsePrayerChecks(req.body?.checks);
        if (!validPrayerDate(date) || date > cairoDay(new Date()) || !checks) return res.status(422).json({ message: 'A valid date up to today and all prayer checkboxes are required.' });
        const record = await PrayerChecklist.findOneAndUpdate(
            { student: req.user._id, date },
            { $set: { admin: req.user.assignedAdmin || req.user._id, checks } },
            { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
        );
        return res.json({ message: 'Prayer checklist saved.', data: record });
    } catch (error) {
        return next(error);
    }
});

router.patch('/prayer-checklists/:studentId', auth, adminOnly, async (req, res, next) => {
    try {
        const studentId = req.params.studentId;
        const date = req.body?.date;
        const checks = parsePrayerChecks(req.body?.checks);
        if (!objectId(studentId) || !validPrayerDate(date) || date > cairoDay(new Date()) || !checks) {
            return res.status(422).json({ message: 'A valid student, date up to today, and all prayer checkboxes are required.' });
        }
        if (!await User.exists({ _id: studentId, ...studentScope(req.user) })) {
            return res.status(404).json({ message: 'Student not found in your group.' });
        }
        const record = await PrayerChecklist.findOneAndUpdate(
            { student: studentId, date },
            { $set: { admin: req.user._id, checks } },
            { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
        );
        return res.json({ message: 'Prayer checklist updated.', data: record });
    } catch (error) {
        return next(error);
    }
});

router.get('/confessions', auth, async (req, res, next) => {
    try {
        const accessibleIds = isGlobalAdmin(req.user) ? null : await getAccessibleStudentIds(req.user);
        const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
        if (requestedStudentId && !objectId(requestedStudentId)) {
            return res.status(422).json({ message: 'Invalid studentId.' });
        }
        if (requestedStudentId && accessibleIds && !accessibleIds.some((id) => String(id) === requestedStudentId)) {
            return res.json({ data: [] });
        }
        const filter = requestedStudentId
            ? { student: requestedStudentId }
            : (accessibleIds ? { student: { $in: accessibleIds } } : {});
        const records = await Confession.find(filter).populate('student', 'name username').sort({ date: -1, createdAt: -1 }).limit(500).lean();
        const uniqueByStudentAndDay = new Map();
        for (const record of records) {
            const studentId = String(record.student?._id || record.student);
            const key = `${studentId}:${record.dayKey || dateKeyFor(record.date)}`;
            if (!uniqueByStudentAndDay.has(key)) uniqueByStudentAndDay.set(key, record);
        }
        return res.json({ data: [...uniqueByStudentAndDay.values()] });
    } catch (error) {
        return next(error);
    }
});

router.post('/confessions', auth, async (req, res, next) => {
    try {
        const { date, note } = req.body || {};
        const studentId = req.user.role === 'student'
            ? String(req.body?.studentId || req.user._id)
            : String(req.body?.studentId || '');
        if (!['admin', ...gradeAdminRoles, 'student'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Only a student or administrator can record a confession date.' });
        }
        if (!objectId(studentId) || typeof date !== 'string' || date.trim().length === 0 || Number.isNaN(Date.parse(date)) || cairoDay(new Date(date)) > cairoDay(new Date())) {
            return res.status(422).json({ message: 'A studentId and valid confession date are required.' });
        }
        if (req.user.role === 'student' && !req.user.assignedAdmin) {
            return res.status(403).json({ message: 'Account pending administrator approval.' });
        }
        if (req.user.role === 'student' && studentId !== String(req.user._id)) {
            return res.status(403).json({ message: 'Students may only record their own confession dates.' });
        }
        if (isAdmin(req.user) && !await User.exists({ _id: studentId, ...studentScope(req.user) })) {
            return res.status(404).json({ message: 'Student not found in your group.' });
        }
        const parsedDate = new Date(date);
        const dayKey = dateKeyFor(parsedDate);
        const dayStart = dateFromKey(dayKey);
        const dayEnd = new Date(dayStart);
        dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);
        const nearbyStart = new Date(dayStart.getTime() - 24 * 60 * 60 * 1000);
        const nearbyEnd = new Date(dayEnd.getTime() + 24 * 60 * 60 * 1000);
        const nearbyRecords = await Confession.find({
            student: studentId,
            $or: [{ dayKey }, { date: { $gte: nearbyStart, $lt: nearbyEnd } }],
        }).sort({ createdAt: -1, date: -1 });
        const matchingRecords = nearbyRecords.filter((item) =>
            item.dayKey === dayKey || dateKeyFor(item.date) === dayKey,
        );
        const adminId = isAdmin(req.user) ? req.user._id : (req.user.assignedAdmin || req.user._id);
        const noteText = typeof note === 'string' ? note.slice(0, 1000) : '';
        if (matchingRecords.length) {
            const [record, ...duplicates] = matchingRecords;
            record.dayKey = dayKey;
            record.date = dayStart;
            record.admin = adminId;
            record.note = noteText;
            await record.save();
            if (duplicates.length) await Confession.deleteMany({ _id: { $in: duplicates.map((item) => item._id) } });
            return res.json({ message: 'This confession date was already recorded and has been kept once.', data: record });
        }
        try {
            const record = await Confession.create({
                student: studentId,
                admin: adminId,
                date: dayStart,
                dayKey,
                note: noteText,
            });
            return res.status(201).json({ message: 'Confession record saved.', data: record });
        } catch (error) {
            if (error?.code !== 11000) throw error;
            const record = await Confession.findOne({ student: studentId, dayKey });
            if (!record) throw error;
            return res.json({ message: 'This confession date was already recorded.', data: record });
        }
    } catch (error) {
        return next(error);
    }
});

router.patch('/confessions/:id', auth, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Confession record not found.' });
        if (!['admin', ...gradeAdminRoles, 'student'].includes(req.user.role)) {
            return res.status(403).json({ message: 'Only a student or administrator can edit a confession record.' });
        }
        if (req.user.role === 'student' && !req.user.assignedAdmin) {
            return res.status(403).json({ message: 'Account pending administrator approval.' });
        }
        const record = await Confession.findOne({ _id: req.params.id });
        if (!record) return res.status(404).json({ message: 'Confession record not found.' });
        if (isAdmin(req.user) && !isGlobalAdmin(req.user)) {
            const studentInScope = await User.exists({ _id: record.student, ...studentScope(req.user) });
            if (!studentInScope) return res.status(404).json({ message: 'Confession record not found.' });
        } else if (!isAdmin(req.user) && String(record.student) !== String(req.user._id)) {
            return res.status(404).json({ message: 'Confession record not found.' });
        }
        if (req.user.role === 'student') {
            const latest = await Confession.findOne({ student: req.user._id })
                .sort({ date: -1, createdAt: -1 })
                .select('_id')
                .lean();
            if (String(latest?._id) !== String(record._id)) {
                return res.status(403).json({ message: 'Students can edit only their latest confession record.' });
            }
        }
        if (req.body?.date !== undefined) {
            if (typeof req.body.date !== 'string' || req.body.date.trim().length === 0 || Number.isNaN(Date.parse(req.body.date)) || cairoDay(new Date(req.body.date)) > cairoDay(new Date())) {
                return res.status(422).json({ message: 'A valid confession date is required.' });
            }
            const dayKey = dateKeyFor(new Date(req.body.date));
            const dayStart = dateFromKey(dayKey);
            const dayEnd = new Date(dayStart);
            dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);
            const nearbyStart = new Date(dayStart.getTime() - 24 * 60 * 60 * 1000);
            const nearbyEnd = new Date(dayEnd.getTime() + 24 * 60 * 60 * 1000);
            const nearbyRecords = await Confession.find({
                _id: { $ne: record._id },
                student: record.student,
                $or: [{ dayKey }, { date: { $gte: nearbyStart, $lt: nearbyEnd } }],
            }).select('_id date dayKey').lean();
            const duplicate = nearbyRecords.find((item) =>
                item.dayKey === dayKey || dateKeyFor(item.date) === dayKey,
            );
            if (duplicate) return res.status(409).json({ message: 'This confession date is already recorded. Edit the existing record instead.' });
            record.date = dayStart;
            record.dayKey = dayKey;
        } else if (!record.dayKey) {
            record.dayKey = dateKeyFor(record.date);
        }
        if (req.body?.note !== undefined) {
            if (typeof req.body.note !== 'string') return res.status(422).json({ message: 'Confession note must be text.' });
            record.note = req.body.note.slice(0, 1000);
        }
        await record.save();
        return res.json({ message: 'Confession record updated.', data: record });
    } catch (error) {
        return next(error);
    }
});

router.get('/tasks', auth, async (req, res, next) => {
    try {
        const studentIds = isGlobalAdmin(req.user) ? [] : await getAccessibleStudentIds(req.user);
        let filter;
        if (isAdmin(req.user)) {
            filter = applyAdminScope({}, req.user);
        } else {
            const students = [req.user];
            filter = {
                $or: [
                    { student: { $in: studentIds } },
                    { $and: [{ assignToGroup: true }, audienceForStudents(students)] },
                ],
            };
        }
        const tasks = await Task.find(filter)
            .populate('student', 'name username')
            .populate('completions.student', 'name username')
            .sort({ createdAt: -1 })
            .limit(500)
            .lean();
        if (!isGlobalAdmin(req.user)) {
            const accessibleIds = new Set(studentIds.map(String));
            for (const task of tasks) {
                task.completions = (task.completions || []).filter((completion) => accessibleIds.has(String(completion.student?._id || completion.student)));
            }
        }
        if (isAdmin(req.user)) return res.json({ data: tasks });

        const visible = [];
        for (const task of tasks) {
            if (!task.assignToGroup) {
                visible.push(task);
                continue;
            }
            for (const studentId of studentIds) {
                const studentRecord = req.user;
                const childMatchesTask = task.audienceMode === 'shared'
                    || (task.audienceMode === 'grade' && task.grade === studentRecord?.grade);
                if (!childMatchesTask) continue;
                const completion = taskCompletionFor(task, studentId);
                const student = studentRecord
                    ? { _id: studentRecord._id, name: studentRecord.name, username: studentRecord.username }
                    : null;
                if (!student) continue;
                visible.push({
                    ...task,
                    _id: task._id,
                    taskId: String(task._id),
                    student,
                    completedAt: completion?.completedAt || null,
                    completionNote: completion?.completionNote || '',
                });
            }
        }
        return res.json({ data: visible });
    } catch (error) {
        return next(error);
    }
});

router.post('/tasks', auth, adminOnly, bulkWriteRateLimit, async (req, res, next) => {
    try {
        const { title, description, studentIds, dueAt } = req.body || {};
        const assignToGroup = req.body?.assignToGroup === true;
        const audience = await validAudience(req.user, req.body || {});
        if (audience.error) return res.status(422).json({ message: audience.error });
        let parsedDueAt;
        if (dueAt !== undefined && dueAt !== null && dueAt !== '') {
            parsedDueAt = new Date(dueAt);
            if (Number.isNaN(parsedDueAt.getTime())) {
                return res.status(422).json({ message: 'Due date must be a valid date.' });
            }
        }
        const targets = Array.isArray(studentIds) ? [...new Set(studentIds.map(String))] : [];
        if ((!assignToGroup && !targets.length) || targets.length > 200 || typeof title !== 'string' || !title.trim()) {
            return res.status(422).json({ message: 'A title and either a target group or 1 to 200 students are required.' });
        }
        for (const studentId of targets) {
            if (!objectId(studentId)) return res.status(422).json({ message: 'Every studentId must be valid.' });
        }
        let targetStudents = [];
        if (!assignToGroup) {
            targetStudents = await User.find({
                _id: { $in: targets },
                ...studentScope(req.user),
            }).select('_id grade').lean();
            if (targetStudents.length !== targets.length) return res.status(403).json({ message: 'يجب أن تكون كل الحسابات المختارة لمخدومين ضمن نطاق إدارتك.' });
        }
        const tasks = assignToGroup
            ? [{
                title: title.trim(),
                description: typeof description === 'string' ? description : '',
                student: null,
                admin: req.user._id,
                audienceMode: audience.grade ? 'grade' : 'shared',
                grade: audience.grade,
                assignToGroup: true,
                dueAt: parsedDueAt,
            }]
            : targetStudents.map((student) => ({
                title: title.trim(),
                description: typeof description === 'string' ? description : '',
                student: student._id,
                admin: req.user._id,
                grade: student.grade || null,
                dueAt: parsedDueAt,
            }));
        const created = await Task.insertMany(tasks);
        return res.status(201).json({ message: 'Tasks assigned.', data: created });
    } catch (error) {
        return next(error);
    }
});

router.patch('/tasks/:id/audience', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Task not found.' });
        const task = await Task.findOne({ _id: req.params.id, ...adminScope(req.user) });
        if (!task || !task.assignToGroup) return res.status(404).json({ message: 'Group task not found in your scope.' });
        const audience = await validAudience(req.user, req.body || {});
        if (audience.error) return res.status(422).json({ message: audience.error });
        task.grade = audience.grade;
        task.audienceMode = audience.grade ? 'grade' : 'shared';
        task.admin = req.user._id;
        await task.save();
        return res.json({ message: 'Task audience updated.', data: task });
    } catch (error) {
        return next(error);
    }
});

router.patch('/tasks/:id/complete', auth, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Task not found.' });
        if (req.user.role !== 'student') return res.status(403).json({ message: 'Only the assigned student can complete this task.' });
        if (!req.user.assignedAdmin) return res.status(403).json({ message: 'Account pending administrator approval.' });
        const task = await Task.findById(req.params.id);
        if (!task) return res.status(404).json({ message: 'Task not found.' });
        const completionNote = typeof req.body?.completionNote === 'string' ? req.body.completionNote.slice(0, 2000) : '';
        if (task.assignToGroup) {
            const groupVisible = task.audienceMode === 'shared'
                || (task.audienceMode === 'grade' && task.grade === req.user.grade);
            if (!groupVisible) return res.status(404).json({ message: 'Task not found.' });
            const now = new Date();
            const updated = await Task.updateOne(
                { _id: task._id, 'completions.student': req.user._id },
                { $set: { 'completions.$.completedAt': now, 'completions.$.completionNote': completionNote } },
            );
            if (!updated.matchedCount) {
                await Task.updateOne(
                    { _id: task._id, 'completions.student': { $ne: req.user._id } },
                    { $push: { completions: { student: req.user._id, completedAt: now, completionNote } } },
                );
            }
            const taskObj = typeof task.toObject === 'function' ? task.toObject() : { ...task };
            delete taskObj.completions;
            return res.json({
                message: 'Task marked complete.',
                data: { ...taskObj, student: req.user._id, completedAt: now, completionNote },
            });
        }
        if (String(task.student) !== String(req.user._id)) return res.status(404).json({ message: 'Task not found.' });
        task.completedAt = new Date();
        task.completionNote = completionNote;
        await task.save();
        return res.json({ message: 'Task marked complete.', data: task });
    } catch (error) {
        return next(error);
    }
});

router.delete('/tasks/:id', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Task not found.' });
        const filter = { _id: req.params.id };
        if (!isGlobalAdmin(req.user)) {
            Object.assign(filter, adminScope(req.user));
        }
        const task = await Task.findOneAndDelete(filter);
        if (!task) return res.status(404).json({ message: 'Task not found in your scope.' });
        return res.json({ message: 'Task deleted.', id: task._id });
    } catch (error) {
        return next(error);
    }
});

router.get('/quizzes', auth, async (req, res, next) => {
    try {
        res.set('Cache-Control', 'no-store');
        const filter = { published: true };
        if (isAdmin(req.user)) applyAdminScope(filter, req.user);
        else {
            filter.$and = [audienceForStudents([req.user])];
        }
        const quizzes = await Quiz.find(filter).sort({ createdAt: -1 }).limit(200).lean();
        if (isAdmin(req.user)) {
            const quizIds = quizzes.map((quiz) => quiz._id);
            let attemptCounts = new Map();
            if (quizIds.length && typeof QuizAttempt.aggregate === 'function') {
                const match = {
                    quiz: { $in: quizIds },
                    ...(isGlobalAdmin(req.user) ? {} : { student: { $in: await getAccessibleStudentIds(req.user) } }),
                };
                const counts = await QuizAttempt.aggregate([
                    { $match: match },
                    { $group: { _id: '$quiz', count: { $sum: 1 } } },
                ]);
                attemptCounts = new Map(counts.map((entry) => [String(entry._id), entry.count]));
            }
            return res.json({
                data: quizzes.map((quiz) => ({
                    ...quiz,
                    attemptCount: attemptCounts.get(String(quiz._id)) || 0,
                })),
            });
        }
        return res.json({
            data: quizzes.map(hideQuizAnswers),
        });
    } catch (error) {
        return next(error);
    }
});

router.post('/quizzes', auth, adminOnly, async (req, res, next) => {
    try {
        const { title, description, questions, published } = req.body || {};
        const audience = await validAudience(req.user, req.body || {});
        if (audience.error) return res.status(422).json({ message: audience.error });
        if (typeof title !== 'string' || !title.trim() || !Array.isArray(questions) || !questions.length || questions.length > 100) {
            return res.status(422).json({ message: 'Quiz title and 1 to 100 questions are required.' });
        }
        if (description !== undefined && (typeof description !== 'string' || description.length > 2000)) {
            return res.status(422).json({ message: 'Quiz description must be text up to 2000 characters.' });
        }
        const normalizedQuestions = [];
        for (const question of questions) {
            const prompt = typeof question?.prompt === 'string' ? question.prompt.trim() : '';
            const options = Array.isArray(question?.options) ? question.options : null;
            const validOptions = options && options.length >= 2 && options.length <= 6
                && options.every((o) => typeof o === 'string' && o.trim().length > 0 && o.trim().length <= 300);
            if (!prompt || prompt.length > 500 || !validOptions
                || !Number.isInteger(question.answerIndex) || question.answerIndex < 0 || question.answerIndex >= options.length) {
                return res.status(422).json({ message: 'Each question needs a prompt, 2 to 6 non-empty options, and a valid answerIndex.' });
            }
            normalizedQuestions.push({
                prompt,
                options: options.map((o) => o.trim()),
                answerIndex: question.answerIndex,
            });
        }
        const quiz = await Quiz.create({
            title: title.trim(), description, questions: normalizedQuestions, published: published !== false, admin: req.user._id,
            audienceMode: audience.grade ? 'grade' : 'shared',
            grade: audience.grade,
        });
        return res.status(201).json({ message: 'Quiz created.', data: hideQuizAnswers(quiz) });
    } catch (error) {
        return next(error);
    }
});

router.patch('/quizzes/:id/audience', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Quiz not found.' });
        const quiz = await Quiz.findOne({ _id: req.params.id, ...adminScope(req.user) });
        if (!quiz) return res.status(404).json({ message: 'Quiz not found in your scope.' });
        const audience = await validAudience(req.user, req.body || {});
        if (audience.error) return res.status(422).json({ message: audience.error });
        quiz.grade = audience.grade;
        quiz.audienceMode = audience.grade ? 'grade' : 'shared';
        quiz.admin = req.user._id;
        await quiz.save();
        return res.json({ message: 'Quiz audience updated.', data: hideQuizAnswers(quiz) });
    } catch (error) {
        return next(error);
    }
});

router.delete('/quizzes/:id', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Quiz not found.' });
        const filter = { _id: req.params.id };
        if (!isGlobalAdmin(req.user)) {
            Object.assign(filter, adminScope(req.user));
        }
        let quiz = null;
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                quiz = await Quiz.findOneAndDelete(filter, { session });
                if (!quiz) return;
                await QuizAttempt.deleteMany({ quiz: quiz._id }, { session });
            });
        } finally {
            await session.endSession();
        }
        if (!quiz) return res.status(404).json({ message: 'Quiz not found in your scope.' });
        return res.json({ message: 'Quiz deleted.', id: quiz._id });
    } catch (error) {
        return next(error);
    }
});

router.post('/quizzes/:id/submit', auth, async (req, res, next) => {
    try {
        if (req.user.role !== 'student') return res.status(403).json({ message: 'Only students can submit quiz answers.' });
        if (!req.user.assignedAdmin) return res.status(403).json({ message: 'Account pending administrator approval.' });
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Quiz not found.' });
        const quiz = await Quiz.findOne({
            _id: req.params.id,
            published: true,
        });
        if (!quiz) return res.status(404).json({ message: 'Quiz not found.' });
        const audienceVisible = quiz.audienceMode === 'shared'
            || (quiz.audienceMode === 'grade' && quiz.grade === req.user.grade);
        if (!audienceVisible) {
            return res.status(404).json({ message: 'Quiz not found.' });
        }
        const existingAttempt = await QuizAttempt.exists({ quiz: quiz._id, student: req.user._id });
        if (existingAttempt) {
            return res.status(409).json({ message: 'لقد سبق لك تقديم هذا الاختبار، ولا يمكن إرساله مرة أخرى.' });
        }
        const answers = req.body?.answers;
        if (!Array.isArray(answers) || answers.length !== quiz.questions.length
            || answers.some((answer, index) => !Number.isInteger(answer) || answer < 0 || answer >= quiz.questions[index].options.length)) {
            return res.status(422).json({ message: 'Provide one valid option index for every question.' });
        }
        const score = answers.reduce((total, answer, index) => total + (answer === quiz.questions[index].answerIndex ? 1 : 0), 0);
        try {
            const attempt = await QuizAttempt.create({ quiz: quiz._id, student: req.user._id, score, total: quiz.questions.length, answers });
            return res.status(201).json({ message: 'Quiz submitted.', result: { score, total: quiz.questions.length, submittedAt: attempt.submittedAt } });
        } catch (error) {
            if (error?.code === 11000) {
                return res.status(409).json({ message: 'لقد سبق لك تقديم هذا الاختبار، ولا يمكن إرساله مرة أخرى.' });
            }
            throw error;
        }
    } catch (error) {
        return next(error);
    }
});

router.get('/quiz-attempts', auth, async (req, res, next) => {
    try {
        if (req.user.role !== 'student') {
            return res.status(403).json({ message: 'Student account required.' });
        }
        if (!req.user.assignedAdmin) {
            return res.status(403).json({ message: 'Account pending administrator approval.' });
        }
        const attempts = await QuizAttempt.find({ student: req.user._id })
            .populate('quiz', 'title')
            .sort({ submittedAt: -1 })
            .limit(200)
            .lean();
        return res.json({ data: attempts });
    } catch (error) {
        return next(error);
    }
});

router.get('/quizzes/:id/results', auth, adminOnly, async (req, res, next) => {
    try {
        if (!objectId(req.params.id)) return res.status(404).json({ message: 'Quiz not found.' });
        const quiz = await Quiz.exists({ _id: req.params.id, ...adminScope(req.user) });
        if (!quiz) return res.status(404).json({ message: 'Quiz not found.' });
        const results = await QuizAttempt.find({
            quiz: req.params.id,
            ...(isGlobalAdmin(req.user) ? {} : { student: { $in: await getAccessibleStudentIds(req.user) } }),
        })
            .populate('student', 'name username')
            .sort({ submittedAt: -1 })
            .limit(500)
            .lean();
        return res.json({ data: results });
    } catch (error) {
        return next(error);
    }
});

router.get('/contact', (req, res) => {
    const number = String(process.env.WHATSAPP_NUMBER || '').replace(/\D/g, '');
    return res.json({
        whatsappUrl: number ? `https://wa.me/${number}` : null,
        message: number ? undefined : 'WhatsApp contact is not configured.',
    });
});

router.get('/mobile-app/download', (req, res) => {
    const downloadUrl = String(process.env.MOBILE_APP_DOWNLOAD_URL || '').trim();
    if (!downloadUrl) {
        return res.status(404).json({ message: 'Mobile app download is not configured.' });
    }
    try {
        const parsed = new URL(downloadUrl);
        if (parsed.protocol !== 'https:' || !parsed.hostname) {
            return res.status(404).json({ message: 'Mobile app download is not configured.' });
        }
        return res.redirect(302, parsed.toString());
    } catch {
        return res.status(404).json({ message: 'Mobile app download is not configured.' });
    }
});

router.get('/privacy-policy', (req, res) => res.json({
    name: 'Eltor Coptic Privacy Policy',
    updatedAt: '2026-10-10',
    sections: [
        { title: 'Information collected', body: 'We store account, contact, student profile, attendance, lessons, task, and confession-record information submitted to this service.' },
        { title: 'Use and access', body: 'Administrators can access students in their assigned stage. Students access their own records.' },
        { title: 'Security and retention', body: 'Passwords are stored as salted hashes and access is authenticated. Administrators should only enter pastoral notes necessary for the service.' },
        { title: 'Your choices', body: 'Contact the church administrators to correct account information or request deletion. Do not enter emergency or highly sensitive information into optional notes.' },
    ],
}));

module.exports = router;
