import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { assertWorkspaceRole, EDITOR_ROLES } from "@/lib/rbac";
import { executeHitlWriteAction } from "@/server/services/hitl.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const hitlExecuteSchema = z.object({
  connectionId: z.string().uuid("Conexão de escrita inválida."),
  actorType: z.enum(["user", "agent", "automation"]).default("user"),
  decision: z.enum(["approved", "edited_and_approved", "rejected"]),
  pathParams: z.record(z.string(), z.string()).optional(),
  queryParams: z.record(z.string(), z.string()).optional(),
  body: z.unknown().optional(),
});

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession(request);
    assertWorkspaceRole(
      session.activeWorkspace.role,
      EDITOR_ROLES,
      "aprovar ou executar operações de escrita (HITL)",
    );
    const body = await request.json().catch(() => null);
    const parsed = hitlExecuteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Payload HITL inválido." },
        { status: 400 },
      );
    }

    const result = await executeHitlWriteAction({
      workspaceId: session.activeWorkspace.id,
      userId: session.user.id,
      ...parsed.data,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: error.safeMessage, code: error.code },
        { status: error.httpStatus },
      );
    }
    return NextResponse.json({ error: "Erro interno ao processar aprovação HITL." }, { status: 500 });
  }
}
