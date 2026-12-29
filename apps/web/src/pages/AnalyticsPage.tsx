import { Sparkles, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CycleTrendSvgChart, SymptomFrequencyBars } from '../components/TrendCharts';
import { Badge } from '../components/ui';

export function AnalyticsPage() {
  const { analytics, prediction } = useAuth();
  if (!analytics || !prediction) return null;

  const irregularityTone =
    analytics.irregularityLevel === 'regular'
      ? 'sage'
      : analytics.irregularityLevel === 'mildly_variable'
        ? 'lavender'
        : analytics.irregularityLevel === 'irregular'
          ? 'amber'
          : 'neutral';

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#2F2A2C]">
            数据分析中心
          </h1>
          <p className="text-[13px] text-[#685F63]">
            所有统计 100% 基于您的真实记录生成，不包含任何演示或虚构健康数据
          </p>
        </div>
        <Badge tone={irregularityTone}>不规律程度：{analytics.irregularityLabel}</Badge>
      </div>

      {/* Key Metric Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="pp-card-subtle p-4">
          <div className="text-[12px] text-[#988E92]">近 12 个月平均周期</div>
          <div className="mt-1.5 text-[24px] font-semibold text-[#2F2A2C] tabular-nums">
            {analytics.averageCycleLength12m !== null ? (
              <>
                {analytics.averageCycleLength12m}
                <span className="text-[13px] font-normal text-[#988E92] ml-1">天</span>
              </>
            ) : (
              <span className="text-[#B4A9AD]">—</span>
            )}
          </div>
          <div className="mt-1 text-[11.5px] text-[#988E92] tabular-nums">
            全历史均值：{analytics.averageCycleLengthAllTime !== null ? `${analytics.averageCycleLengthAllTime} 天` : '暂无'}
          </div>
        </div>

        <div className="pp-card-subtle p-4">
          <div className="text-[12px] text-[#988E92]">周期长度变化</div>
          <div className="mt-1.5 text-[24px] font-semibold text-[#2F2A2C] tabular-nums">
            {analytics.cycleLengthChangeRecentVsEarlier !== null ? (
              <>
                {analytics.cycleLengthChangeRecentVsEarlier > 0 ? '+' : ''}
                {analytics.cycleLengthChangeRecentVsEarlier}
                <span className="text-[13px] font-normal text-[#988E92] ml-1">天</span>
              </>
            ) : (
              <span className="text-[#B4A9AD]">—</span>
            )}
          </div>
          <div className="mt-1 text-[11.5px] text-[#988E92]">
            近期与较早有效周期差值
          </div>
        </div>

        <div className="pp-card-subtle p-4">
          <div className="text-[12px] text-[#988E92]">平均经期持续</div>
          <div className="mt-1.5 text-[24px] font-semibold text-[#2F2A2C] tabular-nums">
            {analytics.averagePeriodDurationDays !== null ? (
              <>
                {analytics.averagePeriodDurationDays}
                <span className="text-[13px] font-normal text-[#988E92] ml-1">天</span>
              </>
            ) : (
              <span className="text-[#B4A9AD]">—</span>
            )}
          </div>
          <div className="mt-1 text-[11.5px] text-[#988E92] tabular-nums">
            共 {analytics.totalPeriodLogs} 次经期记录
          </div>
        </div>

        <div className="pp-card-subtle p-4">
          <div className="text-[12px] text-[#988E92]">平均睡眠（近12月）</div>
          <div className="mt-1.5 text-[24px] font-semibold text-[#2F2A2C] tabular-nums">
            {analytics.averageSleepHours !== null ? (
              <>
                {analytics.averageSleepHours}
                <span className="text-[13px] font-normal text-[#988E92] ml-1">小时</span>
              </>
            ) : (
              <span className="text-[#B4A9AD]">—</span>
            )}
          </div>
          <div className="mt-1 text-[11.5px] text-[#988E92] tabular-nums">
            平均质量：{analytics.averageSleepQuality !== null ? `${analytics.averageSleepQuality} / 5` : '暂无'}
          </div>
        </div>
      </section>

      {/* 12-Month Trend Chart */}
      <section className="pp-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4.5 w-4.5 text-[#8F7EC0]" />
            <h2 className="text-[16.5px] font-semibold text-[#2F2A2C]">
              最近 12 个月周期趋势
            </h2>
          </div>
          {analytics.cycleLengthRange12m ? (
            <span className="text-[12.5px] text-[#685F63] tabular-nums">
              范围 {analytics.cycleLengthRange12m.min}～{analytics.cycleLengthRange12m.max} 天
            </span>
          ) : null}
        </div>
        <CycleTrendSvgChart
          points={analytics.twelveMonthTrend}
          averageDays={analytics.averageCycleLength12m}
        />
        <p className="mt-3 rounded-xl bg-[#FCF9F6] border border-[#EDE5E1] px-3.5 py-2.5 text-[12.5px] text-[#685F63]">
          <strong className="font-medium text-[#2F2A2C]">不规律程度评估：</strong>
          {analytics.irregularityScoreNote}
        </p>
      </section>

      {/* Symptoms & Moods Frequency */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <section className="pp-card p-5">
          <h2 className="text-[16px] font-semibold text-[#2F2A2C] mb-4">
            症状频率（腰酸 / 疲劳 / 头痛 / 自定义）
          </h2>
          <SymptomFrequencyBars
            items={analytics.symptomFrequencies}
            totalDays={analytics.totalDailyLogsIn12m}
            emptyText="近 12 个月暂无症状记录。开始记录身体感受后将自动汇总。"
            barColor="#D9788D"
          />
        </section>

        <section className="pp-card p-5">
          <h2 className="text-[16px] font-semibold text-[#2F2A2C] mb-4">
            情绪变化分布
          </h2>
          <SymptomFrequencyBars
            items={analytics.moodFrequencies}
            totalDays={analytics.totalDailyLogsIn12m}
            emptyText="近 12 个月暂无情绪记录。"
            barColor="#8F7EC0"
          />
        </section>
      </div>

      {/* Cramp & Flow Distributions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <section className="pp-card p-5">
          <h2 className="text-[16px] font-semibold text-[#2F2A2C] mb-3">痛经程度分布</h2>
          <div className="grid grid-cols-4 gap-2">
            {analytics.crampDistribution.map((item) => (
              <div
                key={item.severity}
                className="rounded-2xl bg-[#FCF9F6] border border-[#EDE5E1] p-3 text-center"
              >
                <div className="text-[20px] font-semibold text-[#2F2A2C] tabular-nums">
                  {item.count}
                </div>
                <div className="mt-0.5 text-[12px] text-[#685F63]">{item.label}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="pp-card p-5">
          <h2 className="text-[16px] font-semibold text-[#2F2A2C] mb-3">经血量记录次数</h2>
          <div className="grid grid-cols-5 gap-1.5">
            {analytics.flowDistribution.map((item) => (
              <div
                key={item.level}
                className="rounded-2xl bg-[#FCF9F6] border border-[#EDE5E1] p-2.5 text-center"
              >
                <div className="text-[18px] font-semibold text-[#2F2A2C] tabular-nums">
                  {item.count}
                </div>
                <div className="mt-0.5 text-[11.5px] text-[#685F63]">{item.label}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Future free roadmap notice (honest, no paywall) */}
      <section className="rounded-[24px] border border-dashed border-[#CFC3EC] bg-[#F5F2FB]/70 p-5 flex items-start gap-3">
        <div className="h-10 w-10 shrink-0 rounded-2xl bg-white border border-[#E0D8F0] flex items-center justify-center">
          <Sparkles className="h-4.5 w-4.5 text-[#8F7EC0]" />
        </div>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-[15px] font-semibold text-[#2F2A2C]">
              后续规划：周期×睡眠×情绪交叉分析 / 解读报告 / 就诊 PDF
            </h3>
            <Badge tone="sage">后续免费开放</Badge>
          </div>
          <p className="mt-1 text-[13px] text-[#685F63] leading-relaxed">
            以上进阶能力规划在后续阶段逐步上线，面向所有用户免费开放，不设付费墙，也不会生成虚假的 AI 报告。
          </p>
        </div>
      </section>
    </div>
  );
}
