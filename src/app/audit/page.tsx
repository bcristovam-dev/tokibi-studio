import { Activity, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuditConsoleClient } from "@/components/audit/audit-console-client";
import { WorkspaceHeader } from "@/components/layout/workspace-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { listWorkspaceAuditLogs } from "@/server/audit/audit-logger";
import { listWorkspaceConnections } from "@/server/services/api-connection.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const session = await getAuthSession();
  if (!session) {
    redirect("/login");
  }

  const [logs, connections] = await Promise.all([
    listWorkspaceAuditLogs(session.activeWorkspace.id, { limit: 50 }),
    listWorkspaceConnections(session.activeWorkspace.id),
  ]);

  const writeConnections = connections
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
              <Activity className="h-3 w-3" />
              Fase 4 — HITL & Auditoria
            </Badge>
            <Badge variant="outline">Cards Editáveis</Badge>
            <Badge variant="outline">Append-Only + Redaction</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Operações HITL & Auditoria</h1>
          <p className="text-sm text-muted-foreground">
            Execute ações de escrita com revisão humana obrigatória e acompanhe a trilha imutável de
            decisões e requisições do workspace.
          </p>
        </div>

        <Button asChild size="sm" variant="outline">
          <Link href="/">
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Início
          </Link>
        </Button>
      </header>

      <AuditConsoleClient
        key={session.activeWorkspace.id}
        initialLogs={logs}
        initialWriteConnections={writeConnections}
      />
    </main>
  );
}
