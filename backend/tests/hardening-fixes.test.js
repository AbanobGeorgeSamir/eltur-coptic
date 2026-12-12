const assert = require('node:assert/strict');
const test = require('node:test');
const http = require('node:http');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-local-validation';

const User = require('../models/User');
const Task = require('../models/Task');
const PhotoAsset = require('../models/PhotoAsset');
const MinistryPost = require('../models/MinistryPost');
const DailyReading = require('../models/DailyReading');
const Quiz = require('../models/Quiz');
const TripRegistration = require('../models/TripRegistration');
const dbConfig = require('../config/db');
const { activeGradeIds, gradeIds } = require('../config/grades');
const { validEmail } = require('../utils/validation');
const { encryptField, decryptField, isEncryptedField } = require('../utils/fieldEncryption');
const { hashPassword, verifyPassword } = require('../utils/passwords');
const { deleteUserCascade } = require('../utils/userCascade');
const { loginAccountRateLimit } = require('../middleware/rateLimit');

dbConfig.connectDB = async () => {};
const app = require('../server');

const signTestToken = (payload) => jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: '1h',
    issuer: 'eltor-coptic-api',
    audience: 'eltor-coptic-client',
});

const makeRequest = (server, path, headers = {}, { method = 'GET', body } = {}) => new Promise((resolve, reject) => {
    const request = http.request({
        host: '127.0.0.1',
        port: server.address().port,
        path,
        method,
        headers,
    }, (response) => {
        let responseBody = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => { responseBody += chunk; });
        response.on('end', () => resolve({ response, body: responseBody }));
    });
    request.on('error', reject);
    request.end(body === undefined ? undefined : JSON.stringify(body));
});

test('security headers include CORP and COOP and JWT rejects tokens without issuer/audience', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const root = await makeRequest(server, '/');
    assert.equal(root.response.headers['cross-origin-resource-policy'], 'same-site');
    assert.equal(root.response.headers['cross-origin-opener-policy'], 'same-origin');

    const legacyToken = jwt.sign({ userId: String(new mongoose.Types.ObjectId()) }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const rejected = await makeRequest(server, '/api/auth/me', { authorization: `Bearer ${legacyToken}` });
    assert.equal(rejected.response.statusCode, 401);
});

test('PATCH /api/tasks/:id/complete strips other students completions from response', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const studentId = new mongoose.Types.ObjectId();
    const otherStudentId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const taskId = new mongoose.Types.ObjectId();
    const student = { _id: studentId, role: 'student', grade: 'secondary', assignedAdmin: adminId, isActive: true, sessionVersion: 0 };

    const origUserFindById = User.findById;
    const origTaskFindById = Task.findById;
    const origTaskUpdateOne = Task.updateOne;
    User.findById = async () => student;
    Task.findById = async () => ({
        _id: taskId,
        title: 'Group Task',
        assignToGroup: true,
        audienceMode: 'grade',
        grade: 'secondary',
        completions: [{ student: otherStudentId, completionNote: 'private peer note' }],
    });
    Task.updateOne = async () => ({ matchedCount: 1 });
    t.after(() => {
        User.findById = origUserFindById;
        Task.findById = origTaskFindById;
        Task.updateOne = origTaskUpdateOne;
    });

    const token = signTestToken({ userId: String(studentId), sessionVersion: 0 });
    const { response, body } = await makeRequest(server, `/api/tasks/${taskId}/complete`, {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'PATCH', body: { completionNote: 'my note' } });

    assert.equal(response.statusCode, 200);
    const parsed = JSON.parse(body);
    assert.equal(parsed.data.completions, undefined);
    assert.equal(parsed.data.completionNote, 'my note');
});

