import { addDays, compareISODate, diffDays, getLocalToday } from './dateUtils.js';
import type {
  ConfidenceLevel,
  CycleInterval,
  CycleStatistics,
  IrregularityLevel,
  ISODateString,
  PeriodRecord,
  PredictionResult,
} from './types.js';

export const NON_MEDICAL_DISCLAIMER =
  '本预测仅基于您本人的历史记录做统计学估计，不代表医学诊断，也不可作为避孕或医疗决策依据。如长期周期异常、停经或伴随剧烈疼痛，请及时咨询妇科医生。';

const MIN_VALID_CYCLE_DAYS = 15;
const MAX_VALID_CYCLE_DAYS = 90;
const RECENT_WINDOW_MAX = 6;
const RECENCY_BASE = 1.22;

const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
  insufficient: '数据不足',
  low: '可信度较低',
  medium: '可信度中等',
  relatively_stable: '相对稳定',
};

const IRREGULARITY_LABELS: Record<IrregularityLevel, string> = {
  unknown: '尚无法评估',
  regular: '相对规律',
  mildly_variable: '轻度波动',
  irregular: '波动较大',
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function computeMean(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return sum / values.length;
}

export function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? null;
  }
  const low = sorted[mid - 1];
  const high = sorted[mid];
  if (low === undefined || high === undefined) return null;
  return (low + high) / 2;
}

/**
 * Sample standard deviation (n - 1 denominator) for unbiased variability estimates.
 */
export function computeSampleStdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const mean = computeMean(values);
  if (mean === null) return null;
  const sumSq = values.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  return Math.sqrt(sumSq / (values.length - 1));
}

/**
 * Median Absolute Deviation (robust spread estimator for irregular cycles).
 */
export function computeMAD(values: number[]): number | null {
  if (values.length < 2) return null;
  const med = computeMedian(values);
  if (med === null) return null;
  const absDevs = values.map((v) => Math.abs(v - med));
  return computeMedian(absDevs);
}

/**
 * Exponential recency-weighted mean (values ordered oldest -> newest).
 */
export function computeWeightedRecencyMean(values: number[], base: number = RECENCY_BASE): number | null {
  if (values.length === 0) return null;
  let weightedSum = 0;
  let totalWeight = 0;
  for (let i = 0; i < values.length; i += 1) {
    const val = values[i];
    if (val === undefined) continue;
    const weight = Math.pow(base, i);
    weightedSum += val * weight;
    totalWeight += weight;
  }
  if (totalWeight === 0) return null;
  return weightedSum / totalWeight;
}

/**
 * Sort periods chronologically and merge accidental duplicate/overlapping start dates
 * belonging to the same bleeding episode while preserving user records elsewhere.
 */
export function sortAndDeduplicatePeriods(periods: PeriodRecord[]): PeriodRecord[] {
  const sorted = [...periods].sort((a, b) => {
    const cmp = compareISODate(a.startDate, b.startDate);
    if (cmp !== 0) return cmp;
    return a.updatedAt < b.updatedAt ? 1 : -1;
  });

  const merged: PeriodRecord[] = [];
  for (const record of sorted) {
    const prev = merged[merged.length - 1];
    if (!prev) {
      merged.push(record);
      continue;
    }
    if (record.startDate === prev.startDate) {
      // Keep the record with an endDate if the previous lacks one.
      if (!prev.endDate && record.endDate) {
        merged[merged.length - 1] = record;
      }
      continue;
    }
    // If strictly overlapping with previous logged endDate, treat as same bleeding episode.
    if (prev.endDate && record.startDate <= prev.endDate && diffDays(prev.startDate, record.startDate) < 10) {
      const extendedEnd =
        record.endDate && record.endDate > prev.endDate ? record.endDate : prev.endDate;
      merged[merged.length - 1] = { ...prev, endDate: extendedEnd };
      continue;
    }
    merged.push(record);
  }
  return merged;
}

