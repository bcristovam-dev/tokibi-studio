"use client";

import { useMemo, useState } from "react";
import { useCoAgent, useCopilotAction, useCopilotReadable } from "@copilotkit/react-core";
import {
  Filter,
  LayoutDashboard,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  ApprovalCard,
  type WriteConnectionSummary,
} from "@/components/hitl/approval-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  WidgetRenderer,
  type DashboardWidgetItem,
} from "@/components/widgets/widget-renderer";
import {
  DEFAULT_TOKIBI_SHARED_STATE,
  type TokibiSharedState,
} from "@/lib/copilotkit/shared-state";
import {
  applyGlobalFilters,
  type ActiveDashboardFilter,
  type DataRow,
} from "@/lib/dashboard-analytics";
import type { WidgetConfig } from "@/types/database";

export interface DashboardSummaryItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface DatasetOptionItem {
  id: string;
  name: string;
  slug: string;
  columns: string[];
}

interface DashboardBuilderClientProps {
  workspaceSlug: string;
  initialDashboards: DashboardSummaryItem[];
  initialActiveDashboardId: string | null;
  initialWidgets: DashboardWidgetItem[];
  datasets: DatasetOptionItem[];
  initialDatasetRows: Record<string, DataRow[]>;
  writeConnections: WriteConnectionSummary[];
}