test('POST /api/students/:id/assign blocks grade admin from assigning to another grade in same tier', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const gradeAdmin = {
        _id: new mongoose.Types.ObjectId(),
        role: 'secondary_admin',
        grade: 'secondary',
        isActive: true,
        sessionVersion: 0,
    };
    const studentId = new mongoose.Types.ObjectId();
    const origUserFindById = User.findById;
    const origUserFindOne = User.findOne;
    User.findById = async () => gradeAdmin;
    User.findOne = async () => ({
        _id: studentId,
        role: 'student',
        grade: 'secondary',
        assignedAdmin: null,
        save: async () => { throw new Error('Should not save cross-grade assignment'); },
    });
    t.after(() => {
        User.findById = origUserFindById;
        User.findOne = origUserFindOne;
    });

    const token = signTestToken({ userId: String(gradeAdmin._id), sessionVersion: 0 });
    const { response } = await makeRequest(server, `/api/students/${studentId}/assign`, {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'POST', body: { grade: 'university' } });

    assert.equal(response.statusCode, 403);
});

test('GET /api/media/:id blocks pending or out-of-scope students', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const assetId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const pendingStudent = { _id: new mongoose.Types.ObjectId(), role: 'student', grade: 'secondary', assignedAdmin: null, isActive: true, sessionVersion: 0 };
    const approvedStudent = { _id: new mongoose.Types.ObjectId(), role: 'student', grade: 'secondary', assignedAdmin: ownerId, isActive: true, sessionVersion: 0 };

    const origUserFindById = User.findById;
    const origAssetFindById = PhotoAsset.findById;
    const origPostExists = MinistryPost.exists;
    PhotoAsset.findById = () => ({ select: () => ({ lean: async () => ({ _id: assetId, owner: ownerId, contentType: 'image/png', filename: 'x.png', data: Buffer.from('x') }) }) });
    MinistryPost.exists = async () => null;
    t.after(() => {
        User.findById = origUserFindById;
        PhotoAsset.findById = origAssetFindById;
        MinistryPost.exists = origPostExists;
    });

    User.findById = async () => pendingStudent;
    const pendingRes = await makeRequest(server, `/api/media/${assetId}`, {
        authorization: `Bearer ${signTestToken({ userId: String(pendingStudent._id), sessionVersion: 0 })}`,
    });
    assert.equal(pendingRes.response.statusCode, 403);

    User.findById = async () => approvedStudent;
    const outOfScopeRes = await makeRequest(server, `/api/media/${assetId}`, {
        authorization: `Bearer ${signTestToken({ userId: String(approvedStudent._id), sessionVersion: 0 })}`,
    });
    assert.equal(outOfScopeRes.response.statusCode, 403);
});

test('PATCH /api/users/me/password verifies current password, updates hash, and increments sessionVersion', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const userId = new mongoose.Types.ObjectId();
    const initialHash = await hashPassword('OldPassword123!');
    const user = {
        _id: userId,
        name: 'Mina Samir Adel Hanna',
        username: 'minasamir',
        phone: '+201001234567',
        role: 'student',
        isActive: true,
        sessionVersion: 1,
        password: initialHash,
        save: async () => {},
    };

    const origFindById = User.findById;
    User.findById = () => ({
        select: () => ({
            lean: async () => user,
            then: (resolve) => resolve(user),
        }),
        then: (resolve) => resolve(user),
    });
    t.after(() => { User.findById = origFindById; });

    const token = signTestToken({ userId: String(userId), sessionVersion: 1 });
    const wrongCurrent = await makeRequest(server, '/api/users/me/password', {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'PATCH', body: { currentPassword: 'WrongPassword!', newPassword: 'NewPassword456!' } });
    assert.equal(wrongCurrent.response.statusCode, 401);

    const updated = await makeRequest(server, '/api/users/me/password', {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'PATCH', body: { currentPassword: 'OldPassword123!', newPassword: 'NewPassword456!' } });
    assert.equal(updated.response.statusCode, 200);
    assert.equal(user.sessionVersion, 2);
    assert.equal(await verifyPassword('NewPassword456!', user.password), true);
    assert.ok(JSON.parse(updated.body).token);
});

