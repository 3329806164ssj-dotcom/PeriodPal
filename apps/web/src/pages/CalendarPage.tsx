import { useMemo, useState } from 'react';
import { CalendarPlus, Pencil, Plus } from 'lucide-react';
import {
  BUILTIN_SYMPTOM_LABELS,
  CRAMP_LABELS,
  FLOW_LABELS,
  formatFullZhDate,
  getLocalToday,
  MOOD_LABELS,
  SLEEP_QUALITY_LABELS,
  type ISODateString,
  type PeriodRecord,
} from '@periodpal/core';
import { useAuth } from '../context/AuthContext';
import { CalendarView } from '../components/CalendarView';
import { PeriodModal } from '../components/PeriodModal';
import { DailyLogSheet } from '../components/DailyLogSheet';
import { Badge, Button } from '../components/ui';

export function CalendarPage() {
  const {
    healthData,
    prediction,
    upsertPeriod,
    deletePeriod,
    upsertDailyLog,
    deleteDailyLog,
  } = useAuth();

  const today = useMemo(() => getLocalToday(), []);
  const [viewYear, setViewYear] = useState(() => Number(today.slice(0, 4)));
  const [viewMonth0, setViewMonth0] = useState(() => Number(today.slice(5, 7)) - 1);
  const [selectedDate, setSelectedDate] = useState<ISODateString>(today);
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<PeriodRecord | null>(null);
  const [dailySheetOpen, setDailySheetOpen] = useState(false);

  if (!healthData || !prediction) return null;

  const selectedLog = healthData.dailyLogs.find((l) => l.date === selectedDate) ?? null;
  const selectedActualPeriod =
    healthData.periods.find((p) => {
      const end = p.endDate ?? p.startDate;
      return selectedDate >= p.startDate && selectedDate <= end;
    }) ?? null;

  const isSelectedPredicted =
    !selectedActualPeriod &&
    prediction.windowStartDate !== null &&
    prediction.windowEndDate !== null &&
    selectedDate >= prediction.windowStartDate &&
    selectedDate <= prediction.windowEndDate;

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#2F2A2C]">
            周期日历
          </h1>
          <p className="text-[13px] text-[#685F63]">
            清晰区分实际记录（樱花粉）与预测区间（淡紫虚线）
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingPeriod(null);
            setPeriodModalOpen(true);
          }}
        >
          <CalendarPlus className="h-4 w-4" />
          记录经期
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8">
          <CalendarView
            year={viewYear}
            monthIndex0={viewMonth0}
            onChangeMonth={(y, m) => {
              setViewYear(y);
              setViewMonth0(m);
            }}
            periods={healthData.periods}
            dailyLogs={healthData.dailyLogs}
            prediction={prediction}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
          />
        </div>

        {/* Selected Date Detail Panel */}
        <aside className="lg:col-span-4 pp-card p-5 space-y-4">
          <div>
            <div className="text-[12px] text-[#988E92]">已选日期</div>
            <div className="mt-0.5 text-[18px] font-semibold text-[#2F2A2C] tabular-nums">
              {formatFullZhDate(selectedDate)}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {selectedActualPeriod ? (
                <Badge tone="sakura">实际经期记录</Badge>
              ) : isSelectedPredicted ? (
                <Badge tone="lavender">
                  {selectedDate === prediction.predictedStartDate
                    ? '预测最可能开始日'
                    : '预测可能开始区间'}
                </Badge>
              ) : (
                <Badge tone="neutral">非经期日</Badge>
              )}
            </div>
          </div>

          {selectedActualPeriod ? (
            <div className="rounded-2xl bg-[#FBECEF]/65 border border-[#F2D5DD] p-3.5 text-[13px] text-[#7A3548]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium tabular-nums">
                  {selectedActualPeriod.startDate} →{' '}
                  {selectedActualPeriod.endDate ?? '未填结束'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPeriod(selectedActualPeriod);
                    setPeriodModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-[12px] font-medium underline cursor-pointer"
                >
                  <Pencil className="h-3 w-3" />
                  编辑
                </button>
              </div>
              {selectedActualPeriod.note ? (
                <p className="mt-1.5 text-[12px] opacity-85">{selectedActualPeriod.note}</p>
              ) : null}
            </div>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() => {
                setEditingPeriod(null);
                setPeriodModalOpen(true);
              }}
            >
              <CalendarPlus className="h-3.5 w-3.5 text-[#D9788D]" />
              标记此日为月经开始
            </Button>
          )}

          <div className="border-t border-[#EDE5E1] pt-4">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[13.5px] font-semibold text-[#2F2A2C]">当日症状与状态</span>
              <Button size="sm" variant="soft" onClick={() => setDailySheetOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                {selectedLog ? '编辑' : '添加'}
              </Button>
            </div>

            {selectedLog ? (
              <div className="space-y-2 text-[13px] text-[#685F63]">
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="neutral">经血：{FLOW_LABELS[selectedLog.flow]}</Badge>
                  <Badge tone="neutral">痛经：{CRAMP_LABELS[selectedLog.cramps]}</Badge>
                  {selectedLog.symptoms.map((s) => (
                    <Badge key={s} tone="sakura">
                      {BUILTIN_SYMPTOM_LABELS[s]}
                    </Badge>
                  ))}
                  {selectedLog.customSymptoms.map((s) => (
                    <Badge key={s} tone="neutral">
                      {s}
                    </Badge>
                  ))}
                  {selectedLog.moods.map((m) => (
                    <Badge key={m} tone="lavender">
                      {MOOD_LABELS[m]}
                    </Badge>
                  ))}
                  {selectedLog.sleepQuality ? (
                    <Badge tone="sage">睡眠：{SLEEP_QUALITY_LABELS[selectedLog.sleepQuality]}</Badge>
                  ) : null}
                  {selectedLog.sleepHours !== null ? (
                    <Badge tone="sage">{selectedLog.sleepHours} 小时</Badge>
                  ) : null}
                </div>
                {selectedLog.note ? (
                  <p className="rounded-xl bg-[#FCF9F6] border border-[#EDE5E1] p-2.5 text-[12.5px]">
                    {selectedLog.note}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-[12.5px] text-[#988E92]">当日暂无身体症状记录。</p>
            )}
          </div>
        </aside>
      </div>

      <PeriodModal
        open={periodModalOpen}
        onClose={() => setPeriodModalOpen(false)}
        initialDate={selectedDate}
        editingPeriod={editingPeriod}
        onSave={upsertPeriod}
        onDelete={deletePeriod}
      />

      <DailyLogSheet
        open={dailySheetOpen}
        onClose={() => setDailySheetOpen(false)}
        date={selectedDate}
        existingLog={selectedLog}
        customSymptomLibrary={healthData.customSymptomLibrary}
        onSave={upsertDailyLog}
        onDelete={deleteDailyLog}
      />
    </div>
  );
}
