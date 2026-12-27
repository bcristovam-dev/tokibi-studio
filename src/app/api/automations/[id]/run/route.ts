import { RequestContext } from "@mastra/core/request-context";
import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { assertWorkspaceRole, EDITOR_ROLES } from "@/lib/rbac";
import { executeAutomationWorkflow } from "@/mastra/workflows/runner";
import { applyChatGPTSession } from "@/server/llm/request-context";
import { getWorkspaceAutomationWithRuns } from "@/server/services/automation.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    assertWorkspaceRole(session.activeWorkspace.role, EDITOR_ROLES, "executar automações");
    const { id } = await context.params;
    const { automation } = await getWorkspaceAutomationWithRuns(session.activeWorkspace.id, id);

    const llmContext = new RequestContext();
    await applyChatGPTSession(llmContext, request);

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (payload: unknown) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };

        try {
          await executeAutomationWorkflow({
            workspaceId: session.activeWorkspace.id,
            automationId: automation.id,
            automationName: automation.name,
            triggeredBy: `manual:${session.user.id}`,
            actorUserId: session.user.id,
            definition: automation.workflowDefinition,
            llmContext,
            onProgress: (event) => sendEvent(event),
          });
        } catch (err) {
          sendEvent({
            status: "failed",
            errorMessage: err instanceof Error ? err.message : "Erro ao executar workflow.",
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao disparar automação." }, { status: 500 });
  }
}
