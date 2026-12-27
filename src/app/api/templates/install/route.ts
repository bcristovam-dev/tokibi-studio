import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { assertWorkspaceRole, EDITOR_ROLES } from "@/lib/rbac";
import { installStudioBlueprint, STUDIO_BLUEPRINTS } from "@/server/templates/blueprints";
import { getAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const installSchema = z.object({
  blueprintId: z.enum(["api-health-monitor", "tasks-command", "crm-users-suite"]),
});

export async function GET() {
  return NextResponse.json({ blueprints: STUDIO_BLUEPRINTS });
}

export async function POST(req: NextRequest) {
  try {
    const session = await getAuthSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    assertWorkspaceRole(
      session.activeWorkspace.role,
      EDITOR_ROLES,
      "instalar templates no workspace",
    );

    const body: unknown = await req.json();
    const parsed = installSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Blueprint inválido." }, { status: 400 });
    }

    const installed = await installStudioBlueprint(
      session.activeWorkspace.id,
      session.user.id,
      parsed.data.blueprintId,
    );

    return NextResponse.json({ installed }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao instalar template." }, { status: 500 });
  }
}
