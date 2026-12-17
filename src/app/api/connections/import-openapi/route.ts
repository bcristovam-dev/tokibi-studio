import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AppError, ValidationError } from "@/lib/errors";
import { parseOpenApiSpec } from "@/lib/openapi-parser";
import { createWorkspaceConnection } from "@/server/services/api-connection.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const importSchema = z.object({
  specText: z.string().min(10, "Cole uma especificação OpenAPI JSON válida."),
  maxEndpoints: z.number().int().min(1).max(30).default(20),
});

export async function POST(req: NextRequest) {
  try {
    const session = await getAuthSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body: unknown = await req.json();
    const parsed = importSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message ?? "Payload inválido.");
    }

    let openApi;
    try {
      openApi = parseOpenApiSpec(parsed.data.specText);
    } catch (err) {
      throw new ValidationError(
        err instanceof Error ? err.message : "Especificação OpenAPI inválida.",
      );
    }

    const toImport = openApi.endpoints.slice(0, parsed.data.maxEndpoints);
    const createdConnections = [];

    for (const ep of toImport) {
      const created = await createWorkspaceConnection(
        session.activeWorkspace.id,
        session.user.id,
        {
          name: ep.name,
          description: ep.description,
          method: ep.method,
          url: ep.url,
          defaultHeaders: ep.defaultHeaders,
          defaultQueryParams: ep.defaultQueryParams,
          defaultBody: ep.defaultBody ?? null,
          requiresHitl: ep.requiresHitl,
        },
      );
      createdConnections.push(created);
    }

    return NextResponse.json(
      {
        specTitle: openApi.specTitle,
        baseUrl: openApi.baseUrl,
        totalFound: openApi.endpoints.length,
        importedCount: createdConnections.length,
        connections: createdConnections,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json(
      { error: "Erro inesperado ao importar OpenAPI." },
      { status: 500 },
    );
  }
}
