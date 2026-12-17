import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  deleteWorkspaceConnection,
  getWorkspaceConnection,
  updateWorkspaceConnection,
} from "@/server/services/api-connection.service";
import { requireAuthSession } from "@/server/services/workspace.service";

const keyValueSchema = z.object({
  key: z.string(),
  value: z.string(),
  enabled: z.boolean().default(true),
});

const updateConnectionSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
  url: z.string().trim().url().optional(),
  credentialId: z.string().uuid().nullable().optional(),
  defaultHeaders: z.array(keyValueSchema).optional(),
  defaultQueryParams: z.array(keyValueSchema).optional(),
  defaultBody: z.unknown().optional(),
  timeoutMs: z.number().int().min(1000).max(30000).optional(),
  requiresHitl: z.boolean().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    const connection = await getWorkspaceConnection(session.activeWorkspace.id, id);
    return NextResponse.json({ connection });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao buscar conexão." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateConnectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
        { status: 400 },
      );
    }

    const connection = await updateWorkspaceConnection(
      session.activeWorkspace.id,
      id,
      parsed.data,
    );
    return NextResponse.json({ connection });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao atualizar conexão." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    await deleteWorkspaceConnection(session.activeWorkspace.id, id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao remover conexão." }, { status: 500 });
  }
}
