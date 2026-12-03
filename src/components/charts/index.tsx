import { useId, useMemo, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '../../lib/cn';
import { formatNumber } from '../../lib/format';

export const chartPalette = {
  indigo: '#243b63',
  violet: '#c9a227',
  teal: '#14b8a6',
  amber: '#f59e0b',
  rose: '#fb7185',
  sky: '#38bdf8',
  slate: '#94a3b8',
} as const;

interface Point {
  x: number;
  y: number;
}

function buildSmoothPath(points: Point[]): string {
  if (points.length === 0) return '';
  return points.reduce((path, point, index, all) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const previous = all[index - 1];
    const control = (previous.x + point.x) / 2;
    return `${path} C ${control} ${previous.y}, ${control} ${point.y}, ${point.x} ${point.y}`;
  }, '');
}

function safeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '');
}

/* -------------------------------------------------------------------------- */
/* Sparkline                                                                  */
/* -------------------------------------------------------------------------- */

export function Sparkline({
  values,
  color = chartPalette.indigo,
  height = 38,
  className,
}: {
  values: number[];
  color?: string;
  height?: number;
  className?: string;
}) {
  const rawId = useId();
  const gradientId = `spark-${safeId(rawId)}`;
  const reduceMotion = useReducedMotion();
  const { line, area } = useMemo(() => {
    const width = 120;
    const inset = 3;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const points = values.map((value, index) => ({
      x: inset + (index / Math.max(values.length - 1, 1)) * (width - inset * 2),
      y: inset + (1 - (value - min) / range) * (32 - inset * 2),
    }));
    const linePath = buildSmoothPath(points);
    return {
      line: linePath,
      area: `${linePath} L ${points[points.length - 1]?.x ?? width} 34 L ${points[0]?.x ?? 0} 34 Z`,
    };
  }, [values]);

  return (
    <svg
      className={cn('w-full', className)}
      style={{ height }}
      viewBox="0 0 120 36"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.24" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <motion.path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        initial={reduceMotion ? false : { pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Area chart                                                                 */
/* -------------------------------------------------------------------------- */

export interface AreaSeries {
  name: string;
  color: string;
  values: number[];
}

export function AreaChart({
  series,
  labels,
  height = 250,
  valueSuffix = '',
  formatValue = (value: number) => formatNumber(value),
}: {
  series: AreaSeries[];
  labels: string[];
  height?: number;
  valueSuffix?: string;
  formatValue?: (value: number) => string;
}) {
  const rawId = useId();
  const gradientBase = safeId(rawId);
  const reduceMotion = useReducedMotion();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const width = 760;
  const chartHeight = 260;
  const padding = { top: 18, right: 18, bottom: 30, left: 44 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;
  const allValues = series.flatMap((item) => item.values);
  const dataMin = Math.min(...allValues);
  const dataMax = Math.max(...allValues);
  const spread = dataMax - dataMin || 1;
  const domainMin = Math.max(0, Math.floor((dataMin - spread * 0.22) / 10) * 10);
  const domainMax = Math.ceil((dataMax + spread * 0.1) / 10) * 10 || 10;
  const domainSpan = domainMax - domainMin || 1;
  const pointCount = Math.max(...series.map((item) => item.values.length));

  const xFor = (index: number) =>
    padding.left + (index / Math.max(pointCount - 1, 1)) * plotWidth;
  const yFor = (value: number) =>
    padding.top + (1 - (value - domainMin) / domainSpan) * plotHeight;

  const pointsFor = (values: number[]) =>
    values.map((value, index) => ({ x: xFor(index), y: yFor(value) }));

  const ticks = Array.from({ length: 4 }, (_, index) => {
    const value = domainMin + (domainSpan / 3) * index;
    return { value, y: yFor(value) };
  });

  const handlePointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const localX = ((event.clientX - bounds.left) / bounds.width) * width;
    const ratio = (localX - padding.left) / plotWidth;
    const index = Math.round(ratio * (pointCount - 1));
    setHoverIndex(Math.min(pointCount - 1, Math.max(0, index)));
  };

  const labelStep = Math.max(1, Math.ceil(labels.length / 7));

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${chartHeight}`}
        className="h-auto w-full touch-none"
        style={{ maxHeight: height }}
        role="img"
        aria-label={`Area chart comparing ${series.map((item) => item.name).join(' and ')}.`}
        onPointerMove={handlePointer}
        onPointerLeave={() => setHoverIndex(null)}
      >
        <defs>
          {series.map((item, index) => (
            <linearGradient
              key={item.name}
              id={`area-${gradientBase}-${index}`}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor={item.color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={item.color} stopOpacity="0.015" />
            </linearGradient>
          ))}
        </defs>

        {ticks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={padding.left}
              x2={width - padding.right}
              y1={tick.y}
              y2={tick.y}
              stroke="var(--chart-grid)"
              strokeDasharray="3 5"
            />
            <text
              x={padding.left - 10}
              y={tick.y + 3}
              textAnchor="end"
              fontSize="9"
              fill="var(--ink-faint)"
              fontWeight="600"
            >
              {formatValue(tick.value)}
            </text>
          </g>
        ))}

        {series.map((item, index) => {
          const points = pointsFor(item.values);
          const linePath = buildSmoothPath(points);
          const areaPath = `${linePath} L ${points[points.length - 1]?.x ?? 0} ${padding.top + plotHeight} L ${points[0]?.x ?? 0} ${padding.top + plotHeight} Z`;
          return (
            <g key={item.name}>
              <path d={areaPath} fill={`url(#area-${gradientBase}-${index})`} />
              <motion.path
                d={linePath}
                fill="none"
                stroke={item.color}
                strokeWidth="2"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                initial={reduceMotion ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 1, delay: index * 0.08, ease: [0.22, 1, 0.36, 1] }}
              />
            </g>
          );
        })}

        {labels.map((label, index) =>
          index % labelStep === 0 || index === labels.length - 1 ? (
            <text
              key={`${label}-${index}`}
              x={xFor(index)}
              y={chartHeight - 8}
              textAnchor="middle"
              fontSize="9"
              fill="var(--ink-faint)"
              fontWeight="600"
            >
              {label}
            </text>
          ) : null
        )}

        {hoverIndex !== null ? (
          <g>
            <line
              x1={xFor(hoverIndex)}
              x2={xFor(hoverIndex)}
              y1={padding.top}
              y2={padding.top + plotHeight}
              stroke="var(--line-strong)"
              strokeDasharray="3 4"
            />
            {series.map((item) => (
              <circle
                key={item.name}
                cx={xFor(hoverIndex)}
                cy={yFor(item.values[hoverIndex] ?? 0)}
                r="3.4"
                fill={item.color}
                stroke="var(--surface-solid)"
                strokeWidth="2"
              />
            ))}
          </g>
        ) : null}
      </svg>

      {hoverIndex !== null ? (
        <div
          className="chart-tooltip"
          style={{
            left: `${(xFor(hoverIndex) / width) * 100}%`,
            top: `${(padding.top / chartHeight) * 100}%`,
          }}
        >
          <div className="mb-1 text-[9px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
            {labels[hoverIndex]}
          </div>
          {series.map((item) => (
            <div key={item.name} className="flex items-center justify-between gap-3 py-0.5">
              <span className="flex items-center gap-1.5 text-[10px] text-[var(--ink-soft)]">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: item.color }}
                />
                {item.name}
              </span>
              <span className="numeric text-[10px] font-bold text-[var(--ink)]">
                {formatValue(item.values[hoverIndex] ?? 0)}
                {valueSuffix}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="chart-legend mt-2 justify-center">
        {series.map((item) => (
          <span key={item.name} className="inline-flex items-center gap-1.5">
            <span className="chart-legend-dot" style={{ background: item.color }} />
            {item.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Horizontal bars                                                            */
/* -------------------------------------------------------------------------- */

export interface BarItem {
  label: string;
  value: number;
  color?: string;
  detail?: string;
}

export function HorizontalBars({
  items,
  max,
  suffix = '%',
  showValue = true,
}: {
  items: BarItem[];
  max?: number;
  suffix?: string;
  showValue?: boolean;
}) {
  const ceiling = max ?? Math.max(...items.map((item) => item.value), 1);
  const reduceMotion = useReducedMotion();
  return (
    <div className="space-y-3.5">
      {items.map((item) => (
        <div key={item.label}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <span className="text-[0.72rem] font-semibold text-[var(--ink-soft)]">
              {item.label}
            </span>
            <span className="flex items-center gap-2">
              {item.detail ? (
                <span className="text-[10px] text-[var(--ink-muted)]">{item.detail}</span>
              ) : null}
              {showValue ? (
                <span className="numeric text-[0.72rem] font-extrabold text-[var(--ink)]">
                  {formatNumber(item.value)}
                  {suffix}
                </span>
              ) : null}
            </span>
          </div>
          <div className="progress-track" style={{ height: 7 }}>
            <motion.div
              className="h-full rounded-full"
              style={{
                background:
                  item.color ??
                  'linear-gradient(90deg, var(--accent), var(--violet))',
              }}
              initial={reduceMotion ? false : { width: 0 }}
              animate={{ width: `${Math.min(100, (item.value / ceiling) * 100)}%` }}
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Donut                                                                      */
/* -------------------------------------------------------------------------- */

export interface DonutSegment {
  name: string;
  value: number;
  color: string;
}

export function DonutChart({
  segments,
  centerLabel,
  centerValue,
  size = 172,
  stroke = 17,
}: {
  segments: DonutSegment[];
  centerLabel: string;
  centerValue: string;
  size?: number;
  stroke?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const reduceMotion = useReducedMotion();
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, segment) => sum + segment.value, 0) || 1;
  let offset = 0;
  const activeSegment = active !== null ? segments[active] : null;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:justify-center">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          viewBox={`0 0 ${size} ${size}`}
          width={size}
          height={size}
          className="-rotate-90"
          role="img"
          aria-label={`Donut chart of ${segments.map((segment) => segment.name).join(', ')}.`}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--surface-inset)"
            strokeWidth={stroke}
          />
          {segments.map((segment, index) => {
            const length = (segment.value / total) * circumference;
            const dashOffset = -offset;
            offset += length;
            return (
              <motion.circle
                key={segment.name}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth={active === index ? stroke + 3 : stroke}
                strokeDasharray={`${Math.max(length - 2, 0)} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: active === null || active === index ? 1 : 0.32 }}
                transition={{ duration: 0.7, delay: index * 0.05 }}
                onPointerEnter={() => setActive(index)}
                onPointerLeave={() => setActive(null)}
                style={{ cursor: 'default', transition: 'stroke-width 160ms ease' }}
              >
                <title>{`${segment.name}: ${segment.value}`}</title>
              </motion.circle>
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="numeric text-[1.35rem] font-extrabold leading-none text-[var(--ink)]">
            {activeSegment ? activeSegment.value : centerValue}
          </span>
          <span className="mt-1 max-w-[7rem] text-[9px] font-bold uppercase tracking-[0.11em] text-[var(--ink-muted)]">
            {activeSegment ? activeSegment.name : centerLabel}
          </span>
        </div>
      </div>
      <div className="grid w-full grid-cols-2 gap-x-4 gap-y-2 sm:max-w-[11rem] sm:grid-cols-1">
        {segments.map((segment) => (
          <div key={segment.name} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-[0.68rem] font-semibold text-[var(--ink-soft)]">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: segment.color }}
              />
              <span className="truncate">{segment.name}</span>
            </span>
            <span className="numeric text-[0.68rem] font-bold text-[var(--ink)]">
              {formatNumber(segment.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Radar                                                                      */
/* -------------------------------------------------------------------------- */

export interface RadarSeries {
  name: string;
  color: string;
  values: number[];
}

export function RadarChart({
  axes,
  series,
  size = 286,
}: {
  axes: string[];
  series: RadarSeries[];
  size?: number;
}) {
  const reduceMotion = useReducedMotion();
  const center = size / 2;
  const radius = size * 0.32;
  const count = axes.length;
  const angleFor = (index: number) => -Math.PI / 2 + (index / count) * Math.PI * 2;
  const pointFor = (index: number, value: number) => {
    const angle = angleFor(index);
    const distance = (Math.min(100, Math.max(0, value)) / 100) * radius;
    return {
      x: center + Math.cos(angle) * distance,
      y: center + Math.sin(angle) * distance,
    };
  };
  const polygon = (values: number[]) =>
    values.map((value, index) => {
      const point = pointFor(index, value);
      return `${point.x},${point.y}`;
    }).join(' ');

  return (
    <div className="flex flex-col items-center gap-3">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="h-auto w-full max-w-[19rem]"
        role="img"
        aria-label={`Radar comparison of ${series.map((item) => item.name).join(' and ')}.`}
      >
        {[25, 50, 75, 100].map((level) => (
          <polygon
            key={level}
            points={axes
              .map((_, index) => {
                const point = pointFor(index, level);
                return `${point.x},${point.y}`;
              })
              .join(' ')}
            fill="none"
            stroke="var(--chart-grid)"
            strokeWidth="1"
          />
        ))}
        {axes.map((axis, index) => {
          const end = pointFor(index, 100);
          const label = pointFor(index, 126);
          return (
            <g key={axis}>
              <line
                x1={center}
                y1={center}
                x2={end.x}
                y2={end.y}
                stroke="var(--chart-grid)"
              />
              <text
                x={label.x}
                y={label.y}
                textAnchor={label.x < center - 2 ? 'end' : label.x > center + 2 ? 'start' : 'middle'}
                dominantBaseline="middle"
                fontSize="8.4"
                fontWeight="700"
                fill="var(--ink-muted)"
              >
                {axis}
              </text>
            </g>
          );
        })}
        {series.map((item, index) => (
          <motion.g
            key={item.name}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.55, delay: index * 0.08 }}
            style={{ transformOrigin: `${center}px ${center}px` }}
          >
            <polygon
              points={polygon(item.values)}
              fill={item.color}
              fillOpacity={index === 0 ? 0.18 : 0.07}
              stroke={item.color}
              strokeWidth={index === 0 ? 2 : 1.5}
              strokeDasharray={index === 0 ? undefined : '4 4'}
            />
            {item.values.map((value, valueIndex) => {
              const point = pointFor(valueIndex, value);
              return (
                <circle
                  key={`${item.name}-${axes[valueIndex]}`}
                  cx={point.x}
                  cy={point.y}
                  r="2.1"
                  fill={item.color}
                />
              );
            })}
          </motion.g>
        ))}
      </svg>
      <div className="chart-legend justify-center">
        {series.map((item) => (
          <span key={item.name} className="inline-flex items-center gap-1.5">
            <span className="chart-legend-dot" style={{ background: item.color }} />
            {item.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Heatmap                                                                    */
/* -------------------------------------------------------------------------- */

export function Heatmap({
  columns,
  rows,
}: {
  columns: string[];
  rows: Array<{ department: string; code: string; values: number[] }>;
}) {
  return (
    <div className="min-w-[34rem]">
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: `minmax(8.5rem, 1.15fr) repeat(${columns.length}, minmax(3.3rem, 1fr))` }}
      >
        <div />
        {columns.map((column) => (
          <div
            key={column}
            className="pb-1 text-center text-[9px] font-extrabold uppercase tracking-[0.08em] text-[var(--ink-muted)]"
          >
            {column}
          </div>
        ))}
        {rows.map((row) => (
          <div key={row.code} className="contents">
            <div className="flex items-center gap-2 py-0.5">
              <span className="grid h-6 w-6 place-items-center rounded-md bg-[var(--surface-muted)] text-[8px] font-extrabold text-[var(--ink-muted)]">
                {row.code}
              </span>
              <span className="text-[0.68rem] font-semibold text-[var(--ink-soft)]">
                {row.department}
              </span>
            </div>
            {row.values.map((value, index) => {
              const intensity = 0.12 + (value / 100) * 0.74;
              return (
                <div
                  key={`${row.code}-${columns[index]}`}
                  className="heat-cell flex items-center justify-center text-[9px] font-extrabold"
                  style={{
                    backgroundColor: `rgba(99, 102, 241, ${intensity})`,
                    color: value > 52 ? '#ffffff' : 'var(--ink-soft)',
                  }}
                  title={`${row.department} · ${columns[index]}: ${value}% coverage`}
                >
                  {value}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-end gap-2 text-[9px] font-semibold text-[var(--ink-muted)]">
        <span>Lower</span>
        {[0.14, 0.3, 0.48, 0.66, 0.84].map((opacity) => (
          <span
            key={opacity}
            className="h-2.5 w-5 rounded-[3px]"
            style={{ backgroundColor: `rgba(99, 102, 241, ${opacity})` }}
          />
        ))}
        <span>Higher</span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Gauge                                                                      */
/* -------------------------------------------------------------------------- */

function polarPoint(cx: number, cy: number, radius: number, angle: number): Point {
  const radians = ((angle - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(radians),
    y: cy + radius * Math.sin(radians),
  };
}

function arcPath(cx: number, cy: number, radius: number, startAngle: number, endAngle: number): string {
  const start = polarPoint(cx, cy, radius, endAngle);
  const end = polarPoint(cx, cy, radius, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? 0 : 1;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 0 ${end.x} ${end.y}`;
}

export function Gauge({
  value,
  label,
  detail,
  tone = chartPalette.indigo,
  size = 180,
}: {
  value: number;
  label: string;
  detail?: string;
  tone?: string;
  size?: number;
}) {
  const reduceMotion = useReducedMotion();
  const clamped = Math.min(100, Math.max(0, value));
  const center = size / 2;
  const radius = size * 0.38;
  const startAngle = 135;
  const sweep = 270;
  const endAngle = startAngle + (clamped / 100) * sweep;
  const background = arcPath(center, center, radius, startAngle, startAngle + sweep);
  const foreground = arcPath(center, center, radius, startAngle, endAngle);

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative" style={{ width: size, height: size * 0.82 }}>
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="h-full w-full"
          role="img"
          aria-label={`${label}: ${clamped}%`}
        >
          <path
            d={background}
            fill="none"
            stroke="var(--surface-inset)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <motion.path
            d={foreground}
            fill="none"
            stroke={tone}
            strokeWidth="12"
            strokeLinecap="round"
            initial={reduceMotion ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-3 text-center">
          <span className="numeric text-[1.7rem] font-extrabold leading-none text-[var(--ink)]">
            {formatNumber(clamped)}%
          </span>
          <span className="mt-1 text-[9px] font-extrabold uppercase tracking-[0.13em] text-[var(--ink-muted)]">
            {label}
          </span>
        </div>
      </div>
      {detail ? (
        <p className="-mt-1 text-center text-[10px] leading-relaxed text-[var(--ink-muted)]">
          {detail}
        </p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Mini columns                                                               */
/* -------------------------------------------------------------------------- */

export function MiniColumns({
  items,
  height = 108,
  suffix = '',
}: {
  items: Array<{ label: string; value: number; color?: string }>;
  height?: number;
  suffix?: string;
}) {
  const max = Math.max(...items.map((item) => item.value), 1);
  const reduceMotion = useReducedMotion();
  return (
    <div className="flex items-end gap-2" style={{ height }}>
      {items.map((item) => (
        <div key={item.label} className="group flex h-full min-w-0 flex-1 flex-col justify-end gap-1.5">
          <div className="relative flex flex-1 items-end">
            <motion.div
              className="w-full rounded-t-[5px]"
              style={{
                background: item.color ?? 'linear-gradient(180deg, var(--violet), var(--accent))',
                minHeight: 4,
              }}
              initial={reduceMotion ? false : { height: 0 }}
              animate={{ height: `${Math.max(7, (item.value / max) * 100)}%` }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              title={`${item.label}: ${item.value}${suffix}`}
            />
          </div>
          <span className="truncate text-center text-[8px] font-bold uppercase tracking-wide text-[var(--ink-muted)]">
            {item.label}
          </span>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Stacked bar                                                                */
/* -------------------------------------------------------------------------- */

export function StackedBar({
  segments,
  height = 10,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  height?: number;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0) || 1;
  return (
    <div>
      <div
        className="flex w-full gap-[3px] overflow-hidden rounded-full"
        style={{ height }}
        role="img"
        aria-label={segments.map((segment) => `${segment.label}: ${segment.value}`).join(', ')}
      >
        {segments.map((segment) => (
          <div
            key={segment.label}
            className="h-full rounded-full"
            style={{
              width: `${Math.max(2, (segment.value / total) * 100)}%`,
              background: segment.color,
            }}
            title={`${segment.label}: ${segment.value}`}
          />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {segments.map((segment) => (
          <span
            key={segment.label}
            className="inline-flex items-center gap-1.5 text-[9px] font-semibold text-[var(--ink-muted)]"
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: segment.color }} />
            {segment.label}
            <span className="numeric font-bold text-[var(--ink-soft)]">{segment.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Chart frame helper                                                         */
/* -------------------------------------------------------------------------- */

export function ChartShell({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('w-full', className)}>{children}</div>;
}
