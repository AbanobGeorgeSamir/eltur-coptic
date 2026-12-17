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

const checkRegistration = (input) => {
    if (!input.name || input.name.length > 160 || !hasFourPartName(input.name)) {
        return 'يرجى إدخال الاسم الرباعي كاملاً.';
    }
    if (!input.username || input.username.length > 160) return 'يرجى إدخال اسم دخول صالح.';
    if (!validEmail(input.email)) return 'يرجى إدخال بريد إلكتروني صحيح.';
    if (input.interests.length > 500) return 'الاهتمامات يجب ألا تزيد عن 500 حرف.';
    if (!input.interests) return 'يرجى إدخال اهتمام واحد على الأقل.';
    if (!activeGradeIds.has(input.grade)) return 'يرجى اختيار مرحلة دراسية صحيحة.';
    if (isHigherEducationGrade(input.grade)) {
        if (!input.academicYear) return 'يرجى اختيار السنة الدراسية.';
        if (input.academicYear.length > 80) return 'السنة الدراسية طويلة جداً.';
        if (!input.college) return 'يرجى اختيار الكلية.';
        if (input.college.length > 160) return 'اسم الكلية طويل جداً.';
        if (input.country !== egyptCountryName) return 'يرجى اختيار محل إقامة داخل مصر.';
        if (!egyptGovernorates.has(input.governorate)) return 'يرجى اختيار محافظة مصرية صحيحة.';
        if (!egyptPlacesByGovernorate.get(input.governorate)?.has(input.city)) return 'يرجى اختيار مدينة أو مركز صحيح داخل المحافظة.';
    }
    if (!validPhone(input.phone)) return 'رقم الهاتف يجب أن يكون بالصيغة الدولية مثل +201001234567.';
    if (input.password.length < 8 || input.password.length > 256) return 'كلمة المرور يجب أن تكون بين 8 و256 حرفاً.';
    if (!input.fatherName || !input.confessionFather || !input.address || !input.guardianPhone) {
        return 'اسم الأب، أب الاعتراف، رقم هاتف ولي الأمر، والعنوان حقول مطلوبة.';
    }
    if (input.fatherName.length > 120 || input.confessionFather.length > 160 || input.address.length > 500) {
        return 'أحد حقول البيانات يتجاوز الحد الأقصى المسموح به.';
    }
    if (!validPhone(input.guardianPhone)) return 'رقم هاتف ولي الأمر يجب أن يكون بالصيغة الدولية.';
    if (input.whatsappNumber && !validPhone(input.whatsappNumber)) {
        return 'رقم الواتساب يجب أن يكون بالصيغة الدولية.';
    }
    if (!/^\d{14}$/.test(input.nationalId)) return 'الرقم القومي يجب أن يتكون من 14 رقماً.';
    if (!['male', 'female'].includes(input.gender)) return 'يرجى اختيار النوع (ذكر أو أنثى).';
    if (typeof input.birthDate !== 'string' || !input.birthDate || Number.isNaN(Date.parse(input.birthDate)) || new Date(input.birthDate) > new Date()) {
        return 'يرجى إدخال تاريخ ميلاد صحيح في الماضي.';
    }
    if (!input.privacyAccepted) return 'يجب الموافقة على سياسة الخصوصية للمتابعة.';
    return null;
};

const completeRegistration = async (req, res) => {
    const input = normalizeRegistration(req.body);
    const validation = checkRegistration(input);
    if (validation) return res.status(422).json({ message: validation });

    try {
        const user = await User.create({
            name: input.name,
            username: input.username,
            ...(input.email ? { email: input.email } : {}),
            phone: input.phone,
            interests: input.interests,
            password: await hashPassword(input.password),
            role: 'student',
            grade: input.grade,
            assignedAdmin: null,
            ...(isHigherEducationGrade(input.grade) ? {
                academicYear: input.academicYear,
                college: input.college,
                country: input.country,
                governorate: input.governorate || null,
                city: input.city || null,
            } : {}),
            fatherName: input.fatherName,
            confessionFather: input.confessionFather,
            guardianPhone: input.guardianPhone,
            address: input.address,
            birthDate: new Date(input.birthDate),
            gender: input.gender,
            nationalId: input.nationalId,
            isDeacon: input.isDeacon,
            whatsappNumber: input.whatsappNumber || input.phone,
            privacyAcceptedAt: new Date(),
        });
        return respondWithSession(req, res, 201, 'تم إنشاء الحساب بنجاح.', user);
    } catch (error) {
        if (error?.code === 11000) return res.status(409).json({ message: 'اسم الدخول أو رقم الهاتف أو البريد الإلكتروني مستخدم بالفعل.' });
        throw error;
    }
};

