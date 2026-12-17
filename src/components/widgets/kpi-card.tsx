"use client";

import { TrendingUp } from "lucide-react";
import { computeKpiValue, type DataRow } from "@/lib/dashboard-analytics";
import type { WidgetConfig } from "@/types/database";

interface KpiCardWidgetProps {
  rows: DataRow[];
  config: WidgetConfig;
}

export function KpiCardWidget({ rows, config }: KpiCardWidgetProps) {
  const { formatted } = computeKpiValue(rows, config);
  const aggregation = config.aggregation ?? "count";

  return (
    <div className="flex flex-col justify-between gap-2 py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-3xl font-bold tracking-tight text-foreground">{formatted}</span>
        <TrendingUp className="h-5 w-5 text-emerald-600" />
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Agregação: <code className="font-mono">{aggregation}</code>
          {config.valueKey ? ` (${config.valueKey})` : ""}
        </span>
        <span>{rows.length} registros</span>
      </div>
    </div>
  );
}
