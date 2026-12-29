import {
  BUILTIN_SYMPTOM_LABELS,
  CRAMP_LABELS,
  FLOW_LABELS,
  MOOD_LABELS,
  SLEEP_QUALITY_LABELS,
  type ExportBundle,
  type PredictionResult,
  type UserHealthData,
  type UserProfile,
} from '@periodpal/core';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function exportUserDataAsJson(
  profile: UserProfile,
  data: UserHealthData,
  prediction: PredictionResult,
) {
  const bundle: ExportBundle = {
    app: 'PeriodPal',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    notice: '本文件包含您的个人敏感健康记录，请妥善保管，避免分享给不信任的第三方。',
    profile: {
      displayName: profile.displayName,
      email: profile.email,
      createdAt: profile.createdAt,
    },
    data,
    predictionSnapshot: {
      status: prediction.status,
      confidenceLabel: prediction.confidenceLabel,
      irregularityLabel: prediction.irregularityLabel,
      predictedStartDate: prediction.predictedStartDate,
      windowStartDate: prediction.windowStartDate,
      windowEndDate: prediction.windowEndDate,
      stats: prediction.stats,
    },
  };
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(
    `PeriodPal_backup_${dateStamp}.json`,
    JSON.stringify(bundle, null, 2),
    'application/json;charset=utf-8',
  );
}

export function exportPeriodsAsCsv(data: UserHealthData) {
  const header = ['开始日期', '结束日期', '备注'];
  const rows = [...data.periods]
    .sort((a, b) => (a.startDate < b.startDate ? 1 : -1))
    .map((p) => [p.startDate, p.endDate ?? '', p.note ?? '']);
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(`PeriodPal_periods_${dateStamp}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportDailyLogsAsCsv(data: UserHealthData) {
  const header = [
    '日期',
    '经血量',
    '痛经程度',
    '身体症状',
    '自定义症状',
    '情绪状态',
    '睡眠质量',
    '睡眠时长(小时)',
    '备注',
  ];
  const rows = [...data.dailyLogs]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map((l) => [
      l.date,
      FLOW_LABELS[l.flow],
      CRAMP_LABELS[l.cramps],
      l.symptoms.map((s) => BUILTIN_SYMPTOM_LABELS[s]).join('、'),
      l.customSymptoms.join('、'),
      l.moods.map((m) => MOOD_LABELS[m]).join('、'),
      l.sleepQuality ? SLEEP_QUALITY_LABELS[l.sleepQuality] : '',
      l.sleepHours ?? '',
      l.note ?? '',
    ]);
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(`PeriodPal_daily_logs_${dateStamp}.csv`, csv, 'text/csv;charset=utf-8');
}
