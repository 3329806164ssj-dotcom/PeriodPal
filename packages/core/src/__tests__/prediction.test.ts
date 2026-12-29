import test from 'node:test';
import assert from 'node:assert/strict';
import { predictCycle } from '../prediction.js';
import type { PeriodRecord } from '../types.js';

function makePeriod(startDate: string, endDate: string | null = null, id?: string): PeriodRecord {
  return {
    id: id ?? `p_${startDate}`,
    userId: 'user_synthetic_test',
    startDate,
    endDate,
    createdAt: `${startDate}T00:00:00.000Z`,
    updatedAt: `${startDate}T00:00:00.000Z`,
  };
}

test('predictCycle never defaults to 28 days when no data exists', () => {
  const result = predictCycle([], '2026-12-29');
  assert.equal(result.status, 'no_data');
  assert.equal(result.confidence, 'insufficient');
  assert.equal(result.predictedCycleLengthDays, null);
  assert.equal(result.predictedStartDate, null);
  assert.equal(result.windowStartDate, null);
  assert.equal(result.windowEndDate, null);
});

test('predictCycle reports insufficient data with 1 period logged (no 28-day fallback)', () => {
  const result = predictCycle([makePeriod('2026-12-01', '2026-12-05')], '2026-12-29');
  assert.equal(result.status, 'insufficient_data');
  assert.equal(result.confidence, 'insufficient');
  assert.equal(result.predictedCycleLengthDays, null);
  assert.equal(result.predictedStartDate, null);
  assert.equal(result.stats.averagePeriodDurationDays, 5);
  assert.ok(result.notices.some((n) => n.includes('28')));
});

test('predictCycle uses actual single cycle length (35d) rather than 28d for preliminary estimate', () => {
  const periods = [
    makePeriod('2026-10-01', '2026-10-05'),
    makePeriod('2026-11-05', '2026-11-09'),
  ];
  const result = predictCycle(periods, '2026-11-20');
  assert.equal(result.status, 'preliminary');
  assert.equal(result.confidence, 'insufficient');
  assert.equal(result.predictedCycleLengthDays, 35);
  assert.equal(result.predictedStartDate, '2026-12-10');
  assert.ok(result.windowHalfWidthDays !== null && result.windowHalfWidthDays >= 4);
});

test('predictCycle gives relatively_stable prediction and narrow honest window for regular cycles', () => {
  const periods = [
    makePeriod('2026-07-01', '2026-07-05'),
    makePeriod('2026-07-30', '2026-08-03'), // 29
    makePeriod('2026-08-29', '2026-09-02'), // 30
    makePeriod('2026-09-27', '2026-10-01'), // 29
    makePeriod('2026-10-27', '2026-10-31'), // 30
    makePeriod('2026-11-25', '2026-11-29'), // 29
  ];
  const result = predictCycle(periods, '2026-12-10');
  assert.equal(result.status, 'predicted');
  assert.equal(result.confidence, 'relatively_stable');
  assert.equal(result.irregularityLevel, 'regular');
  assert.ok(result.predictedCycleLengthDays === 29 || result.predictedCycleLengthDays === 30);
  assert.ok(result.windowHalfWidthDays !== null && result.windowHalfWidthDays <= 3);
  assert.ok(result.windowStartDate! < result.predictedStartDate!);
  assert.ok(result.windowEndDate! > result.predictedStartDate!);
});

test('predictCycle handles irregular cycles with low confidence and wide interval', () => {
  const periods = [
    makePeriod('2026-05-01', '2026-05-05'),
    makePeriod('2026-05-26', '2026-05-30'), // 25
    makePeriod('2026-07-06', '2026-07-11'), // 41
    makePeriod('2026-08-03', '2026-08-07'), // 28
    makePeriod('2026-09-11', '2026-09-16'), // 39
    makePeriod('2026-10-14', '2026-10-18'), // 33
  ];
  const result = predictCycle(periods, '2026-11-01');
  assert.equal(result.status, 'predicted');
  assert.equal(result.confidence, 'low');
  assert.equal(result.irregularityLevel, 'irregular');
  assert.ok(result.windowHalfWidthDays !== null && result.windowHalfWidthDays >= 7);
  assert.ok(result.notices.some((n) => n.includes('波动较大')));
});

test('predictCycle prioritizes recent 3-6 cycles while preserving full history', () => {
  // Older cycles were 26 days; recent 4 cycles shifted to 34-35 days
  const periods = [
    makePeriod('2025-11-01'),
    makePeriod('2025-11-27'), // 26
    makePeriod('2025-12-23'), // 26
    makePeriod('2026-01-18'), // 26
    makePeriod('2026-02-13'), // 26
    makePeriod('2026-03-19'), // 35
    makePeriod('2026-04-22'), // 34
    makePeriod('2026-05-27'), // 35
    makePeriod('2026-06-30'), // 34
  ];
  const result = predictCycle(periods, '2026-07-10');
  assert.equal(result.stats.validCyclesCount, 8);
  assert.equal(result.stats.recentCyclesUsedCount, 6);
  // All-time average is ~30.3, while recency-weighted recent window should pull closer to 33-34
  assert.ok(result.predictedCycleLengthDays !== null && result.predictedCycleLengthDays >= 32);
  assert.ok(result.stats.averageCycleDays! < result.stats.weightedRecentCycleDays!);
});

test('predictCycle flags potential missed-log gap (>90d) without deleting history', () => {
  const periods = [
    makePeriod('2026-01-01'),
    makePeriod('2026-01-31'), // 30
    makePeriod('2026-03-01'), // 29
    makePeriod('2026-08-01'), // 153 -> anomaly gap
    makePeriod('2026-09-01'), // 31
  ];
  const result = predictCycle(periods, '2026-09-15');
  assert.equal(result.allIntervals.length, 4);
  assert.equal(result.stats.anomalyCyclesCount, 1);
  assert.equal(result.stats.validCyclesCount, 3);
  assert.equal(result.predictedCycleLengthDays, 30);
  assert.ok(result.notices.some((n) => n.includes('异常间隔')));
});

test('predictCycle flags overdue status when today passes windowEndDate', () => {
  const periods = [
    makePeriod('2026-08-01'),
    makePeriod('2026-08-29'), // 28
    makePeriod('2026-09-26'), // 28
    makePeriod('2026-10-24'), // 28
  ];
  const result = predictCycle(periods, '2026-12-01');
  assert.equal(result.isOverdue, true);
  assert.ok(result.daysPastWindow > 0);
  assert.ok(result.notices.some((n) => n.includes('超出预测区间')));
});