export function computeCycleIntervals(sortedPeriods: PeriodRecord[]): CycleInterval[] {
  const intervals: CycleInterval[] = [];
  for (let i = 0; i < sortedPeriods.length - 1; i += 1) {
    const curr = sortedPeriods[i];
    const next = sortedPeriods[i + 1];
    if (!curr || !next) continue;
    const lengthDays = diffDays(curr.startDate, next.startDate);
    let isAnomaly = false;
    let anomalyReason: string | null = null;
    if (lengthDays < MIN_VALID_CYCLE_DAYS) {
      isAnomaly = true;
      anomalyReason = `间隔仅 ${lengthDays} 天，可能为同一次经期分开记录或异常出血`;
    } else if (lengthDays > MAX_VALID_CYCLE_DAYS) {
      isAnomaly = true;
      anomalyReason = `间隔 ${lengthDays} 天，可能存在漏记或长期停经/严重延迟`;
    }
    intervals.push({
      fromStartDate: curr.startDate,
      toStartDate: next.startDate,
      lengthDays,
      isAnomaly,
      anomalyReason,
    });
  }
  return intervals;
}

export function evaluateIrregularity(validLengths: number[]): IrregularityLevel {
  if (validLengths.length < 2) return 'unknown';
  const min = Math.min(...validLengths);
  const max = Math.max(...validLengths);
  const range = max - min;
  const sd = computeSampleStdDev(validLengths) ?? 0;
  const hasClinicalOutlier = validLengths.some((len) => len < 21 || len > 35);

  if (range >= 10 || sd >= 4.5 || hasClinicalOutlier) {
    return 'irregular';
  }
  if (range >= 6 || sd >= 2.5) {
    return 'mildly_variable';
  }
  return 'regular';
}

function emptyStats(totalPeriodRecords: number): CycleStatistics {
  return {
    totalPeriodRecords,
    totalCompletedCycles: 0,
    validCyclesCount: 0,
    anomalyCyclesCount: 0,
    recentCyclesUsedCount: 0,
    averageCycleDays: null,
    weightedRecentCycleDays: null,
    medianCycleDays: null,
    minCycleDays: null,
    maxCycleDays: null,
    rangeDays: null,
    stdDevDays: null,
    madDays: null,
    coefficientOfVariation: null,
    averagePeriodDurationDays: null,
    medianPeriodDurationDays: null,
    durationSampleCount: 0,
  };
}

/**
 * Core intelligent period prediction engine.
 *
 * Design principles:
 * - Never assumes a default 28-day cycle.
 * - Uses only the individual user's actual historical records.
 * - Prioritizes the most recent 3-6 valid cycles while retaining full long-term history.
 * - Produces wider prediction windows for volatile/irregular cycles using robust stats (SD + MAD).
 * - Never fabricates exact accuracy percentages.
 */