test('validation, activeGradeIds, fieldEncryption, rateLimit account keying, cascade guard, and schema validators work', async (t) => {
    // activeGradeIds excludes legacy primary while gradeIds retains it
    assert.equal(activeGradeIds.has('primary'), false);
    assert.equal(gradeIds.has('primary'), true);

    // validEmail enforces <= 254 chars
    const longEmail = `${'a'.repeat(245)}@example.com`;
    assert.equal(validEmail(longEmail), false);
    assert.equal(validEmail('valid@example.com'), true);

    // fieldEncryption fallback and round-trip
    const prevKey = process.env.FIELD_ENCRYPTION_KEY;
    delete process.env.FIELD_ENCRYPTION_KEY;
    assert.equal(encryptField('29901011234567'), '29901011234567');
    process.env.FIELD_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    t.after(() => {
        if (prevKey === undefined) delete process.env.FIELD_ENCRYPTION_KEY;
        else process.env.FIELD_ENCRYPTION_KEY = prevKey;
    });
    const encrypted = encryptField('29901011234567');
    assert.equal(isEncryptedField(encrypted), true);
    assert.notEqual(encrypted, '29901011234567');
    assert.equal(decryptField(encrypted), '29901011234567');

    // deleteUserCascade rejects admin roles
    await assert.rejects(() => deleteUserCascade(new mongoose.Types.ObjectId(), 'admin'));
    await assert.rejects(() => deleteUserCascade(new mongoose.Types.ObjectId(), 'primary_admin'));

    // loginAccountRateLimit keys across IPs with limit 15
    const accountName = `distributed-user-${Date.now()}`;
    const sendAccountAttempt = async (ip) => {
        const res = {
            statusCode: 200,
            headers: {},
            set(h, v) { if (typeof h === 'string') this.headers[h] = v; else Object.assign(this.headers, h); return this; },
            status(c) { this.statusCode = c; return this; },
            json(b) { this.body = b; return this; },
        };
        await loginAccountRateLimit({ ip, body: { username: accountName } }, res, () => {});
        return res;
    };
    for (let i = 0; i < 15; i += 1) {
        const r = await sendAccountAttempt(`10.0.0.${i + 1}`);
        assert.equal(r.statusCode, 200);
        assert.ok(Number(r.headers['RateLimit-Reset']) >= 1);
    }
    const blocked = await sendAccountAttempt('10.0.0.99');
    assert.equal(blocked.statusCode, 429);

    // Model schema validators
    const badReading = new DailyReading({
        bookId: 'GEN', bookName: 'Genesis', chapter: 1, startVerse: 10, endVerse: 5, reference: 'Gen 1:10-5', text: 'text',
    });
    assert.ok(badReading.validateSync()?.errors?.endVerse);

    const badQuiz = new Quiz({
        title: 'Test',
        admin: new mongoose.Types.ObjectId(),
        questions: [{ prompt: 'Q1', options: ['A', 'B'], answerIndex: 2 }],
    });
    assert.ok(badQuiz.validateSync()?.errors?.['questions.0.answerIndex']);

    const badTripReg = new TripRegistration({
        trip: new mongoose.Types.ObjectId(),
        student: new mongoose.Types.ObjectId(),
        amountDue: 100,
        amountPaid: 150,
    });
    assert.ok(badTripReg.validateSync()?.errors?.amountPaid);
});

test('POST /api/tasks rejects invalid dueAt, POST /api/quizzes rejects >100 questions, and privacy policy omits OTP wording', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin', isActive: true, sessionVersion: 0 };
    const origFindById = User.findById;
    User.findById = async () => admin;
    t.after(() => { User.findById = origFindById; });

    const token = signTestToken({ userId: String(admin._id), sessionVersion: 0 });
    const badTask = await makeRequest(server, '/api/tasks', {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'POST', body: { title: 'Task 1', assignToGroup: true, dueAt: 'not-a-date' } });
    assert.equal(badTask.response.statusCode, 422);

    const tooManyQuestions = Array.from({ length: 101 }, (_, i) => ({
        prompt: `Question ${i + 1}`,
        options: ['A', 'B'],
        answerIndex: 0,
    }));
    const badQuiz = await makeRequest(server, '/api/quizzes', {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'POST', body: { title: 'Huge Quiz', questions: tooManyQuestions } });
    assert.equal(badQuiz.response.statusCode, 422);

    const privacy = await makeRequest(server, '/api/privacy-policy');
    assert.equal(privacy.response.statusCode, 200);
    assert.doesNotMatch(privacy.body, /phone verification codes expire/i);
});
