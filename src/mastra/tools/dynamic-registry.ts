import "server-only";
import type { ToolsInput } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { apiConnections, datasets, type ApiConnection, type Dataset } from "@/db/schema";
import { computeMetric, queryTabularRows } from "@/server/datasets/tabular-extractor";
import { executeSafeProxyRequest } from "@/server/proxy/http-client";
import { resolveWorkspaceCredentialForProxy } from "@/server/services/credential.service";
import { fetchDatasetRows } from "@/server/services/dataset.service";

export interface DynamicToolDescriptor {
  id: string;
  name: string;
  mode: "read" | "write";
  requiresHitl: boolean;
  sourceType: "dataset" | "api_connection";
  sourceId: string;
  method: string;
  description: string;
  semanticColumnsCount: number;
}

function toToolSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

export function buildSemanticDescription(dataset: Dataset): string {
  const summary = dataset.semanticLayer.businessSummary || dataset.description || dataset.name;
  const visibleColumns = dataset.semanticLayer.columns.filter((c) => !c.isHidden);
  const columnsText = visibleColumns
    .slice(0, 20)
    .map(
      (c) =>
        `${c.displayName} (${c.sourceKey}, ${c.semanticType}${c.unit ? `/${c.unit}` : ""}): ${c.description}`,
    )
    .join(" | ");

  return `[READ DATASET: ${dataset.name}] ${summary}${columnsText ? ` — Colunas: ${columnsText}` : ""}`;
}

export function createReadToolFromDataset(workspaceId: string, dataset: Dataset) {
  const toolId = `dataset_read_${toToolSlug(dataset.slug)}`;
  const description = buildSemanticDescription(dataset);

  return createTool({
    id: toolId,
    description,
    inputSchema: z.object({
      search: z.string().optional().describe("Busca textual livre em qualquer coluna."),
      filterColumn: z.string().optional().describe("Chave sourceKey da coluna para filtrar."),
      filterValue: z.string().optional().describe("Valor esperado na coluna filtrada."),
      sortBy: z.string().optional().describe("Chave sourceKey da coluna para ordenar."),
      sortDir: z.enum(["asc", "desc"]).default("asc"),
      limit: z.number().int().min(1).max(200).default(50),
      aggregation: z
        .enum(["count", "sum", "avg", "min", "max"])
        .optional()
        .describe("Agregação numérica opcional sobre o resultado filtrado."),
      metricColumn: z
        .string()
        .optional()
        .describe("Coluna numérica usada com sum/avg/min/max."),
      forceRefresh: z.boolean().default(false).describe("Ignorar cache TTL e consultar API agora."),
    }),
    execute: async (inputData) => {
      const result = await fetchDatasetRows(workspaceId, dataset.id, {
        forceRefresh: inputData.forceRefresh,
      });

      const filteredRows = queryTabularRows(result.rows, {
        search: inputData.search,
        filterColumn: inputData.filterColumn,
        filterValue: inputData.filterValue,
        sortBy: inputData.sortBy,
        sortDir: inputData.sortDir,
        limit: inputData.limit,
      });

      const metricValue = inputData.aggregation
        ? computeMetric(filteredRows, {
            column: inputData.metricColumn,
            aggregation: inputData.aggregation,
          })
        : undefined;

      return {
        datasetId: dataset.id,
        dataset: dataset.name,
        slug: dataset.slug,
        fromCache: result.fromCache,
        cachedAt: result.cachedAt,
        totalRowsInSource: result.totalRows,
        returnedRows: filteredRows.length,
        metricValue,
        rows: filteredRows,
      };
    },
  });
}