router.post(['/register', '/auth/register'], registrationRateLimit, async (req, res, next) => {
    try {
        return await completeRegistration(req, res);
    } catch (error) {
        return next(error);
    }
});

router.post(['/login', '/auth/login'], loginRateLimit, loginAccountRateLimit, async (req, res, next) => {
    try {
        const rawLogin = req.body?.name !== undefined ? req.body.name : req.body?.username;
        if (typeof rawLogin !== 'string') {
            return res.status(422).json({ message: 'يرجى إدخال اسم الدخول وكلمة المرور بشكل صحيح.' });
        }
        const username = rawLogin.trim().toLowerCase();
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        const selectedGrade = typeof req.body?.grade === 'string' ? req.body.grade.trim() : '';
        if (!username || username.length > 160 || !password || password.length > 256) {
            return res.status(422).json({ message: 'يرجى إدخال اسم الدخول وكلمة المرور بشكل صحيح.' });
        }
        if (selectedGrade && !gradeIds.has(selectedGrade)) {
            return res.status(422).json({ message: 'يرجى اختيار مرحلة دراسية صحيحة.' });
        }

        const user = await User.findOne({ $or: [{ username }, { email: username }] }).select('+password');
        if (!user) {
            return res.status(401).json({ message: 'اسم الدخول أو كلمة المرور غير صحيحة.' });
        }
        if (user.isActive === false) {
            return res.status(403).json({ message: 'هذا الحساب معطّل. تواصل مع مسؤول الكنيسة.' });
        }
        if (!await verifyPassword(password, user.password)) {
            return res.status(401).json({ message: 'اسم الدخول أو كلمة المرور غير صحيحة.' });
        }
        if (selectedGrade && user.role !== 'admin' && user.grade && user.grade !== selectedGrade) {
            return res.status(403).json({ message: 'المرحلة المختارة لا تطابق المرحلة المسجلة لحسابك.' });
        }
        if (needsRehash(user.password)) {
            user.password = await hashPassword(password);
            await user.save();
        }

        return respondWithSession(req, res, 200, 'تم تسجيل الدخول بنجاح.', user);
    } catch (error) {
        return next(error);
    }
});

router.get(['/me', '/auth/me'], auth, async (req, res, next) => {
    try {
        return res.json({ user: sanitizeUser(req.user) });
    } catch (error) {
        return next(error);
    }
});

