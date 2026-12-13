const assert = require('node:assert/strict');
const test = require('node:test');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-local-validation';

const User = require('../models/User');
const MinistryPost = require('../models/MinistryPost');
const dbConfig = require('../config/db');
dbConfig.connectDB = async () => {};
const app = require('../server');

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

test('pending unassigned students are blocked from student write routes', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const pendingStudent = {
        _id: new mongoose.Types.ObjectId(),
        role: 'student',
        grade: 'secondary',
        assignedAdmin: null,
        isActive: true,
        sessionVersion: 0,
    };
    const token = jwt.sign({ userId: String(pendingStudent._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' });
    const originalFindById = User.findById;
    User.findById = async () => pendingStudent;
    t.after(() => { User.findById = originalFindById; });

    const fakeId = new mongoose.Types.ObjectId().toString();
    const checks = [
        ['/api/trips/' + fakeId + '/register', 'POST', {}],
        ['/api/prayer-checklists', 'POST', { date: '2026-12-10', checks: {} }],
        ['/api/confessions', 'POST', { date: '2026-12-10' }],
        ['/api/tasks/' + fakeId + '/complete', 'PATCH', {}],
        ['/api/quizzes/' + fakeId + '/submit', 'POST', { answers: [0] }],
    ];

    for (const [path, method, body] of checks) {
        const { response } = await makeRequest(server, path, {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
        }, { method, body });
        assert.equal(response.statusCode, 403, `Expected 403 for ${method} ${path}`);
    }
});

test('post updates reject unsafe mediaUrl schemes even when overwriting mediaUrl', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const admin = {
        _id: new mongoose.Types.ObjectId(),
        role: 'admin',
        isActive: true,
        sessionVersion: 0,
    };
    const token = jwt.sign({ userId: String(admin._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' });
    const postId = new mongoose.Types.ObjectId();
    const originalFindById = User.findById;
    const originalFindOne = MinistryPost.findOne;
    User.findById = async () => admin;
    MinistryPost.findOne = async () => ({
        _id: postId,
        type: 'newsletter',
        title: 'Weekly News',
        mediaUrl: 'https://example.com/safe.png',
        published: true,
        assignedStudents: [],
        save: async () => { throw new Error('Should not save invalid mediaUrl'); },
    });
    t.after(() => {
        User.findById = originalFindById;
        MinistryPost.findOne = originalFindOne;
    });

    const { response } = await makeRequest(server, `/api/ministry/posts/${postId}`, {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, {
        method: 'PATCH',
        body: { mediaUrl: 'javascript:alert(1)' },
    });
    assert.equal(response.statusCode, 422);
});

test('admin password reset increments student sessionVersion to revoke active sessions', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const admin = {
        _id: new mongoose.Types.ObjectId(),
        role: 'admin',
        isActive: true,
        sessionVersion: 0,
    };
    const student = {
        _id: new mongoose.Types.ObjectId(),
        role: 'student',
        name: 'Abanoub George Samir Ibrahim',
        username: 'abanoub george samir ibrahim',
        phone: '+201001234567',
        guardianPhone: '+201009998887',
        sessionVersion: 2,
        save: async () => {},
    };
    const token = jwt.sign({ userId: String(admin._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' });
    const originalFindById = User.findById;
    const originalFindOne = User.findOne;
    User.findById = async () => admin;
    User.findOne = () => ({ select: async () => student });
    t.after(() => {
        User.findById = originalFindById;
        User.findOne = originalFindOne;
    });

    const { response } = await makeRequest(server, `/api/students/${student._id}`, {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, {
        method: 'PATCH',
        body: { password: 'NewStrongPassword123!' },
    });
    assert.equal(response.statusCode, 200);
    assert.equal(student.sessionVersion, 3);
});

test('legacy grade_admin and unknown roles do not bypass adminRoleMatchesGrade', () => {
    const { adminRoleMatchesGrade, adminRoleForGrade } = require('../config/grades');
    assert.equal(adminRoleForGrade('primary'), 'primary_admin');
    assert.equal(adminRoleMatchesGrade('admin', 'secondary'), true);
    assert.equal(adminRoleMatchesGrade('primary_admin', 'primary_1_3'), true);
    assert.equal(adminRoleMatchesGrade('primary_admin', 'secondary'), false);
    assert.equal(adminRoleMatchesGrade('grade_admin', 'secondary'), false);
    assert.equal(adminRoleMatchesGrade('unknown_role', 'secondary'), false);
});

test('pending unassigned students are also blocked from PATCH /api/confessions/:id', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const pendingStudent = {
        _id: new mongoose.Types.ObjectId(),
        role: 'student',
        grade: 'secondary',
        assignedAdmin: null,
        isActive: true,
        sessionVersion: 0,
    };
    const token = jwt.sign({ userId: String(pendingStudent._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' });
    const originalFindById = User.findById;
    User.findById = async () => pendingStudent;
    t.after(() => { User.findById = originalFindById; });

    const fakeId = new mongoose.Types.ObjectId().toString();
    const { response } = await makeRequest(server, `/api/confessions/${fakeId}`, {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'PATCH', body: { note: 'updated' } });
    assert.equal(response.statusCode, 403);
});

test('PATCH /api/ministry/posts/:id rejects non-string mediaUrl and applies startTime/endTime edits', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin', isActive: true, sessionVersion: 0 };
    const token = jwt.sign({ userId: String(admin._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' });
    const postId = new mongoose.Types.ObjectId();
    const liturgyPost = {
        _id: postId,
        type: 'liturgy',
        title: 'Friday Liturgy',
        liturgyType: 'permanent',
        dayOfWeek: 'friday',
        startTime: '07:00',
        endTime: '09:00',
        published: true,
        assignedStudents: [],
        save: async () => {},
    };
    const originalFindById = User.findById;
    const originalFindOne = MinistryPost.findOne;
    User.findById = async () => admin;
    MinistryPost.findOne = async () => liturgyPost;
    t.after(() => {
        User.findById = originalFindById;
        MinistryPost.findOne = originalFindOne;
    });

    const badMedia = await makeRequest(server, `/api/ministry/posts/${postId}`, {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'PATCH', body: { mediaUrl: { evil: true } } });
    assert.equal(badMedia.response.statusCode, 422);

    const timeUpdate = await makeRequest(server, `/api/ministry/posts/${postId}`, {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'PATCH', body: { startTime: '08:00', endTime: '10:30' } });
    assert.equal(timeUpdate.response.statusCode, 200);
    assert.equal(liturgyPost.startTime, '08:00');
    assert.equal(liturgyPost.endTime, '10:30');
});

test('GET /api/students masks nationalId while GET /api/students/:id returns full value', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin', isActive: true, sessionVersion: 0 };
    const studentId = new mongoose.Types.ObjectId();
    const student = {
        _id: studentId,
        name: 'Mina Samir Adel Hanna',
        username: 'minasamir',
        phone: '+201001234567',
        role: 'student',
        nationalId: '29901011234567',
    };
    const token = jwt.sign({ userId: String(admin._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' });
    const originalFindById = User.findById;
    const originalFind = User.find;
    const originalFindOne = User.findOne;
    User.findById = async () => admin;
    User.find = () => ({
        populate() { return this; },
        select() { return this; },
        sort() { return this; },
        limit() { return this; },
        lean: async () => [student],
    });
    User.findOne = () => ({
        populate() { return this; },
        select() { return this; },
        lean: async () => student,
    });
    t.after(() => {
        User.findById = originalFindById;
        User.find = originalFind;
        User.findOne = originalFindOne;
    });

    const listRes = await makeRequest(server, '/api/students', { authorization: `Bearer ${token}` });
    assert.equal(listRes.response.statusCode, 200);
    assert.equal(JSON.parse(listRes.body).data[0].nationalId, '**********4567');

    const singleRes = await makeRequest(server, `/api/students/${studentId}`, { authorization: `Bearer ${token}` });
    assert.equal(singleRes.response.statusCode, 200);
    assert.equal(JSON.parse(singleRes.body).data.nationalId, '29901011234567');
});

test('POST /api/auth/parents/register does not enumerate guardian phones and login rejects non-string usernames', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const originalCreate = User.create;
    User.create = async (input) => ({ ...input, _id: new mongoose.Types.ObjectId() });
    t.after(() => { User.create = originalCreate; });

    const parentReg = await makeRequest(server, '/api/auth/parents/register', {
        'content-type': 'application/json',
    }, {
        method: 'POST',
        body: {
            name: 'Parent Full Name',
            username: 'parentuser',
            phone: '+201009991111',
            password: 'secure-password',
            privacyAccepted: true,
        },
    });
    assert.equal(parentReg.response.statusCode, 201);

    const nonStringLogin = await makeRequest(server, '/api/auth/login', {
        'content-type': 'application/json',
    }, {
        method: 'POST',
        body: { username: { $ne: '' }, password: 'secure-password' },
    });
    assert.equal(nonStringLogin.response.statusCode, 422);
});

test('PATCH /api/users/me validates isDeacon boolean and allows parent name updates without four parts', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const parent = {
        _id: new mongoose.Types.ObjectId(),
        role: 'parent',
        name: 'Parent User',
        phone: '+201001234567',
        isActive: true,
        sessionVersion: 0,
    };
    const token = jwt.sign({ userId: String(parent._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' });
    const originalFindById = User.findById;
    const originalFindByIdAndUpdate = User.findByIdAndUpdate;
    User.findById = async () => parent;
    User.findByIdAndUpdate = async (_id, update) => ({ ...parent, ...update.$set });
    t.after(() => {
        User.findById = originalFindById;
        User.findByIdAndUpdate = originalFindByIdAndUpdate;
    });

    const badDeacon = await makeRequest(server, '/api/users/me', {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'PATCH', body: { isDeacon: 'false' } });
    assert.equal(badDeacon.response.statusCode, 422);

    const parentRename = await makeRequest(server, '/api/users/me', {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, { method: 'PATCH', body: { name: 'Mariam Hanna' } });
    assert.equal(parentRename.response.statusCode, 200);
    assert.equal(JSON.parse(parentRename.body).user.name, 'Mariam Hanna');
});

test('POST /api/quizzes rejects whitespace-only prompts and options', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin', isActive: true, sessionVersion: 0 };
    const token = jwt.sign({ userId: String(admin._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' });
    const originalFindById = User.findById;
    User.findById = async () => admin;
    t.after(() => { User.findById = originalFindById; });

    const blankOption = await makeRequest(server, '/api/quizzes', {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }, {
        method: 'POST',
        body: {
            title: 'Bible Quiz',
            questions: [{ prompt: 'Question 1', options: ['Valid', '   '], answerIndex: 0 }],
        },
    });
    assert.equal(blankOption.response.statusCode, 422);
});

test('PATCH /api/users/me and PATCH /api/students/:id preserve login username when updating name', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const student = {
        _id: new mongoose.Types.ObjectId(),
        role: 'student',
        name: 'Mina George Samir Hanna',
        username: 'mina.login',
        phone: '+201001234567',
        guardianPhone: '+201009876543',
        grade: 'secondary',
        isActive: true,
        sessionVersion: 0,
        async save() { return this; },
    };
    const admin = {
        _id: new mongoose.Types.ObjectId(),
        role: 'admin',
        name: 'Church Admin User',
        username: 'admin.login',
        phone: '+201001111111',
        isActive: true,
        sessionVersion: 0,
    };

    const studentToken = jwt.sign({ userId: String(student._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' });
    const adminToken = jwt.sign({ userId: String(admin._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' });

    const originalFindById = User.findById;
    const originalFindByIdAndUpdate = User.findByIdAndUpdate;
    const originalFindOne = User.findOne;
    let capturedSelfUpdate = null;

    User.findById = async (id) => (String(id) === String(admin._id) ? admin : student);
    User.findByIdAndUpdate = async (_id, update) => {
        capturedSelfUpdate = update;
        return { ...student, ...update.$set };
    };
    User.findOne = () => ({
        select: async () => student,
    });
    t.after(() => {
        User.findById = originalFindById;
        User.findByIdAndUpdate = originalFindByIdAndUpdate;
        User.findOne = originalFindOne;
    });

    const selfRename = await makeRequest(server, '/api/users/me', {
        authorization: `Bearer ${studentToken}`,
        'content-type': 'application/json',
    }, {
        method: 'PATCH',
        body: { name: 'Mina George Samir Shenouda', username: 'hacked.username' },
    });
    assert.equal(selfRename.response.statusCode, 200);
    assert.equal(capturedSelfUpdate.$set.name, 'Mina George Samir Shenouda');
    assert.equal(capturedSelfUpdate.$set.username, undefined);
    const selfUser = JSON.parse(selfRename.body).user;
    assert.equal(selfUser.name, 'Mina George Samir Shenouda');
    assert.equal(selfUser.username, 'mina.login');

    const adminRename = await makeRequest(server, `/api/students/${student._id}`, {
        authorization: `Bearer ${adminToken}`,
        'content-type': 'application/json',
    }, {
        method: 'PATCH',
        body: { name: 'Mina George Samir Mikhail', username: 'other.username' },
    });
    assert.equal(adminRename.response.statusCode, 200);
    assert.equal(student.name, 'Mina George Samir Mikhail');
    assert.equal(student.username, 'mina.login');
    const updatedStudent = JSON.parse(adminRename.body).user;
    assert.equal(updatedStudent.name, 'Mina George Samir Mikhail');
    assert.equal(updatedStudent.username, 'mina.login');
});
