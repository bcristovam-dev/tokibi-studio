import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { assertWorkspaceRole, EDITOR_ROLES } from "@/lib/rbac";
import {
  getWorkspaceSettingsPublic,
  updateWorkspaceSettings,
} from "@/server/services/settings.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSettingsSchema = z.object({
  llmProvider: z
    .enum(["auto", "chatgpt_oauth", "gemini", "openai", "openrouter", "aimock"])
    .optional(),
  llmModel: z.string().max(120).optional(),
  llmBaseUrl: z.string().max(300).optional(),
  llmApiKey: z.string().max(400).nullable().optional(),
  clearApiKey: z.boolean().optional(),
  envVars: z.record(z.string(), z.string()).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const session = await getAuthSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }
    const settings = await getWorkspaceSettingsPublic(session.activeWorkspace.id);
    return NextResponse.json({ settings });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao carregar configurações." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getAuthSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }
    assertWorkspaceRole(
      session.activeWorkspace.role,
      EDITOR_ROLES,
      "alterar configurações de IA ou variáveis do workspace",
    );
    const body: unknown = await req.json();
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Configuração inválida." },
        { status: 400 },
      );
    }

    const settings = await updateWorkspaceSettings(session.activeWorkspace.id, parsed.data);
    return NextResponse.json({ settings });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao salvar configurações." }, { status: 500 });
  }
}
