import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { WorkspaceHeader } from "@/components/layout/workspace-header";
import { SettingsClient } from "@/components/settings/settings-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getWorkspaceSettingsPublic } from "@/server/services/settings.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getAuthSession();
  if (!session) {
    redirect("/login");
  }

  const settings = await getWorkspaceSettingsPublic(session.activeWorkspace.id);

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-6 py-8">
      <WorkspaceHeader
        user={session.user}
        activeWorkspace={session.activeWorkspace}
        workspaces={session.workspaces}
      />

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Badge variant="secondary">Fase 7 — Multi-Provedor LLM & Ambiente</Badge>
            <Badge variant="outline">Gemini · OpenAI · OpenRouter · AIMock</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Configurações do Workspace</h1>
          <p className="text-sm text-muted-foreground">
            Escolha o provedor de IA ativo (incluindo Google Gemini API), gerencie chaves cifradas
            e defina variáveis de ambiente para o API Studio.
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <Link href="/">
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Início
          </Link>
        </Button>
      </header>

      <SettingsClient
        initialSettings={settings}
        workspaceName={session.activeWorkspace.name}
      />
    </main>
  );
}
