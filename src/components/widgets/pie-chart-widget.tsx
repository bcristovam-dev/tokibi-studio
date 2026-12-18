"use client";

import { buildChartSeries, type DataRow } from "@/lib/dashboard-analytics";
import type { WidgetConfig } from "@/types/database";

const PALETTE = [
  "#4f46e5",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#ef4444",
];

interface PieChartWidgetProps {
  rows: DataRow[];
  config: WidgetConfig;
  activeFilterValue?: string;
  onCrossFilter?: (column: string, value: string) => void;
}

export function PieChartWidget({
  rows,
  config,
  activeFilterValue,
  onCrossFilter,
}: PieChartWidgetProps) {
  const filterColumn = config.xAxisKey || (rows[0] ? Object.keys(rows[0])[0] : "name") || "name";
  const series = buildChartSeries(rows, {
    xAxisKey: config.xAxisKey,
    yAxisKey: config.yAxisKeys?.[0] ?? config.valueKey,
    aggregation: config.aggregation,
    maxPoints: 8,
  });

  const total = series.reduce((acc, d) => acc + Math.max(0, d.value), 0);

  if (series.length === 0 || total === 0) {
    return <p className="py-8 text-center text-xs text-muted-foreground">Sem dados para exibir.</p>;
  }

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const slices = series.reduce<
    Array<{
      label: string;
      value: number;
      color: string;
      pct: number;
      dash: number;
      offset: number;
    }>
  >((acc, datum, idx) => {
    const prevSum = acc.reduce((sum, item) => sum + item.dash, 0);
    const ratio = Math.max(0, datum.value) / total;
    const dash = ratio * circumference;
    acc.push({
      label: datum.label,
      value: datum.value,
      color: PALETTE[idx % PALETTE.length] ?? "#4f46e5",
      pct: Math.round(ratio * 100),
      dash,
      offset: -prevSum,
    });
    return acc;
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-4 py-2">
      <svg viewBox="0 0 140 140" className="h-36 w-36 shrink-0 -rotate-90">
        {slices.map((slice) => (
          <circle
            key={slice.label}
            cx="70"
            cy="70"
            r={radius}
            fill="transparent"
            stroke={slice.color}
            strokeWidth="22"
            strokeDasharray={`${slice.dash} ${circumference}`}
            strokeDashoffset={slice.offset}
            className="cursor-pointer transition-opacity hover:opacity-80"
            onClick={() => onCrossFilter?.(filterColumn, slice.label)}
          >
            <title>{`${slice.label}: ${slice.value} (${slice.pct}%) — clique para filtrar`}</title>
          </circle>
        ))}
      </svg>

      <div className="flex flex-1 flex-col gap-1 text-xs">
        {slices.map((slice) => {
          const isActive =
            Boolean(activeFilterValue) &&
            activeFilterValue?.toLowerCase() === slice.label.toLowerCase();
          return (
            <button
              key={slice.label}
              type="button"
              onClick={() => onCrossFilter?.(filterColumn, slice.label)}
              className={`flex items-center justify-between gap-2 rounded px-1.5 py-0.5 text-left transition-colors ${
                isActive ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-muted/60"
              }`}
            >
              <div className="flex items-center gap-2 overflow-hidden">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate">{slice.label}</span>
              </div>
              <span className="font-mono text-muted-foreground">
                {slice.value} ({slice.pct}%)
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
