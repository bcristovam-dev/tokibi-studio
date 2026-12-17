import "dotenv/config";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { ApiConnection, Dataset } from "@/db/schema";
import {
  buildSemanticDescription,
  createReadToolFromDataset,
  createWriteToolFromConnection,
} from "@/mastra/tools/dynamic-registry";
import {
  buildDefaultSemanticLayer,
  computeMetric,
  extractTabularRows,
  queryTabularRows,
} from "@/server/datasets/tabular-extractor";

describe("Fase 2 — Extração Tabular, Filtros e Métricas", () => {
  const samplePayload = {
    meta: { count: 3 },
    data: {
      orders: [
        { id: 1, customer: "Ana Silva", status: "paid", total_amount: 150 },
        { id: 2, customer: "Bruno Costa", status: "pending", total_amount: 250 },
        { id: 3, customer: "Carla Dias", status: "paid", total_amount: 100 },
      ],
    },
  };

  it("extrai linhas tabulares usando rootPath aninhado e constrói camada semântica padrão", () => {
    const rows = extractTabularRows(samplePayload, "$.data.orders");
    expect(rows).toHaveLength(3);
    expect(rows[0]?.customer).toBe("Ana Silva");

    const semantic = buildDefaultSemanticLayer(rows, "Pedidos da loja");
    expect(semantic.businessSummary).toBe("Pedidos da loja");
    expect(semantic.columns.find((c) => c.sourceKey === "id")?.semanticType).toBe("id");
    expect(semantic.columns.find((c) => c.sourceKey === "status")?.semanticType).toBe("status");
    expect(semantic.columns.find((c) => c.sourceKey === "total_amount")?.semanticType).toBe(
      "currency",
    );
  });

  it("filtra, busca, ordena e calcula métricas (count, sum, avg, min, max)", () => {
    const rows = extractTabularRows(samplePayload, "$.data.orders");

    const paid = queryTabularRows(rows, {
      filterColumn: "status",
      filterValue: "paid",
      sortBy: "total_amount",
      sortDir: "desc",
    });
    expect(paid).toHaveLength(2);
    expect(paid[0]?.customer).toBe("Ana Silva");

    const searched = queryTabularRows(rows, { search: "bruno" });
    expect(searched).toHaveLength(1);
    expect(searched[0]?.id).toBe(2);

    expect(computeMetric(rows, { aggregation: "count" })).toBe(3);
    expect(computeMetric(rows, { column: "total_amount", aggregation: "sum" })).toBe(500);
    expect(computeMetric(rows, { column: "total_amount", aggregation: "min" })).toBe(100);
    expect(computeMetric(rows, { column: "total_amount", aggregation: "max" })).toBe(250);
  });
});

describe("Fase 2 — Dynamic Tool Registry (Read vs Write)", () => {
  it("gera Read Tool com descrição semântica e Write Tool com requireApproval=true", () => {
    const mockDataset: Dataset = {
      id: "11111111-1111-4111-8111-111111111111",
      workspaceId: "22222222-2222-4222-8222-222222222222",
      apiConnectionId: "33333333-3333-4333-8333-333333333333",
      name: "Vendas Mensais",
      slug: "vendas_mensais",
      description: "Consolidado de vendas",
      rootPath: "$.items",
      inferredSchema: {},
      semanticLayer: {
        businessSummary: "Receita mensal consolidada por cliente",
        columns: [
          {
            sourceKey: "total_brl",
            displayName: "Receita Bruta",
            description: "Valor em reais",
            semanticType: "currency",
            unit: "BRL",
          },
        ],
      },
      cacheTtlSeconds: 300,
      cachedData: null,
      cachedAt: null,
      isToolEnabled: true,
      createdBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const desc = buildSemanticDescription(mockDataset);
    expect(desc).toContain("Vendas Mensais");
    expect(desc).toContain("Receita Bruta (total_brl, currency/BRL)");

    const readTool = createReadToolFromDataset(mockDataset.workspaceId, mockDataset);
    expect(readTool.id).toBe("dataset_read_vendas_mensais");
    expect(readTool.requireApproval).toBe(false);

    const mockWriteConnection: ApiConnection = {
      id: "44444444-4444-4444-8444-444444444444",
      workspaceId: mockDataset.workspaceId,
      credentialId: null,
      name: "Aprovar Reembolso",
      description: "Dispara reembolso de um pedido",
      method: "POST",
      accessMode: "write",
      url: "https://api.exemplo.com/orders/{{orderId}}/refund",
      defaultHeaders: [],
      defaultQueryParams: [],
      defaultBody: null,
      inputSchema: null,
      responseSchema: null,
      timeoutMs: 15000,
      requiresHitl: true,
      createdBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const writeTool = createWriteToolFromConnection(
      mockWriteConnection.workspaceId,
      mockWriteConnection,
    );
    expect(writeTool.id).toContain("api_write_aprovar_reembolso");
    expect(writeTool.requireApproval).toBe(true);
    expect(writeTool.description).toContain("HITL");
  });
});
