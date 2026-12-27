import "server-only";
import { createTool } from "@mastra/core/tools";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { dashboards, datasets } from "@/db/schema";
import {
  createWorkspaceAutomation,
  listWorkspaceAutomations,
} from "@/server/services/automation.service";
import { executeAutomationWorkflow } from "@/mastra/workflows/runner";
import {
  createDashboardWidget,
  createWorkspaceDashboard,
  listWorkspaceDashboards,
} from "@/server/services/dashboard.service";
import { REQUEST_CONTEXT_KEYS } from "../model";

function getAuthenticatedIds(requestContext?: { get: (key: string) => unknown }) {
  const workspaceId = requestContext?.get(REQUEST_CONTEXT_KEYS.activeWorkspaceId);
  const userId = requestContext?.get(REQUEST_CONTEXT_KEYS.userId);
  if (typeof workspaceId !== "string" || !workspaceId || typeof userId !== "string" || !userId) {
    return null;
  }
  return { workspaceId, userId };
}

async function resolveDatasetId(
  workspaceId: string,
  datasetIdOrSlug?: string,
): Promise<string | null> {
  if (!datasetIdOrSlug) {
    const [first] = await db
      .select({ id: datasets.id })
      .from(datasets)
      .where(eq(datasets.workspaceId, workspaceId));
    return first?.id ?? null;
  }

  const all = await db
    .select({ id: datasets.id, slug: datasets.slug, name: datasets.name })
    .from(datasets)
    .where(eq(datasets.workspaceId, workspaceId));

  const target = datasetIdOrSlug.trim().toLowerCase();
  const match = all.find(
    (d) =>
      d.id === datasetIdOrSlug ||
      d.slug.toLowerCase() === target ||
      d.name.toLowerCase().includes(target),
  );
  return match?.id ?? all[0]?.id ?? null;
}

const widgetInputSchema = z.object({
  title: z.string().min(2).describe("Título do widget"),
  widgetType: z
    .enum(["kpi", "bar_chart", "line_chart", "pie_chart", "data_table"])
    .describe("Tipo visual do widget"),
  datasetSlugOrId: z
    .string()
    .optional()
    .describe("Slug, nome ou UUID do DataSet (se omitido, usa o primeiro DataSet do workspace)"),
  xAxisKey: z.string().optional().describe("Coluna do eixo X / categoria para gráficos"),
  valueKey: z.string().optional().describe("Coluna de valor / métrica para KPI ou eixo Y"),
  aggregation: z.enum(["count", "sum", "avg", "min", "max", "latest"]).default("count"),
  format: z.enum(["number", "currency", "percent"]).default("number"),
});

export const createDashboardTool = createTool({
  id: "create-dashboard",
  description:
    "Cria um novo Dashboard no PostgreSQL para o workspace ativo, podendo já incluir widgets iniciais (KPI, gráficos de barra/linha/pizza ou tabela interativa).",
  inputSchema: z.object({
    name: z.string().min(2).describe("Nome do novo dashboard (ex: 'Painel de Usuários')"),
    description: z.string().optional().describe("Descrição opcional do dashboard"),
    initialWidgets: z
      .array(widgetInputSchema)
      .optional()
      .describe("Lista opcional de widgets iniciais para já criar no canvas"),
  }),
  execute: async (inputData, context) => {
    const auth = getAuthenticatedIds(context?.requestContext);
    if (!auth) {
      return { created: false, error: "Sessão autenticada não encontrada." };
    }

    const dashboard = await createWorkspaceDashboard(auth.workspaceId, auth.userId, {
      name: inputData.name,
      description: inputData.description,
    });

    const createdWidgets: Array<{ id: string; title: string; widgetType: string }> = [];
    for (const w of inputData.initialWidgets ?? []) {
      const datasetId = await resolveDatasetId(auth.workspaceId, w.datasetSlugOrId);
      const created = await createDashboardWidget(auth.workspaceId, dashboard.id, {
        title: w.title,
        widgetType: w.widgetType,
        datasetId,
        config: {
          xAxisKey: w.xAxisKey,
          valueKey: w.valueKey,
          aggregation: w.aggregation,
          format: w.format,
        },
      });
      createdWidgets.push({
        id: created.id,
        title: created.title,
        widgetType: created.widgetType,
      });
    }

    return {
      created: true,
      dashboardId: dashboard.id,
      name: dashboard.name,
      slug: dashboard.slug,
      widgetsCreated: createdWidgets,
      url: "/dashboards",
    };
  },
});

