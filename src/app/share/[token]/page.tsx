import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChartWidget } from "@/components/widgets/bar-chart-widget";
import { DataTableWidget } from "@/components/widgets/data-table-widget";
import { KpiCardWidget } from "@/components/widgets/kpi-card";
import { LineChartWidget } from "@/components/widgets/line-chart-widget";
import { PieChartWidget } from "@/components/widgets/pie-chart-widget";
import type { DataRow } from "@/lib/dashboard-analytics";
import { verifyDashboardShareToken } from "@/server/auth/share-token";
import { getWorkspaceDashboard } from "@/server/services/dashboard.service";
import { fetchDatasetRows } from "@/server/services/dataset.service";

export const dynamic = "force-dynamic";

export default async function SharedDashboardPage(props: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await props.params;
  const payload = await verifyDashboardShareToken(token);
  if (!payload) {
    notFound();
  }

  let dashboardData;
  try {
    dashboardData = await getWorkspaceDashboard(
      payload.workspaceId,
      payload.dashboardId,
    );
  } catch {
    notFound();
  }

  const uniqueDatasetIds = [
    ...new Set(
      dashboardData.widgets
        .map((w) => w.datasetId)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  ];

  const datasetRowsMap = new Map<string, DataRow[]>();
  await Promise.all(
    uniqueDatasetIds.map(async (dsId) => {
      try {
        const res = await fetchDatasetRows(payload.workspaceId, dsId, { forceRefresh: false });
        datasetRowsMap.set(dsId, res.rows);
      } catch {
        datasetRowsMap.set(dsId, []);
      }
    }),
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Badge variant="secondary">Tokibi Studio — Visualização Compartilhada</Badge>
            <Badge variant="outline">Somente Leitura</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{dashboardData.dashboard.name}</h1>
          {dashboardData.dashboard.description ? (
            <p className="text-sm text-muted-foreground">{dashboardData.dashboard.description}</p>
          ) : null}
        </div>
      </header>

      <section className="grid grid-cols-12 gap-4">
        {dashboardData.widgets.map((widget) => {
          const rows = widget.datasetId ? (datasetRowsMap.get(widget.datasetId) ?? []) : [];
          const spanClass =
            widget.position.w >= 9
              ? "lg:col-span-12"
              : widget.position.w >= 5
                ? "lg:col-span-6"
                : "lg:col-span-4";
          return (
            <Card key={widget.id} className={`col-span-12 ${spanClass}`}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">{widget.title}</CardTitle>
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
                  <DataTableWidget rows={rows} config={widget.config} />
                )}
              </CardContent>
            </Card>
          );
        })}
      </section>
    </main>
  );
}
