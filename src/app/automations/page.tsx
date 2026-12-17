import { ArrowLeft, Workflow } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AutomationsClient } from "@/components/automations/automations-client";
import { WorkspaceHeader } from "@/components/layout/workspace-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { listWorkspaceConnections } from "@/server/services/api-connection.service";
import {
  getWorkspaceAutomationWithRuns,
  listWorkspaceAutomations,
} from "@/server/services/automation.service";
import { listWorkspaceDatasets } from "@/server/services/dataset.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export default async function AutomationsPage() {
  const session = await getAuthSession();
  if (!session) {
    redirect("/login");
  }

  const [automationsList, datasetsList, connectionsList] = await Promise.all([
    listWorkspaceAutomations(session.activeWorkspace.id),
    listWorkspaceDatasets(session.activeWorkspace.id),
    listWorkspaceConnections(session.activeWorkspace.id),
  ]);

  const firstAutomation = automationsList[0] ?? null;
  const initialRuns = firstAutomation
    ? (await getWorkspaceAutomationWithRuns(session.activeWorkspace.id, firstAutomation.id)).runs
    : [];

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
              <Workflow className="h-3 w-3" />
              Fase 5 — Automações Multi-Etapas
            </Badge>
            <Badge variant="outline">CoAgents SSE</Badge>
            <Badge variant="outline">Cron · Webhook · AIMock</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Automações Multi-Etapas</h1>
          <p className="text-sm text-muted-foreground">
            Encadeie DataSets, condições, chamadas de API e sínteses de IA com acompanhamento em
            tempo real e gatilhos cron/webhook.
          </p>
        </div>

        <Button asChild size="sm" variant="outline">
          <Link href="/">
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Início
          </Link>
        </Button>
      </header>

      <AutomationsClient
        key={session.activeWorkspace.id}
        initialAutomations={automationsList}
        initialRuns={initialRuns}
        datasets={datasetsList.map((d) => ({ id: d.id, name: d.name }))}
        connections={connectionsList.map((c) => ({ id: c.id, name: c.name, extra: c.method }))}
      />
    </main>
  );
}