export function predictCycle(
  periods: PeriodRecord[],
  asOfDate: ISODateString = getLocalToday(),
): PredictionResult {
  const sortedPeriods = sortAndDeduplicatePeriods(periods);
  const latestPeriod = sortedPeriods[sortedPeriods.length - 1] ?? null;

  // Duration stats from user's own completed period logs (inclusive of start and end date)
  const durations = sortedPeriods
    .filter((p) => p.endDate !== null)
    .map((p) => diffDays(p.startDate, p.endDate as ISODateString) + 1)
    .filter((d) => d >= 1 && d <= 21);

  const avgDuration = computeMean(durations);
  const medianDuration = computeMedian(durations);
  const estimatedDurationDays =
    medianDuration !== null ? Math.round(medianDuration) : avgDuration !== null ? Math.round(avgDuration) : null;

  // Ongoing period detection
  let isCurrentlyInPeriod = false;
  let isOngoingUnconfirmed = false;
  let currentCycleDay: number | null = null;
  if (latestPeriod && asOfDate >= latestPeriod.startDate) {
    currentCycleDay = diffDays(latestPeriod.startDate, asOfDate) + 1;
    if (latestPeriod.endDate && asOfDate <= latestPeriod.endDate) {
      isCurrentlyInPeriod = true;
    } else if (!latestPeriod.endDate && currentCycleDay <= Math.max(estimatedDurationDays ?? 7, 7)) {
      isCurrentlyInPeriod = true;
      isOngoingUnconfirmed = true;
    }
  }

  // Case 0: No records at all
  if (!latestPeriod) {
    return {
      asOfDate,
      status: 'no_data',
      confidence: 'insufficient',
      confidenceLabel: CONFIDENCE_LABELS.insufficient,
      irregularityLevel: 'unknown',
      irregularityLabel: IRREGULARITY_LABELS.unknown,
      stats: emptyStats(0),
      allIntervals: [],
      recentIntervals: [],
      latestPeriod: null,
      isCurrentlyInPeriod: false,
      isOngoingUnconfirmed: false,
      currentCycleDay: null,
      predictedCycleLengthDays: null,
      predictedStartDate: null,
      windowStartDate: null,
      windowEndDate: null,
      windowHalfWidthDays: null,
      estimatedDurationDays: null,
      daysUntilPredicted: null,
      isInPredictedWindow: false,
      isOverdue: false,
      daysPastWindow: 0,
      notices: [
        '尚无经期记录。我们不会为您默认套用 28 天周期。',
        '记录每一次月经开始和结束日期后，系统将基于您的真实历史逐步建立个人周期预测。',
      ],
      methodologySummary: '等待首次记录',
      disclaimer: NON_MEDICAL_DISCLAIMER,
    };
  }

  const allIntervals = computeCycleIntervals(sortedPeriods);
  const validIntervals = allIntervals.filter((it) => !it.isAnomaly);
  const anomalyCount = allIntervals.length - validIntervals.length;
  const recentIntervals = validIntervals.slice(-RECENT_WINDOW_MAX);
  const recentLengths = recentIntervals.map((it) => it.lengthDays);
  const allValidLengths = validIntervals.map((it) => it.lengthDays);

  const avgCycle = computeMean(allValidLengths);
  const weightedRecent = computeWeightedRecencyMean(recentLengths);
  const medianCycle = computeMedian(allValidLengths);
  const recentMedian = computeMedian(recentLengths);
  const minCycle = allValidLengths.length > 0 ? Math.min(...allValidLengths) : null;
  const maxCycle = allValidLengths.length > 0 ? Math.max(...allValidLengths) : null;
  const rangeDays = minCycle !== null && maxCycle !== null ? maxCycle - minCycle : null;
  const stdDev = computeSampleStdDev(recentLengths.length >= 2 ? recentLengths : allValidLengths);
  const mad = computeMAD(recentLengths.length >= 2 ? recentLengths : allValidLengths);
  const recentMean = computeMean(recentLengths);
  const cv = stdDev !== null && recentMean !== null && recentMean > 0 ? stdDev / recentMean : null;

  const stats: CycleStatistics = {
    totalPeriodRecords: sortedPeriods.length,
    totalCompletedCycles: allIntervals.length,
    validCyclesCount: validIntervals.length,
    anomalyCyclesCount: anomalyCount,
    recentCyclesUsedCount: recentIntervals.length,
    averageCycleDays: avgCycle !== null ? round1(avgCycle) : null,
    weightedRecentCycleDays: weightedRecent !== null ? round1(weightedRecent) : null,
    medianCycleDays: medianCycle !== null ? round1(medianCycle) : null,
    minCycleDays: minCycle,
    maxCycleDays: maxCycle,
    rangeDays,
    stdDevDays: stdDev !== null ? round1(stdDev) : null,
    madDays: mad !== null ? round1(mad) : null,
    coefficientOfVariation: cv !== null ? Math.round(cv * 1000) / 1000 : null,
    averagePeriodDurationDays: avgDuration !== null ? round1(avgDuration) : null,
    medianPeriodDurationDays: medianDuration !== null ? round1(medianDuration) : null,
    durationSampleCount: durations.length,
  };

  const notices: string[] = [];
  if (anomalyCount > 0) {
    notices.push(
      `发现 ${anomalyCount} 个异常间隔（<15 天或 >90 天，可能存在漏记或拆分记录），已保留在历史中，但未纳入近期预测计算。`,
    );
  }
  if (isOngoingUnconfirmed) {
    notices.push('本次经期尚未记录结束日期，补全后可更准确统计平均经期时长。');
  }

  // Case 1: 0 valid completed cycles (only 1 period logged, or only anomalous gaps)
  if (validIntervals.length === 0) {
    notices.unshift(
      allIntervals.length === 0
        ? '目前仅记录了 1 次经期，尚无完整周期。至少需要 2 次经期记录（形成 1 个完整周期）才能生成初步预测；系统不会默认套用 28 天周期。'
        : '当前记录间隔均超出常规估算范围（15～90 天），暂无可用于预测的有效周期。建议补充真实经期记录或关注周期健康。',
    );
    return {
      asOfDate,
      status: 'insufficient_data',
      confidence: 'insufficient',
      confidenceLabel: CONFIDENCE_LABELS.insufficient,
      irregularityLevel: 'unknown',
      irregularityLabel: IRREGULARITY_LABELS.unknown,
      stats,
      allIntervals,
      recentIntervals,
      latestPeriod,
      isCurrentlyInPeriod,
      isOngoingUnconfirmed,
      currentCycleDay,
      predictedCycleLengthDays: null,
      predictedStartDate: null,
      windowStartDate: null,
      windowEndDate: null,
      windowHalfWidthDays: null,
      estimatedDurationDays,
      daysUntilPredicted: null,
      isInPredictedWindow: false,
      isOverdue: false,
      daysPastWindow: 0,
      notices,
      methodologySummary: '数据不足（0 个有效完整周期），拒绝套用固定 28 天假设',
      disclaimer: NON_MEDICAL_DISCLAIMER,
    };
  }

  // Case 2: Only 1 valid completed cycle -> Preliminary reference window only
  if (validIntervals.length === 1) {
    const singleLength = recentLengths[0] as number;
    const halfWidth = Math.max(4, Math.round(singleLength * 0.14));
    const predictedStartDate = addDays(latestPeriod.startDate, singleLength);
    const windowStartDate = addDays(latestPeriod.startDate, Math.max(MIN_VALID_CYCLE_DAYS, singleLength - halfWidth));
    const windowEndDate = addDays(latestPeriod.startDate, singleLength + halfWidth);
    const daysUntilPredicted = diffDays(asOfDate, predictedStartDate);
    const isInPredictedWindow = !isCurrentlyInPeriod && asOfDate >= windowStartDate && asOfDate <= windowEndDate;
    const isOverdue = !isCurrentlyInPeriod && asOfDate > windowEndDate;
    const daysPastWindow = isOverdue ? diffDays(windowEndDate, asOfDate) : 0;

    notices.unshift(
      `目前仅有 1 个完整周期（${singleLength} 天），数据不足，无法评估个人波动范围。以下仅为初步参考区间（±${halfWidth} 天），继续记录后区间会更贴合您的实际规律。`,
    );
    if (singleLength < 21 || singleLength > 35) {
      notices.push(`该周期长度（${singleLength} 天）超出成人常见参考范围（21～35 天），如长期如此建议留意身体变化或咨询医生。`);
    }
    if (isOverdue) {
      notices.push(`已超出初步参考区间 ${daysPastWindow} 天。单周期样本波动较大，请结合实际身体状况观察。`);
    }

    return {
      asOfDate,
      status: 'preliminary',
      confidence: 'insufficient',
      confidenceLabel: CONFIDENCE_LABELS.insufficient,
      irregularityLevel: 'unknown',
      irregularityLabel: IRREGULARITY_LABELS.unknown,
      stats,
      allIntervals,
      recentIntervals,
      latestPeriod,
      isCurrentlyInPeriod,
      isOngoingUnconfirmed,
      currentCycleDay,
      predictedCycleLengthDays: singleLength,
      predictedStartDate,
      windowStartDate,
      windowEndDate,
      windowHalfWidthDays: halfWidth,
      estimatedDurationDays,
      daysUntilPredicted,
      isInPredictedWindow,
      isOverdue,
      daysPastWindow,
      notices,
      methodologySummary: `仅依据您唯一 1 个完整周期（${singleLength} 天）给出宽泛初步参考，未套用 28 天默认值`,
      disclaimer: NON_MEDICAL_DISCLAIMER,
    };
  }

  // Case 3: >= 2 valid completed cycles -> Weighted recency + robust median blend + volatility-scaled window
  const recentSd = stdDev ?? 0;
  const recentMadScaled = (mad ?? 0) * 1.4826;
  const recentRange = Math.max(...recentLengths) - Math.min(...recentLengths);
  const longTermSd = computeSampleStdDev(allValidLengths) ?? recentSd;

  const isHighlyVolatile = recentSd >= 5 || recentRange >= 10 || (cv !== null && cv >= 0.16);
  const centerBlend =
    recentLengths.length >= 3 && isHighlyVolatile
      ? 0.45 * (weightedRecent ?? recentMean ?? 0) + 0.55 * (recentMedian ?? medianCycle ?? 0)
      : 0.7 * (weightedRecent ?? recentMean ?? 0) + 0.3 * (recentMedian ?? medianCycle ?? 0);

  const predictedCycleLengthDays = Math.round(centerBlend);

  // Robust effective spread
  let effectiveSpread = Math.max(recentSd, recentMadScaled);
  if (recentLengths.length < 4 && allValidLengths.length >= 4) {
    effectiveSpread = Math.max(effectiveSpread, longTermSd * 0.75);
  }
  const halfWidth =
    recentLengths.length === 2
      ? Math.max(3, Math.ceil(Math.max(effectiveSpread, recentRange / 2) * 1.25))
      : Math.max(2, Math.ceil(effectiveSpread * 1.15));

  const predictedStartDate = addDays(latestPeriod.startDate, predictedCycleLengthDays);
  const windowStartDate = addDays(
    latestPeriod.startDate,
    Math.max(MIN_VALID_CYCLE_DAYS, predictedCycleLengthDays - halfWidth),
  );
  const windowEndDate = addDays(latestPeriod.startDate, predictedCycleLengthDays + halfWidth);

  const hasRecentClinicalOutlier = recentLengths.some((len) => len < 21 || len > 35);
  const irregularityLevel = evaluateIrregularity(recentLengths);

  let confidence: ConfidenceLevel;
  if (
    recentSd >= 6 ||
    recentRange >= 12 ||
    (cv !== null && cv >= 0.18) ||
    hasRecentClinicalOutlier ||
    (recentLengths.length === 2 && recentRange >= 6)
  ) {
    confidence = 'low';
  } else if (recentLengths.length === 2 || recentSd >= 3.5 || recentRange >= 7 || (cv !== null && cv >= 0.11)) {
    confidence = 'medium';
  } else {
    confidence = 'relatively_stable';
  }

  if (recentLengths.length === 2) {
    notices.push('当前仅有 2 个完整周期，样本量偏少；记录达到 3～6 个周期后，波动评估将更充分。');
  }
  if (confidence === 'low') {
    notices.push(
      `近期周期波动较大（范围 ${Math.min(...recentLengths)}～${Math.max(...recentLengths)} 天，标准差 ${round1(recentSd)} 天），本次预测可信度较低，因此自动放宽了预测区间（±${halfWidth} 天）。`,
    );
  }
  if (hasRecentClinicalOutlier) {
    notices.push('近期包含短于 21 天或长于 35 天的周期，可能与作息、压力、体重变化或内分泌因素有关，建议持续关注。');
  }

  const daysUntilPredicted = diffDays(asOfDate, predictedStartDate);
  const isInPredictedWindow = !isCurrentlyInPeriod && asOfDate >= windowStartDate && asOfDate <= windowEndDate;
  const isOverdue = !isCurrentlyInPeriod && asOfDate > windowEndDate;
  const daysPastWindow = isOverdue ? diffDays(windowEndDate, asOfDate) : 0;

  if (isOverdue) {
    notices.push(
      `当前已超出预测区间 ${daysPastWindow} 天，可能受压力、熬夜、环境变化或本身周期波动影响；如持续推迟请留意身体信号或咨询专业人士。`,
    );
  }

  const methodologySummary =
    recentLengths.length < allValidLengths.length
      ? `优先采用最近 ${recentLengths.length} 个有效周期（保留全部 ${allValidLengths.length} 个历史周期），结合时间加权均值与中位数，并按波动幅度（SD ${round1(recentSd)} 天 / 区间 ±${halfWidth} 天）计算预测窗口。`
      : `基于您全部 ${recentLengths.length} 个有效周期，结合时间加权均值与中位数，并按历史波动幅度（SD ${round1(recentSd)} 天 / 区间 ±${halfWidth} 天）计算预测窗口。`;

  return {
    asOfDate,
    status: 'predicted',
    confidence,
    confidenceLabel: CONFIDENCE_LABELS[confidence],
    irregularityLevel,
    irregularityLabel: IRREGULARITY_LABELS[irregularityLevel],
    stats,
    allIntervals,
    recentIntervals,
    latestPeriod,
    isCurrentlyInPeriod,
    isOngoingUnconfirmed,
    currentCycleDay,
    predictedCycleLengthDays,
    predictedStartDate,
    windowStartDate,
    windowEndDate,
    windowHalfWidthDays: halfWidth,
    estimatedDurationDays,
    daysUntilPredicted,
    isInPredictedWindow,
    isOverdue,
    daysPastWindow,
    notices,
    methodologySummary,
    disclaimer: NON_MEDICAL_DISCLAIMER,
  };
}
