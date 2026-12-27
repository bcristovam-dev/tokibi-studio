import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { assertWorkspaceRole, EDITOR_ROLES } from "@/lib/rbac";
import {
  createWorkspaceAutomation,
  listWorkspaceAutomations,
} from "@/server/services/automation.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

const workflowStepSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  type: z.enum(["dataset_read", "api_call", "llm_transform", "condition", "notify"]),
  targetId: z.string().optional(),
  config: z.record(z.string(), z.unknown()).default({}),
});

const createAutomationSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da automação.").max(120),
  description: z.string().max(500).nullable().optional(),
  triggerType: z.enum(["manual", "cron", "webhook"]).default("manual"),
  cronExpression: z.string().max(100).nullable().optional(),
  isActive: z.boolean().default(true),
  workflowDefinition: z.object({
    version: z.number().int().default(1),
    steps: z.array(workflowStepSchema).min(1, "Adicione pelo menos uma etapa."),
  }),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const items = await listWorkspaceAutomations(session.activeWorkspace.id);
    return NextResponse.json({ automations: items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao listar automações." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession(request);
    assertWorkspaceRole(session.activeWorkspace.role, EDITOR_ROLES, "alterar automações");
    const body = await request.json().catch(() => null);
    const parsed = createAutomationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Configuração da automação inválida." },
        { status: 400 },
      );
    }

    const { automation, plainWebhookSecret } = await createWorkspaceAutomation(
      session.activeWorkspace.id,
      session.user.id,
      parsed.data,
    );

    return NextResponse.json(
      { automation, plainWebhookSecret: plainWebhookSecret ?? null },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao criar automação." }, { status: 500 });
  }
}
