import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  createWorkspaceCredential,
  listWorkspaceCredentials,
} from "@/server/services/credential.service";
import { requireAuthSession } from "@/server/services/workspace.service";
import { credentialPayloadSchema } from "@/server/vault/credential-resolver";

export const dynamic = "force-dynamic";

const createCredentialBodySchema = z.object({
  name: z.string().trim().min(2, "Informe um nome para a credencial.").max(100),
  secret: credentialPayloadSchema,
});

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const credentials = await listWorkspaceCredentials(session.activeWorkspace.id);
    return NextResponse.json({ credentials }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao listar credenciais." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const body = await request.json().catch(() => null);
    const parsed = createCredentialBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados da credencial inválidos." },
        { status: 400 },
      );
    }

    const credential = await createWorkspaceCredential({
      workspaceId: session.activeWorkspace.id,
      userId: session.user.id,
      name: parsed.data.name,
      secret: parsed.data.secret,
    });

    return NextResponse.json({ credential }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao salvar credencial." }, { status: 500 });
  }
}
