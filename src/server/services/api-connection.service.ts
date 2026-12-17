import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  apiConnections,
  type AccessMode,
  type ApiConnection,
  type HttpMethod,
} from "@/db/schema";
import { AppError } from "@/lib/errors";
import type { KeyValueEntry } from "@/types/database";

export interface UpsertConnectionInput {
  name: string;
  description?: string | null;
  method: HttpMethod;
  url: string;
  credentialId?: string | null;
  defaultHeaders?: KeyValueEntry[];
  defaultQueryParams?: KeyValueEntry[];
  defaultBody?: unknown;
  timeoutMs?: number;
  requiresHitl?: boolean;
}

function deriveAccessMode(method: HttpMethod): AccessMode {
  return method === "GET" ? "read" : "write";
}

export async function listWorkspaceConnections(workspaceId: string): Promise<ApiConnection[]> {
  return db
    .select()
    .from(apiConnections)
    .where(eq(apiConnections.workspaceId, workspaceId))
    .orderBy(desc(apiConnections.updatedAt));
}

export async function getWorkspaceConnection(
  workspaceId: string,
  connectionId: string,
): Promise<ApiConnection> {
  const [connection] = await db
    .select()
    .from(apiConnections)
    .where(
      and(eq(apiConnections.id, connectionId), eq(apiConnections.workspaceId, workspaceId)),
    );

  if (!connection) {
    throw new AppError({
      code: "CONNECTION_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Conexão de API não encontrada neste workspace.",
    });
  }

  return connection;
}

export async function createWorkspaceConnection(
  workspaceId: string,
  userId: string,
  input: UpsertConnectionInput,
): Promise<ApiConnection> {
  const accessMode = deriveAccessMode(input.method);
  const timeoutMs = Math.min(30_000, Math.max(1_000, input.timeoutMs ?? 15_000));

  const [created] = await db
    .insert(apiConnections)
    .values({
      workspaceId,
      credentialId: input.credentialId ?? null,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      method: input.method,
      accessMode,
      url: input.url.trim(),
      defaultHeaders: input.defaultHeaders ?? [],
      defaultQueryParams: input.defaultQueryParams ?? [],
      defaultBody: input.defaultBody ?? null,
      timeoutMs,
      requiresHitl: accessMode === "write" ? (input.requiresHitl ?? true) : false,
      createdBy: userId,
    })
    .returning();

  if (!created) {
    throw new AppError({
      code: "CONNECTION_CREATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível salvar a conexão de API.",
    });
  }

  return created;
}

export async function updateWorkspaceConnection(
  workspaceId: string,
  connectionId: string,
  input: Partial<UpsertConnectionInput>,
): Promise<ApiConnection> {
  const existing = await getWorkspaceConnection(workspaceId, connectionId);
  const nextMethod = input.method ?? existing.method;
  const nextAccessMode = deriveAccessMode(nextMethod);
  const nextTimeoutMs = Math.min(30_000, Math.max(1_000, input.timeoutMs ?? existing.timeoutMs));

  const [updated] = await db
    .update(apiConnections)
    .set({
      name: input.name !== undefined ? input.name.trim() : existing.name,
      description:
        input.description !== undefined ? input.description?.trim() || null : existing.description,
      method: nextMethod,
      accessMode: nextAccessMode,
      url: input.url !== undefined ? input.url.trim() : existing.url,
      credentialId:
        input.credentialId !== undefined ? input.credentialId : existing.credentialId,
      defaultHeaders: input.defaultHeaders ?? existing.defaultHeaders,
      defaultQueryParams: input.defaultQueryParams ?? existing.defaultQueryParams,
      defaultBody: input.defaultBody !== undefined ? input.defaultBody : existing.defaultBody,
      timeoutMs: nextTimeoutMs,
      requiresHitl:
        nextAccessMode === "write"
          ? (input.requiresHitl ?? existing.requiresHitl ?? true)
          : false,
      updatedAt: new Date(),
    })
    .where(and(eq(apiConnections.id, connectionId), eq(apiConnections.workspaceId, workspaceId)))
    .returning();

  if (!updated) {
    throw new AppError({
      code: "CONNECTION_UPDATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível atualizar a conexão de API.",
    });
  }

  return updated;
}

export async function saveInferredResponseSchema(
  workspaceId: string,
  connectionId: string,
  responseSchema: Record<string, unknown>,
): Promise<void> {
  await db
    .update(apiConnections)
    .set({
      responseSchema,
      updatedAt: new Date(),
    })
    .where(and(eq(apiConnections.id, connectionId), eq(apiConnections.workspaceId, workspaceId)));
}

export async function deleteWorkspaceConnection(workspaceId: string, connectionId: string) {
  const [deleted] = await db
    .delete(apiConnections)
    .where(and(eq(apiConnections.id, connectionId), eq(apiConnections.workspaceId, workspaceId)))
    .returning({ id: apiConnections.id });

  if (!deleted) {
    throw new AppError({
      code: "CONNECTION_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Conexão de API não encontrada neste workspace.",
    });
  }

  return deleted;
}
