"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Database,
  LayoutDashboard,
  Loader2,
  Pin,
  Sparkles,
  Table2,
  Workflow,
  XCircle,
  Clock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  buildWidgetPayloadFromDatasetTool,
  parseAutomationRunResult,
  parseToolResult,
} from "@/lib/generative-ui";

interface DatasetResultCardProps {
  toolName: string;
  status: string;
  result: unknown;
}

export function DatasetResultCard({ toolName, status, result }: DatasetResultCardProps) {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<"chart" | "table">("chart");
  const [pinning, setPinning] = useState(false);
  const [pinnedInfo, setPinnedInfo] = useState<{ dashboardName: string } | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  if (status !== "complete") {
    return (
      <div className="my-2 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
        Consultando DataSet ({toolName.replace(/^dataset_read_/, "")})...
      </div>
    );
  }

  const preview = buildWidgetPayloadFromDatasetTool(toolName, result);
  if (!preview) return null;

  async function handlePinToDashboard() {
    if (!preview) return;
    setPinning(true);
    setPinError(null);
    try {
      const listRes = await fetch("/api/dashboards");
      if (!listRes.ok) {
        setPinError("Não foi possível carregar os dashboards do workspace.");
        return;
      }
      const listData = (await listRes.json()) as {
        dashboards?: Array<{ id: string; name: string }>;
      };

      let targetDashboard = listData.dashboards?.[0];
      if (!targetDashboard) {
        const createRes = await fetch("/api/dashboards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Painel Generative UI" }),
        });
        if (!createRes.ok) {
          setPinError("Erro ao criar dashboard padrão.");
          return;
        }
        const createdJson = (await createRes.json()) as {
          dashboard?: { id: string; name: string };
        };
        targetDashboard = createdJson.dashboard;
      }

      if (!targetDashboard) {
        setPinError("Nenhum dashboard disponível para fixar o widget.");
        return;
      }

      const widgetPayload = {
        ...preview.suggestedWidget,
        widgetType:
          preview.metricValue !== undefined
            ? "kpi"
            : viewMode === "chart"
              ? "bar_chart"
              : "data_table",
      };

      const widgetRes = await fetch(`/api/dashboards/${targetDashboard.id}/widgets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(widgetPayload),
      });

      if (!widgetRes.ok) {
        setPinError("Falha ao salvar widget no dashboard.");
        return;
      }

      setPinnedInfo({ dashboardName: targetDashboard.name });
      router.refresh();
    } catch {
      setPinError("Erro de rede ao fixar widget.");
    } finally {
      setPinning(false);
    }
  }

  return (
    <div className="my-2 rounded-lg border border-border bg-card p-3 text-xs shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <Database className="h-3.5 w-3.5 text-primary" />
          <span>{preview.datasetName}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant="secondary" className="text-[10px]">
            {preview.totalRows} reg.
          </Badge>
          <Badge variant="outline" className="text-[10px]">
            {preview.fromCache ? "cache" : "live"}
          </Badge>
        </div>
      </div>

      {preview.metricValue !== undefined ? (
        <div className="mt-2 rounded-md bg-muted/40 px-3 py-2">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Métrica calculada
          </p>
          <p className="text-xl font-bold text-foreground">
            {preview.metricValue.toLocaleString("pt-BR")}
          </p>
        </div>
      ) : null}

      {preview.rows.length > 0 && preview.columns.length > 0 ? (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => setViewMode("chart")}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                viewMode === "chart"
                  ? "bg-indigo-600 text-white"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              <BarChart3 className="h-3 w-3" />
              Gráfico
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                viewMode === "table"
                  ? "bg-indigo-600 text-white"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              <Table2 className="h-3 w-3" />
              Tabela
            </button>
          </div>

          {viewMode === "chart" ? (
            <div className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/30 p-2">
              {(() => {
                const labelKey = preview.suggestedWidget.config.xAxisKey ?? preview.columns[0]!;
                const valKey = preview.suggestedWidget.config.valueKey ?? preview.columns[0]!;
                const bars = preview.rows.map((row, idx) => {
                  const rawNum = Number(row[valKey]);
                  return {
                    label: String(row[labelKey] ?? `#${idx + 1}`),
                    value: Number.isFinite(rawNum) ? Math.abs(rawNum) : idx + 1,
                  };
                });
                const maxVal = Math.max(...bars.map((b) => b.value), 1);
                return bars.map((bar, idx) => (
                  <div key={`${bar.label}-${idx}`} className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="max-w-36 truncate font-medium text-foreground">
                        {bar.label}
                      </span>
                      <span className="font-mono text-muted-foreground">{bar.value}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
                        style={{ width: `${Math.max(8, Math.round((bar.value / maxVal) * 100))}%` }}
                      />
                    </div>
                  </div>
                ));
              })()}
            </div>
          ) : (
            <div className="max-h-40 overflow-auto rounded border border-border">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="bg-muted/60">
                  <tr>
                    {preview.columns.slice(0, 4).map((col) => (
                      <th key={col} className="px-2 py-1 font-medium text-muted-foreground">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row, idx) => (
                    <tr key={idx} className="border-t border-border">
                      {preview.columns.slice(0, 4).map((col) => (
                        <td key={col} className="max-w-28 truncate px-2 py-1 text-foreground">
                          {typeof row[col] === "object" && row[col] !== null
                            ? JSON.stringify(row[col])
                            : String(row[col] ?? "—")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        {pinnedInfo ? (
          <div className="flex items-center gap-1.5 text-emerald-600">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Fixado em &ldquo;{pinnedInfo.dashboardName}&rdquo;</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-[11px]"
              onClick={() => router.push("/dashboards")}
            >
              Abrir <ArrowUpRight className="h-3 w-3" />
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-[11px]"
            disabled={pinning}
            onClick={() => void handlePinToDashboard()}
          >
            {pinning ? <Loader2 className="h-3 w-3 animate-spin" /> : <Pin className="h-3 w-3" />}
            Fixar no Dashboard
          </Button>
        )}
        {pinError ? <span className="text-[11px] text-destructive">{pinError}</span> : null}
      </div>
    </div>
  );
}

interface CreatedResourceCardProps {
  kind: "dashboard" | "widget" | "automation";
  status: string;
  result: unknown;
}

export function CreatedResourceCard({ kind, status, result }: CreatedResourceCardProps) {
  const router = useRouter();

  if (status !== "complete") {
    const loadingText =
      kind === "dashboard"
        ? "Criando dashboard no PostgreSQL..."
        : kind === "widget"
          ? "Adicionando widget ao dashboard..."
          : "Salvando automação multi-etapas...";
    return (
      <div className="my-2 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
        {loadingText}
      </div>
    );
  }

  const parsed = parseToolResult(result);
  if (!parsed || parsed.created !== true) return null;

  const title =
    typeof parsed.name === "string"
      ? parsed.name
      : typeof parsed.title === "string"
        ? parsed.title
        : "Recurso criado";

  const targetUrl = typeof parsed.url === "string" ? parsed.url : "/dashboards";
  const widgetsCount = Array.isArray(parsed.widgetsCreated) ? parsed.widgetsCreated.length : 0;
  const stepsCount = typeof parsed.stepsCount === "number" ? parsed.stepsCount : 0;

  return (
    <div className="my-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          {kind === "automation" ? (
            <Workflow className="h-4 w-4 text-emerald-700" />
          ) : (
            <LayoutDashboard className="h-4 w-4 text-emerald-700" />
          )}
          <div>
            <p className="font-semibold text-emerald-950">{title}</p>
            <p className="text-[11px] text-emerald-800">
              {kind === "dashboard"
                ? `Dashboard salvo${widgetsCount > 0 ? ` com ${widgetsCount} widget(s)` : ""}.`
                : kind === "widget"
                  ? `Widget (${String(parsed.widgetType ?? "kpi")}) adicionado ao dashboard.`
                  : `Automação criada (${String(parsed.triggerType ?? "manual")} · ${stepsCount} etapas).`}
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 border-emerald-300 bg-white text-[11px] text-emerald-900 hover:bg-emerald-100"
          onClick={() => {
            router.push(targetUrl);
            router.refresh();
          }}
        >
          Abrir
          <ArrowUpRight className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

interface AutomationRunCardProps {
  status: string;
  result: unknown;
}

export function AutomationRunCard({ status, result }: AutomationRunCardProps) {
  const router = useRouter();

  if (status !== "complete") {
    return (
      <div className="my-2 rounded-lg border border-border bg-muted/40 p-3 text-xs">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          Executando workflow multi-etapas (CoAgents)...
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Aguardando conclusão das etapas e registro na trilha de auditoria.
        </p>
      </div>
    );
  }

  const run = parseAutomationRunResult(result);
  if (!run) return null;

  const isSuccess = run.status === "succeeded";
  const isWaiting = run.status === "waiting_hitl";

  return (
    <div
      className={`my-2 rounded-lg border p-3 text-xs ${
        isSuccess
          ? "border-emerald-200 bg-emerald-50/40"
          : isWaiting
            ? "border-amber-300 bg-amber-50/40"
            : "border-destructive/40 bg-destructive/5"
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          <span>{run.automationName}</span>
        </div>
        <Badge
          variant={isSuccess ? "secondary" : "outline"}
          className={`text-[10px] ${
            isSuccess || isWaiting ? "" : "border-destructive/40 text-destructive"
          }`}
        >
          {isWaiting ? "aguardando aprovação" : run.status}
        </Badge>
      </div>

      {run.stepsState.length > 0 ? (
        <div className="mt-2 space-y-1.5">
          {run.stepsState.map((step) => (
            <div
              key={step.stepId}
              className="flex items-start justify-between gap-2 rounded bg-background/80 px-2 py-1.5"
            >
              <div className="flex items-start gap-1.5">
                {step.status === "succeeded" ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                ) : step.status === "failed" ? (
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
                ) : step.status === "running" ? (
                  <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
                ) : (
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                )}
                <div>
                  <p className="font-medium text-foreground">{step.name}</p>
                  {step.summary ? (
                    <p className="text-[11px] text-muted-foreground">{step.summary}</p>
                  ) : null}
                  {step.error ? <p className="text-[11px] text-destructive">{step.error}</p> : null}
                </div>
              </div>
              <Badge variant="outline" className="shrink-0 text-[10px]">
                {step.status}
              </Badge>
            </div>
          ))}
        </div>
      ) : null}

      {run.errorMessage ? (
        <p className="mt-2 text-[11px] text-destructive">{run.errorMessage}</p>
      ) : null}

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="text-[10px] text-muted-foreground">
          {run.runId ? `Run #${run.runId.slice(0, 8)}` : "Workflow"}
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-[11px]"
          onClick={() => router.push(run.url)}
        >
          {isWaiting ? "Aprovar em Automações" : "Ver em Automações"}{" "}
          <ArrowUpRight className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

/** Mostra no chat o que o assistente guardou, para nada entrar na memória sem a pessoa ver. */
export function MemoryCard({ status, result }: { status: string; result: unknown }) {
  const router = useRouter();
  if (status !== "complete") return null;
  const data = parseToolResult(result);
  if (!data) return null;
  const saved = data.saved === true;

  return (
    <div className="my-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs">
      <span className={saved ? "" : "text-destructive"}>
        {saved
          ? `Guardado na memória: ${String(data.content)}`
          : String(data.error ?? "Não foi possível guardar.")}
      </span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-6 px-2 text-[11px]"
        onClick={() => router.push("/memory")}
      >
        Ver memória <ArrowUpRight className="h-3 w-3" />
      </Button>
    </div>
  );
}
