"use client";

import { buildChartSeries, type DataRow } from "@/lib/dashboard-analytics";
import type { WidgetConfig } from "@/types/database";

interface BarChartWidgetProps {
  rows: DataRow[];
  config: WidgetConfig;
}

export function BarChartWidget({ rows, config }: BarChartWidgetProps) {
  const series = buildChartSeries(rows, {
    xAxisKey: config.xAxisKey,
    yAxisKey: config.yAxisKeys?.[0] ?? config.valueKey,
    aggregation: config.aggregation,
    maxPoints: 10,
  });

  if (series.length === 0) {
    return <p className="py-8 text-center text-xs text-muted-foreground">Sem dados para exibir.</p>;
  }

  const maxValue = Math.max(...series.map((d) => d.value), 1);

  return (
    <div className="flex flex-col gap-2.5 py-2">
      {series.map((datum) => {
        const pct = Math.max(4, Math.round((datum.value / maxValue) * 100));
        return (
          <div key={datum.label} className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <span className="max-w-[70%] truncate font-medium text-foreground">
                {datum.label}
              </span>
              <span className="font-mono text-muted-foreground">{datum.value}</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
