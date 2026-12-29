import type { ISODateString } from './types.js';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export function isValidISODate(value: string): value is ISODateString {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function toUtcMs(date: ISODateString): number {
  const match = ISO_DATE_RE.exec(date);
  if (!match) {
    throw new Error(`Invalid ISO date: ${date}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Date.UTC(year, month - 1, day);
}

function fromUtcMs(ms: number): ISODateString {
  const dt = new Date(ms);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns today's calendar date in the user's local timezone (YYYY-MM-DD).
 */
export function getLocalToday(now: Date = new Date()): ISODateString {
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Signed day difference: b - a (positive when b is after a).
 * Uses UTC midnight so DST/timezone offsets never cause off-by-one bugs.
 */
export function diffDays(a: ISODateString, b: ISODateString): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / MS_PER_DAY);
}

export function addDays(date: ISODateString, days: number): ISODateString {
  return fromUtcMs(toUtcMs(date) + days * MS_PER_DAY);
}

export function addMonthsToMonthKey(year: number, monthIndex0: number, deltaMonths: number): { year: number; month: number } {
  const total = year * 12 + monthIndex0 + deltaMonths;
  const targetYear = Math.floor(total / 12);
  const targetMonth = ((total % 12) + 12) % 12;
  return { year: targetYear, month: targetMonth };
}

export function getMonthKey(date: ISODateString): string {
  return date.slice(0, 7);
}

export function getMonthLabel(year: number, monthIndex0: number): string {
  return `${year}年${monthIndex0 + 1}月`;
}

export function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

export function getFirstWeekdayOfMonth(year: number, monthIndex0: number): number {
  // 0 = Sunday .. 6 = Saturday
  return new Date(Date.UTC(year, monthIndex0, 1)).getUTCDay();
}

export function formatShortZhDate(date: ISODateString): string {
  const match = ISO_DATE_RE.exec(date);
  if (!match) return date;
  return `${Number(match[2])}月${Number(match[3])}日`;
}

export function formatFullZhDate(date: ISODateString): string {
  const match = ISO_DATE_RE.exec(date);
  if (!match) return date;
  return `${match[1]}年${Number(match[2])}月${Number(match[3])}日`;
}

export function compareISODate(a: ISODateString, b: ISODateString): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isDateInRange(date: ISODateString, start: ISODateString, end: ISODateString): boolean {
  return date >= start && date <= end;
}
