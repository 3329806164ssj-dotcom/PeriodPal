import { AlertCircle, CalendarPlus, CheckCircle2, HelpCircle, Sparkles } from 'lucide-react';
import { formatShortZhDate, type PredictionResult } from '@periodpal/core';
import { Badge, Button } from './ui';

export function CycleRingCard({
  prediction,
  onLogPeriod,
  onLogToday,
}: {
  prediction: PredictionResult;
  onLogPeriod: () => void;
  onLogToday: () => void;
}) {
  const confidenceTone =
    prediction.confidence === 'relatively_stable'
      ? 'sage'
      : prediction.confidence === 'medium'
        ? 'lavender'
        : prediction.confidence === 'low'
          ? 'amber'
          : 'neutral';

  // Ring progress strictly grounded in user's own estimated cycle length
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const progress =
    prediction.currentCycleDay && prediction.predictedCycleLengthDays
      ? Math.min(1, Math.max(0.05, prediction.currentCycleDay / prediction.predictedCycleLengthDays))
      : prediction.isCurrentlyInPeriod
        ? 0.22
        : 0;
  const dashOffset = circumference * (1 - progress);

  const ringStroke = prediction.isCurrentlyInPeriod
    ? '#D9788D'
    : prediction.isInPredictedWindow
      ? '#8F7EC0'
      : prediction.isOverdue
        ? '#C28B4E'
        : '#D9788D';

  // Main headline & subtext
  let eyebrow = '当前状态';
  let bigText = '等待记录';
  let subText = '尚未默认套用 28 天周期';

  if (prediction.status === 'no_data') {
    eyebrow = '开始追踪';
    bigText = '无记录';
    subText = '记录第一次经期后开始计算';
  } else if (prediction.isCurrentlyInPeriod) {
    eyebrow = prediction.isOngoingUnconfirmed ? '经期进行中（待补结束日）' : '实际经期中';
    bigText = `第 ${prediction.currentCycleDay ?? 1} 天`;
    subText = prediction.latestPeriod
      ? `开始于 ${formatShortZhDate(prediction.latestPeriod.startDate)}`
      : '';
  } else if (prediction.status === 'insufficient_data') {
    eyebrow = '样本不足';
    bigText = prediction.currentCycleDay ? `第 ${prediction.currentCycleDay} 天` : '待补充';
    subText = '需要至少 2 次经期记录才能预测';
  } else if (prediction.isOverdue) {
    eyebrow = '预测参考已过';
    bigText = `晚于区间 ${prediction.daysPastWindow} 天`;
    subText = `原预测区间 ${formatShortZhDate(prediction.windowStartDate!)}～${formatShortZhDate(prediction.windowEndDate!)}`;
  } else if (prediction.isInPredictedWindow) {
    eyebrow = '位于预测区间内';
    bigText = '可能将近';
    subText = `${formatShortZhDate(prediction.windowStartDate!)}～${formatShortZhDate(prediction.windowEndDate!)}`;
  } else if (prediction.predictedStartDate && prediction.daysUntilPredicted !== null) {
    eyebrow = prediction.status === 'preliminary' ? '初步参考（样本不足）' : '预计下次区间';
    bigText =
      prediction.daysUntilPredicted >= 0
        ? `约 ${prediction.daysUntilPredicted} 天后`
        : '周期观察中';
    subText = `${formatShortZhDate(prediction.windowStartDate!)}～${formatShortZhDate(prediction.windowEndDate!)}`;
  }

  return (
    <section className="pp-card p-5 sm:p-7 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-24 -right-24 h-56 w-56 rounded-full bg-[#F2EEF9]/65 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-20 h-48 w-48 rounded-full bg-[#FBECEF]/60 blur-2xl" />

      <div className="relative flex flex-col md:flex-row items-center gap-6 md:gap-9">
        {/* Serene Orbital Ring */}
        <div className="relative flex items-center justify-center shrink-0 w-[206px] h-[206px]">
          <svg width="206" height="206" viewBox="0 0 206 206" className="-rotate-90">
            <circle cx="103" cy="103" r={radius} fill="none" stroke="#EFE7E3" strokeWidth="10" />
            {prediction.status === 'predicted' || prediction.status === 'preliminary' ? (
              <circle
                cx="103"
                cy="103"
                r={radius - 13}
                fill="none"
                stroke="#E4DCF3"
                strokeWidth="2"
                strokeDasharray="3 6"
              />
            ) : null}
            {progress > 0 ? (
              <circle
                cx="103"
                cy="103"
                r={radius}
                fill="none"
                stroke={ringStroke}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="animate-ring"
                style={
                  {
                    '--ring-circumference': circumference,
                    '--ring-offset': dashOffset,
                  } as React.CSSProperties
                }
              />
            ) : null}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
            <span className="text-[11.5px] font-medium text-[#988E92]">{eyebrow}</span>
            <span className="mt-1 text-[24px] leading-tight font-semibold tracking-tight text-[#2F2A2C] tabular-nums">
              {bigText}
            </span>
            <span className="mt-1.5 text-[12px] text-[#685F63] leading-snug">{subText}</span>
          </div>
        </div>

        {/* Prediction Summary & Transparency Panel */}
        <div className="flex-1 w-full min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={confidenceTone}>
              {prediction.confidence === 'relatively_stable' ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : prediction.confidence === 'insufficient' ? (
                <HelpCircle className="h-3 w-3" />
              ) : (
                <AlertCircle className="h-3 w-3" />
              )}
              {prediction.confidenceLabel}
            </Badge>
            <Badge tone="neutral">
              {prediction.irregularityLabel}
            </Badge>
            {prediction.stats.validCyclesCount > 0 ? (
              <Badge tone="lavender" className="tabular-nums">
                基于 {prediction.stats.recentCyclesUsedCount} 个近期周期
              </Badge>
            ) : null}
          </div>

          <h1 className="mt-3 text-[20px] sm:text-[22px] font-semibold tracking-tight text-[#2F2A2C]">
            {prediction.status === 'no_data'
              ? '你好，从一次真实的记录开始'
              : prediction.status === 'insufficient_data'
                ? '正在认识你的个人周期'
                : prediction.status === 'preliminary'
                  ? '初步参考区间（非固定 28 天）'
                  : `预测开始区间：${formatShortZhDate(prediction.windowStartDate!)} – ${formatShortZhDate(prediction.windowEndDate!)}`}
          </h1>

          {prediction.predictedStartDate ? (
            <p className="mt-1.5 text-[13.5px] text-[#685F63] tabular-nums">
              最可能日期参考：
              <span className="font-semibold text-[#665599] mx-1">
                {formatShortZhDate(prediction.predictedStartDate)}
              </span>
              （预测波动范围 ±{prediction.windowHalfWidthDays} 天，不代表绝对准确日期）
            </p>
          ) : null}

          <div className="mt-3 rounded-2xl bg-[#FCF9F6] border border-[#EDE5E1] px-3.5 py-2.5 space-y-1.5">
            {prediction.notices.slice(0, 2).map((notice, idx) => (
              <p key={idx} className="text-[12.5px] leading-relaxed text-[#685F63]">
                {notice}
              </p>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2.5">
            <Button onClick={onLogPeriod}>
              <CalendarPlus className="h-4 w-4" />
              {prediction.isOngoingUnconfirmed ? '补充经期结束日' : '记录经期'}
            </Button>
            <Button variant="secondary" onClick={onLogToday}>
              <Sparkles className="h-4 w-4 text-[#8F7EC0]" />
              记录今日症状
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
