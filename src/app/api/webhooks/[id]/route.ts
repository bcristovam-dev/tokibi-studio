import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { automations } from "@/db/schema";
import { executeAutomationWorkflow } from "@/mastra/workflows/runner";
import { verifyWebhookSecret } from "@/server/services/automation.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const providedSecret = request.headers.get("x-tokibi-webhook-secret");

  if (!providedSecret) {
    return NextResponse.json(
      { error: "Header x-tokibi-webhook-secret obrigatório." },
      { status: 401 },
    );
  }

  const [automation] = await db.select().from(automations).where(eq(automations.id, id));

  if (!automation || automation.triggerType !== "webhook" || !automation.webhookSecretHash) {
    return NextResponse.json({ error: "Webhook não encontrado." }, { status: 404 });
  }

  if (!automation.isActive) {
    return NextResponse.json({ error: "Automação está pausada." }, { status: 409 });
  }

  if (!verifyWebhookSecret(providedSecret, automation.webhookSecretHash)) {
    return NextResponse.json({ error: "Segredo de webhook inválido." }, { status: 403 });
  }

  const webhookPayload = await request.json().catch(() => null);

  const run = await executeAutomationWorkflow({
    workspaceId: automation.workspaceId,
    automationId: automation.id,
    automationName: automation.name,
    triggeredBy: "webhook",
    definition: automation.workflowDefinition,
    webhookPayload,
  });

  return NextResponse.json({
    runId: run.id,
    status: run.status,
    stepsState: run.stepsState,
    outputSummary: run.outputSummary,
    errorMessage: run.errorMessage,
  });
}
