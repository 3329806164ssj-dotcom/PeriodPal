/**
 * Canonical domain types for PeriodPal.
 * Shared across @periodpal/core, @periodpal/api, and @periodpal/web.
 * Designed to stay framework-agnostic and ready for cloud/Postgres/mobile migration.
 */

export type ISODateString = string; // Strict YYYY-MM-DD local calendar date

export type FlowLevel = 'none' | 'spotting' | 'light' | 'medium' | 'heavy';

export type CrampSeverity = 0 | 1 | 2 | 3; // 0=无, 1=轻度, 2=中度, 3=较重

export type BuiltinSymptom = 'backache' | 'fatigue' | 'headache';

export type MoodTag = 'calm' | 'happy' | 'sensitive' | 'irritable' | 'anxious' | 'low';

export type SleepQuality = 1 | 2 | 3 | 4 | 5; // 1=很差 .. 5=很好

export interface PeriodRecord {
  id: string;
  userId: string;
  startDate: ISODateString;
  endDate: ISODateString | null;
  note?: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export interface DailyLog {
  id: string;
  userId: string;
  date: ISODateString;
  flow: FlowLevel;
  cramps: CrampSeverity;
  symptoms: BuiltinSymptom[];
  customSymptoms: string[];
  moods: MoodTag[];
  sleepQuality: SleepQuality | null;
  sleepHours: number | null;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserHealthData {
  schemaVersion: 1;
  periods: PeriodRecord[];
  dailyLogs: DailyLog[];
  customSymptomLibrary: string[];
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
  role: 'user' | 'admin';
}

export type FeatureKey =
  | 'core_tracking'
  | 'smart_prediction'
  | 'basic_analytics'
  | 'data_export'
  | 'cloud_sync_multi_device'
  | 'ai_deep_report'
  | 'symptom_correlation_insights'
  | 'clinician_pdf_export';

export interface FeatureCatalogItem {
  key: FeatureKey;
  label: string;
  description: string;
  phase: 1 | 2 | 3;
  availableNow: boolean;
}

export interface SyncConsentRecord {
  userId: string;
  enabled: boolean;
  consentVersion: string;
  consentedAt: string | null;
  revokedAt: string | null;
  updatedAt: string;
}

/**
 * Client-side encrypted snapshot stored on the backend only after explicit consent.
 * The backend cannot read plaintext health records inside `ciphertext`.
 */
export interface EncryptedSyncEnvelope {
  schemaVersion: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-256-GCM';
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  revision: number;
  updatedAt: string;
  checksumSha256: string;
}

export interface CycleInterval {
  fromStartDate: ISODateString;
  toStartDate: ISODateString;
  lengthDays: number;
  isAnomaly: boolean;
  anomalyReason: string | null;
}

export type PredictionStatus =
  | 'no_data'
  | 'insufficient_data'
  | 'preliminary'
  | 'predicted';

export type ConfidenceLevel =
  | 'insufficient'
  | 'low'
  | 'medium'
  | 'relatively_stable';

export type IrregularityLevel =
  | 'unknown'
  | 'regular'
  | 'mildly_variable'
  | 'irregular';

export interface CycleStatistics {
  totalPeriodRecords: number;
  totalCompletedCycles: number;
  validCyclesCount: number;
  anomalyCyclesCount: number;
  recentCyclesUsedCount: number;
  averageCycleDays: number | null;
  weightedRecentCycleDays: number | null;
  medianCycleDays: number | null;
  minCycleDays: number | null;
  maxCycleDays: number | null;
  rangeDays: number | null;
  stdDevDays: number | null;
  madDays: number | null;
  coefficientOfVariation: number | null; // 0..1+
  averagePeriodDurationDays: number | null;
  medianPeriodDurationDays: number | null;
  durationSampleCount: number;
}

export interface PredictionResult {
  asOfDate: ISODateString;
  status: PredictionStatus;
  confidence: ConfidenceLevel;
  confidenceLabel: string;
  irregularityLevel: IrregularityLevel;
  irregularityLabel: string;
  stats: CycleStatistics;
  allIntervals: CycleInterval[];
  recentIntervals: CycleInterval[];
  latestPeriod: PeriodRecord | null;
  isCurrentlyInPeriod: boolean;
  isOngoingUnconfirmed: boolean;
  currentCycleDay: number | null;
  predictedCycleLengthDays: number | null;
  predictedStartDate: ISODateString | null; // Most likely date (center)
  windowStartDate: ISODateString | null;
  windowEndDate: ISODateString | null;
  windowHalfWidthDays: number | null;
  estimatedDurationDays: number | null;
  daysUntilPredicted: number | null;
  isInPredictedWindow: boolean;
  isOverdue: boolean;
  daysPastWindow: number;
  notices: string[];
  methodologySummary: string;
  disclaimer: string;
}

export interface MonthlyCyclePoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g. '26/12' or '12月'
  startDate: ISODateString;
  cycleLengthDays: number;
  deltaFromPreviousDays: number | null;
  isAnomaly: boolean;
  isPredicted: false;
}

export interface SymptomFrequencyItem {
  key: string;
  label: string;
  category: 'builtin' | 'custom' | 'mood' | 'cramps' | 'flow';
  count: number;
  percentageOfLoggedDays: number;
}

export interface AnalyticsSummary {
  asOfDate: ISODateString;
  monthsCovered: number; // Always targets last 12 months window
  twelveMonthTrend: MonthlyCyclePoint[];
  averageCycleLength12m: number | null;
  averageCycleLengthAllTime: number | null;
  cycleLengthChangeRecentVsEarlier: number | null;
  cycleLengthRange12m: { min: number; max: number } | null;
  averagePeriodDurationDays: number | null;
  totalPeriodLogs: number;
  totalDailyLogs: number;
  totalDailyLogsIn12m: number;
  averageSleepHours: number | null;
  averageSleepQuality: number | null;
  symptomFrequencies: SymptomFrequencyItem[];
  moodFrequencies: SymptomFrequencyItem[];
  crampDistribution: Array<{ severity: CrampSeverity; label: string; count: number }>;
  flowDistribution: Array<{ level: FlowLevel; label: string; count: number }>;
  irregularityLevel: IrregularityLevel;
  irregularityLabel: string;
  irregularityScoreNote: string;
}

export interface ExportBundle {
  app: 'PeriodPal';
  schemaVersion: 1;
  exportedAt: string;
  notice: string;
  profile: Pick<UserProfile, 'displayName' | 'email' | 'createdAt'>;
  data: UserHealthData;
  predictionSnapshot: Pick<
    PredictionResult,
    'status' | 'confidenceLabel' | 'irregularityLabel' | 'predictedStartDate' | 'windowStartDate' | 'windowEndDate' | 'stats'
  >;
}

export const BUILTIN_SYMPTOM_LABELS: Record<BuiltinSymptom, string> = {
  backache: '腰酸',
  fatigue: '疲劳',
  headache: '头痛',
};

export const FLOW_LABELS: Record<FlowLevel, string> = {
  none: '无出血',
  spotting: '点滴',
  light: '偏少',
  medium: '适中',
  heavy: '偏多',
};

export const CRAMP_LABELS: Record<CrampSeverity, string> = {
  0: '无痛经',
  1: '轻度',
  2: '中度',
  3: '较重',
};

export const MOOD_LABELS: Record<MoodTag, string> = {
  calm: '平稳',
  happy: '愉悦',
  sensitive: '敏感',
  irritable: '易怒',
  anxious: '焦虑',
  low: '低落',
};

export const SLEEP_QUALITY_LABELS: Record<SleepQuality, string> = {
  1: '很差',
  2: '较差',
  3: '一般',
  4: '较好',
  5: '很好',
};
