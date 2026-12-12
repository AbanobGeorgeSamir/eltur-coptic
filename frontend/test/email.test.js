import test from 'node:test';
import assert from 'node:assert/strict';
import { EMAIL_REGEX, isValidComEmail, isValidEmail, normalizeEmail } from '../src/utils/email.js';

test('normalizeEmail trims and lowercases input safely', () => {
  assert.equal(normalizeEmail('  User.Name@Example.ORG  '), 'user.name@example.org');
  assert.equal(normalizeEmail(''), '');
  assert.equal(normalizeEmail(null), '');
});

test('isValidEmail accepts standard international and Egyptian TLDs', () => {
  assert.equal(isValidEmail('mina@gmail.com'), true);
  assert.equal(isValidEmail('servant@church.org'), true);
  assert.equal(isValidEmail('student@su.edu.eg'), true);
  assert.equal(isValidEmail('admin@sub.domain.net'), true);
  assert.equal(isValidEmail('  USER@Example.IO '), true);
});

test('isValidEmail rejects malformed addresses', () => {
  assert.equal(isValidEmail(''), false);
  assert.equal(isValidEmail('plainaddress'), false);
  assert.equal(isValidEmail('user@localhost'), false);
  assert.equal(isValidEmail('user@.com'), false);
  assert.equal(isValidEmail('user@domain..com'), false);
  assert.equal(isValidEmail('user name@example.com'), false);
  assert.equal(isValidEmail('user@domain.c'), false);
});

test('isValidComEmail remains a backwards-compatible alias of isValidEmail', () => {
  assert.equal(isValidComEmail, isValidEmail);
  assert.equal(EMAIL_REGEX.test('info@eltur-coptic.org'), true);
});
