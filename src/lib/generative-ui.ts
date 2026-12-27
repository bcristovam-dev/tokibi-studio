import type { AutomationStepState, WidgetConfig } from "@/types/database";

export interface DatasetToolPreview {
  toolName: string;
  datasetId: string | null;
  datasetName: string;
  datasetSlug: string;
  fromCache: boolean;
  totalRows: number;
  returnedRows: number;
  metricValue?: number;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  suggestedWidget: {
    title: string;
    widgetType: "kpi" | "data_table" | "bar_chart";
    datasetId: string | null;
    config: WidgetConfig;
  };
}

export interface ContextualSuggestion {
  title: string;
  message: string;
}

export function parseToolResult(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function buildWidgetPayloadFromDatasetTool(
  toolName: string,
  rawResult: unknown,
): DatasetToolPreview | null {
  const result = parseToolResult(rawResult);
  if (!result) return null;

  const rows = Array.isArray(result.rows)
    ? result.rows.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === "object" && !Array.isArray(item),
      )
    : [];

  const datasetSlug =
    typeof result.slug === "string" && result.slug
      ? result.slug
      : toolName.replace(/^dataset_read_/, "");

  const datasetName =
    typeof result.dataset === "string" && result.dataset ? result.dataset : datasetSlug;

  const datasetId =
    typeof result.datasetId === "string" && result.datasetId ? result.datasetId : null;

  const totalRows =
    typeof result.totalRowsInSource === "number" ? result.totalRowsInSource : rows.length;
  const returnedRows =
    typeof result.returnedRows === "number" ? result.returnedRows : rows.length;
  const metricValue = typeof result.metricValue === "number" ? result.metricValue : undefined;

  const firstRow = rows[0];
  const columns = firstRow ? Object.keys(firstRow).slice(0, 6) : [];

  const numericColumn = firstRow
    ? Object.entries(firstRow).find(([, val]) => typeof val === "number")?.[0]
    : undefined;
  const labelColumn = firstRow
    ? Object.entries(firstRow).find(([, val]) => typeof val === "string")?.[0]
    : undefined;

  const widgetType: "kpi" | "data_table" | "bar_chart" =
    metricValue !== undefined ? "kpi" : rows.length > 0 ? "data_table" : "kpi";

  return {
    toolName,
    datasetId,
    datasetName,
    datasetSlug,
    fromCache: Boolean(result.fromCache),
    totalRows,
    returnedRows,
    metricValue,
    columns,
    rows: rows.slice(0, 5),
    suggestedWidget: {
      title:
        widgetType === "kpi"
          ? `Indicador — ${datasetName}`
          : `Tabela — ${datasetName}`,
      widgetType,
      datasetId,
      config: {
        xAxisKey: labelColumn ?? columns[0],
        valueKey: numericColumn ?? columns[0],
        aggregation: metricValue !== undefined ? "sum" : "count",
        format: "number",
      },
    },
  };
}

export function parseAutomationRunResult(rawResult: unknown): {
  executed: boolean;
  runId?: string;
  automationName: string;
  status: "running" | "waiting_hitl" | "succeeded" | "failed";
  stepsState: AutomationStepState[];
  errorMessage?: string;
  url: string;
} | null {
  const result = parseToolResult(rawResult);
  if (!result) return null;

  const stepsRaw = Array.isArray(result.stepsState) ? result.stepsState : [];
  const stepsState: AutomationStepState[] = stepsRaw
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
    .map((s, idx) => ({
      stepId: typeof s.stepId === "string" ? s.stepId : `step-${idx + 1}`,
      name: typeof s.name === "string" ? s.name : `Etapa ${idx + 1}`,
      status:
        s.status === "pending" ||
        s.status === "running" ||
        s.status === "waiting_hitl" ||
        s.status === "succeeded" ||
        s.status === "failed" ||
        s.status === "skipped"
          ? s.status
          : "pending",
      summary: typeof s.summary === "string" ? s.summary : undefined,
      error: typeof s.error === "string" ? s.error : undefined,
    }));

  const rawStatus = result.status;
  const status: "running" | "waiting_hitl" | "succeeded" | "failed" =
    rawStatus === "succeeded" || rawStatus === "failed" || rawStatus === "waiting_hitl"
      ? rawStatus
      : "running";

  return {
    executed: Boolean(result.executed),
    runId: typeof result.runId === "string" ? result.runId : undefined,
    automationName:
      typeof result.automationName === "string" ? result.automationName : "Automação",
    status,
    stepsState,
    errorMessage:
      typeof result.errorMessage === "string"
        ? result.errorMessage
        : typeof result.error === "string"
          ? result.error
          : undefined,
    url: typeof result.url === "string" ? result.url : "/automations",
  };
}

