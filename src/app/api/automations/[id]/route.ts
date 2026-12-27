import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { assertWorkspaceRole, EDITOR_ROLES } from "@/lib/rbac";
import {
  deleteWorkspaceAutomation,
  getWorkspaceAutomationWithRuns,
  updateWorkspaceAutomation,
} from "@/server/services/automation.service";
import { requireAuthSession } from "@/server/services/workspace.service";

const workflowStepSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  type: z.enum(["dataset_read", "api_call", "llm_transform", "condition", "notify"]),
  targetId: z.string().optional(),
  config: z.record(z.string(), z.unknown()).default({}),
});

const updateAutomationSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  triggerType: z.enum(["manual", "cron", "webhook"]).optional(),
  cronExpression: z.string().max(100).nullable().optional(),
  isActive: z.boolean().optional(),
  workflowDefinition: z
    .object({
      version: z.number().int().default(1),
      steps: z.array(workflowStepSchema).min(1),
    })
    .optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    const data = await getWorkspaceAutomationWithRuns(session.activeWorkspace.id, id);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao carregar automação." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    assertWorkspaceRole(session.activeWorkspace.role, EDITOR_ROLES, "alterar automações");
    const body = await request.json().catch(() => null);
    const parsed = updateAutomationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    }

    const automation = await updateWorkspaceAutomation(
      session.activeWorkspace.id,
      id,
      parsed.data,
    );
    return NextResponse.json({ automation });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao atualizar automação." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    assertWorkspaceRole(session.activeWorkspace.role, EDITOR_ROLES, "alterar automações");
    await deleteWorkspaceAutomation(session.activeWorkspace.id, id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao remover automação." }, { status: 500 });
  }
}
