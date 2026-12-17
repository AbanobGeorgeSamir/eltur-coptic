const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-local-validation';

const User = require('../models/User');
const Attendance = require('../models/Attendance');
const dbConfig = require('../config/db');
const { hashPassword } = require('../utils/passwords');

dbConfig.connectDB = async () => {};
dbConfig.testConnection = async () => {};
const app = require('../server');

const makeRequest = (server, path, headers = {}, { method = 'GET', body } = {}) => new Promise((resolve, reject) => {
    const request = http.request({
        host: '127.0.0.1',
        port: server.address().port,
        path,
        method,
        headers,
    }, (response) => {
        let data = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => { data += chunk; });
        response.on('end', () => resolve({ response, body: data }));
    });
    request.on('error', reject);
    request.end(body);
});

const signToken = (userId, sessionVersion = 0) => jwt.sign(
    { userId: String(userId), sessionVersion },
    process.env.JWT_SECRET,
    { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' },
);

const mockQuery = (value) => {
    const query = {
        select: () => query,
        lean: async () => value,
        then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
    };
    return query;
};

test('PATCH /api/users/me requires currentPassword and rotates sessionVersion on email or phone change', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const userId = new mongoose.Types.ObjectId();
    const passwordHash = await hashPassword('CorrectPass123!');
    const student = {
        _id: userId,
        name: 'First Second Third Fourth',
        username: 'student_reauth',
        email: 'old@example.com',
        phone: '+201001112222',
        role: 'student',
        grade: 'secondary',
        assignedAdmin: new mongoose.Types.ObjectId(),
        isActive: true,
        sessionVersion: 2,
    };

    let capturedUpdate = null;
    const origFindById = User.findById;
    const origFindByIdAndUpdate = User.findByIdAndUpdate;
    User.findById = (id) => ({
        select(fields) {
            if (String(id) !== String(userId)) return mockQuery(null);
            if (String(fields).includes('+password')) {
                return mockQuery({ ...student, password: passwordHash });
            }
            return mockQuery(student);
        },
    });
    User.findByIdAndUpdate = async (_id, update) => {
        capturedUpdate = update;
        return {
            ...student,
            ...(update.$set || {}),
            sessionVersion: student.sessionVersion + (update.$inc?.sessionVersion || 0),
        };
    };
    t.after(() => {
        User.findById = origFindById;
        User.findByIdAndUpdate = origFindByIdAndUpdate;
    });

    const authHeaders = {
        authorization: `Bearer ${signToken(userId, 2)}`,
        'content-type': 'application/json',
    };

    const missingPw = await makeRequest(server, '/api/users/me', authHeaders, {
        method: 'PATCH',
        body: JSON.stringify({ email: 'new@example.com' }),
    });
    assert.equal(missingPw.response.statusCode, 401);

    const wrongPw = await makeRequest(server, '/api/users/me', authHeaders, {
        method: 'PATCH',
        body: JSON.stringify({ phone: '+201009998888', currentPassword: 'WrongPassword!' }),
    });
    assert.equal(wrongPw.response.statusCode, 401);

    const validUpdate = await makeRequest(server, '/api/users/me', authHeaders, {
        method: 'PATCH',
        body: JSON.stringify({ email: 'new@example.com', currentPassword: 'CorrectPass123!' }),
    });
    assert.equal(validUpdate.response.statusCode, 200);
    assert.equal(capturedUpdate?.$inc?.sessionVersion, 1);
    const parsed = JSON.parse(validUpdate.body);
    assert.ok(parsed.token);
    const decoded = jwt.verify(parsed.token, process.env.JWT_SECRET, {
        issuer: 'eltor-coptic-api',
        audience: 'eltor-coptic-client',
    });
    assert.equal(decoded.sessionVersion, 3);
});

test('GET /api/meeting-groups is removed and returns 404', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const { response } = await makeRequest(server, '/api/meeting-groups?grade=secondary');
    assert.equal(response.statusCode, 404);
});

test('POST /api/push-token validates token format and never mutates other users', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const userId = new mongoose.Types.ObjectId();
    const student = {
        _id: userId,
        role: 'student',
        grade: 'secondary',
        assignedAdmin: new mongoose.Types.ObjectId(),
        isActive: true,
        sessionVersion: 0,
    };

    let updateManyCalled = false;
    const updateOneFilters = [];
    const origFindById = User.findById;
    const origUpdateMany = User.updateMany;
    const origUpdateOne = User.updateOne;
    User.findById = () => mockQuery(student);
    User.updateMany = async () => { updateManyCalled = true; };
    User.updateOne = async (filter) => { updateOneFilters.push(filter); };
    t.after(() => {
        User.findById = origFindById;
        User.updateMany = origUpdateMany;
        User.updateOne = origUpdateOne;
    });

    const authHeaders = {
        authorization: `Bearer ${signToken(userId, 0)}`,
        'content-type': 'application/json',
    };

    const shortRes = await makeRequest(server, '/api/push-token', authHeaders, {
        method: 'POST',
        body: JSON.stringify({ token: 'short_invalid_token_12345' }),
    });
    assert.equal(shortRes.response.statusCode, 422);

    const validToken = `${'a'.repeat(32)}:${'B1c2D3e4_-'.repeat(12)}`;
    const okRes = await makeRequest(server, '/api/push-token', authHeaders, {
        method: 'POST',
        body: JSON.stringify({ token: validToken }),
    });
    assert.equal(okRes.response.statusCode, 200);
    assert.equal(updateManyCalled, false);
    assert.equal(updateOneFilters.length, 2);
    for (const filter of updateOneFilters) {
        assert.equal(String(filter._id), String(userId));
    }
});

test('GET /api/attendance uses bounded aggregation with $skip and $limit', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const adminId = new mongoose.Types.ObjectId();
    const admin = { _id: adminId, role: 'admin', isActive: true, sessionVersion: 0 };
    let capturedPipeline = null;

    const origFindById = User.findById;
    const origAggregate = Attendance.aggregate;
    User.findById = () => mockQuery(admin);
    Attendance.aggregate = async (pipeline) => {
        capturedPipeline = pipeline;
        return [];
    };
    t.after(() => {
        User.findById = origFindById;
        Attendance.aggregate = origAggregate;
    });

    const { response, body } = await makeRequest(server, '/api/attendance?page=2&limit=25', {
        authorization: `Bearer ${signToken(adminId, 0)}`,
    });
    assert.equal(response.statusCode, 200);
    assert.ok(Array.isArray(capturedPipeline));
    assert.ok(capturedPipeline.some((stage) => stage.$skip === 25));
    assert.ok(capturedPipeline.some((stage) => stage.$limit === 26));
    assert.ok(!JSON.stringify(capturedPipeline).includes('"$ROOT"'));
    const groupStage = capturedPipeline.find((stage) => stage.$group);
    assert.ok(groupStage && groupStage.$group.docId && groupStage.$group.student);
    const parsed = JSON.parse(body);
    assert.deepEqual(parsed.pagination, { page: 2, limit: 25, hasMore: false });
});
