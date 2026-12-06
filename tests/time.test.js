import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, formatTime, periodSpan, mondayOf, addDays, dayIndexOf, datesBetween, dateOfDay, slotsOf } from '../src/core/time.js';
import { PERIODS } from './fixtures.js';

test('parseTime/formatTime sind invers', () => {
  assert.equal(parseTime('08:45'), 525);
  assert.equal(formatTime(525), '08:45');
  assert.equal(formatTime(parseTime('13:05')), '13:05');
});

test('periodSpan liefert Start der ersten und Ende der letzten Stunde', () => {
  assert.deepEqual(periodSpan(PERIODS, 1, 2), { startMin: 530, endMin: 640 });
  assert.deepEqual(periodSpan(PERIODS, 0, 1), { startMin: 480, endMin: 525 });
});

test('slotsOf listet belegte Stundenindizes', () => {
  assert.deepEqual(slotsOf({ start: 2, length: 3 }), [2, 3, 4]);
});

test('Datumsarithmetik ist zeitzonenunabhängig (UTC)', () => {
  assert.equal(mondayOf('2026-12-09'), '2026-12-07');
  assert.equal(mondayOf('2026-12-07'), '2026-12-07');
  assert.equal(mondayOf('2026-12-13'), '2026-12-07'); // Sonntag gehört zur Woche davor
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(dateOfDay('2026-12-07', 4), '2026-12-11');
});

test('dayIndexOf: Mo=0 … Fr=4, Wochenende=null', () => {
  assert.equal(dayIndexOf('2026-12-07'), 0);
  assert.equal(dayIndexOf('2026-12-11'), 4);
  assert.equal(dayIndexOf('2026-12-12'), null);
  assert.equal(dayIndexOf('2026-12-13'), null);
});

test('datesBetween ist inklusiv und enthält nur Schultage (Mo–Fr)', () => {
  assert.deepEqual(datesBetween('2026-12-10', '2026-12-15'),
    ['2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15']);
  assert.deepEqual(datesBetween('2026-12-15', '2026-12-10'), []);
});

import { isoWeek, nextSchoolDay, prevSchoolDay } from '../src/core/time.js';

test('isoWeek: ISO-8601-Kalenderwochen inkl. Jahreswechsel', () => {
  assert.equal(isoWeek('2026-12-07'), 50);
  assert.equal(isoWeek('2026-12-31'), 53);
  assert.equal(isoWeek('2027-01-01'), 53);
  assert.equal(isoWeek('2027-01-04'), 1);
  assert.equal(isoWeek('2024-12-30'), 1);
});

test('nextSchoolDay/prevSchoolDay überspringen das Wochenende', () => {
  assert.equal(nextSchoolDay('2026-12-11'), '2026-12-14');
  assert.equal(nextSchoolDay('2026-12-12'), '2026-12-14');
  assert.equal(nextSchoolDay('2026-12-07'), '2026-12-08');
  assert.equal(prevSchoolDay('2026-12-07'), '2026-12-04');
  assert.equal(prevSchoolDay('2026-12-13'), '2026-12-11');
});
