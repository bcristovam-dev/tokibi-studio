import { ArrowLeft, LayoutDashboard } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DashboardBuilderClient } from "@/components/canvas/dashboard-builder-client";
import { WorkspaceHeader } from "@/components/layout/workspace-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DataRow } from "@/lib/dashboard-analytics";
import { listWorkspaceConnections } from "@/server/services/api-connection.service";
import {
  getWorkspaceDashboard,
  listWorkspaceDashboards,
} from "@/server/services/dashboard.service";
import { fetchDatasetRows, listWorkspaceDatasets } from "@/server/services/dataset.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export default async function DashboardsPage() {
  const session = await getAuthSession();
  if (!session) {
    redirect("/login");
  }

  const [dashboardsList, datasetsList, connectionsList] = await Promise.all([
    listWorkspaceDashboards(session.activeWorkspace.id),
    listWorkspaceDatasets(session.activeWorkspace.id),
    listWorkspaceConnections(session.activeWorkspace.id),
  ]);

  const writeConnections = connectionsList
    .filter((c): c is typeof c & { method: "POST" | "PUT" | "PATCH" | "DELETE" } =>
      c.accessMode === "write" && c.method !== "GET",
    )
    .map((c) => ({
      id: c.id,
      name: c.name,
      method: c.method,
      url: c.url,
      description: c.description,
      defaultBody: c.defaultBody,
    }));

  const activeDashboard = dashboardsList[0] ?? null;
  const activeDetails = activeDashboard
    ? await getWorkspaceDashboard(session.activeWorkspace.id, activeDashboard.id)
    : null;

  // Pré-carrega os dados (via cache TTL) dos DataSets referenciados pelos widgets do dashboard ativo
  const initialDatasetRows: Record<string, DataRow[]> = {};
  const referencedDatasetIds = [
    ...new Set(
      (activeDetails?.widgets ?? [])
        .map((w) => w.datasetId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  await Promise.all(
    referencedDatasetIds.map(async (dsId) => {
      try {
        const res = await fetchDatasetRows(session.activeWorkspace.id, dsId, {
          forceRefresh: false,
        });
        initialDatasetRows[dsId] = res.rows;
      } catch {
        initialDatasetRows[dsId] = [];
      }
    }),
  );

  const datasetOptions = datasetsList.map((ds) => ({
    id: ds.id,
    name: ds.name,
    slug: ds.slug,
    columns: ds.semanticLayer.columns.map((c) => c.sourceKey),
  }));

  return (
    <main className="mx-auto flex min-h-screen max-w-7xl flex-col gap-6 px-6 py-8">
      <WorkspaceHeader
        user={session.user}
        activeWorkspace={session.activeWorkspace}
        workspaces={session.workspaces}
      />

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1">
              <LayoutDashboard className="h-3 w-3" />
              Fase 3 — Dashboards Generative UI
            </Badge>
            <Badge variant="outline">AG-UI Shared State</Badge>
            <Badge variant="outline">KPI · Bar · Line · Pie · Table</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Construtor de Dashboards</h1>
          <p className="text-sm text-muted-foreground">
            Monte dashboards responsivos sobre seus DataSets ou crie/filtre widgets em linguagem
            natural com o Tokibi Assistant.
          </p>
        </div>

        <Button asChild size="sm" variant="outline">
          <Link href="/">
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Início
          </Link>
        </Button>
      </header>

      <DashboardBuilderClient
        key={session.activeWorkspace.id}
        workspaceSlug={session.activeWorkspace.slug}
        initialDashboards={dashboardsList.map((d) => ({
          id: d.id,
          name: d.name,
          slug: d.slug,
          description: d.description,
        }))}
        initialActiveDashboardId={activeDashboard?.id ?? null}
        initialWidgets={activeDetails?.widgets ?? []}
        datasets={datasetOptions}
        initialDatasetRows={initialDatasetRows}
        writeConnections={writeConnections}
      />
    </main>
  );
}
