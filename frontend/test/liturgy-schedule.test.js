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
  // Friday 2026-01-02 07:00 Cairo (UTC+2) = 2026-01-02T05:00:00Z
  const fridayMorning = new Date('2026-01-02T05:00:00Z');

  // Same day at 08:00 Cairo -> 60 minutes ahead
  assert.equal(
    nextLiturgyOffsetMinutes({ liturgyType: 'permanent', dayOfWeek: 'friday', startTime: '08:00', endTime: '10:30' }, fridayMorning),
    60,
  );

  // Currently in progress (06:30 to 09:00 Cairo) -> 0 minutes
  assert.equal(
    nextLiturgyOffsetMinutes({ liturgyType: 'permanent', dayOfWeek: 'friday', startTime: '06:30', endTime: '09:00' }, fridayMorning),
    0,
  );

  // Already ended today (05:00 to 06:30 Cairo) -> wraps to next Friday (7 days - 2h = 9960m)
  assert.equal(
    nextLiturgyOffsetMinutes({ liturgyType: 'permanent', dayOfWeek: 'friday', startTime: '05:00', endTime: '06:30' }, fridayMorning),
    7 * 24 * 60 - 120,
  );
});

test('compareUpcomingLiturgies orders sooner liturgies first and handles temporary events', () => {
  const now = new Date('2026-01-02T05:00:00Z'); // Friday 07:00 Cairo
  const tempSooner = { liturgyType: 'temporary', title: 'قداس خاص', startAt: '2026-01-02T05:30:00Z' }; // +30m
  const permLater = { liturgyType: 'permanent', title: 'قداس الجمعة', dayOfWeek: 'friday', startTime: '08:00' }; // +60m
  const sorted = [permLater, tempSooner].sort((a, b) => compareUpcomingLiturgies(a, b, now));
  assert.equal(sorted[0].title, 'قداس خاص');
  assert.equal(sorted[1].title, 'قداس الجمعة');
  assert.equal(cairoWeekdayLabels.sunday, 'الأحد');
});