export const ALLOWED_NAVIGATION_ROUTES = [
  "/",
  "/api-studio",
  "/datasets",
  "/dashboards",
  "/audit",
  "/automations",
  "/memory",
  "/settings",
] as const;

export type AllowedNavigationRoute = (typeof ALLOWED_NAVIGATION_ROUTES)[number];

export function resolveSafeNavigationRoute(input: string): AllowedNavigationRoute | null {
  const normalized = input.trim().toLowerCase();
  const aliasMap: Record<string, AllowedNavigationRoute> = {
    "/": "/",
    home: "/",
    inicio: "/",
    início: "/",
    overview: "/",
    "/api-studio": "/api-studio",
    "api-studio": "/api-studio",
    apis: "/api-studio",
    "/datasets": "/datasets",
    datasets: "/datasets",
    "/dashboards": "/dashboards",
    dashboards: "/dashboards",
    "/audit": "/audit",
    audit: "/audit",
    auditoria: "/audit",
    hitl: "/audit",
    "/automations": "/automations",
    automations: "/automations",
    automacoes: "/automations",
    automações: "/automations",
    "/memory": "/memory",
    memory: "/memory",
    memoria: "/memory",
    memória: "/memory",
    "/settings": "/settings",
    settings: "/settings",
    configuracoes: "/settings",
    configurações: "/settings",
  };

  return aliasMap[normalized] ?? null;
}

export function getContextualSuggestionsForPath(pathname: string): ContextualSuggestion[] {
  if (pathname.startsWith("/api-studio")) {
    return [
      {
        title: "Resumo das APIs",
        message: "Liste as conexões de API cadastradas neste workspace e seus modos (read/write).",
      },
      {
        title: "Ir para DataSets",
        message: "Abra a página de DataSets para modelar a camada semântica.",
      },
      {
        title: "Criar automação",
        message: "Crie uma automação que consulte nosso DataSet e gere uma síntese analítica.",
      },
    ];
  }

  if (pathname.startsWith("/datasets")) {
    return [
      {
        title: "Consultar DataSet ativo",
        message: "Consulte os dados do DataSet Usuários de Exemplo e mostre um resumo.",
      },
      {
        title: "Gerar Dashboard deste DataSet",
        message:
          "Crie um dashboard executivo com um KPI de total e uma tabela usando o DataSet Usuários de Exemplo.",
      },
      {
        title: "Ir para Dashboards",
        message: "Navegue para a tela de Dashboards.",
      },
    ];
  }

  if (pathname.startsWith("/dashboards")) {
    return [
      {
        title: "Adicionar KPI ao canvas",
        message: "Adicione um KPI de contagem total de registros ao dashboard atual.",
      },
      {
        title: "Adicionar gráfico de barras",
        message: "Adicione um gráfico de barras por nome usando o DataSet Usuários de Exemplo.",
      },
      {
        title: "Filtrar por texto",
        message: "Aplique um filtro global no dashboard buscando por 'biz'.",
      },
    ];
  }

  if (pathname.startsWith("/audit")) {
    return [
      {
        title: "Resumo do workspace",
        message: "Mostre um resumo das APIs de escrita e recursos ativos no workspace.",
      },
      {
        title: "Ir para Automações",
        message: "Abra a página de Automações Multi-Etapas.",
      },
    ];
  }

  if (pathname.startsWith("/automations")) {
    return [
      {
        title: "Executar automação agora",
        message: "Execute agora a automação ativa mais recente deste workspace.",
      },
      {
        title: "Criar nova automação",
        message:
          "Crie uma automação manual chamada Monitoramento Rápido que leia o DataSet e faça uma síntese IA.",
      },
      {
        title: "Ir para Auditoria",
        message: "Abra a trilha de Auditoria para ver os logs das execuções.",
      },
    ];
  }

  return [
    {
      title: "Resumo do workspace",
      message: "Faça um resumo completo das APIs, DataSets e Dashboards deste workspace.",
    },
    {
      title: "Criar Dashboard com IA",
      message:
        "Crie um dashboard chamado Painel Executivo com um KPI de total e uma tabela do DataSet Usuários de Exemplo.",
    },
    {
      title: "Rodar Automação",
      message: "Execute a automação ativa do workspace e mostre o progresso das etapas.",
    },
  ];
}
