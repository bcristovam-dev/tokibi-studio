import { describe, expect, it } from "vitest";
import {
  buildWidgetPayloadFromDatasetTool,
  getContextualSuggestionsForPath,
  parseAutomationRunResult,
  resolveSafeNavigationRoute,
} from "@/lib/generative-ui";
import { parseOpenApiSpec } from "@/lib/openapi-parser";
import { suggestSemanticLayerHeuristic } from "@/server/datasets/semantic-suggester";

describe("Fase 6 — CopilotKit Avançado, Generative UI, OpenAPI e Auto-Semântica", () => {
  it("mapeia retorno tabular de dataset_read_* para widget fixável no dashboard (Card 6.1)", () => {
    const preview = buildWidgetPayloadFromDatasetTool("dataset_read_sample_users", {
      datasetId: "ds-123",
      dataset: "Usuários de Exemplo",
      slug: "sample_users",
      fromCache: true,
      totalRowsInSource: 10,
      returnedRows: 2,
      rows: [
        { id: 1, name: "Ana", email: "ana@tokibi.studio" },
        { id: 2, name: "Bruno", email: "bruno@tokibi.studio" },
      ],
    });

    expect(preview).not.toBeNull();
    expect(preview?.datasetId).toBe("ds-123");
    expect(preview?.suggestedWidget.widgetType).toBe("data_table");
    expect(preview?.suggestedWidget.datasetId).toBe("ds-123");
    expect(preview?.columns).toEqual(["id", "name", "email"]);
    expect(preview?.rows).toHaveLength(2);
  });

  it("mapeia retorno com metricValue para widget KPI (Card 6.1)", () => {
    const preview = buildWidgetPayloadFromDatasetTool("dataset_read_vendas", {
      datasetId: "ds-vendas",
      dataset: "Vendas",
      slug: "vendas",
      metricValue: 42500,
      rows: [{ id: 1, valor: 42500 }],
    });

    expect(preview?.suggestedWidget.widgetType).toBe("kpi");
    expect(preview?.metricValue).toBe(42500);
    expect(preview?.suggestedWidget.config.aggregation).toBe("sum");
  });

  it("interpreta resultado de execução CoAgents de sucesso e falha Chaos 500 (Card 6.2)", () => {
    const okRun = parseAutomationRunResult({
      executed: true,
      runId: "run-ok-1",
      automationName: "Pipeline Diário",
      status: "succeeded",
      stepsState: [
        { stepId: "step-1", name: "Consultar DataSet", status: "succeeded", summary: "10 linhas" },
        { stepId: "step-2", name: "Síntese IA", status: "succeeded", summary: "Resumo pronto" },
      ],
      url: "/automations",
    });

    expect(okRun?.status).toBe("succeeded");
    expect(okRun?.stepsState).toHaveLength(2);

    const chaosRun = parseAutomationRunResult({
      executed: true,
      runId: "run-fail-500",
      automationName: "Pipeline Chaos",
      status: "failed",
      errorMessage: "Etapa de IA falhou com HTTP 500.",
      stepsState: [
        {
          stepId: "step-1",
          name: "Síntese IA",
          status: "failed",
          error: "Etapa de IA falhou com HTTP 500.",
        },
      ],
    });

    expect(chaosRun?.status).toBe("failed");
    expect(chaosRun?.errorMessage).toContain("HTTP 500");
    expect(chaosRun?.stepsState[0]?.status).toBe("failed");
  });

  it("resolve rotas seguras para navigateTo e varia sugestões por módulo (Card 6.3)", () => {
    expect(resolveSafeNavigationRoute("/dashboards")).toBe("/dashboards");
    expect(resolveSafeNavigationRoute("auditoria")).toBe("/audit");
    expect(resolveSafeNavigationRoute("https://evil.com")).toBeNull();

    const apiSuggestions = getContextualSuggestionsForPath("/api-studio");
    const autoSuggestions = getContextualSuggestionsForPath("/automations");
    expect(apiSuggestions.length).toBeGreaterThan(0);
    expect(autoSuggestions.length).toBeGreaterThan(0);
    expect(apiSuggestions[0]?.title).not.toBe(autoSuggestions[0]?.title);
  });

  it("faz parse de OpenAPI 3.0 convertendo placeholders {id} -> {{id}} e separando Read vs Write (Card 6.4)", () => {
    const spec = JSON.stringify({
      openapi: "3.0.0",
      info: { title: "CRM API", version: "1.0.0" },
      servers: [{ url: "https://api.crm.example.com/v1" }],
      paths: {
        "/customers/{customerId}": {
          get: {
            summary: "Buscar Cliente",
            parameters: [{ name: "includeOrders", in: "query", required: true }],
          },
          patch: {
            summary: "Atualizar Cliente",
            requestBody: {
              content: {
                "application/json": {
                  example: { status: "active" },
                },
              },
            },
          },
        },
      },
    });

    const parsed = parseOpenApiSpec(spec);
    expect(parsed.specTitle).toBe("CRM API");
    expect(parsed.endpoints).toHaveLength(2);

    const getEp = parsed.endpoints.find((e) => e.method === "GET");
    const patchEp = parsed.endpoints.find((e) => e.method === "PATCH");

    expect(getEp?.url).toBe("https://api.crm.example.com/v1/customers/{{customerId}}");
    expect(getEp?.requiresHitl).toBe(false);
    expect(getEp?.defaultQueryParams[0]).toEqual({
      key: "includeOrders",
      value: "",
      enabled: true,
    });

    expect(patchEp?.requiresHitl).toBe(true);
    expect(patchEp?.defaultBody).toEqual({ status: "active" });
  });

  it("gera camada semântica heurística PT-BR com tipos id/dimension/metric/date (Card 6.4)", () => {
    const semantic = suggestSemanticLayerHeuristic("Pedidos", [
      {
        id: 1,
        name: "Pedido Alpha",
        total: 1299.9,
        created_at: "2026-12-17T10:00:00Z",
      },
    ]);

    expect(semantic.businessSummary).toContain("Pedidos");
    expect(semantic.columns.find((c) => c.sourceKey === "id")?.semanticType).toBe("id");
    expect(semantic.columns.find((c) => c.sourceKey === "name")?.displayName).toBe("Nome");
    expect(semantic.columns.find((c) => c.sourceKey === "total")?.semanticType).toBe("metric");
    expect(semantic.columns.find((c) => c.sourceKey === "total")?.unit).toBe("BRL");
    expect(semantic.columns.find((c) => c.sourceKey === "created_at")?.semanticType).toBe("date");
  });
});
