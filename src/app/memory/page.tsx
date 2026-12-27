import { redirect } from "next/navigation";
import { WorkspaceHeader } from "@/components/layout/workspace-header";
import { MemoryClient } from "@/components/memory/memory-client";
import { listMemories } from "@/server/services/memory.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export default async function MemoryPage() {
  const session = await getAuthSession();
  if (!session) {
    redirect("/login");
  }

  const memories = await listMemories({
    workspaceId: session.activeWorkspace.id,
    userId: session.user.id,
  });

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-6 py-8">
      <WorkspaceHeader
        user={session.user}
        activeWorkspace={session.activeWorkspace}
        workspaces={session.workspaces}
      />
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">Memória do assistente</h1>
        <p className="text-sm text-muted-foreground">
          O que o Tokibi Assistant sabe sobre você neste workspace. Só você vê esta lista.
        </p>
      </header>
      <MemoryClient
        key={session.activeWorkspace.id}
        initialMemories={memories.map(({ id, category, content, source }) => ({
          id,
          category,
          content,
          source,
        }))}
      />
    </main>
  );
}
