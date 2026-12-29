import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addDays,
  addMonthsToMonthKey,
  getDaysInMonth,
  getFirstWeekdayOfMonth,
  getLocalToday,
  type DailyLog,
  type ISODateString,
  type PeriodRecord,
  type PredictionResult,
} from '@periodpal/core';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function CalendarView({
  year,
  monthIndex0,
  onChangeMonth,
  periods,
  dailyLogs,
  prediction,
  selectedDate,
  onSelectDate,
}: {
  year: number;
  monthIndex0: number;
  onChangeMonth: (nextYear: number, nextMonth0: number) => void;
  periods: PeriodRecord[];
  dailyLogs: DailyLog[];
  prediction: PredictionResult;
  selectedDate: ISODateString;
  onSelectDate: (date: ISODateString) => void;
}) {
  const today = useMemo(() => getLocalToday(), []);

  const actualPeriodDates = useMemo(() => {
    const map = new Map<ISODateString, { isStart: boolean; isEnd: boolean; periodId: string }>();
    for (const p of periods) {
      const end = p.endDate ?? p.startDate;
      let cursor = p.startDate;
      let safety = 0;
      while (cursor <= end && safety < 30) {
        map.set(cursor, {
          isStart: cursor === p.startDate,
          isEnd: p.endDate !== null && cursor === p.endDate,
          periodId: p.id,
        });
        cursor = addDays(cursor, 1);
        safety += 1;
      }
    }
    return map;
  }, [periods]);

  const dailyLogMap = useMemo(() => {
    const map = new Map<ISODateString, DailyLog>();
    for (const log of dailyLogs) map.set(log.date, log);
    return map;
  }, [dailyLogs]);

  const cells = useMemo(() => {
    const totalDays = getDaysInMonth(year, monthIndex0);
    const firstWeekday = getFirstWeekdayOfMonth(year, monthIndex0);
    const arr: Array<ISODateString | null> = [];
    for (let i = 0; i < firstWeekday; i += 1) arr.push(null);
    for (let d = 1; d <= totalDays; d += 1) {
      const mm = String(monthIndex0 + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      arr.push(`${year}-${mm}-${dd}`);
    }
    return arr;
  }, [year, monthIndex0]);

  const handlePrev = () => {
    const prev = addMonthsToMonthKey(year, monthIndex0, -1);
    onChangeMonth(prev.year, prev.month);
  };

  const handleNext = () => {
    const next = addMonthsToMonthKey(year, monthIndex0, 1);
    onChangeMonth(next.year, next.month);
  };

  const handleJumpToday = () => {
    const [ty, tm] = today.split('-').map(Number);
    if (ty && tm) onChangeMonth(ty, tm - 1);
    onSelectDate(today);
  };

  return (
    <div className="pp-card p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrev}
            aria-label="上个月"
            className="h-9 w-9 flex items-center justify-center rounded-full bg-[#F6F0EC] text-[#685F63] hover:bg-[#EDE4DE] transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4.5 w-4.5" />
          </button>
          <h2 className="text-[17px] font-semibold tracking-tight text-[#2F2A2C] min-w-[112px] text-center tabular-nums">
            {year} 年 {monthIndex0 + 1} 月
          </h2>
          <button
            type="button"
            onClick={handleNext}
            aria-label="下个月"
            className="h-9 w-9 flex items-center justify-center rounded-full bg-[#F6F0EC] text-[#685F63] hover:bg-[#EDE4DE] transition-colors cursor-pointer"
          >
            <ChevronRight className="h-4.5 w-4.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleJumpToday}
          className="px-3 py-1.5 rounded-full text-[12.5px] font-medium bg-[#FCF9F6] border border-[#EDE5E1] text-[#685F63] hover:bg-[#F4EEEA] transition-colors cursor-pointer"
        >
          回到今天
        </button>
      </div>

      {/* Weekday Row */}
      <div className="grid grid-cols-7 gap-1 mb-2">
        {WEEKDAYS.map((wd) => (
          <div
            key={wd}
            className="text-center text-[12px] font-medium text-[#988E92] py-1"
          >
            {wd}
          </div>
        ))}
      </div>

      {/* Calendar Days Grid */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {cells.map((date, idx) => {
          if (!date) return <div key={`empty_${idx}`} className="h-12 sm:h-13" />;
          const dayNum = Number(date.slice(8, 10));
          const isToday = date === today;
          const isSelected = date === selectedDate;
          const actual = actualPeriodDates.get(date);
          const log = dailyLogMap.get(date);
          const hasLog = Boolean(
            log &&
              (log.flow !== 'none' ||
                log.cramps > 0 ||
                log.symptoms.length > 0 ||
                log.customSymptoms.length > 0 ||
                log.moods.length > 0 ||
                log.sleepQuality !== null ||
                log.sleepHours !== null ||
                (log.note && log.note.trim().length > 0)),
          );
          const isInPredictedWindow =
            !actual &&
            prediction.windowStartDate !== null &&
            prediction.windowEndDate !== null &&
            date >= prediction.windowStartDate &&
            date <= prediction.windowEndDate;
          const isMostLikely = !actual && date === prediction.predictedStartDate;

          // Actual takes strict visual priority over prediction!
          let cellClasses = 'text-[#2F2A2C] hover:bg-[#F6F0EC]';
          if (actual) {
            const heavy = log?.flow === 'heavy';
            const light = log?.flow === 'spotting' || log?.flow === 'light';
            cellClasses = heavy
              ? 'bg-[#D9788D] text-white font-semibold'
              : light
                ? 'bg-[#FBECEF] text-[#A24059] border border-[#EFCBD5] font-medium'
                : 'bg-[#E9A3B4] text-white font-medium';
          } else if (isMostLikely) {
            cellClasses =
              'bg-[#EFEAF9] text-[#5B4991] border-2 border-[#8F7EC0] font-semibold';
          } else if (isInPredictedWindow) {
            cellClasses =
              'bg-[#F5F2FB] text-[#665599] border border-dashed border-[#A697D1]';
          }

          return (
            <button
              key={date}
              type="button"
              onClick={() => onSelectDate(date)}
              aria-label={`${date}${actual ? '（实际经期）' : isMostLikely ? '（最可能预测开始日）' : isInPredictedWindow ? '（预测区间）' : ''}`}
              className={`relative h-12 sm:h-13 rounded-2xl flex flex-col items-center justify-center text-[13.5px] tabular-nums transition-all cursor-pointer ${cellClasses} ${
                isSelected ? 'ring-2 ring-[#2F2A2C]/65 ring-offset-1 ring-offset-white' : ''
              } ${isToday && !isSelected ? 'ring-1 ring-[#2F2A2C]/35' : ''}`}
            >
              <span>{dayNum}</span>
              <span className="mt-0.5 flex items-center gap-0.5 h-1.5">
                {isToday ? (
                  <span
                    className={`h-1 w-1 rounded-full ${
                      actual ? 'bg-white' : 'bg-[#2F2A2C]'
                    }`}
                  />
                ) : null}
                {hasLog ? (
                  <span
                    className={`h-1 w-1 rounded-full ${
                      actual ? 'bg-white/90' : 'bg-[#C9788C]'
                    }`}
                  />
                ) : null}
                {isMostLikely ? (
                  <span className="h-1 w-1 rounded-full bg-[#6E5DA3]" />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {/* Explicit Actual vs Predicted Legend */}
      <div className="mt-5 pt-4 border-t border-[#EDE5E1] flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-[#685F63]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-md bg-[#E9A3B4] inline-block" />
          实际经期
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-md bg-[#F5F2FB] border border-dashed border-[#A697D1] inline-block" />
          预测区间
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-md bg-[#EFEAF9] border-2 border-[#8F7EC0] inline-block" />
          最可能开始
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#C9788C] inline-block" />
          有症状/日志
        </span>
      </div>
    </div>
  );
}
