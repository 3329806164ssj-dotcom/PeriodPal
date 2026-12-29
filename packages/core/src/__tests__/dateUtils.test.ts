import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, diffDays, getDaysInMonth, isValidISODate } from '../dateUtils.js';

test('isValidISODate validates calendar dates including leap years', () => {
  assert.equal(isValidISODate('2024-02-29'), true);
  assert.equal(isValidISODate('2026-02-29'), false);
  assert.equal(isValidISODate('2026-13-01'), false);
  assert.equal(isValidISODate('2026-04-31'), false);
  assert.equal(isValidISODate('2026-12-29'), true);
  assert.equal(isValidISODate('2026/12/29'), false);
});

test('diffDays and addDays handle month/year/leap boundaries cleanly', () => {
  assert.equal(diffDays('2026-12-28', '2027-01-03'), 6);
  assert.equal(addDays('2026-12-28', 6), '2027-01-03');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(getDaysInMonth(2024, 1), 29);
  assert.equal(getDaysInMonth(2026, 1), 28);
});
