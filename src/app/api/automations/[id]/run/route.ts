import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { executeAutomationWorkflow } from "@/mastra/workflows/runner";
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
    const { id } = await context.params;
    const { automation } = await getWorkspaceAutomationWithRuns(session.activeWorkspace.id, id);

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
