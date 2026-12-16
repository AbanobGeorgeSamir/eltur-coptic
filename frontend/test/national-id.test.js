import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getBirthDateFromNationalId,
  isValidEgyptianNationalId,
  maskNationalId,
} from '../src/utils/egyptianNationalId.js';

test('extracts birth date for 20th-century Egyptian national IDs (century digit 2)', () => {
  assert.equal(getBirthDateFromNationalId('29507151234567'), '1995-07-15');
  assert.equal(getBirthDateFromNationalId('28001010134567'), '1980-01-01');
  assert.equal(getBirthDateFromNationalId('28001018834567'), '1980-01-01');
});

test('extracts birth date for 21st-century Egyptian national IDs (century digit 3)', () => {
  assert.equal(getBirthDateFromNationalId('30502283534567'), '2005-02-28');
  assert.equal(getBirthDateFromNationalId('30402291234567'), '2004-02-29');
  assert.equal(isValidEgyptianNationalId('30402291234567'), true);
});

test('rejects invalid length, non-digits, invalid century, invalid governorate, impossible calendar dates, and future dates', () => {
  assert.equal(getBirthDateFromNationalId(''), '');
  assert.equal(getBirthDateFromNationalId('12345'), '');
  assert.equal(getBirthDateFromNationalId('19507151234567'), '');
  assert.equal(getBirthDateFromNationalId('40507151234567'), '');
  assert.equal(getBirthDateFromNationalId('30502291234567'), '');
  assert.equal(getBirthDateFromNationalId('30513011234567'), '');
  assert.equal(getBirthDateFromNationalId('39901011234567'), '');
  assert.equal(getBirthDateFromNationalId('3050228123456a'), '');
  assert.equal(getBirthDateFromNationalId('30502280034567'), '');
  assert.equal(getBirthDateFromNationalId('30502283634567'), '');
  assert.equal(getBirthDateFromNationalId('30502289934567'), '');
  assert.equal(isValidEgyptianNationalId('30502289934567'), false);
});

test('evaluates future dates against Africa/Cairo calendar date', () => {

  const cairoMay2 = new Date('2025-05-01T22:30:00Z');
  assert.equal(getBirthDateFromNationalId('32505020100001', cairoMay2), '2025-05-02');
  assert.equal(getBirthDateFromNationalId('32505030100001', cairoMay2), '');
});

test('masks national ID preserving only the last 4 digits', () => {
  assert.equal(maskNationalId('29507151234567'), '**********4567');
  assert.equal(maskNationalId('1234'), '1234');
  assert.equal(maskNationalId(''), '');
});
