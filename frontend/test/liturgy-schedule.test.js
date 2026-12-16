import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cairoWeekdayLabels,
  compareUpcomingLiturgies,
  isPermanentLiturgy,
  nextLiturgyOffsetMinutes,
} from '../src/utils/liturgySchedule.js';

test('isPermanentLiturgy identifies explicit permanent and legacy undated liturgies', () => {
  assert.equal(isPermanentLiturgy({ liturgyType: 'permanent' }), true);
  assert.equal(isPermanentLiturgy({ title: 'قداس الجمعة' }), true);
  assert.equal(isPermanentLiturgy({ liturgyType: 'temporary', eventAt: '2026-05-01T06:00:00Z' }), false);
  assert.equal(isPermanentLiturgy({ eventAt: '2026-05-01T06:00:00Z' }), false);
});

test('nextLiturgyOffsetMinutes computes offsets in Africa/Cairo timezone', () => {

  const fridayMorning = new Date('2026-01-02T05:00:00Z');

  assert.equal(
    nextLiturgyOffsetMinutes({ liturgyType: 'permanent', dayOfWeek: 'friday', startTime: '08:00', endTime: '10:30' }, fridayMorning),
    60,
  );

  assert.equal(
    nextLiturgyOffsetMinutes({ liturgyType: 'permanent', dayOfWeek: 'friday', startTime: '06:30', endTime: '09:00' }, fridayMorning),
    0,
  );

  assert.equal(
    nextLiturgyOffsetMinutes({ liturgyType: 'permanent', dayOfWeek: 'friday', startTime: '05:00', endTime: '06:30' }, fridayMorning),
    7 * 24 * 60 - 120,
  );
});

test('compareUpcomingLiturgies orders sooner liturgies first and handles temporary events', () => {
  const now = new Date('2026-01-02T05:00:00Z');
  const tempSooner = { liturgyType: 'temporary', title: 'قداس خاص', startAt: '2026-01-02T05:30:00Z' };
  const permLater = { liturgyType: 'permanent', title: 'قداس الجمعة', dayOfWeek: 'friday', startTime: '08:00' };
  const sorted = [permLater, tempSooner].sort((a, b) => compareUpcomingLiturgies(a, b, now));
  assert.equal(sorted[0].title, 'قداس خاص');
  assert.equal(sorted[1].title, 'قداس الجمعة');
  assert.equal(cairoWeekdayLabels.sunday, 'الأحد');
});
