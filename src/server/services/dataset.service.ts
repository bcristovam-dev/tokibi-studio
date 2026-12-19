import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { apiConnections, datasets, type Dataset } from "@/db/schema";
import { AppError, ValidationError } from "@/lib/errors";
import { applyComputedColumns } from "@/lib/computed-columns";
import { inferJsonSchema } from "@/server/datasets/schema-inference";
import {
  buildDefaultSemanticLayer,
  extractTabularRows,
  type TabularRow,
} from "@/server/datasets/tabular-extractor";
import { executeSafeProxyRequest } from "@/server/proxy/http-client";
import { resolveWorkspaceCredentialForProxy } from "@/server/services/credential.service";
import type { DatasetSemanticLayer } from "@/types/database";

export interface CreateDatasetInput {
  apiConnectionId: string;
  name: string;
  slug?: string;
  description?: string | null;
  rootPath?: string;
  cacheTtlSeconds?: number;
  isToolEnabled?: boolean;
  semanticLayer?: DatasetSemanticLayer;
}

export interface UpdateDatasetInput {
  name?: string;
  description?: string | null;
  rootPath?: string;
  cacheTtlSeconds?: number;
  isToolEnabled?: boolean;
  semanticLayer?: DatasetSemanticLayer;
}

function slugifyDatasetName(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return base || "dataset";
}

export async function listWorkspaceDatasets(workspaceId: string): Promise<Dataset[]> {
  return db
    .select()
    .from(datasets)
    .where(eq(datasets.workspaceId, workspaceId))
    .orderBy(desc(datasets.updatedAt));
}

export async function getWorkspaceDataset(workspaceId: string, datasetId: string): Promise<Dataset> {
  const [dataset] = await db
    .select()
    .from(datasets)
    .where(and(eq(datasets.id, datasetId), eq(datasets.workspaceId, workspaceId)));

  if (!dataset) {
    throw new AppError({
      code: "DATASET_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "DataSet não encontrado neste workspace.",
    });
  }

  return dataset;
}

export async function createWorkspaceDataset(
  workspaceId: string,
  userId: string,
  input: CreateDatasetInput,
): Promise<Dataset> {
  const [connection] = await db
    .select()
    .from(apiConnections)
    .where(
      and(
        eq(apiConnections.id, input.apiConnectionId),
        eq(apiConnections.workspaceId, workspaceId),
      ),
    );

  if (!connection) {
    throw new AppError({
      code: "CONNECTION_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Conexão de API fonte não encontrada neste workspace.",
    });
  }

  if (connection.accessMode !== "read") {
    throw new ValidationError(
      "Apenas conexões de leitura (GET) podem ser promovidas para DataSets.",
    );
  }

  const slug = slugifyDatasetName(input.slug?.trim() || input.name);

  const [existingSlug] = await db
    .select({ id: datasets.id })
    .from(datasets)
    .where(and(eq(datasets.workspaceId, workspaceId), eq(datasets.slug, slug)));

  if (existingSlug) {
    throw new AppError({
      code: "DATASET_SLUG_EXISTS",
      httpStatus: 409,
      safeMessage: `Já existe um DataSet com o slug '${slug}' neste workspace.`,
    });
  }

  const [created] = await db
    .insert(datasets)
    .values({
      workspaceId,
      apiConnectionId: connection.id,
      name: input.name.trim(),
      slug,
      description: input.description?.trim() || null,
      rootPath: input.rootPath?.trim() || "$",
      cacheTtlSeconds: Math.max(0, Math.min(86_400, input.cacheTtlSeconds ?? 300)),
      isToolEnabled: input.isToolEnabled ?? true,
      semanticLayer: input.semanticLayer ?? {
        businessSummary: input.description?.trim() || "",
        columns: [],
      },
      createdBy: userId,
    })
    .returning();

  if (!created) {
    throw new AppError({
      code: "DATASET_CREATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível criar o DataSet.",
    });
  }

  return created;
}

