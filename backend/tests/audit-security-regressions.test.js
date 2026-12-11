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
    const token = jwt.sign({ userId: String(pendingStudent._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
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
    const token = jwt.sign({ userId: String(admin._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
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
    const token = jwt.sign({ userId: String(admin._id), sessionVersion: 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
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
