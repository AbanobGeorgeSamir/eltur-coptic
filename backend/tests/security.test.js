const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { hashPassword, verifyPassword, needsRehash } = require('../utils/passwords');

test('passwords must use the salted scrypt format and still verify legacy p=3 hashes', async () => {
    const hash = await hashPassword('church-account-password');
    assert.notEqual(hash, 'church-account-password');
    assert.match(hash, /^scrypt\$32768\$8\$1\$/);
    assert.equal(await verifyPassword('church-account-password', hash), true);
    assert.equal(await verifyPassword('wrong-password', hash), false);
    assert.equal(await verifyPassword('legacy-password', 'legacy-password'), false);
    assert.equal(needsRehash(hash), false);

    // Verify backwards compatibility with previously stored p=3 hashes
    const salt = '0123456789abcdef0123456789abcdef';
    const derived = crypto.scryptSync('legacy-p3-password', salt, 64, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
    const legacyP3Hash = `scrypt$32768$8$3$${salt}$${derived.toString('hex')}`;
    assert.equal(await verifyPassword('legacy-p3-password', legacyP3Hash), true);
    assert.equal(needsRehash(legacyP3Hash), true);
});