export function DashboardBuilderClient({
  workspaceSlug,
  initialDashboards,
  initialActiveDashboardId,
  initialWidgets,
  datasets,
  initialDatasetRows,
  writeConnections,
}: DashboardBuilderClientProps) {
  const [dashboards, setDashboards] = useState<DashboardSummaryItem[]>(initialDashboards);
  const [activeDashboardId, setActiveDashboardId] = useState<string | null>(
    initialActiveDashboardId,
  );
  const [widgets, setWidgets] = useState<DashboardWidgetItem[]>(initialWidgets);
  const [datasetRows, setDatasetRows] = useState<Record<string, DataRow[]>>(initialDatasetRows);

  const [globalFilter, setGlobalFilter] = useState<ActiveDashboardFilter>({
    search: "",
    column: "",
    value: "",
  });

  const [showNewDashboard, setShowNewDashboard] = useState(false);
  const [newDashboardName, setNewDashboardName] = useState("");
  const [showAddWidget, setShowAddWidget] = useState(false);

  // Novo widget form state
  const [widgetTitle, setWidgetTitle] = useState("Novo Widget");
  const [widgetType, setWidgetType] = useState<DashboardWidgetItem["widgetType"]>("bar_chart");
  const [widgetDatasetId, setWidgetDatasetId] = useState<string>(datasets[0]?.id ?? "");
  const [xAxisKey, setXAxisKey] = useState<string>(datasets[0]?.columns[1] ?? "name");
  const [valueKey, setValueKey] = useState<string>(datasets[0]?.columns[0] ?? "id");
  const [aggregation, setAggregation] = useState<"count" | "sum" | "avg" | "min" | "max">("count");
  const [format, setFormat] = useState<"number" | "currency" | "percent">("number");

  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareUrlCopied, setShareUrlCopied] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeDashboard = useMemo(
    () => dashboards.find((d) => d.id === activeDashboardId) ?? null,
    [dashboards, activeDashboardId],
  );

  // AG-UI Shared State sincronizado com o Mastra Agent
  const { setState } = useCoAgent<TokibiSharedState>({
    name: "tokibiAssistant",
    initialState: {
      ...DEFAULT_TOKIBI_SHARED_STATE,
      activeWorkspaceSlug: workspaceSlug,
      activeModule: "dashboards",
      selectedDashboardSlug: activeDashboard?.slug ?? null,
      activeFilters: globalFilter as Record<string, unknown>,
    },
  });

  // Expor contexto vivo do canvas e DataSets para o agente CopilotKit/Mastra
  useCopilotReadable({
    description:
      "Estado atual do Construtor de Dashboards do Tokibi Studio, incluindo widgets no canvas, filtros globais e DataSets disponíveis com suas colunas.",
    value: {
      workspaceSlug,
      activeDashboard,
      widgets: widgets.map((w) => ({
        id: w.id,
        title: w.title,
        widgetType: w.widgetType,
        datasetId: w.datasetId,
        config: w.config,
      })),
      globalFilter,
      availableDatasets: datasets,
      availableWriteConnections: writeConnections,
    },
  });

  async function persistNewWidget(params: {
    title: string;
    widgetType: DashboardWidgetItem["widgetType"];
    datasetId?: string | null;
    config?: WidgetConfig;
  }) {
    if (!activeDashboardId) {
      throw new Error("Crie ou selecione um dashboard antes de adicionar widgets.");
    }

    const res = await fetch(`/api/dashboards/${activeDashboardId}/widgets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: params.title,
        widgetType: params.widgetType,
        datasetId: params.datasetId ?? datasets[0]?.id ?? null,
        config: params.config ?? {},
      }),
    });
    const data = (await res.json()) as { widget?: DashboardWidgetItem; error?: string };
    if (!res.ok || !data.widget) {
      throw new Error(data.error ?? "Não foi possível criar o widget.");
    }

    setWidgets((prev) => [...prev, data.widget!]);

    // Garante que o DataSet vinculado tenha linhas carregadas
    if (data.widget.datasetId && !datasetRows[data.widget.datasetId]) {
      await loadDatasetPreview(data.widget.datasetId, false);
    }

    return data.widget;
  }

  // Generative UI Action 1: Adicionar widget por linguagem natural
  useCopilotAction({
    name: "addDashboardWidget",
    description:
      "Adiciona um novo widget (kpi, bar_chart, line_chart, pie_chart ou data_table) ao dashboard ativo no canvas e persiste no PostgreSQL.",
    parameters: [
      { name: "title", type: "string", description: "Título do widget", required: true },
      {
        name: "widgetType",
        type: "string",
        description: "Tipo: kpi | bar_chart | line_chart | pie_chart | data_table",
        required: true,
      },
      {
        name: "datasetId",
        type: "string",
        description: "UUID do DataSet fonte (use o primeiro disponível se não especificado)",
        required: false,
      },
      {
        name: "xAxisKey",
        type: "string",
        description: "Coluna do eixo X / categoria para gráficos",
        required: false,
      },
      {
        name: "valueKey",
        type: "string",
        description: "Coluna de valor / métrica para KPI ou eixo Y",
        required: false,
      },
      {
        name: "aggregation",
        type: "string",
        description: "Agregação: count | sum | avg | min | max",
        required: false,
      },
    ],
    handler: async ({ title, widgetType: rawType, datasetId, xAxisKey: xKey, valueKey: vKey, aggregation: agg }) => {
      const validTypes = new Set(["kpi", "line_chart", "bar_chart", "pie_chart", "data_table"]);
      const safeType = (
        validTypes.has(rawType) ? rawType : "kpi"
      ) as DashboardWidgetItem["widgetType"];

      const created = await persistNewWidget({
        title,
        widgetType: safeType,
        datasetId: datasetId || datasets[0]?.id || null,
        config: {
          xAxisKey: xKey || undefined,
          valueKey: vKey || undefined,
          aggregation: (agg as WidgetConfig["aggregation"]) || "count",
        },
      });

      return `Widget "${created.title}" (${created.widgetType}) adicionado ao dashboard!`;
    },
    render: ({ status, args }) => (
      <div className="my-2 rounded-md border border-indigo-200 bg-indigo-50/60 p-3 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-indigo-900">
          <Sparkles className="h-3.5 w-3.5" />
          Generative UI — {status === "complete" ? "Widget criado" : "Criando widget..."}
        </div>
        <p className="mt-1 text-indigo-800">
          <strong>{args.title}</strong> ({args.widgetType})
        </p>
      </div>
    ),
  });

  // Generative UI Action 2: Aplicar ou limpar filtros globais via chat
  useCopilotAction({
    name: "setDashboardFilter",
    description:
      "Aplica ou limpa os filtros globais do dashboard ativo (busca textual ou coluna/valor).",
    parameters: [
      { name: "search", type: "string", description: "Texto de busca global", required: false },
      { name: "column", type: "string", description: "Nome da coluna para filtrar", required: false },
      { name: "value", type: "string", description: "Valor esperado na coluna", required: false },
      { name: "clear", type: "boolean", description: "Se true, limpa todos os filtros", required: false },
    ],
    handler: async ({ search, column, value, clear }) => {
      const nextFilter: ActiveDashboardFilter = clear
        ? { search: "", column: "", value: "" }
        : {
            search: search ?? globalFilter.search ?? "",
            column: column ?? globalFilter.column ?? "",
            value: value ?? globalFilter.value ?? "",
          };

      setGlobalFilter(nextFilter);
      setState({
        activeWorkspaceSlug: workspaceSlug,
        activeModule: "dashboards",
        selectedDashboardSlug: activeDashboard?.slug ?? null,
        activeFilters: nextFilter as Record<string, unknown>,
      });

      return clear
        ? "Filtros globais limpos com sucesso."
        : `Filtro global aplicado: ${JSON.stringify(nextFilter)}`;
    },
  });

  // Generative UI Action 3: Remover widget via chat
  useCopilotAction({
    name: "removeDashboardWidget",
    description: "Remove um widget do dashboard ativo pelo título ou ID.",
    parameters: [
      { name: "titleOrId", type: "string", description: "Título ou UUID do widget", required: true },
    ],
    handler: async ({ titleOrId }) => {
      const match = widgets.find(
        (w) =>
          w.id === titleOrId || w.title.toLowerCase().includes(titleOrId.trim().toLowerCase()),
      );
      if (!match) {
        return `Nenhum widget encontrado com "${titleOrId}".`;
      }
      await handleDeleteWidget(match.id);
      return `Widget "${match.title}" removido do dashboard.`;
    },
  });

  // Generative UI Action 4 (HITL): Propor ação de escrita com aprovação humana no chat
  useCopilotAction({
    name: "proposeWriteAction",
    description:
      "Propõe a execução de uma conexão de escrita (POST/PUT/PATCH/DELETE) exibindo um Card de Aprovação Humana (HITL) editável no chat.",
    parameters: [
      {
        name: "connectionId",
        type: "string",
        description: "UUID da conexão de escrita disponível em availableWriteConnections",
        required: true,
      },
      {
        name: "payloadJson",
        type: "string",
        description: "Payload JSON proposto para o body da requisição",
        required: false,
      },
    ],
    renderAndWaitForResponse: ({ args, respond }) => {
      const conn = writeConnections.find((c) => c.id === args.connectionId) ?? writeConnections[0];
      if (!conn) {
        return (
          <div className="my-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            Nenhuma conexão de escrita cadastrada neste workspace.
          </div>
        );
      }

      let parsedPayload: unknown = conn.defaultBody ?? {};
      if (args.payloadJson) {
        try {
          parsedPayload = JSON.parse(args.payloadJson);
        } catch {
          parsedPayload = { raw: args.payloadJson };
        }
      }

      return (
        <div className="my-2">
          <ApprovalCard
            connection={conn}
            initialBody={parsedPayload}
            actorType="agent"
            onCompleted={(res) => {
              respond?.(
                res.decision === "rejected"
                  ? `Ação rejeitada pelo usuário (Audit #${res.auditLog.id}).`
                  : `Ação aprovada (${res.decision}) e executada com HTTP ${res.response?.status ?? 200} (Audit #${res.auditLog.id}).`,
              );
            }}
          />
        </div>
      );
    },
  });

  async function loadDatasetPreview(datasetId: string, forceRefresh = false) {
    const res = await fetch(`/api/datasets/${datasetId}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ forceRefresh }),
    });
    if (res.ok) {
      const data = (await res.json()) as { rows?: DataRow[] };
      if (Array.isArray(data.rows)) {
        setDatasetRows((prev) => ({ ...prev, [datasetId]: data.rows! }));
      }
    }
  }

  async function handleSelectDashboard(dashboardId: string) {
    setActiveDashboardId(dashboardId);
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/dashboards/${dashboardId}`, { cache: "no-store" });
      const data = (await res.json()) as {
        dashboard?: DashboardSummaryItem;
        widgets?: DashboardWidgetItem[];
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error ?? "Erro ao carregar dashboard.");
        return;
      }
      setWidgets(data.widgets ?? []);
      setState({
        activeWorkspaceSlug: workspaceSlug,
        activeModule: "dashboards",
        selectedDashboardSlug: data.dashboard?.slug ?? null,
        activeFilters: globalFilter as Record<string, unknown>,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateDashboard(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newDashboardName.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/dashboards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newDashboardName.trim() }),
      });
      const data = (await res.json()) as { dashboard?: DashboardSummaryItem; error?: string };
      if (!res.ok || !data.dashboard) {
        setErrorMsg(data.error ?? "Erro ao criar dashboard.");
        return;
      }
      setDashboards((prev) => [data.dashboard!, ...prev]);
      setActiveDashboardId(data.dashboard.id);
      setWidgets([]);
      setNewDashboardName("");
      setShowNewDashboard(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDashboard() {
    if (!activeDashboardId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/dashboards/${activeDashboardId}`, { method: "DELETE" });
      if (res.ok) {
        const remaining = dashboards.filter((d) => d.id !== activeDashboardId);
        setDashboards(remaining);
        const nextId = remaining[0]?.id ?? null;
        setActiveDashboardId(nextId);
        if (nextId) {
          await handleSelectDashboard(nextId);
        } else {
          setWidgets([]);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleManualAddWidget(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await persistNewWidget({
        title: widgetTitle,
        widgetType,
        datasetId: widgetDatasetId || null,
        config: {
          xAxisKey: xAxisKey || undefined,
          valueKey: valueKey || undefined,
          aggregation,
          format,
        },
      });
      setShowAddWidget(false);
      setWidgetTitle("Novo Widget");
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Erro ao adicionar widget.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResizeWidget(widget: DashboardWidgetItem) {
    if (!activeDashboardId) return;
    const nextWidth = widget.position.w === 4 ? 6 : widget.position.w === 6 ? 12 : 4;
    const nextPosition = { ...widget.position, w: nextWidth };

    setWidgets((prev) =>
      prev.map((w) => (w.id === widget.id ? { ...w, position: nextPosition } : w)),
    );

    await fetch(`/api/dashboards/${activeDashboardId}/widgets/${widget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ position: nextPosition }),
    });
  }

  async function handleReorderWidgets(sourceWidgetId: string, targetWidgetId: string) {
    if (!activeDashboardId || sourceWidgetId === targetWidgetId) return;
    const fromIdx = widgets.findIndex((w) => w.id === sourceWidgetId);
    const toIdx = widgets.findIndex((w) => w.id === targetWidgetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const reordered = [...widgets];
    const [moved] = reordered.splice(fromIdx, 1);
    if (!moved) return;
    reordered.splice(toIdx, 0, moved);

    const updated = reordered.map((w, idx) => ({
      ...w,
      position: { ...w.position, y: idx },
    }));
    setWidgets(updated);

    await Promise.all(
      updated.map((w) =>
        fetch(`/api/dashboards/${activeDashboardId}/widgets/${w.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ position: w.position }),
        }),
      ),
    );
  }

  function handleCrossFilter(column: string, value: string) {
    setGlobalFilter((prev) => {
      if (
        prev.column?.toLowerCase() === column.toLowerCase() &&
        prev.value?.toLowerCase() === value.toLowerCase()
      ) {
        return { search: prev.search, column: "", value: "" };
      }
      return { ...prev, column, value };
    });
  }

  async function handleDeleteWidget(widgetId: string) {
    if (!activeDashboardId) return;
    setWidgets((prev) => prev.filter((w) => w.id !== widgetId));
    await fetch(`/api/dashboards/${activeDashboardId}/widgets/${widgetId}`, {
      method: "DELETE",
    });
  }

  async function handleShareDashboard() {
    if (!activeDashboardId) return;
    setSharing(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/dashboards/${activeDashboardId}/share`, { method: "POST" });
      const data = (await res.json()) as { sharePath?: string; error?: string };
      if (!res.ok || !data.sharePath) {
        setErrorMsg(data.error ?? "Não foi possível gerar link de compartilhamento.");
        return;
      }
      const fullUrl = `${window.location.origin}${data.sharePath}`;
      await navigator.clipboard?.writeText(fullUrl).catch(() => {});
      setShareUrlCopied(fullUrl);
    } finally {
      setSharing(false);
    }
  }

  async function handleRefreshAllDatasets() {
    setRefreshing(true);
    try {
      const uniqueIds = [
        ...new Set(widgets.map((w) => w.datasetId).filter((id): id is string => Boolean(id))),
      ];
      await Promise.all(uniqueIds.map((id) => loadDatasetPreview(id, true)));
    } finally {
      setRefreshing(false);
    }
  }

  const datasetMap = useMemo(() => {
    const map = new Map<string, DatasetOptionItem>();
    for (const ds of datasets) map.set(ds.id, ds);
    return map;
  }, [datasets]);

  const selectedDatasetColumns = datasetMap.get(widgetDatasetId)?.columns ?? [];

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar superior de Dashboards & Filtros Globais */}
      <Card>
        <CardContent className="flex flex-col gap-3 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <LayoutDashboard className="h-4 w-4 text-primary" />
              <select
                value={activeDashboardId ?? ""}
                disabled={busy || dashboards.length === 0}
                onChange={(e) => void handleSelectDashboard(e.target.value)}
                className="h-9 rounded-md border border-border bg-background px-3 text-xs font-medium"
              >
                {dashboards.length === 0 ? (
                  <option value="">Nenhum dashboard</option>
                ) : (
                  dashboards.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.slug})
                    </option>
                  ))
                )}
              </select>

              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowNewDashboard((v) => !v)}
              >
                <Plus className="h-3.5 w-3.5" />
                Novo Dashboard
              </Button>

              {activeDashboardId ? (
                <Button
                  size="icon"
                  variant="ghost"
                  title="Excluir dashboard"
                  onClick={() => void handleDeleteDashboard()}
                >
                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                </Button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={refreshing}
                onClick={() => void handleRefreshAllDatasets()}
              >
                {refreshing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Atualizar Dados
              </Button>

              <Button
                size="sm"
                variant="outline"
                disabled={!activeDashboardId || sharing}
                onClick={() => void handleShareDashboard()}
              >
                {sharing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                Compartilhar
              </Button>

              <Button
                size="sm"
                disabled={!activeDashboardId}
                onClick={() => setShowAddWidget((v) => !v)}
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar Widget
              </Button>
            </div>
          </div>

          {shareUrlCopied ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
              <span className="truncate">
                Link somente-leitura (7 dias) copiado:{" "}
                <a href={shareUrlCopied} target="_blank" rel="noreferrer" className="underline">
                  {shareUrlCopied}
                </a>
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 text-[11px]"
                onClick={() => setShareUrlCopied(null)}
              >
                Fechar
              </Button>
            </div>
          ) : null}

          {showNewDashboard ? (
            <form
              onSubmit={(e) => void handleCreateDashboard(e)}
              className="flex flex-wrap items-center gap-2 border-t border-border pt-3"
            >
              <input
                type="text"
                required
                minLength={2}
                value={newDashboardName}
                onChange={(e) => setNewDashboardName(e.target.value)}
                placeholder="Nome do novo dashboard..."
                className="h-8 flex-1 min-w-52 rounded-md border border-border bg-background px-2.5 text-xs"
              />
              <Button type="submit" size="sm" disabled={busy}>
                Criar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowNewDashboard(false)}
              >
                Cancelar
              </Button>
            </form>
          ) : null}

          {/* Barra de Filtros Globais */}
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <Filter className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs font-medium text-muted-foreground">Filtros Globais:</span>
            <div className="relative flex-1 min-w-44">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <input
                type="text"
                value={globalFilter.search ?? ""}
                onChange={(e) =>
                  setGlobalFilter((prev) => ({ ...prev, search: e.target.value }))
                }
                placeholder="Buscar em todos os widgets..."
                className="h-8 w-full rounded-md border border-border bg-background pr-3 pl-8 text-xs"
              />
            </div>
            <input
              type="text"
              value={globalFilter.column ?? ""}
              onChange={(e) => setGlobalFilter((prev) => ({ ...prev, column: e.target.value }))}
              placeholder="Coluna (ex: email)"
              className="h-8 w-36 rounded-md border border-border bg-background px-2.5 text-xs"
            />
            <input
              type="text"
              value={globalFilter.value ?? ""}
              onChange={(e) => setGlobalFilter((prev) => ({ ...prev, value: e.target.value }))}
              placeholder="Contém valor..."
              className="h-8 w-36 rounded-md border border-border bg-background px-2.5 text-xs"
            />
            {(globalFilter.search || globalFilter.column || globalFilter.value) ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setGlobalFilter({ search: "", column: "", value: "" })}
              >
                <X className="h-3.5 w-3.5" />
                Limpar
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Formulário Manual de Novo Widget */}
      {showAddWidget ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Adicionar Widget ao Canvas</CardTitle>
            <CardDescription>
              Você também pode pedir ao <strong>Tokibi Assistant</strong> no chat lateral para criar
              ou filtrar widgets em linguagem natural.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => void handleManualAddWidget(e)}
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">Título</label>
                <input
                  type="text"
                  required
                  value={widgetTitle}
                  onChange={(e) => setWidgetTitle(e.target.value)}
                  className="h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">Tipo de Widget</label>
                <select
                  value={widgetType}
                  onChange={(e) =>
                    setWidgetType(e.target.value as DashboardWidgetItem["widgetType"])
                  }
                  className="h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                >
                  <option value="kpi">KPI Card</option>
                  <option value="bar_chart">Gráfico de Barras</option>
                  <option value="line_chart">Gráfico de Linha</option>
                  <option value="pie_chart">Gráfico de Pizza</option>
                  <option value="data_table">Tabela Interativa</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">DataSet Fonte</label>
                <select
                  value={widgetDatasetId}
                  onChange={(e) => setWidgetDatasetId(e.target.value)}
                  className="h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                >
                  {datasets.length === 0 ? (
                    <option value="">Crie um DataSet primeiro</option>
                  ) : (
                    datasets.map((ds) => (
                      <option key={ds.id} value={ds.id}>
                        {ds.name} ({ds.slug})
                      </option>
                    ))
                  )}
                </select>
              </div>

              {widgetType !== "kpi" && widgetType !== "data_table" ? (
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium">Eixo X / Categoria</label>
                  <input
                    type="text"
                    value={xAxisKey}
                    onChange={(e) => setXAxisKey(e.target.value)}
                    placeholder={selectedDatasetColumns[1] ?? "name"}
                    className="h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                  />
                </div>
              ) : null}

              {widgetType !== "data_table" ? (
                <>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium">Coluna de Valor / Métrica</label>
                    <input
                      type="text"
                      value={valueKey}
                      onChange={(e) => setValueKey(e.target.value)}
                      placeholder={selectedDatasetColumns[0] ?? "id"}
                      className="h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium">Agregação & Formato</label>
                    <div className="flex gap-2">
                      <select
                        value={aggregation}
                        onChange={(e) =>
                          setAggregation(
                            e.target.value as "count" | "sum" | "avg" | "min" | "max",
                          )
                        }
                        className="h-8 flex-1 rounded-md border border-border bg-background px-2 text-xs"
                      >
                        <option value="count">count</option>
                        <option value="sum">sum</option>
                        <option value="avg">avg</option>
                        <option value="min">min</option>
                        <option value="max">max</option>
                      </select>
                      <select
                        value={format}
                        onChange={(e) =>
                          setFormat(e.target.value as "number" | "currency" | "percent")
                        }
                        className="h-8 flex-1 rounded-md border border-border bg-background px-2 text-xs"
                      >
                        <option value="number">Número</option>
                        <option value="currency">R$ (BRL)</option>
                        <option value="percent">%</option>
                      </select>
                    </div>
                  </div>
                </>
              ) : null}

              <div className="sm:col-span-2 lg:col-span-3 flex gap-2 pt-1">
                <Button type="submit" size="sm" disabled={busy}>
                  Adicionar ao Canvas
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowAddWidget(false)}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {errorMsg ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </p>
      ) : null}

      {/* Canvas Responsivo de 12 Colunas */}
      {widgets.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Badge variant="outline">Canvas vazio</Badge>
            <p className="text-sm font-medium">Nenhum widget neste dashboard ainda.</p>
            <p className="max-w-md text-xs text-muted-foreground">
              Clique em <strong>Adicionar Widget</strong> acima ou abra o{" "}
              <strong>Tokibi Assistant</strong> na lateral e peça: &ldquo;Adicione um KPI de total
              de usuários e uma tabela interativa&rdquo;.
            </p>
          </CardContent>
        </Card>
      ) : (
        <section className="grid grid-cols-12 gap-4">
          {widgets.map((widget) => {
            const rawRows = widget.datasetId ? (datasetRows[widget.datasetId] ?? []) : [];
            const filteredRows = applyGlobalFilters(rawRows, globalFilter);
            const dsName = widget.datasetId ? datasetMap.get(widget.datasetId)?.name : undefined;

            return (
              <WidgetRenderer
                key={widget.id}
                widget={widget}
                rows={filteredRows}
                datasetName={dsName}
                writeConnections={writeConnections}
                activeFilterValue={globalFilter.value}
                onCrossFilter={handleCrossFilter}
                onReorderDrop={(src, dst) => void handleReorderWidgets(src, dst)}
                onResize={(w) => void handleResizeWidget(w)}
                onDelete={(id) => void handleDeleteWidget(id)}
              />
            );
          })}
        </section>
      )}
    </div>
  );
}
