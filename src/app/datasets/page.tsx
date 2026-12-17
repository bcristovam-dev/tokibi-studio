import { ArrowLeft, Database } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DatasetsClient } from "@/components/datasets/datasets-client";
import { WorkspaceHeader } from "@/components/layout/workspace-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getWorkspaceDynamicToolCatalog } from "@/mastra/tools/dynamic-registry";
import { listWorkspaceConnections } from "@/server/services/api-connection.service";
import { listWorkspaceDatasets } from "@/server/services/dataset.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export default async function DatasetsPage() {
  const session = await getAuthSession();
  if (!session) {
    redirect("/login");
  }

  const [datasets, connections, catalog] = await Promise.all([
    listWorkspaceDatasets(session.activeWorkspace.id),
    listWorkspaceConnections(session.activeWorkspace.id),
    getWorkspaceDynamicToolCatalog(session.activeWorkspace.id),
  ]);

  const readConnections = connections
    .filter((c) => c.accessMode === "read")
    .map((c) => ({ id: c.id, name: c.name, url: c.url }));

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
              <Database className="h-3 w-3" />
              Fase 2 — DataSets & Tools Dinâmicas
            </Badge>
            <Badge variant="outline">Camada Semântica</Badge>
            <Badge variant="outline">Cache TTL + Zod</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">DataSets & Tools Dinâmicas</h1>
          <p className="text-sm text-muted-foreground">
            Transforme retornos de API em fontes tabulares com camada semântica, cache TTL e
            registro dinâmico de Tools (Read vs. Write) para os agentes Mastra.
          </p>
        </div>

        <Button asChild size="sm" variant="outline">
          <Link href="/">
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Início
          </Link>
        </Button>
      </header>

      <DatasetsClient
        key={session.activeWorkspace.id}
        initialDatasets={datasets}
        readConnections={readConnections}
        initialCatalog={catalog}
      />
    </main>
  );
}