export async function updateWorkspaceDataset(
  workspaceId: string,
  datasetId: string,
  input: UpdateDatasetInput,
): Promise<Dataset> {
  const existing = await getWorkspaceDataset(workspaceId, datasetId);

  const [updated] = await db
    .update(datasets)
    .set({
      name: input.name !== undefined ? input.name.trim() : existing.name,
      description:
        input.description !== undefined ? input.description?.trim() || null : existing.description,
      rootPath: input.rootPath !== undefined ? input.rootPath.trim() || "$" : existing.rootPath,
      cacheTtlSeconds:
        input.cacheTtlSeconds !== undefined
          ? Math.max(0, Math.min(86_400, input.cacheTtlSeconds))
          : existing.cacheTtlSeconds,
      isToolEnabled: input.isToolEnabled ?? existing.isToolEnabled,
      semanticLayer: input.semanticLayer ?? existing.semanticLayer,
      // Invalida cache se rootPath mudou
      ...(input.rootPath !== undefined && input.rootPath.trim() !== existing.rootPath
        ? { cachedData: null, cachedAt: null }
        : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(datasets.id, datasetId), eq(datasets.workspaceId, workspaceId)))
    .returning();

  if (!updated) {
    throw new AppError({
      code: "DATASET_UPDATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível atualizar o DataSet.",
    });
  }

  return updated;
}

export async function deleteWorkspaceDataset(workspaceId: string, datasetId: string) {
  const [deleted] = await db
    .delete(datasets)
    .where(and(eq(datasets.id, datasetId), eq(datasets.workspaceId, workspaceId)))
    .returning({ id: datasets.id });

  if (!deleted) {
    throw new AppError({
      code: "DATASET_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "DataSet não encontrado neste workspace.",
    });
  }

  return deleted;
}

export interface DatasetExecutionResult {
  dataset: Dataset;
  rows: TabularRow[];
  totalRows: number;
  fromCache: boolean;
  cachedAt: string | null;
  semanticLayer: DatasetSemanticLayer;
}

export async function fetchDatasetRows(
  workspaceId: string,
  datasetId: string,
  options: { forceRefresh?: boolean } = {},
): Promise<DatasetExecutionResult> {
  const dataset = await getWorkspaceDataset(workspaceId, datasetId);

  const now = Date.now();
  const ttlMs = dataset.cacheTtlSeconds * 1000;
  const cacheIsValid =
    !options.forceRefresh &&
    ttlMs > 0 &&
    Array.isArray(dataset.cachedData) &&
    dataset.cachedAt !== null &&
    dataset.cachedAt.getTime() + ttlMs > now;

  if (cacheIsValid) {
    const rows = applyComputedColumns(
      dataset.cachedData as TabularRow[],
      dataset.semanticLayer.computedColumns,
    ) as TabularRow[];
    return {
      dataset,
      rows,
      totalRows: rows.length,
      fromCache: true,
      cachedAt: dataset.cachedAt ? dataset.cachedAt.toISOString() : null,
      semanticLayer: dataset.semanticLayer,
    };
  }

  const [connection] = await db
    .select()
    .from(apiConnections)
    .where(
      and(
        eq(apiConnections.id, dataset.apiConnectionId),
        eq(apiConnections.workspaceId, workspaceId),
      ),
    );

  if (!connection) {
    throw new AppError({
      code: "CONNECTION_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Conexão de API vinculada ao DataSet não foi encontrada.",
    });
  }

  const authInjection = connection.credentialId
    ? await resolveWorkspaceCredentialForProxy(workspaceId, connection.credentialId)
    : undefined;

  const proxyResult = await executeSafeProxyRequest({
    method: connection.method,
    url: connection.url,
    headers: connection.defaultHeaders,
    queryParams: connection.defaultQueryParams,
    timeoutMs: connection.timeoutMs,
    authInjection,
  });

  const rawRows = extractTabularRows(proxyResult.data, dataset.rootPath);
  const rows = applyComputedColumns(
    rawRows,
    dataset.semanticLayer.computedColumns,
  ) as TabularRow[];
  const inferredSchema = inferJsonSchema(rows) as unknown as Record<string, unknown>;
  const nextSemanticLayer =
    dataset.semanticLayer.columns.length > 0
      ? dataset.semanticLayer
      : buildDefaultSemanticLayer(rows, dataset.description ?? "");

  const refreshedAt = new Date();

  const [updated] = await db
    .update(datasets)
    .set({
      inferredSchema,
      semanticLayer: nextSemanticLayer,
      cachedData: dataset.cacheTtlSeconds > 0 ? rows : null,
      cachedAt: dataset.cacheTtlSeconds > 0 ? refreshedAt : null,
      updatedAt: refreshedAt,
    })
    .where(and(eq(datasets.id, dataset.id), eq(datasets.workspaceId, workspaceId)))
    .returning();

  return {
    dataset: updated ?? dataset,
    rows,
    totalRows: rows.length,
    fromCache: false,
    cachedAt: refreshedAt.toISOString(),
    semanticLayer: nextSemanticLayer,
  };
}
