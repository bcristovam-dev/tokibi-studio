import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { apiConnections, type AuditLog } from "@/db/schema";
import { AppError, ValidationError } from "@/lib/errors";
import { recordAuditLog } from "@/server/audit/audit-logger";
import { executeSafeProxyRequest, type ProxyExecutionResult } from "@/server/proxy/http-client";
import { resolveWorkspaceCredentialForProxy } from "@/server/services/credential.service";

export function interpolateWriteUrl(
  rawUrl: string,
  pathParams?: Record<string, string>,
): string {
  if (!pathParams) return rawUrl;
  return rawUrl.replace(/\{\{([^}]+)\}\}/g, (_match, rawKey: string) => {
    const key = rawKey.trim();
    const val = pathParams[key];
    return val !== undefined ? encodeURIComponent(val) : `{{${key}}}`;
  });
}

export interface HitlWriteExecutionInput {
  workspaceId: string;
  userId: string;
  connectionId: string;
  actorType: "user" | "agent" | "automation";
  decision: "approved" | "edited_and_approved" | "rejected";
  pathParams?: Record<string, string>;
  queryParams?: Record<string, string>;
  body?: unknown;
}

export interface HitlWriteExecutionOutput {
  executed: boolean;
  decision: "approved" | "edited_and_approved" | "rejected";
  response?: ProxyExecutionResult;
  auditLog: AuditLog;
}

export async function executeHitlWriteAction(
  input: HitlWriteExecutionInput,
): Promise<HitlWriteExecutionOutput> {
  const [connection] = await db
    .select()
    .from(apiConnections)
    .where(
      and(
        eq(apiConnections.id, input.connectionId),
        eq(apiConnections.workspaceId, input.workspaceId),
      ),
    );

  if (!connection) {
    throw new AppError({
      code: "CONNECTION_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Conexão de escrita não encontrada neste workspace.",
    });
  }

  if (connection.accessMode !== "write") {
    throw new ValidationError(
      "Apenas conexões de escrita (POST/PUT/PATCH/DELETE) utilizam o fluxo de aprovação HITL.",
    );
  }

  const targetUrl = interpolateWriteUrl(connection.url, input.pathParams);
  const requestSnapshot = {
    method: connection.method,
    url: targetUrl,
    headers: Object.fromEntries(
      connection.defaultHeaders.filter((h) => h.enabled).map((h) => [h.key, h.value]),
    ),
    query: input.queryParams,
    body: input.body,
  };

  if (input.decision === "rejected") {
    const auditLog = await recordAuditLog({
      workspaceId: input.workspaceId,
      actorUserId: input.userId,
      actorType: input.actorType,
      action: `api.write.rejected:${connection.method}`,
      resourceType: "api_connection",
      resourceId: connection.id,
      hitlStatus: "rejected",
      approvedByUserId: input.userId,
      requestSnapshot,
    });

    return {
      executed: false,
      decision: "rejected",
      auditLog,
    };
  }

  const authInjection = connection.credentialId
    ? await resolveWorkspaceCredentialForProxy(input.workspaceId, connection.credentialId)
    : undefined;

  const extraQueryParams = Object.entries(input.queryParams ?? {}).map(([key, value]) => ({
    key,
    value,
    enabled: true,
  }));

  try {
    const response = await executeSafeProxyRequest({
      method: connection.method,
      url: targetUrl,
      headers: connection.defaultHeaders,
      queryParams: [...connection.defaultQueryParams, ...extraQueryParams],
      body: input.body,
      timeoutMs: connection.timeoutMs,
      authInjection,
    });

    const auditLog = await recordAuditLog({
      workspaceId: input.workspaceId,
      actorUserId: input.userId,
      actorType: input.actorType,
      action: `api.write.executed:${connection.method}`,
      resourceType: "api_connection",
      resourceId: connection.id,
      hitlStatus: input.decision,
      approvedByUserId: input.userId,
      requestSnapshot,
      responseStatus: response.status,
      durationMs: response.durationMs,
    });

    return {
      executed: true,
      decision: input.decision,
      response,
      auditLog,
    };
  } catch (error) {
    const errorMessage =
      error instanceof AppError
        ? error.safeMessage
        : error instanceof Error
          ? error.message
          : "Erro desconhecido na execução da escrita.";

    await recordAuditLog({
      workspaceId: input.workspaceId,
      actorUserId: input.userId,
      actorType: input.actorType,
      action: `api.write.failed:${connection.method}`,
      resourceType: "api_connection",
      resourceId: connection.id,
      hitlStatus: input.decision,
      approvedByUserId: input.userId,
      requestSnapshot,
      errorMessage,
    });

    throw error;
  }
}