export const addWidgetToDashboardTool = createTool({
  id: "add-widget-to-dashboard",
  description:
    "Adiciona um widget (kpi, bar_chart, line_chart, pie_chart ou data_table) a um dashboard existente do workspace ativo.",
  inputSchema: z.object({
    dashboardSlugOrId: z
      .string()
      .optional()
      .describe("Slug, nome ou UUID do dashboard (se omitido, usa o dashboard mais recente)"),
    widget: widgetInputSchema,
  }),
  execute: async (inputData, context) => {
    const auth = getAuthenticatedIds(context?.requestContext);
    if (!auth) {
      return { created: false, error: "Sessão autenticada não encontrada." };
    }

    const allDashboards = await listWorkspaceDashboards(auth.workspaceId);
    const targetQuery = inputData.dashboardSlugOrId?.trim().toLowerCase();
    const targetDashboard = targetQuery
      ? allDashboards.find(
          (d) =>
            d.id === inputData.dashboardSlugOrId ||
            d.slug.toLowerCase() === targetQuery ||
            d.name.toLowerCase().includes(targetQuery),
        ) ?? allDashboards[0]
      : allDashboards[0];

    if (!targetDashboard) {
      return {
        created: false,
        error: "Nenhum dashboard encontrado neste workspace. Use create-dashboard primeiro.",
      };
    }

    const datasetId = await resolveDatasetId(auth.workspaceId, inputData.widget.datasetSlugOrId);
    const created = await createDashboardWidget(auth.workspaceId, targetDashboard.id, {
      title: inputData.widget.title,
      widgetType: inputData.widget.widgetType,
      datasetId,
      config: {
        xAxisKey: inputData.widget.xAxisKey,
        valueKey: inputData.widget.valueKey,
        aggregation: inputData.widget.aggregation,
        format: inputData.widget.format,
      },
    });

    return {
      created: true,
      dashboardName: targetDashboard.name,
      dashboardSlug: targetDashboard.slug,
      widgetId: created.id,
      title: created.title,
      widgetType: created.widgetType,
      url: "/dashboards",
    };
  },
});

