import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Calendar,
  Info,
  Pencil,
  Plus,
} from 'lucide-react';
import {
  BUILTIN_SYMPTOM_LABELS,
  CRAMP_LABELS,
  FLOW_LABELS,
  formatFullZhDate,
  formatShortZhDate,
  getLocalToday,
  type PeriodRecord,
} from '@periodpal/core';
import { useAuth } from '../context/AuthContext';
import { CycleRingCard } from '../components/CycleRingCard';
import { PeriodModal } from '../components/PeriodModal';
import { DailyLogSheet } from '../components/DailyLogSheet';
import { Badge, Button } from '../components/ui';
import type { NavTab } from '../components/AppShell';

export function HomePage({ onNavigate }: { onNavigate: (tab: NavTab) => void }) {
  const {
    activeAccount,
    healthData,
    prediction,
    upsertPeriod,
    deletePeriod,
    upsertDailyLog,
    deleteDailyLog,
  } = useAuth();

  const today = getLocalToday();
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<PeriodRecord | null>(null);
  const [dailySheetOpen, setDailySheetOpen] = useState(false);

  if (!healthData || !prediction || !activeAccount) return null;

  const todayLog = healthData.dailyLogs.find((l) => l.date === today) ?? null;
  const recentPeriods = [...healthData.periods]
    .sort((a, b) => (a.startDate < b.startDate ? 1 : -1))
    .slice(0, 4);

  const openLogPeriod = () => {
    if (prediction.isOngoingUnconfirmed && prediction.latestPeriod) {
      setEditingPeriod(prediction.latestPeriod);
    } else {
      setEditingPeriod(null);
    }
    setPeriodModalOpen(true);
  };

  const openEditPeriod = (p: PeriodRecord) => {
    setEditingPeriod(p);
    setPeriodModalOpen(true);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[13px] text-[#988E92]">{formatFullZhDate(today)}</p>
          <h2 className="mt-0.5 text-[24px] font-semibold tracking-tight text-[#2F2A2C]">
            你好，{activeAccount.displayName}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('calendar')}
          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#665599] hover:text-[#524280] cursor-pointer"
        >
          <Calendar className="h-4 w-4" />
          打开完整日历
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Hero Orbital Ring & Prediction Card */}
      <CycleRingCard
        prediction={prediction}
        onLogPeriod={openLogPeriod}
        onLogToday={() => setDailySheetOpen(true)}
      />

      {/* Core Statistical Cards (Strictly real data; show — when insufficient) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="pp-card-subtle p-4">
          <div className="text-[12px] text-[#988E92]">平均周期长度</div>
          <div className="mt-1.5 text-[24px] font-semibold text-[#2F2A2C] tabular-nums">
            {prediction.stats.averageCycleDays !== null ? (
              <>
                {prediction.stats.averageCycleDays}
                <span className="text-[13px] font-normal text-[#988E92] ml-1">天</span>
              </>
            ) : (
              <span className="text-[#B4A9AD]">—</span>
            )}
          </div>
          <div className="mt-1 text-[11.5px] text-[#988E92] tabular-nums">
            中位数：{prediction.stats.medianCycleDays !== null ? `${prediction.stats.medianCycleDays} 天` : '暂无'}
          </div>
        </div>

        <div className="pp-card-subtle p-4">
          <div className="text-[12px] text-[#988E92]">周期波动范围</div>
          <div className="mt-1.5 text-[24px] font-semibold text-[#2F2A2C] tabular-nums">
            {prediction.stats.minCycleDays !== null && prediction.stats.maxCycleDays !== null ? (
              <>
                {prediction.stats.minCycleDays}–{prediction.stats.maxCycleDays}
                <span className="text-[13px] font-normal text-[#988E92] ml-1">天</span>
              </>
            ) : (
              <span className="text-[#B4A9AD]">—</span>
            )}
          </div>
          <div className="mt-1 text-[11.5px] text-[#988E92] tabular-nums">
            标准差：{prediction.stats.stdDevDays !== null ? `${prediction.stats.stdDevDays} 天` : '需≥2个周期'}
          </div>
        </div>

        <div className="pp-card-subtle p-4">
          <div className="text-[12px] text-[#988E92]">平均经期持续</div>
          <div className="mt-1.5 text-[24px] font-semibold text-[#2F2A2C] tabular-nums">
            {prediction.stats.averagePeriodDurationDays !== null ? (
              <>
                {prediction.stats.averagePeriodDurationDays}
                <span className="text-[13px] font-normal text-[#988E92] ml-1">天</span>
              </>
            ) : (
              <span className="text-[#B4A9AD]">—</span>
            )}
          </div>
          <div className="mt-1 text-[11.5px] text-[#988E92] tabular-nums">
            基于 {prediction.stats.durationSampleCount} 次已填结束日
          </div>
        </div>

        <div className="pp-card-subtle p-4">
          <div className="text-[12px] text-[#988E92]">预测可信度</div>
          <div className="mt-1.5 text-[20px] font-semibold text-[#2F2A2C]">
            {prediction.confidenceLabel}
          </div>
          <div className="mt-1.5 text-[11.5px] text-[#988E92]">
            已存 {prediction.stats.validCyclesCount} 个有效周期
          </div>
        </div>
      </section>

      {/* Two-column lower section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        {/* Today's Symptoms Card */}
        <section className="pp-card p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4.5 w-4.5 text-[#8F7EC0]" />
              <h3 className="text-[16px] font-semibold text-[#2F2A2C]">今日身体记录</h3>
            </div>
            <Button size="sm" variant="soft" onClick={() => setDailySheetOpen(true)}>
              {todayLog ? '编辑' : '记录'}
            </Button>
          </div>

          {todayLog ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {todayLog.flow !== 'none' ? (
                  <Badge tone="sakura">经血量：{FLOW_LABELS[todayLog.flow]}</Badge>
                ) : null}
                {todayLog.cramps > 0 ? (
                  <Badge tone="lavender">痛经：{CRAMP_LABELS[todayLog.cramps]}</Badge>
                ) : null}
                {todayLog.symptoms.map((s) => (
                  <Badge key={s} tone="sakura">
                    {BUILTIN_SYMPTOM_LABELS[s]}
                  </Badge>
                ))}
                {todayLog.customSymptoms.map((s) => (
                  <Badge key={s} tone="neutral">
                    {s}
                  </Badge>
                ))}
                {todayLog.sleepHours !== null ? (
                  <Badge tone="sage">睡眠 {todayLog.sleepHours} 小时</Badge>
                ) : null}
              </div>
              {todayLog.note ? (
                <p className="text-[13px] text-[#685F63] bg-[#FCF9F6] rounded-xl px-3.5 py-2.5 border border-[#EDE5E1]">
                  {todayLog.note}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#FCF9F6] border border-dashed border-[#DFD4CE] px-4 py-6 text-center">
              <p className="text-[13.5px] text-[#685F63]">
                今天还没有记录经血量、痛经、情绪或睡眠。
              </p>
              <button
                type="button"
                onClick={() => setDailySheetOpen(true)}
                className="mt-2.5 inline-flex items-center gap-1 text-[13px] font-medium text-[#B24F68] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                花 10 秒记录今日状态
              </button>
            </div>
          )}
        </section>

        {/* Recent Actual Periods Card */}
        <section className="pp-card p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-[16px] font-semibold text-[#2F2A2C]">最近实际经期</h3>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setEditingPeriod(null);
                setPeriodModalOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              补录
            </Button>
          </div>

          {recentPeriods.length === 0 ? (
            <div className="rounded-2xl bg-[#FCF9F6] border border-dashed border-[#DFD4CE] px-4 py-6 text-center">
              <p className="text-[13.5px] text-[#685F63]">
                还没有任何经期记录。可从最近一次或前几次经期开始补录。
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F1EAE6]">
              {recentPeriods.map((p) => (
                <li
                  key={p.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium text-[#2F2A2C] tabular-nums">
                      {formatShortZhDate(p.startDate)}
                      <span className="mx-1.5 text-[#988E92]">→</span>
                      {p.endDate ? formatShortZhDate(p.endDate) : '未填结束日'}
                    </div>
                    {p.note ? (
                      <p className="text-[12px] text-[#988E92] truncate mt-0.5">{p.note}</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditPeriod(p)}
                    aria-label="编辑经期记录"
                    className="h-8 w-8 flex items-center justify-center rounded-full text-[#685F63] hover:bg-[#F4EEEA] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Methodology & Honest Medical Disclaimer */}
      <section className="rounded-2xl bg-[#F6F2FB]/70 border border-[#E5DDF3] p-4 flex items-start gap-3">
        <Info className="h-4.5 w-4.5 text-[#6E5DA3] shrink-0 mt-0.5" />
        <div className="text-[12.5px] leading-relaxed text-[#5E5474] space-y-1">
          <p>
            <strong className="font-semibold">计算说明：</strong>
            {prediction.methodologySummary}
          </p>
          <p className="text-[#786E8E]">{prediction.disclaimer}</p>
        </div>
      </section>

      <PeriodModal
        open={periodModalOpen}
        onClose={() => setPeriodModalOpen(false)}
        editingPeriod={editingPeriod}
        onSave={upsertPeriod}
        onDelete={deletePeriod}
      />

      <DailyLogSheet
        open={dailySheetOpen}
        onClose={() => setDailySheetOpen(false)}
        date={today}
        existingLog={todayLog}
        customSymptomLibrary={healthData.customSymptomLibrary}
        onSave={upsertDailyLog}
        onDelete={deleteDailyLog}
      />
    </div>
  );
}
