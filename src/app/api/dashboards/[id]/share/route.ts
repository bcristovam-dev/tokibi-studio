import { NextRequest, NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { assertWorkspaceRole, EDITOR_ROLES } from "@/lib/rbac";
import { createDashboardShareToken } from "@/server/auth/share-token";
import { getWorkspaceDashboard } from "@/server/services/dashboard.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Gera um link público somente-leitura assinado (JWT HS256 válido por 7 dias) para o dashboard.
 * @param req Requisição HTTP autenticada de um membro `owner` ou `editor`.
 * @param context Parâmetros dinâmicos contendo o UUID `id` do dashboard.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getAuthSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    assertWorkspaceRole(
      session.activeWorkspace.role,
      EDITOR_ROLES,
      "compartilhar dashboards externamente",
    );

    const { id } = await context.params;
    const { dashboard } = await getWorkspaceDashboard(session.activeWorkspace.id, id);
    const token = await createDashboardShareToken(session.activeWorkspace.id, dashboard.id, "7d");

    return NextResponse.json({
      token,
      sharePath: `/share/${token}`,
      expiresIn: "7d",
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao gerar link de compartilhamento." }, { status: 500 });
  }
}