export const createAutomationTool = createTool({
  id: "create-automation",
  description:
    "Cria uma automação multi-etapas (workflow) no workspace ativo encadeando leitura de DataSet, condição e síntese IA.",
  inputSchema: z.object({
    name: z.string().min(2).describe("Nome da automação"),
    description: z.string().optional().describe("Objetivo da automação"),
    triggerType: z.enum(["manual", "cron", "webhook"]).default("manual"),
    cronExpression: z
      .string()
      .optional()
      .describe("Expressão cron de 5 campos quando triggerType = cron (ex: '0 9 * * *')"),
    datasetSlugOrId: z
      .string()
      .optional()
      .describe("Slug ou UUID do DataSet a ler na primeira etapa"),
    minRowsCondition: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe("Se informado, adiciona etapa condicional verificando mínimo de linhas"),
    aiPrompt: z
      .string()
      .optional()
      .describe("Prompt da etapa de síntese IA ao final do pipeline"),
  }),
  execute: async (inputData, context) => {
    const auth = getAuthenticatedIds(context?.requestContext);
    if (!auth) {
      return { created: false, error: "Sessão autenticada não encontrada." };
    }

    const datasetId = await resolveDatasetId(auth.workspaceId, inputData.datasetSlugOrId);
    const steps: Array<{
      id: string;
      name: string;
      type: "dataset_read" | "condition" | "llm_transform";
      targetId?: string;
      config: Record<string, unknown>;
    }> = [];

    if (datasetId) {
      steps.push({
        id: "step-1",
        name: "Consultar DataSet",
        type: "dataset_read",
        targetId: datasetId,
        config: { forceRefresh: false },
      });
    }

    if (inputData.minRowsCondition !== undefined) {
      steps.push({
        id: `step-${steps.length + 1}`,
        name: `Validar mínimo de ${inputData.minRowsCondition} registros`,
        type: "condition",
        config: { minRows: inputData.minRowsCondition },
      });
    }

    steps.push({
      id: `step-${steps.length + 1}`,
      name: "Síntese Analítica IA",
      type: "llm_transform",
      config: {
        prompt:
          inputData.aiPrompt || "Gere um resumo executivo dos dados coletados neste workflow.",
      },
    });

    const { automation, plainWebhookSecret } = await createWorkspaceAutomation(
      auth.workspaceId,
      auth.userId,
      {
        name: inputData.name,
        description: inputData.description,
        triggerType: inputData.triggerType,
        cronExpression: inputData.cronExpression,
        workflowDefinition: { version: 1, steps },
        isActive: true,
      },
    );

    return {
      created: true,
      automationId: automation.id,
      name: automation.name,
      triggerType: automation.triggerType,
      stepsCount: steps.length,
      webhookUrl:
        automation.triggerType === "webhook" ? `/api/webhooks/${automation.id}` : undefined,
      webhookSecretOnce: plainWebhookSecret,
      url: "/automations",
    };
  },
});

export const runAutomationTool = createTool({
  id: "run-automation",
  description:
    "Executa imediatamente uma automação multi-etapas (workflow) do workspace ativo, persistindo a execução em automation_runs e audit_logs e retornando o progresso etapa a etapa. Etapas de escrita param com status waiting_hitl até uma pessoa aprovar em /automations.",
  inputSchema: z.object({
    automationIdOrName: z
      .string()
      .optional()
      .describe(
        "UUID ou nome (parcial) da automação a executar. Se omitido, executa a automação ativa mais recente do workspace.",
      ),
  }),
  execute: async (inputData, context) => {
    const auth = getAuthenticatedIds(context?.requestContext);
    if (!auth) {
      return { executed: false, error: "Sessão autenticada não encontrada." };
    }

    const allAutomations = await listWorkspaceAutomations(auth.workspaceId);
    const targetQuery = inputData.automationIdOrName?.trim().toLowerCase();
    const target = targetQuery
      ? allAutomations.find(
          (item) =>
            item.id === inputData.automationIdOrName ||
            item.name.toLowerCase().includes(targetQuery),
        )
      : allAutomations.find((item) => item.isActive) ?? allAutomations[0];

    if (!target) {
      return {
        executed: false,
        error:
          "Nenhuma automação encontrada neste workspace. Use create-automation para criar uma primeiro.",
      };
    }

    const run = await executeAutomationWorkflow({
      workspaceId: auth.workspaceId,
      automationId: target.id,
      automationName: target.name,
      triggeredBy: `copilot:${auth.userId}`,
      actorUserId: auth.userId,
      definition: target.workflowDefinition,
      llmContext: context?.requestContext,
    });

    return {
      executed: true,
      runId: run.id,
      automationId: target.id,
      automationName: target.name,
      status: run.status,
      stepsState: run.stepsState,
      outputSummary: run.outputSummary,
      errorMessage: run.errorMessage,
      url: "/automations",
    };
  },
});

export const studioBuilderTools = {
  createDashboardTool,
  addWidgetToDashboardTool,
  createAutomationTool,
  runAutomationTool,
};

// Mantém referência limpa caso queiramos buscar dashboard por slug em futuras tools
export async function findDashboardBySlug(workspaceId: string, slug: string) {
  const [found] = await db
    .select()
    .from(dashboards)
    .where(and(eq(dashboards.workspaceId, workspaceId), eq(dashboards.slug, slug)));
  return found ?? null;
}
