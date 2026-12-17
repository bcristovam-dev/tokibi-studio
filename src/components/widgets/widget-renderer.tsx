"use client";

import { Maximize2, Trash2 } from "lucide-react";
import type { WriteConnectionSummary } from "@/components/hitl/approval-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DataRow } from "@/lib/dashboard-analytics";
import type { WidgetConfig, WidgetPosition } from "@/types/database";
import { BarChartWidget } from "./bar-chart-widget";
import { DataTableWidget } from "./data-table-widget";
import { KpiCardWidget } from "./kpi-card";
import { LineChartWidget } from "./line-chart-widget";
import { PieChartWidget } from "./pie-chart-widget";

export interface DashboardWidgetItem {
  id: string;
  dashboardId: string;
  datasetId: string | null;
  title: string;
  widgetType: "kpi" | "line_chart" | "bar_chart" | "pie_chart" | "data_table";
  position: WidgetPosition;
  config: WidgetConfig;
}

interface WidgetRendererProps {
  widget: DashboardWidgetItem;
  rows: DataRow[];
  datasetName?: string;
  writeConnections?: WriteConnectionSummary[];
  onResize: (widget: DashboardWidgetItem) => void;
  onDelete: (widgetId: string) => void;
}

const WIDTH_CLASSES: Record<number, string> = {
  4: "lg:col-span-4",
  6: "lg:col-span-6",
  12: "lg:col-span-12",
};

export function WidgetRenderer({
  widget,
  rows,
  datasetName,
  writeConnections = [],
  onResize,
  onDelete,
}: WidgetRendererProps) {
  const spanClass =
    WIDTH_CLASSES[widget.position.w] ??
    (widget.position.w >= 9
      ? "lg:col-span-12"
      : widget.position.w >= 5
        ? "lg:col-span-6"
        : "lg:col-span-4");

  return (
    <Card className={`col-span-12 ${spanClass}`}>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle className="text-sm">{widget.title}</CardTitle>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="text-[10px]">
                {widget.widgetType}
              </Badge>
              {datasetName ? (
                <Badge variant="secondary" className="text-[10px]">
                  {datasetName}
                </Badge>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              title="Alternar largura (4 / 6 / 12 colunas)"
              onClick={() => onResize(widget)}
            >
              <Maximize2 className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              title="Remover widget"
              onClick={() => onDelete(widget.id)}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {widget.widgetType === "kpi" ? (
          <KpiCardWidget rows={rows} config={widget.config} />
        ) : widget.widgetType === "bar_chart" ? (
          <BarChartWidget rows={rows} config={widget.config} />
        ) : widget.widgetType === "line_chart" ? (
          <LineChartWidget rows={rows} config={widget.config} />
        ) : widget.widgetType === "pie_chart" ? (
          <PieChartWidget rows={rows} config={widget.config} />
        ) : (
          <DataTableWidget
            rows={rows}
            config={widget.config}
            writeConnections={writeConnections}
          />
        )}
      </CardContent>
    </Card>
  );
}
