const test = require('node:test');
const assert = require('node:assert/strict');
const { validEmail, validPhone, validPassword, normalizePhone, hasFourPartName } = require('../utils/validation');

test('email validation accepts valid multi-TLD addresses and rejects malformed ones', () => {
    assert.equal(validEmail('student@example.com'), true);
    assert.equal(validEmail('student@school.org'), true);
    assert.equal(validEmail('student@university.edu.eg'), true);
    assert.equal(validEmail('student @example.com'), false);
    assert.equal(validEmail('student@example .com'), false);
    assert.equal(validEmail('studentexample.com'), false);
    assert.equal(validEmail('student@example.a'), false);
});

test('full names need at least four parts', () => {
    assert.equal(hasFourPartName('Mary Mina George Hanna'), true);
    assert.equal(hasFourPartName('Mary Mina George'), false);
});

test('phone numbers normalize to international digits and validate as E.164', () => {
    assert.equal(normalizePhone('+20 (100) 123-4567'), '+201001234567');
    assert.equal(validPhone('+201001234567'), true);
    assert.equal(validPhone('01001234567'), false);
});

test('password validation requires length, letters, digits, and rejects common weak values', () => {
    assert.equal(validPassword('Church2026'), true);
    assert.equal(validPassword('مرقس2026'), true);
    assert.equal(validPassword('short1a'), false);
    assert.equal(validPassword('12345678'), false);
    assert.equal(validPassword('password1'), false);
    assert.equal(validPassword('aaaaaaaa'), false);
    assert.equal(validPassword('onlyletters'), false);
    assert.equal(validPassword('9876543210'), false);
});
