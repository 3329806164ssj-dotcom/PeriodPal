import { addDays, getLocalToday, getMonthKey } from './dateUtils.js';
import {
  computeCycleIntervals,
  computeMean,
  evaluateIrregularity,
  predictCycle,
  sortAndDeduplicatePeriods,
} from './prediction.js';
import {
  BUILTIN_SYMPTOM_LABELS,
  CRAMP_LABELS,
  FLOW_LABELS,
  MOOD_LABELS,
  type AnalyticsSummary,
  type CrampSeverity,
  type DailyLog,
  type FlowLevel,
  type ISODateString,
  type MonthlyCyclePoint,
  type PeriodRecord,
  type SymptomFrequencyItem,
} from './types.js';

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Computes all real-data analytics for the Analytics Center.
 * Never fabricates or backfills missing health records.
 */
export function computeAnalyticsSummary(
  periods: PeriodRecord[],
  dailyLogs: DailyLog[],
  asOfDate: ISODateString = getLocalToday(),
): AnalyticsSummary {
  const sortedPeriods = sortAndDeduplicatePeriods(periods);
  const allIntervals = computeCycleIntervals(sortedPeriods);
  const validAll = allIntervals.filter((it) => !it.isAnomaly);
  const twelveMonthsAgo = addDays(asOfDate, -365);

  const intervals12m = allIntervals.filter((it) => it.toStartDate >= twelveMonthsAgo && it.toStartDate <= asOfDate);
  const valid12m = intervals12m.filter((it) => !it.isAnomaly);

  // Build 12-month trend points from REAL intervals only
  let prevValidLength: number | null = null;
  const twelveMonthTrend: MonthlyCyclePoint[] = intervals12m.map((it) => {
    const delta = !it.isAnomaly && prevValidLength !== null ? it.lengthDays - prevValidLength : null;
    if (!it.isAnomaly) {
      prevValidLength = it.lengthDays;
    }
    const monthKey = getMonthKey(it.toStartDate);
    const shortLabel = `${monthKey.slice(2, 4)}/${Number(monthKey.slice(5, 7))}月`;
    return {
      monthKey,
      label: shortLabel,
      startDate: it.toStartDate,
      cycleLengthDays: it.lengthDays,
      deltaFromPreviousDays: delta,
      isAnomaly: it.isAnomaly,
      isPredicted: false,
    };
  });

  const avg12m = computeMean(valid12m.map((it) => it.lengthDays));
  const avgAll = computeMean(validAll.map((it) => it.lengthDays));
  const range12m =
    valid12m.length > 0
      ? {
          min: Math.min(...valid12m.map((it) => it.lengthDays)),
          max: Math.max(...valid12m.map((it) => it.lengthDays)),
        }
      : null;

  // Cycle length change: compare recent half vs earlier half (requires at least 4 valid cycles for meaningful trend delta)
  let cycleLengthChangeRecentVsEarlier: number | null = null;
  if (validAll.length >= 4) {
    const recent3 = validAll.slice(-3).map((it) => it.lengthDays);
    const earlier = validAll.slice(Math.max(0, validAll.length - 6), validAll.length - 3).map((it) => it.lengthDays);
    const recentMean = computeMean(recent3);
    const earlierMean = computeMean(earlier);
    if (recentMean !== null && earlierMean !== null) {
      cycleLengthChangeRecentVsEarlier = round1(recentMean - earlierMean);
    }
  } else if (validAll.length >= 2) {
    const last = validAll[validAll.length - 1]?.lengthDays;
    const prev = validAll[validAll.length - 2]?.lengthDays;
    if (last !== undefined && prev !== undefined) {
      cycleLengthChangeRecentVsEarlier = last - prev;
    }
  }

  const prediction = predictCycle(sortedPeriods, asOfDate);

  // Symptom & daily log analytics (last 12 months window for frequencies, keeping total counts clear)
  const logsIn12m = dailyLogs.filter((l) => l.date >= twelveMonthsAgo && l.date <= asOfDate);
  const logDenominator = logsIn12m.length;

  const symptomCounts = new Map<string, { label: string; category: 'builtin' | 'custom'; count: number }>();
  const moodCounts = new Map<string, number>();
  const crampCounts = new Map<CrampSeverity, number>([
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ]);
  const flowCounts = new Map<FlowLevel, number>([
    ['none', 0],
    ['spotting', 0],
    ['light', 0],
    ['medium', 0],
    ['heavy', 0],
  ]);

  const sleepHoursList: number[] = [];
  const sleepQualityList: number[] = [];

  for (const log of logsIn12m) {
    for (const sym of log.symptoms) {
      const key = `builtin:${sym}`;
      const existing = symptomCounts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        symptomCounts.set(key, {
          label: BUILTIN_SYMPTOM_LABELS[sym],
          category: 'builtin',
          count: 1,
        });
      }
    }
    for (const custom of log.customSymptoms) {
      const clean = custom.trim();
      if (!clean) continue;
      const key = `custom:${clean}`;
      const existing = symptomCounts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        symptomCounts.set(key, {
          label: clean,
          category: 'custom',
          count: 1,
        });
      }
    }
    for (const mood of log.moods) {
      moodCounts.set(mood, (moodCounts.get(mood) ?? 0) + 1);
    }
    crampCounts.set(log.cramps, (crampCounts.get(log.cramps) ?? 0) + 1);
    flowCounts.set(log.flow, (flowCounts.get(log.flow) ?? 0) + 1);
    if (log.sleepHours !== null) sleepHoursList.push(log.sleepHours);
    if (log.sleepQuality !== null) sleepQualityList.push(log.sleepQuality);
  }

  const symptomFrequencies: SymptomFrequencyItem[] = Array.from(symptomCounts.entries())
    .map(([key, item]) => ({
      key,
      label: item.label,
      category: item.category,
      count: item.count,
      percentageOfLoggedDays: logDenominator > 0 ? round1((item.count / logDenominator) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-CN'));

  const moodFrequencies: SymptomFrequencyItem[] = Array.from(moodCounts.entries())
    .map(([mood, count]) => ({
      key: mood,
      label: MOOD_LABELS[mood as keyof typeof MOOD_LABELS] ?? mood,
      category: 'mood' as const,
      count,
      percentageOfLoggedDays: logDenominator > 0 ? round1((count / logDenominator) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const crampDistribution = ([0, 1, 2, 3] as CrampSeverity[]).map((severity) => ({
    severity,
    label: CRAMP_LABELS[severity],
    count: crampCounts.get(severity) ?? 0,
  }));

  const flowDistribution = (['none', 'spotting', 'light', 'medium', 'heavy'] as FlowLevel[]).map((level) => ({
    level,
    label: FLOW_LABELS[level],
    count: flowCounts.get(level) ?? 0,
  }));

  const irregularLevel = evaluateIrregularity(
    valid12m.length >= 2 ? valid12m.map((i) => i.lengthDays) : validAll.map((i) => i.lengthDays),
  );
  let irregularityScoreNote = '至少需要 2 个完整周期才能评估周期波动程度。';
  if (irregularLevel === 'regular') {
    irregularityScoreNote = '周期差值与波动幅度均较小，整体节奏相对稳定。';
  } else if (irregularLevel === 'mildly_variable') {
    irregularityScoreNote = '周期存在一定自然波动，预测引擎已适当放宽区间以提升参考价值。';
  } else if (irregularLevel === 'irregular') {
    irregularityScoreNote = '周期长度波动明显（差值 ≥ 10 天、标准差 ≥ 4.5 天或存在 <21 / >35 天周期），建议持续观察并留意作息与身体变化。';
  }

  const avgSleepHours = computeMean(sleepHoursList);
  const avgSleepQuality = computeMean(sleepQualityList);

  return {
    asOfDate,
    monthsCovered: 12,
    twelveMonthTrend,
    averageCycleLength12m: avg12m !== null ? round1(avg12m) : null,
    averageCycleLengthAllTime: avgAll !== null ? round1(avgAll) : null,
    cycleLengthChangeRecentVsEarlier,
    cycleLengthRange12m: range12m,
    averagePeriodDurationDays: prediction.stats.averagePeriodDurationDays,
    totalPeriodLogs: sortedPeriods.length,
    totalDailyLogs: dailyLogs.length,
    totalDailyLogsIn12m: logDenominator,
    averageSleepHours: avgSleepHours !== null ? round1(avgSleepHours) : null,
    averageSleepQuality: avgSleepQuality !== null ? round1(avgSleepQuality) : null,
    symptomFrequencies,
    moodFrequencies,
    crampDistribution,
    flowDistribution,
    irregularityLevel: irregularLevel,
    irregularityLabel:
      irregularLevel === 'unknown'
        ? '尚无法评估'
        : irregularLevel === 'regular'
          ? '相对规律'
          : irregularLevel === 'mildly_variable'
            ? '轻度波动'
            : '波动较大',
    irregularityScoreNote,
  };
}
