import type { MonthlyCyclePoint, SymptomFrequencyItem } from '@periodpal/core';

export function CycleTrendSvgChart({
  points,
  averageDays,
}: {
  points: MonthlyCyclePoint[];
  averageDays: number | null;
}) {
  const validPoints = points.filter((p) => !p.isAnomaly);
  if (points.length === 0) {
    return (
      <div className="py-10 text-center text-[13.5px] text-[#988E92]">
        近 12 个月暂无已形成的完整周期记录。记录至少 2 次经期后，这里将绘制您的真实周期趋势。
      </div>
    );
  }

  const width = 620;
  const height = 220;
  const padLeft = 42;
  const padRight = 24;
  const padTop = 26;
  const padBottom = 42;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const lengths = validPoints.map((p) => p.cycleLengthDays);
  const allLengths = points.map((p) => p.cycleLengthDays);
  const rawMin = Math.min(...(lengths.length > 0 ? lengths : allLengths), 21);
  const rawMax = Math.max(...(lengths.length > 0 ? lengths : allLengths), 35);
  const yMin = Math.max(10, Math.floor(rawMin - 3));
  const yMax = Math.ceil(rawMax + 3);
  const ySpan = Math.max(10, yMax - yMin);

  const xFor = (i: number) =>
    points.length === 1 ? padLeft + innerW / 2 : padLeft + (i / (points.length - 1)) * innerW;
  const yFor = (val: number) =>
    padTop + innerH - ((Math.min(yMax, Math.max(yMin, val)) - yMin) / ySpan) * innerH;

  // Typical clinical reference band 21-35 days (subtle lavender haze, never claiming user must be 28)
  const bandTop = yFor(Math.min(35, yMax));
  const bandBottom = yFor(Math.max(21, yMin));

  const lineCoords = points
    .map((p, idx) => ({ p, x: xFor(idx), y: yFor(p.cycleLengthDays) }))
    .filter((item) => !item.p.isAnomaly);

  const pathD = lineCoords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const ticks = [yMin, Math.round((yMin + yMax) / 2), yMax];

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[340px] h-auto"
        role="img"
        aria-label="最近12个月真实经期周期长度趋势图"
      >
        {/* Reference range 21-35d */}
        <rect
          x={padLeft}
          y={bandTop}
          width={innerW}
          height={Math.max(0, bandBottom - bandTop)}
          fill="#F2EEF9"
          opacity="0.55"
          rx="6"
        />
        <text x={width - padRight} y={13} textAnchor="end" fontSize="10.5" fill="#8F7EC0">
          淡紫区域：常见参考带 21–35 天
        </text>

        {/* Horizontal grid ticks */}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={padLeft}
              y1={yFor(t)}
              x2={width - padRight}
              y2={yFor(t)}
              stroke="#ECE4DF"
              strokeDasharray="3 4"
            />
            <text
              x={padLeft - 8}
              y={yFor(t) + 4}
              textAnchor="end"
              fontSize="11"
              fill="#988E92"
              className="tabular-nums"
            >
              {t}天
            </text>
          </g>
        ))}

        {/* User's own average line */}
        {averageDays !== null ? (
          <g>
            <line
              x1={padLeft}
              y1={yFor(averageDays)}
              x2={width - padRight}
              y2={yFor(averageDays)}
              stroke="#D9788D"
              strokeWidth="1.4"
              strokeDasharray="5 4"
              opacity="0.85"
            />
            <text
              x={padLeft + 4}
              y={yFor(averageDays) - 5}
              fontSize="10.5"
              fill="#B24F68"
              fontWeight="500"
            >
              个人均值 {averageDays} 天
            </text>
          </g>
        ) : null}

        {/* Trend line connecting valid actual cycles */}
        {lineCoords.length >= 2 ? (
          <path d={pathD} fill="none" stroke="#8F7EC0" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        ) : null}

        {/* Data points */}
        {points.map((p, idx) => {
          const cx = xFor(idx);
          const cy = yFor(p.cycleLengthDays);
          return (
            <g key={`${p.startDate}_${idx}`}>
              {p.isAnomaly ? (
                <circle cx={cx} cy={cy} r="5.5" fill="#FAF2E6" stroke="#C28B4E" strokeWidth="2" strokeDasharray="2 2" />
              ) : (
                <circle cx={cx} cy={cy} r="5.5" fill="#FFFFFF" stroke="#D9788D" strokeWidth="2.8" />
              )}
              <text
                x={cx}
                y={cy - 11}
                textAnchor="middle"
                fontSize="11"
                fontWeight="600"
                fill={p.isAnomaly ? '#9C6F33' : '#2F2A2C'}
                className="tabular-nums"
              >
                {p.cycleLengthDays}
                {p.isAnomaly ? '*' : ''}
              </text>
              <text x={cx} y={height - 14} textAnchor="middle" fontSize="10.5" fill="#8C8286">
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>
      {points.some((p) => p.isAnomaly) ? (
        <p className="mt-1 text-[11.5px] text-[#9C6F33]">
          * 标注点为异常间隔（&lt;15 天或 &gt;90 天），已如实保留展示，未计入均值和预测计算。
        </p>
      ) : null}
    </div>
  );
}

export function SymptomFrequencyBars({
  items,
  totalDays,
  emptyText,
  barColor = '#D9788D',
}: {
  items: SymptomFrequencyItem[];
  totalDays: number;
  emptyText: string;
  barColor?: string;
}) {
  if (items.length === 0) {
    return <p className="py-6 text-center text-[13.5px] text-[#988E92]">{emptyText}</p>;
  }
  const maxCount = Math.max(...items.map((i) => i.count), 1);
  return (
    <div className="space-y-3">
      {items.slice(0, 10).map((item) => (
        <div key={item.key}>
          <div className="flex items-center justify-between text-[13px] mb-1">
            <span className="font-medium text-[#2F2A2C] flex items-center gap-1.5">
              {item.label}
              {item.category === 'custom' ? (
                <span className="text-[10.5px] px-1.5 py-0.5 rounded-full bg-[#F2EEF9] text-[#665599]">
                  自定义
                </span>
              ) : null}
            </span>
            <span className="text-[#685F63] tabular-nums">
              {item.count} 次 · {item.percentageOfLoggedDays}%
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#F4EEEA] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.max(6, (item.count / maxCount) * 100)}%`,
                backgroundColor: barColor,
              }}
            />
          </div>
        </div>
      ))}
      <p className="text-[11.5px] text-[#988E92] pt-1">
        统计分母为近 12 个月实际记录日志天数（共 {totalDays} 天）。
      </p>
    </div>
  );
}