router.patch('/users/me', auth, sensitiveAuthRateLimit, async (req, res, next) => {
    try {
        if (req.body?.isDeacon !== undefined && typeof req.body.isDeacon !== 'boolean') {
            return res.status(422).json({ message: 'قيمة الشماسية غير صالحة.' });
        }
        const allowed = ['name', 'email', 'phone', 'interests', 'fatherName', 'confessionFather', 'guardianPhone', 'address', 'birthDate', 'gender', 'isDeacon', 'whatsappNumber', 'academicYear', 'college', 'country', 'governorate', 'city'];
        const changes = {};
        for (const key of allowed) {
            if (req.body?.[key] !== undefined) changes[key] = req.body[key];
        }
        if (req.body?.grade !== undefined) {
            if (req.user.role !== 'student' || req.user.grade) {
                return res.status(403).json({ message: 'لا يمكن تغيير المرحلة الدراسية بعد تحديدها.' });
            }
            const grade = String(req.body?.grade || '');
            if (!activeGradeIds.has(grade)) return res.status(422).json({ message: 'يرجى اختيار مرحلة دراسية صحيحة.' });
            changes.grade = grade;
            changes.assignedAdmin = null;
        }
        for (const [field, max] of [['fatherName', 120], ['confessionFather', 160], ['address', 500]]) {
            if (changes[field] !== undefined) {
                if (typeof changes[field] !== 'string') {
                    return res.status(422).json({ message: `${field} يجب أن يكون نصاً.` });
                }
                changes[field] = changes[field].trim();
                if (req.user.role === 'student' && !changes[field]) {
                    return res.status(422).json({ message: 'يرجى استكمال جميع الحقول المطلوبة.' });
                }
                if (changes[field].length > max) {
                    return res.status(422).json({ message: 'النص المدخل يتجاوز الحد الأقصى المسموح به.' });
                }
            }
        }
        if (changes.gender !== undefined) {
            if (!['male', 'female'].includes(changes.gender)) {
                return res.status(422).json({ message: 'يرجى اختيار النوع (ذكر أو أنثى).' });
            }
        }
        const studyDetailsTouched = ['academicYear', 'college', 'country', 'governorate', 'city'].some((field) => changes[field] !== undefined);
        if (studyDetailsTouched) {
            if (req.user.role !== 'student') {
                return res.status(403).json({ message: 'بيانات الدراسة متاحة لحسابات المخدومين فقط.' });
            }
            for (const [field, max] of [['academicYear', 80], ['college', 160], ['country', 100], ['governorate', 100], ['city', 100]]) {
                if (changes[field] !== undefined) {
                    if (typeof changes[field] !== 'string') return res.status(422).json({ message: 'بيانات الدراسة يجب أن تكون نصاً.' });
                    changes[field] = changes[field].trim();
                    if (changes[field].length > max) return res.status(422).json({ message: 'بيانات الدراسة طويلة جداً.' });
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
                    return res.status(422).json({ message: 'السنة الدراسية والكلية ومحل الإقامة داخل مصر مطلوبة للمرحلة الجامعية.' });
                }
                if (!egyptGovernorates.has(governorate)) {
                    return res.status(422).json({ message: 'يرجى اختيار محافظة مصرية صحيحة.' });
                }
                if (!egyptPlacesByGovernorate.get(governorate)?.has(city)) {
                    return res.status(422).json({ message: 'يرجى اختيار مدينة أو مركز صحيح داخل المحافظة.' });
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
                return res.status(422).json({ message: 'يرجى إدخال بريد إلكتروني صحيح.' });
            }
            if (!changes.email) delete changes.email;
        }
        if (changes.interests !== undefined) {
            if (typeof changes.interests !== 'string') return res.status(422).json({ message: 'الاهتمامات يجب أن تكون نصاً.' });
            changes.interests = changes.interests.trim();
            if (changes.interests.length > 500) return res.status(422).json({ message: 'الاهتمامات يجب ألا تزيد عن 500 حرف.' });
        }
        if (changes.phone !== undefined) {
            changes.phone = normalizePhone(changes.phone);
            if (!validPhone(changes.phone)) {
                return res.status(422).json({ message: 'رقم الهاتف يجب أن يكون بالصيغة الدولية مثل +201001234567.' });
            }
        }
        if (changes.name !== undefined) {
            if (typeof changes.name !== 'string') {
                return res.status(422).json({ message: 'الاسم الكامل يجب أن يكون نصاً.' });
            }
            const normalizedName = changes.name.trim().replace(/\s+/g, ' ');
            if (!normalizedName || normalizedName.length > 160) {
                return res.status(422).json({ message: 'الاسم الكامل يجب أن يكون بين 1 و160 حرفاً.' });
            }
            if (req.user.role === 'student' && !hasFourPartName(normalizedName)) {
                return res.status(422).json({ message: 'يرجى إدخال الاسم الرباعي كاملاً.' });
            }
            if (req.user.role !== 'student' && normalizedName.length < 7) {
                return res.status(422).json({ message: 'الاسم الكامل يجب ألا يقل عن 7 أحرف.' });
            }
            changes.name = normalizedName;
        }
        if (changes.birthDate !== undefined) {
            if (typeof changes.birthDate !== 'string' || !changes.birthDate || Number.isNaN(Date.parse(changes.birthDate)) || new Date(changes.birthDate) > new Date()) {
                return res.status(422).json({ message: 'يرجى إدخال تاريخ ميلاد صحيح في الماضي.' });
            }
            changes.birthDate = new Date(changes.birthDate);
        }
        for (const field of ['guardianPhone', 'whatsappNumber']) {
            if (changes[field] === undefined) continue;
            const normalized = normalizePhone(changes[field]);
            if (field === 'guardianPhone' && req.user.role === 'student' && !normalized) {
                return res.status(422).json({ message: 'رقم هاتف ولي الأمر مطلوب لحسابات المخدومين.' });
            }
            if (normalized && !validPhone(normalized)) {
                return res.status(422).json({ message: 'رقم الهاتف يجب أن يكون بالصيغة الدولية.' });
            }
            changes[field] = normalized || '';
        }
        const nextEmail = req.body?.email !== undefined ? (changes.email || '') : (req.user.email || '');
        const emailChanged = req.body?.email !== undefined && nextEmail !== (req.user.email || '');
        const phoneChanged = changes.phone !== undefined && changes.phone !== (req.user.phone || '');
        const contactChanged = emailChanged || phoneChanged;

        if (contactChanged) {
            const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
            if (!currentPassword) {
                return res.status(401).json({ message: 'يرجى إدخال كلمة المرور الحالية لتعديل البريد الإلكتروني أو رقم الهاتف.' });
            }
            const accountWithPassword = await User.findById(req.user._id).select('+password');
            if (!accountWithPassword || !(await verifyPassword(currentPassword, accountWithPassword.password))) {
                return res.status(401).json({ message: 'كلمة المرور الحالية غير صحيحة.' });
            }
        }

        const update = { $set: changes };
        if (req.body?.email !== undefined && !changes.email) update.$unset = { email: 1 };
        if (contactChanged) update.$inc = { sessionVersion: 1 };
        if (Object.keys(changes).length === 0 && !update.$unset) {
            return res.status(200).json({ message: 'تم تحديث الملف الشخصي.', user: sanitizeUser(req.user) });
        }

        const user = await User.findByIdAndUpdate(req.user._id, update, { returnDocument: 'after', runValidators: true });
        if (contactChanged) {
            return respondWithSession(req, res, 200, 'تم تحديث الملف الشخصي.', user);
        }
        return res.json({ message: 'تم تحديث الملف الشخصي.', user: sanitizeUser(user) });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({ message: 'البريد الإلكتروني أو رقم الهاتف أو اسم الدخول مستخدم بالفعل.' });
        }
        return next(error);
    }
});

