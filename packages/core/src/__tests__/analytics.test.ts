import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAnalyticsSummary } from '../analytics.js';
import type { DailyLog, PeriodRecord } from '../types.js';

test('computeAnalyticsSummary returns honest empty values with zero fake data', () => {
  const summary = computeAnalyticsSummary([], [], '2026-12-29');
  assert.equal(summary.twelveMonthTrend.length, 0);
  assert.equal(summary.averageCycleLength12m, null);
  assert.equal(summary.averagePeriodDurationDays, null);
  assert.equal(summary.symptomFrequencies.length, 0);
  assert.equal(summary.irregularityLevel, 'unknown');
  assert.equal(summary.totalPeriodLogs, 0);
  assert.equal(summary.totalDailyLogs, 0);
});

test('computeAnalyticsSummary accurately computes cycle trend, delta, duration, and symptoms', () => {
  const periods: PeriodRecord[] = [
    { id: '1', userId: 'u1', startDate: '2026-07-01', endDate: '2026-07-05', createdAt: '', updatedAt: '' },
    { id: '2', userId: 'u1', startDate: '2026-07-31', endDate: '2026-08-03', createdAt: '', updatedAt: '' }, // 30d
    { id: '3', userId: 'u1', startDate: '2026-09-02', endDate: '2026-09-06', createdAt: '', updatedAt: '' }, // 33d (+3)
    { id: '4', userId: 'u1', startDate: '2026-10-01', endDate: '2026-10-05', createdAt: '', updatedAt: '' }, // 29d (-4)
  ];
  const logs: DailyLog[] = [
    {
      id: 'l1',
      userId: 'u1',
      date: '2026-10-01',
      flow: 'medium',
      cramps: 2,
      symptoms: ['backache', 'fatigue'],
      customSymptoms: ['怕冷'],
      moods: ['sensitive'],
      sleepQuality: 3,
      sleepHours: 6.5,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'l2',
      userId: 'u1',
      date: '2026-10-02',
      flow: 'heavy',
      cramps: 3,
      symptoms: ['backache'],
      customSymptoms: [],
      moods: ['low', 'sensitive'],
      sleepQuality: 2,
      sleepHours: 5.5,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const summary = computeAnalyticsSummary(periods, logs, '2026-10-15');
  assert.equal(summary.twelveMonthTrend.length, 3);
  assert.equal(summary.twelveMonthTrend[1]?.deltaFromPreviousDays, 3);
  assert.equal(summary.twelveMonthTrend[2]?.deltaFromPreviousDays, -4);
  assert.equal(summary.averageCycleLength12m, 30.7);
  assert.equal(summary.averagePeriodDurationDays, 4.8); // (5+4+5+5)/4 = 4.75 -> 4.8
  assert.equal(summary.symptomFrequencies[0]?.label, '腰酸');
  assert.equal(summary.symptomFrequencies[0]?.count, 2);
  assert.equal(summary.symptomFrequencies[0]?.percentageOfLoggedDays, 100);
  assert.ok(summary.symptomFrequencies.some((s) => s.label === '怕冷' && s.category === 'custom'));
  assert.equal(summary.averageSleepHours, 6);
  assert.equal(summary.averageSleepQuality, 2.5);
});
