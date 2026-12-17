import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { interpolateWorkspaceVars } from "@/lib/workspace-vars";
import { detectTabularPaths, inferJsonSchema } from "@/server/datasets/schema-inference";
import { executeSafeProxyRequest } from "@/server/proxy/http-client";
import { saveInferredResponseSchema } from "@/server/services/api-connection.service";
import { resolveWorkspaceCredentialForProxy } from "@/server/services/credential.service";
import { getWorkspaceEnvVars } from "@/server/services/settings.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const keyValueSchema = z.object({
  key: z.string(),
  value: z.string(),
  enabled: z.boolean().default(true),
});

const proxyRequestSchema = z.object({
  connectionId: z.string().uuid().optional(),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  url: z.string().trim().min(1, "Informe a URL de destino."),
  headers: z.array(keyValueSchema).optional(),
  queryParams: z.array(keyValueSchema).optional(),
  body: z.unknown().optional(),
  credentialId: z.string().uuid().nullable().optional(),
  timeoutMs: z.number().int().min(1000).max(30000).optional(),
});

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const body = await request.json().catch(() => null);
    const parsed = proxyRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Parâmetros de requisição inválidos." },
        { status: 400 },
      );
    }

    const [authInjection, envVars] = await Promise.all([
      parsed.data.credentialId
        ? resolveWorkspaceCredentialForProxy(
            session.activeWorkspace.id,
            parsed.data.credentialId,
          )
        : Promise.resolve(undefined),
      getWorkspaceEnvVars(session.activeWorkspace.id).catch(() => ({})),
    ]);

    const resolvedUrl = interpolateWorkspaceVars(parsed.data.url, envVars);
    const resolvedHeaders = parsed.data.headers?.map((h) => ({
      ...h,
      value: interpolateWorkspaceVars(h.value, envVars),
    }));
    const resolvedQueryParams = parsed.data.queryParams?.map((q) => ({
      ...q,
      value: interpolateWorkspaceVars(q.value, envVars),
    }));

    const result = await executeSafeProxyRequest({
      method: parsed.data.method,
      url: resolvedUrl,
      headers: resolvedHeaders,
      queryParams: resolvedQueryParams,
      body: parsed.data.body,
      timeoutMs: parsed.data.timeoutMs,
      authInjection,
    });

    const inferredSchema =
      typeof result.data === "object" && result.data !== null
        ? inferJsonSchema(result.data)
        : null;

    const tabularCandidates =
      typeof result.data === "object" && result.data !== null
        ? detectTabularPaths(result.data)
        : [];

    if (parsed.data.connectionId && inferredSchema) {
      await saveInferredResponseSchema(
        session.activeWorkspace.id,
        parsed.data.connectionId,
        inferredSchema as unknown as Record<string, unknown>,
      ).catch(() => {});
    }

    return NextResponse.json({
      ...result,
      inferredSchema,
      tabularCandidates,
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: error.safeMessage, code: error.code },
        { status: error.httpStatus },
      );
    }
    return NextResponse.json({ error: "Erro interno ao executar proxy." }, { status: 500 });
  }
}
