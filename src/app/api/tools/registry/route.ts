import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { getWorkspaceDynamicToolCatalog } from "@/mastra/tools/dynamic-registry";
import { requireAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const catalog = await getWorkspaceDynamicToolCatalog(session.activeWorkspace.id);
    return NextResponse.json(
      {
        workspaceSlug: session.activeWorkspace.slug,
        ...catalog,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao consultar catálogo de tools." }, { status: 500 });
  }
}
