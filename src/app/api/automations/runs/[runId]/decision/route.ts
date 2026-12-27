import { RequestContext } from "@mastra/core/request-context";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { assertWorkspaceRole, EDITOR_ROLES } from "@/lib/rbac";
import { resolveAutomationApproval } from "@/mastra/workflows/runner";
import { applyChatGPTSession } from "@/server/llm/request-context";
import { requireAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const decisionSchema = z.object({ decision: z.enum(["approved", "rejected"]) });

export async function POST(request: Request, context: { params: Promise<{ runId: string }> }) {
  try {
    const session = await requireAuthSession(request);
    assertWorkspaceRole(
      session.activeWorkspace.role,
      EDITOR_ROLES,
      "aprovar operações de escrita (HITL)",
    );
    const runId = z
      .string()
      .uuid()
      .safeParse((await context.params).runId);
    const parsed = decisionSchema.safeParse(await request.json().catch(() => null));
    if (!runId.success || !parsed.success) {
      return NextResponse.json({ error: "Decisão inválida." }, { status: 400 });
    }

    const llmContext = new RequestContext();
    await applyChatGPTSession(llmContext, request);
    const run = await resolveAutomationApproval({
      workspaceId: session.activeWorkspace.id,
      runId: runId.data,
      userId: session.user.id,
      decision: parsed.data.decision,
      llmContext,
    });
    return NextResponse.json({ run });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao registrar a decisão." }, { status: 500 });
  }
}
