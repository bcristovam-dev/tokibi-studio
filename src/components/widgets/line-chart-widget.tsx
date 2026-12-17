"use client";

import { buildChartSeries, type DataRow } from "@/lib/dashboard-analytics";
import type { WidgetConfig } from "@/types/database";

interface LineChartWidgetProps {
  rows: DataRow[];
  config: WidgetConfig;
}

export function LineChartWidget({ rows, config }: LineChartWidgetProps) {
  const series = buildChartSeries(rows, {
    xAxisKey: config.xAxisKey,
    yAxisKey: config.yAxisKeys?.[0] ?? config.valueKey,
    aggregation: config.aggregation,
    maxPoints: 12,
  });

  if (series.length === 0) {
    return <p className="py-8 text-center text-xs text-muted-foreground">Sem dados para exibir.</p>;
  }

  const width = 480;
  const height = 180;
  const padX = 28;
  const padY = 20;
  const maxVal = Math.max(...series.map((d) => d.value), 1);
  const minVal = Math.min(...series.map((d) => d.value), 0);
  const range = Math.max(maxVal - minVal, 1);

  const points = series.map((d, idx) => {
    const x =
      series.length === 1
        ? width / 2
        : padX + (idx / (series.length - 1)) * (width - padX * 2);
    const y = height - padY - ((d.value - minVal) / range) * (height - padY * 2);
    return { x, y, ...d };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");
  const area = `${padX},${height - padY} ${polyline} ${points[points.length - 1]?.x ?? padX},${height - padY}`;

  return (
    <div className="flex flex-col gap-2 py-1">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full overflow-visible">
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="currentColor"
          strokeOpacity="0.15"
        />
        <line
          x1={padX}
          y1={padY}
          x2={width - padX}
          y2={padY}
          stroke="currentColor"
          strokeOpacity="0.1"
          strokeDasharray="4 4"
        />
        <polygon points={area} fill="#6366f1" fillOpacity="0.12" />
        <polyline
          fill="none"
          stroke="#4f46e5"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
        {points.map((pt) => (
          <g key={pt.label}>
            <circle cx={pt.x} cy={pt.y} r="4" fill="#4f46e5" />
            <title>{`${pt.label}: ${pt.value}`}</title>
          </g>
        ))}
      </svg>
      <div className="flex items-center justify-between gap-2 overflow-hidden text-[11px] text-muted-foreground">
        <span className="truncate">{points[0]?.label}</span>
        <span className="truncate">
          Máx: <strong>{maxVal}</strong>
        </span>
        <span className="truncate">{points[points.length - 1]?.label}</span>
      </div>
    </div>
  );
}
