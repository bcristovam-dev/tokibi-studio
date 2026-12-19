import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus, Settings } from "lucide-react";
import { ChatGPTConnectBar } from "@/components/copilot/chatgpt-connect-bar";
import { StudioCopilotPanel } from "@/components/copilot/studio-copilot-panel";
import { CommandCenterClient } from "@/components/home/command-center-client";
import { WorkspaceHeader } from "@/components/layout/workspace-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { db } from "@/db";
import { apiConnections, auditLogs, automations, dashboards, datasets } from "@/db/schema";
import { getWorkspaceSettingsPublic } from "@/server/services/settings.service";
import { getAuthSession } from "@/server/services/workspace.service";
import { STUDIO_BLUEPRINTS } from "@/server/templates/blueprints";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getAuthSession();
  if (!session) {
    redirect("/login");
  }

  const wsId = session.activeWorkspace.id;

  const [connectionsList, datasetsList, dashboardsList, automationsList, recentAudits, settings] =
    await Promise.all([
      db.select({ id: apiConnections.id }).from(apiConnections).where(eq(apiConnections.workspaceId, wsId)),
      db.select({ id: datasets.id }).from(datasets).where(eq(datasets.workspaceId, wsId)),
      db.select({ id: dashboards.id }).from(dashboards).where(eq(dashboards.workspaceId, wsId)),
      db
        .select()
        .from(automations)
        .where(eq(automations.workspaceId, wsId))
        .orderBy(desc(automations.updatedAt))
        .limit(5),
      db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          actorType: auditLogs.actorType,
          hitlStatus: auditLogs.hitlStatus,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .where(eq(auditLogs.workspaceId, wsId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(5),
      getWorkspaceSettingsPublic(wsId),
    ]);

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-6 py-8">
      <WorkspaceHeader
        user={session.user}
        activeWorkspace={session.activeWorkspace}
        workspaces={session.workspaces}
      />

      {/* Hero Command Center */}
      <header className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-border bg-gradient-to-br from-card via-card to-indigo-500/5 p-6">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Tokibi Studio V3 — Command Center</Badge>
            <Badge variant="outline">AG-UI + CoAgents</Badge>
            <Badge variant="outline">PostgreSQL + Mastra</Badge>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">
            Bem-vindo, {session.user.name.split(" ")[0]}
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Monitore APIs, DataSets semânticos, Dashboards Generative UI e Automações com aprovação
            humana (HITL) em um único painel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href="/settings">
              <Settings className="h-3.5 w-3.5" />
              Provedor IA
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/dashboards">
              <Plus className="h-3.5 w-3.5" />
              Abrir Dashboards
            </Link>
          </Button>
        </div>
      </header>

      <div className="flex flex-col gap-3">
        <ChatGPTConnectBar />
        <StudioCopilotPanel
          key={session.activeWorkspace.id}
          activeWorkspaceSlug={session.activeWorkspace.slug}
        />
      </div>

      <CommandCenterClient
        stats={{
          connections: connectionsList.length,
          datasets: datasetsList.length,
          dashboards: dashboardsList.length,
          automations: automationsList.length,
          activeAutomations: automationsList.filter((a) => a.isActive).length,
        }}
        llmProvider={settings.llmProvider}
        llmModel={settings.llmModel}
        recentAudits={recentAudits.map((log) => ({
          id: log.id,
          action: log.action,
          actorType: log.actorType,
          hitlStatus: log.hitlStatus,
          createdAt: log.createdAt.toISOString(),
        }))}
        recentAutomations={automationsList.map((a) => ({
          id: a.id,
          name: a.name,
          triggerType: a.triggerType,
          stepsCount: a.workflowDefinition.steps.length,
          isActive: a.isActive,
        }))}
        blueprints={STUDIO_BLUEPRINTS}
      />
    </main>
  );
}