router.patch('/users/me/password', auth, sensitiveAuthRateLimit, async (req, res, next) => {
    try {
        const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
        const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
        if (!currentPassword || currentPassword.length > 256) {
            return res.status(422).json({ message: 'كلمة المرور الحالية مطلوبة.' });
        }
        if (newPassword.length < 8 || newPassword.length > 256) {
            return res.status(422).json({ message: 'كلمة المرور الجديدة يجب أن تكون بين 8 و256 حرفاً.' });
        }

        const user = await User.findById(req.user._id).select('+password');
        if (!user) return res.status(404).json({ message: 'الحساب غير موجود.' });
        if (!await verifyPassword(currentPassword, user.password)) {
            return res.status(401).json({ message: 'كلمة المرور الحالية غير صحيحة.' });
        }

        user.password = await hashPassword(newPassword);
        user.sessionVersion = Number(user.sessionVersion || 0) + 1;
        await user.save();

        return respondWithSession(req, res, 200, 'تم تحديث كلمة المرور بنجاح.', user);
    } catch (error) {
        return next(error);
    }
});

router.delete('/users/me', auth, sensitiveAuthRateLimit, async (req, res, next) => {
    try {
        if (req.user.role === 'admin' || isGradeAdminRole(req.user.role)) {
            return res.status(403).json({ message: 'لا يمكن للمسؤول حذف حسابه ذاتياً؛ يتم ذلك عبر الأدمن العام.' });
        }
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        if (!password || password.length > 256) return res.status(422).json({ message: 'أدخل كلمة المرور لتأكيد حذف الحساب.' });
        const user = await User.findById(req.user._id).select('+password');
        if (!user) return res.status(404).json({ message: 'الحساب غير موجود.' });
        if (!await verifyPassword(password, user.password)) {
            return res.status(401).json({ message: 'كلمة المرور غير صحيحة.' });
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
        return res.json({ message: 'تم حذف الحساب وجميع البيانات المرتبطة به.' });
    } catch (error) {
        return next(error);
    }
});

router.patch('/users/me/phone', auth, sensitiveAuthRateLimit, async (req, res, next) => {
    try {
        const phone = normalizePhone(req.body?.phone);
        if (!validPhone(phone)) return res.status(422).json({ message: 'رقم الهاتف يجب أن يكون بالصيغة الدولية.' });
        if (phone === req.user.phone) {
            return res.json({ message: 'تم تحديث رقم الهاتف.', user: sanitizeUser(req.user) });
        }
        const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
        if (!currentPassword || currentPassword.length > 256) {
            return res.status(422).json({ message: 'كلمة المرور الحالية مطلوبة لتعديل رقم الهاتف.' });
        }
        const authUser = await User.findById(req.user._id).select('+password');
        if (!authUser) return res.status(404).json({ message: 'الحساب غير موجود.' });
        if (!await verifyPassword(currentPassword, authUser.password)) {
            return res.status(401).json({ message: 'كلمة المرور الحالية غير صحيحة.' });
        }
        const user = await User.findByIdAndUpdate(req.user._id, {
            $set: { phone },
            $inc: { sessionVersion: 1 },
        }, { returnDocument: 'after', runValidators: true });
        return respondWithSession(req, res, 200, 'تم تحديث رقم الهاتف.', user);
    } catch (error) {
        if (error?.code === 11000) return res.status(409).json({ message: 'رقم الهاتف مستخدم بالفعل.' });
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
    return res.json({ message: 'تم تسجيل الخروج بنجاح.' });
});

module.exports = router;
