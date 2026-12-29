import { diffDays, isValidISODate } from './dateUtils.js';
import type {
  BuiltinSymptom,
  CrampSeverity,
  DailyLog,
  FlowLevel,
  MoodTag,
  PeriodRecord,
  SleepQuality,
} from './types.js';

const VALID_FLOWS = new Set<FlowLevel>(['none', 'spotting', 'light', 'medium', 'heavy']);
const VALID_CRAMPS = new Set<CrampSeverity>([0, 1, 2, 3]);
const VALID_SYMPTOMS = new Set<BuiltinSymptom>(['backache', 'fatigue', 'headache']);
const VALID_MOODS = new Set<MoodTag>(['calm', 'happy', 'sensitive', 'irritable', 'anxious', 'low']);
const VALID_SLEEP_QUALITY = new Set<SleepQuality>([1, 2, 3, 4, 5]);

export interface ValidationResult<T> {
  ok: true;
  value: T;
}

export interface ValidationError {
  ok: false;
  error: string;
}

export function validateEmail(email: string): ValidationResult<string> | ValidationError {
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return { ok: false, error: '请输入有效的邮箱地址' };
  }
  return { ok: true, value: normalized };
}

export function validateDisplayName(name: string): ValidationResult<string> | ValidationError {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 40) {
    return { ok: false, error: '昵称长度需在 1～40 个字符之间' };
  }
  return { ok: true, value: trimmed };
}

export function validatePassword(password: string): ValidationResult<string> | ValidationError {
  if (password.length < 8) {
    return { ok: false, error: '密码长度至少需要 8 位' };
  }
  if (password.length > 128) {
    return { ok: false, error: '密码长度不能超过 128 位' };
  }
  return { ok: true, value: password };
}

export function validatePeriodInput(input: {
  startDate: string;
  endDate?: string | null;
  note?: string;
}): ValidationResult<{ startDate: string; endDate: string | null; note: string }> | ValidationError {
  if (!isValidISODate(input.startDate)) {
    return { ok: false, error: '请选择有效的月经开始日期' };
  }
  const endDate = input.endDate && input.endDate.trim() !== '' ? input.endDate.trim() : null;
  if (endDate !== null) {
    if (!isValidISODate(endDate)) {
      return { ok: false, error: '请选择有效的月经结束日期' };
    }
    const span = diffDays(input.startDate, endDate);
    if (span < 0) {
      return { ok: false, error: '结束日期不能早于开始日期' };
    }
    if (span > 20) {
      return { ok: false, error: '单次经期持续时间超过 21 天，请确认日期是否正确或咨询专业医生' };
    }
  }
  const note = (input.note ?? '').trim().slice(0, 500);
  return { ok: true, value: { startDate: input.startDate, endDate, note } };
}

export function sanitizeCustomSymptomName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 20);
}

export function validateDailyLogInput(input: {
  date: string;
  flow: FlowLevel;
  cramps: CrampSeverity;
  symptoms: BuiltinSymptom[];
  customSymptoms: string[];
  moods: MoodTag[];
  sleepQuality: SleepQuality | null;
  sleepHours: number | null;
  note?: string;
}):
  | ValidationResult<
      Omit<DailyLog, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
    >
  | ValidationError {
  if (!isValidISODate(input.date)) {
    return { ok: false, error: '请选择有效的记录日期' };
  }
  if (!VALID_FLOWS.has(input.flow)) {
    return { ok: false, error: '无效的经血量选项' };
  }
  if (!VALID_CRAMPS.has(input.cramps)) {
    return { ok: false, error: '无效的痛经程度选项' };
  }
  const symptoms = Array.from(new Set(input.symptoms.filter((s) => VALID_SYMPTOMS.has(s))));
  const moods = Array.from(new Set(input.moods.filter((m) => VALID_MOODS.has(m))));
  const customSymptoms = Array.from(
    new Set(
      input.customSymptoms
        .map(sanitizeCustomSymptomName)
        .filter((s) => s.length > 0),
    ),
  ).slice(0, 20);

  let sleepQuality: SleepQuality | null = null;
  if (input.sleepQuality !== null) {
    if (!VALID_SLEEP_QUALITY.has(input.sleepQuality)) {
      return { ok: false, error: '睡眠质量需为 1～5 分' };
    }
    sleepQuality = input.sleepQuality;
  }

  let sleepHours: number | null = null;
  if (input.sleepHours !== null && !Number.isNaN(input.sleepHours)) {
    if (input.sleepHours < 0 || input.sleepHours > 24) {
      return { ok: false, error: '睡眠时长需在 0～24 小时之间' };
    }
    sleepHours = Math.round(input.sleepHours * 2) / 2;
  }

  const note = (input.note ?? '').trim().slice(0, 500);
  return {
    ok: true,
    value: {
      date: input.date,
      flow: input.flow,
      cramps: input.cramps,
      symptoms,
      customSymptoms,
      moods,
      sleepQuality,
      sleepHours,
      note,
    },
  };
}

export function normalizePeriodRecords(records: PeriodRecord[], userId: string): PeriodRecord[] {
  return records
    .filter((r) => r.userId === userId && isValidISODate(r.startDate))
    .map((r) => ({
      ...r,
      endDate: r.endDate && isValidISODate(r.endDate) && r.endDate >= r.startDate ? r.endDate : null,
      note: (r.note ?? '').slice(0, 500),
    }));
}