function interpolateUrlPlaceholders(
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

export function createWriteToolFromConnection(workspaceId: string, connection: ApiConnection) {
  const toolId = `api_write_${toToolSlug(connection.name)}_${connection.id.slice(0, 6)}`;
  const description = `[WRITE ${connection.method}${connection.requiresHitl ? " — REQUER APROVAÇÃO HUMANA (HITL)" : ""}] ${connection.name}: ${connection.description || connection.url}`;

  return createTool({
    id: toolId,
    description,
    requireApproval: connection.requiresHitl,
    inputSchema: z.object({
      pathParams: z
        .record(z.string(), z.string())
        .optional()
        .describe("Substitui placeholders {{chave}} presentes na URL."),
      queryParams: z
        .record(z.string(), z.string())
        .optional()
        .describe("Parâmetros adicionais de query string."),
      body: z.record(z.string(), z.unknown()).optional().describe("Payload JSON da mutação."),
    }),
    execute: async (inputData) => {
      const targetUrl = interpolateUrlPlaceholders(connection.url, inputData.pathParams);
      const authInjection = connection.credentialId
        ? await resolveWorkspaceCredentialForProxy(workspaceId, connection.credentialId)
        : undefined;

      const extraParams = Object.entries(inputData.queryParams ?? {}).map(([key, value]) => ({
        key,
        value,
        enabled: true,
      }));

      const mergedBody =
        inputData.body ??
        (typeof connection.defaultBody === "object" && connection.defaultBody !== null
          ? connection.defaultBody
          : undefined);

      const response = await executeSafeProxyRequest({
        method: connection.method,
        url: targetUrl,
        headers: connection.defaultHeaders,
        queryParams: [...connection.defaultQueryParams, ...extraParams],
        body: mergedBody,
        timeoutMs: connection.timeoutMs,
        authInjection,
      });

      return {
        connectionName: connection.name,
        method: connection.method,
        status: response.status,
        durationMs: response.durationMs,
        data: response.data,
      };
    },
  });
}

export async function getWorkspaceDynamicToolCatalog(workspaceId: string): Promise<{
  readTools: DynamicToolDescriptor[];
  writeTools: DynamicToolDescriptor[];
}> {
  const [enabledDatasets, writeConnections] = await Promise.all([
    db
      .select()
      .from(datasets)
      .where(and(eq(datasets.workspaceId, workspaceId), eq(datasets.isToolEnabled, true))),
    db
      .select()
      .from(apiConnections)
      .where(and(eq(apiConnections.workspaceId, workspaceId), eq(apiConnections.accessMode, "write"))),
  ]);

  const readTools: DynamicToolDescriptor[] = enabledDatasets.map((ds) => ({
    id: `dataset_read_${toToolSlug(ds.slug)}`,
    name: ds.name,
    mode: "read",
    requiresHitl: false,
    sourceType: "dataset",
    sourceId: ds.id,
    method: "GET",
    description: buildSemanticDescription(ds),
    semanticColumnsCount: ds.semanticLayer.columns.filter((c) => !c.isHidden).length,
  }));

  const writeTools: DynamicToolDescriptor[] = writeConnections.map((conn) => ({
    id: `api_write_${toToolSlug(conn.name)}_${conn.id.slice(0, 6)}`,
    name: conn.name,
    mode: "write",
    requiresHitl: conn.requiresHitl,
    sourceType: "api_connection",
    sourceId: conn.id,
    method: conn.method,
    description: conn.description || conn.url,
    semanticColumnsCount: 0,
  }));

  return { readTools, writeTools };
}

export async function buildWorkspaceDynamicTools(workspaceId: string): Promise<ToolsInput> {
  const [enabledDatasets, writeConnections] = await Promise.all([
    db
      .select()
      .from(datasets)
      .where(and(eq(datasets.workspaceId, workspaceId), eq(datasets.isToolEnabled, true))),
    db
      .select()
      .from(apiConnections)
      .where(and(eq(apiConnections.workspaceId, workspaceId), eq(apiConnections.accessMode, "write"))),
  ]);

  const tools: ToolsInput = {};

  for (const ds of enabledDatasets) {
    const tool = createReadToolFromDataset(workspaceId, ds);
    tools[tool.id] = tool;
  }

  for (const conn of writeConnections) {
    const tool = createWriteToolFromConnection(workspaceId, conn);
    tools[tool.id] = tool;
  }

  return tools;
}
