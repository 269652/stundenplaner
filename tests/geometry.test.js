import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutLanes, periodRect, periodAtMinute, nearestPeriodStart, clampStart, dayBounds, minuteAtY } from '../src/core/geometry.js';
import { PERIODS } from './fixtures.js';

test('dayBounds: früheste Start- bis späteste Endzeit', () => assert.deepEqual(dayBounds(PERIODS), { startMin: 480, endMin: 805 }));

test('periodRect und minuteAtY sind zueinander invers', () => {
  const r = periodRect(PERIODS, 2, 2, { dayStartMin: 480, pxPerMin: 2 });
  assert.deepEqual(r, { top: (595 - 480) * 2, height: (690 - 595) * 2 });
  assert.equal(minuteAtY(r.top, { dayStartMin: 480, pxPerMin: 2 }), 595);
});

test('periodAtMinute: enthaltende Stunde, sonst die nächstgelegene (Pausen)', () => {
  assert.equal(periodAtMinute(PERIODS, 500), 0);
  assert.equal(periodAtMinute(PERIODS, 526), 0);   // Pause 08:45–08:50: näher am Ende von Stunde 1
  assert.equal(periodAtMinute(PERIODS, 529), 1);   // … und näher am Beginn von Stunde 2
  assert.equal(periodAtMinute(PERIODS, 531), 1);
  assert.equal(periodAtMinute(PERIODS, 580), 1);   // Pause 09:35–09:55: näher an Stunde 2
  assert.equal(periodAtMinute(PERIODS, 590), 2);
  assert.equal(periodAtMinute(PERIODS, 100), 0);
  assert.equal(periodAtMinute(PERIODS, 9999), 5);
});

test('nearestPeriodStart rastet die Oberkante auf den nächsten Stundenbeginn ein', () => {
  assert.equal(nearestPeriodStart(PERIODS, 483), 0);
  assert.equal(nearestPeriodStart(PERIODS, 540), 1);
  assert.equal(nearestPeriodStart(PERIODS, 595), 2);
});

test('clampStart hält die Stunde im Raster', () => {
  assert.equal(clampStart(PERIODS, 5, 2), 4);
  assert.equal(clampStart(PERIODS, -3, 1), 0);
  assert.equal(clampStart(PERIODS, 2, 2), 2);
});

test('layoutLanes: überlappende Stunden werden nebeneinander gelegt', () => {
  const L = (id, start, length) => ({ id, start, length });
  const r = layoutLanes([L('a', 0, 2), L('b', 1, 2), L('c', 2, 1), L('d', 5, 1)]);
  assert.deepEqual(r.a, { lane: 0, lanes: 2 });
  assert.deepEqual(r.b, { lane: 1, lanes: 2 });
  assert.deepEqual(r.c, { lane: 0, lanes: 2 });
  assert.deepEqual(r.d, { lane: 0, lanes: 1 });
});
