const assert = require('node:assert/strict');
const test = require('node:test');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-local-validation';

const User = require('../models/User');
const FeaturedVerse = require('../models/FeaturedVerse');
const DailyReading = require('../models/DailyReading');
const VerseUpdateEvent = require('../models/VerseUpdateEvent');
const dbConfig = require('../config/db');
dbConfig.connectDB = async () => {};
const app = require('../server');

const makeRequest = (server, path, token, { method = 'GET', body } = {}) => new Promise((resolve, reject) => {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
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

const queryFor = (value) => {
    const query = {
        select: () => query,
        where: () => query,
        sort: () => query,
        limit: () => query,
        session: () => query,
        lean: async () => value,
        then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
    };
    return query;
};

const signToken = (user) => jwt.sign(
    { userId: String(user._id), sessionVersion: user.sessionVersion || 0 },
    process.env.JWT_SECRET,
    { expiresIn: '1h', issuer: 'eltor-coptic-api', audience: 'eltor-coptic-client' },
);

test('global admin can publish featured verse and daily reading to all grades or a specific grade', async (t) => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const admin = {
        _id: new mongoose.Types.ObjectId(),
        role: 'admin',
        isActive: true,
        sessionVersion: 0,
        notificationPreferences: { verseUpdates: true },
    };
    const secondaryStudent = {
        _id: new mongoose.Types.ObjectId(),
        role: 'student',
        grade: 'secondary',
        isActive: true,
        sessionVersion: 0,
        notificationPreferences: { verseUpdates: true },
    };
    const prepStudent = {
        _id: new mongoose.Types.ObjectId(),
        role: 'student',
        grade: 'preparatory',
        isActive: true,
        sessionVersion: 0,
        notificationPreferences: { verseUpdates: true },
    };
    const usersById = new Map([
        [String(admin._id), admin],
        [String(secondaryStudent._id), secondaryStudent],
        [String(prepStudent._id), prepStudent],
    ]);

    const originals = {
        userFindById: User.findById,
        verseFindOne: FeaturedVerse.findOne,
        verseFindOneAndUpdate: FeaturedVerse.findOneAndUpdate,
        verseFindOneAndDelete: FeaturedVerse.findOneAndDelete,
        readingFindOne: DailyReading.findOne,
        readingFindOneAndUpdate: DailyReading.findOneAndUpdate,
        readingFindOneAndDelete: DailyReading.findOneAndDelete,
        eventFindOne: VerseUpdateEvent.findOne,
        eventFind: VerseUpdateEvent.find,
        eventCreate: VerseUpdateEvent.create,
        startSession: mongoose.startSession,
    };
    t.after(() => {
        User.findById = originals.userFindById;
        FeaturedVerse.findOne = originals.verseFindOne;
        FeaturedVerse.findOneAndUpdate = originals.verseFindOneAndUpdate;
        FeaturedVerse.findOneAndDelete = originals.verseFindOneAndDelete;
        DailyReading.findOne = originals.readingFindOne;
        DailyReading.findOneAndUpdate = originals.readingFindOneAndUpdate;
        DailyReading.findOneAndDelete = originals.readingFindOneAndDelete;
        VerseUpdateEvent.findOne = originals.eventFindOne;
        VerseUpdateEvent.find = originals.eventFind;
        VerseUpdateEvent.create = originals.eventCreate;
        mongoose.startSession = originals.startSession;
    });

    const verses = new Map();
    const readings = new Map();
    const events = [];
    let tick = Date.parse('2026-06-01T10:00:00Z');
    const nextDate = () => new Date(tick += 1000);

    User.findById = (id) => queryFor(usersById.get(String(id)) || null);
    mongoose.startSession = async () => ({
        withTransaction: async (run) => run(),
        endSession: async () => {},
    });

    const pickRecord = (store, filter) => {
        if (typeof filter?.key === 'string') return store.get(filter.key) || null;
        if (filter?.key?.$in) {
            const matches = filter.key.$in.map((key) => store.get(key)).filter(Boolean);
            matches.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
            return matches[0] || null;
        }
        return null;
    };

    FeaturedVerse.findOne = (filter) => queryFor(pickRecord(verses, filter));
    FeaturedVerse.findOneAndDelete = (filter) => {
        const existing = verses.get(filter.key) || null;
        verses.delete(filter.key);
        return queryFor(existing);
    };
    FeaturedVerse.findOneAndUpdate = (filter, update) => {
        const record = {
            key: filter.key,
            grade: update.$set.grade,
            text: update.$set.text,
            reference: update.$set.reference,
            updatedAt: nextDate(),
        };
        verses.set(filter.key, record);
        return queryFor(record);
    };

    DailyReading.findOne = (filter) => queryFor(pickRecord(readings, filter));
    DailyReading.findOneAndDelete = (filter) => {
        const existing = readings.get(filter.key) || null;
        readings.delete(filter.key);
        return queryFor(existing);
    };
    DailyReading.findOneAndUpdate = (filter, update) => {
        const record = {
            key: filter.key,
            grade: update.$set.grade,
            bookId: update.$set.bookId,
            bookName: update.$set.bookName,
            chapter: update.$set.chapter,
            startVerse: update.$set.startVerse,
            endVerse: update.$set.endVerse,
            reference: update.$set.reference,
            text: update.$set.text,
            updatedAt: nextDate(),
        };
        readings.set(filter.key, record);
        return queryFor(record);
    };

    VerseUpdateEvent.findOne = (filter) => queryFor(events.find((item) => item.requestId === filter.requestId) || null);
    VerseUpdateEvent.create = async ([record]) => {
        const saved = { ...record, notify: record.notify !== false, createdAt: nextDate() };
        events.push(saved);
        return [saved];
    };
    VerseUpdateEvent.find = (filter = {}) => {
        const matched = events.filter((item) => {
            if (filter.notify && !item.notify) return false;
            if (!filter.$or) return true;
            return filter.$or.some((clause) => {
                if (clause.grade === null) return item.grade === null || item.grade === undefined;
                if (clause.grade?.$exists === false) return item.grade === undefined;
                if (clause.grade?.$in) return clause.grade.$in.includes(item.grade);
                return false;
            });
        });
        return queryFor(matched);
    };

    const adminToken = signToken(admin);
    const secondaryToken = signToken(secondaryStudent);
    const prepToken = signToken(prepStudent);

    const putGlobalVerse = await makeRequest(server, '/api/featured-verse', adminToken, {
        method: 'PUT',
        body: { text: 'Global verse', reference: 'John 3:16', grade: '' },
    });
    assert.equal(putGlobalVerse.response.statusCode, 200);
    assert.equal(JSON.parse(putGlobalVerse.body).data.grade, null);

    const putSecondaryVerse = await makeRequest(server, '/api/featured-verse', adminToken, {
        method: 'PUT',
        body: { text: 'Secondary verse', reference: 'Psalm 23:1', grade: 'secondary' },
    });
    assert.equal(putSecondaryVerse.response.statusCode, 200);
    assert.equal(JSON.parse(putSecondaryVerse.body).data.grade, 'secondary');

    const invalidGradeVerse = await makeRequest(server, '/api/featured-verse', adminToken, {
        method: 'PUT',
        body: { text: 'Bad', reference: 'John 1:1', grade: 'invalid_grade' },
    });
    assert.equal(invalidGradeVerse.response.statusCode, 422);

    const secondaryVerseRes = await makeRequest(server, '/api/featured-verse', secondaryToken);
    assert.equal(JSON.parse(secondaryVerseRes.body).data.text, 'Secondary verse');

    const prepVerseRes = await makeRequest(server, '/api/featured-verse', prepToken);
    assert.equal(JSON.parse(prepVerseRes.body).data.text, 'Global verse');

    const adminEditorSecondary = await makeRequest(server, '/api/featured-verse?grade=secondary', adminToken);
    assert.equal(JSON.parse(adminEditorSecondary.body).data.text, 'Secondary verse');

    const adminEditorEmptyGrade = await makeRequest(server, '/api/featured-verse?grade=preparatory', adminToken);
    assert.equal(JSON.parse(adminEditorEmptyGrade.body).data, null);

    const secondaryNotifs = JSON.parse((await makeRequest(server, '/api/notifications', secondaryToken)).body).data;
    assert.equal(secondaryNotifs.length, 2);

    const prepNotifs = JSON.parse((await makeRequest(server, '/api/notifications', prepToken)).body).data;
    assert.equal(prepNotifs.length, 1);
    assert.equal(prepNotifs[0].text, 'Global verse');

    const putGlobalReading = await makeRequest(server, '/api/daily-reading', adminToken, {
        method: 'PUT',
        body: {
            grade: '',
            bookId: 'Matt',
            bookName: 'متى',
            chapter: 1,
            startVerse: 1,
            endVerse: 2,
            reference: 'متى 1:1-2',
            text: 'Global reading text',
        },
    });
    assert.equal(putGlobalReading.response.statusCode, 200);

    const putSecondaryReading = await makeRequest(server, '/api/daily-reading', adminToken, {
        method: 'PUT',
        body: {
            grade: 'secondary',
            bookId: 'John',
            bookName: 'يوحنا',
            chapter: 3,
            startVerse: 16,
            endVerse: 16,
            reference: 'يوحنا 3:16',
            text: 'Secondary reading text',
        },
    });
    assert.equal(putSecondaryReading.response.statusCode, 200);

    const secondaryReadingRes = await makeRequest(server, '/api/daily-reading', secondaryToken);
    assert.equal(JSON.parse(secondaryReadingRes.body).data.text, 'Secondary reading text');

    const prepReadingRes = await makeRequest(server, '/api/daily-reading', prepToken);
    assert.equal(JSON.parse(prepReadingRes.body).data.text, 'Global reading text');

    const newerGlobalVerse = await makeRequest(server, '/api/featured-verse', adminToken, {
        method: 'PUT',
        body: { text: 'Newer global verse', reference: 'John 1:1', grade: '' },
    });
    assert.equal(newerGlobalVerse.response.statusCode, 200);
    const secondaryStillPriority = await makeRequest(server, '/api/featured-verse', secondaryToken);
    assert.equal(JSON.parse(secondaryStillPriority.body).data.text, 'Secondary verse');

    const revertVerse = await makeRequest(server, '/api/featured-verse?grade=secondary', adminToken, { method: 'DELETE' });
    assert.equal(revertVerse.response.statusCode, 200);
    const secondaryAfterRevert = await makeRequest(server, '/api/featured-verse', secondaryToken);
    assert.equal(JSON.parse(secondaryAfterRevert.body).data.text, 'Newer global verse');

    const revertReading = await makeRequest(server, '/api/daily-reading?grade=secondary', adminToken, { method: 'DELETE' });
    assert.equal(revertReading.response.statusCode, 200);
    const secondaryReadingAfterRevert = await makeRequest(server, '/api/daily-reading', secondaryToken);
    assert.equal(JSON.parse(secondaryReadingAfterRevert.body).data.text, 'Global reading text');
});
