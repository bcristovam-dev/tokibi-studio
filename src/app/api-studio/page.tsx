import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ApiStudioClient } from "@/components/api-studio/api-studio-client";
import { WorkspaceHeader } from "@/components/layout/workspace-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { listWorkspaceConnections } from "@/server/services/api-connection.service";
import { listWorkspaceCredentials } from "@/server/services/credential.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export default async function ApiStudioPage() {
  const session = await getAuthSession();
  if (!session) {
    redirect("/login");
  }

  const [connections, credentials] = await Promise.all([
    listWorkspaceConnections(session.activeWorkspace.id),
    listWorkspaceCredentials(session.activeWorkspace.id),
  ]);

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
              <ShieldCheck className="h-3 w-3" />
              Fase 1 — API Studio
            </Badge>
            <Badge variant="outline">Proxy Anti-SSRF</Badge>
            <Badge variant="outline">Cofre AES-256-GCM</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">API Studio</h1>
          <p className="text-sm text-muted-foreground">
            Cadastre, importe (cURL) e teste requisições REST com segurança server-side e inferência
            automática de schema JSON.
          </p>
        </div>

        <Button asChild size="sm" variant="outline">
          <Link href="/">
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Início
          </Link>
        </Button>
      </header>

      <ApiStudioClient
        key={session.activeWorkspace.id}
        initialConnections={connections}
        initialCredentials={credentials}
      />
    </main>
  );
}
