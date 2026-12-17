import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  createWorkspaceConnection,
  listWorkspaceConnections,
} from "@/server/services/api-connection.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

const keyValueSchema = z.object({
  key: z.string(),
  value: z.string(),
  enabled: z.boolean().default(true),
});

const createConnectionSchema = z.object({
  name: z.string().trim().min(2, "Informe um nome para a requisição.").max(120),
  description: z.string().max(500).nullable().optional(),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  url: z.string().trim().url("Informe uma URL válida (http:// ou https://)."),
  credentialId: z.string().uuid().nullable().optional(),
  defaultHeaders: z.array(keyValueSchema).optional(),
  defaultQueryParams: z.array(keyValueSchema).optional(),
  defaultBody: z.unknown().optional(),
  timeoutMs: z.number().int().min(1000).max(30000).optional(),
  requiresHitl: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const connections = await listWorkspaceConnections(session.activeWorkspace.id);
    return NextResponse.json({ connections }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao listar conexões." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const body = await request.json().catch(() => null);
    const parsed = createConnectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados da conexão inválidos." },
        { status: 400 },
      );
    }

    const connection = await createWorkspaceConnection(
      session.activeWorkspace.id,
      session.user.id,
      parsed.data,
    );

    return NextResponse.json({ connection }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao salvar conexão." }, { status: 500 });
  }
}
