process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-that-is-long-enough-for-local-validation';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loginRateLimit, loginAccountRateLimit } = require('../middleware/rateLimit');

test('login IP and per-account limits are enforced without MongoDB counter records', async () => {
    const clientKey = `rate-limit-test-${Date.now()}`;
    let allowed = 0;

    const sendIp = async () => {
        const response = {
            statusCode: 200,
            headers: {},
            set(headers) { Object.assign(this.headers, headers); return this; },
            status(statusCode) { this.statusCode = statusCode; return this; },
            json(body) { this.body = body; return this; },
        };
        await loginRateLimit(
            { ip: clientKey, socket: { remoteAddress: clientKey } },
            response,
            (error) => { assert.ifError(error); allowed += 1; },
        );
        return response;
    };

    for (let index = 0; index < 40; index += 1) {
        assert.equal((await sendIp()).statusCode, 200);
    }
    const blockedIp = await sendIp();
    assert.equal(allowed, 40);
    assert.equal(blockedIp.statusCode, 429);
    assert.equal(blockedIp.headers['RateLimit-Remaining'], '0');

    const accountIdentifier = `acct-${Date.now()}`;
    const sendAccount = async (ip) => {
        const response = {
            statusCode: 200,
            headers: {},
            set(headers) { Object.assign(this.headers, headers); return this; },
            status(statusCode) { this.statusCode = statusCode; return this; },
            json(body) { this.body = body; return this; },
        };
        await loginAccountRateLimit(
            { ip, body: { username: accountIdentifier } },
            response,
            (error) => { assert.ifError(error); },
        );
        return response;
    };

    for (let index = 0; index < 10; index += 1) {
        assert.equal((await sendAccount(`ip-${index}`)).statusCode, 200);
    }
    const blockedAccount = await sendAccount('ip-99');
    assert.equal(blockedAccount.statusCode, 429);
});
