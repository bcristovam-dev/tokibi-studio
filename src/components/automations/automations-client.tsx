"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  Plus,
  Save,
  SkipForward,
  Trash2,
  Webhook,
  Workflow,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  AutomationStepState,
  PendingAutomationApproval,
  WorkflowDefinition,
  WorkflowStepDefinition,
} from "@/types/database";

export interface AutomationItem {
  id: string;
  name: string;
  description: string | null;
  triggerType: "manual" | "cron" | "webhook";
  cronExpression: string | null;
  workflowDefinition: WorkflowDefinition;
  isActive: boolean;
}

export interface AutomationRunItem {
  id: string;
  status: string;
  triggeredBy: string;
  stepsState: AutomationStepState[];
  outputSummary: Record<string, unknown> | null;
  errorMessage: string | null;
  startedAt: string | Date;
  finishedAt: string | Date | null;
}

interface ResourceOption {
  id: string;
  name: string;
  extra?: string;
}

interface AutomationsClientProps {
  initialAutomations: AutomationItem[];
  initialRuns: AutomationRunItem[];
  datasets: ResourceOption[];
  connections: ResourceOption[];
}

interface LiveStreamEvent {
  runId?: string;
  status: "running" | "waiting_hitl" | "succeeded" | "failed";
  stepsState?: AutomationStepState[];
  outputSummary?: Record<string, unknown>;
  errorMessage?: string;
}

function StepStatusIcon({ status }: { status: AutomationStepState["status"] }) {
  if (status === "running") return <Loader2 className="h-4 w-4 animate-spin text-blue-600" />;
  if (status === "succeeded") return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
  if (status === "failed") return <XCircle className="h-4 w-4 text-destructive" />;
  if (status === "skipped") return <SkipForward className="h-4 w-4 text-muted-foreground" />;
  return <Clock className="h-4 w-4 text-muted-foreground" />;
}

export function AutomationsClient({
  initialAutomations,
  initialRuns,
  datasets,
  connections,
}: AutomationsClientProps) {
  const [automations, setAutomations] = useState<AutomationItem[]>(initialAutomations);
  const [runs, setRuns] = useState<AutomationRunItem[]>(initialRuns);

  const first = initialAutomations[0] ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(first?.id ?? null);
  const [name, setName] = useState(first?.name ?? "Pipeline de Monitoramento");
  const [description, setDescription] = useState(
    first?.description ?? "Lê um DataSet, valida condição e gera resumo analítico.",
  );
  const [triggerType, setTriggerType] = useState<"manual" | "cron" | "webhook">(
    first?.triggerType ?? "manual",
  );
  const [cronExpression, setCronExpression] = useState(first?.cronExpression ?? "*/15 * * * *");
  const [isActive, setIsActive] = useState(first?.isActive ?? true);
  const [steps, setSteps] = useState<WorkflowStepDefinition[]>(
    first?.workflowDefinition.steps ?? [
      {
        id: "step-1",
        name: "Consultar DataSet",
        type: "dataset_read",
        targetId: datasets[0]?.id ?? "",
        config: { forceRefresh: false },
      },
      {
        id: "step-2",
        name: "Validar mínimo de registros",
        type: "condition",
        config: { minRows: 1 },
      },
      {
        id: "step-3",
        name: "Síntese Analítica IA",
        type: "llm_transform",
        config: { prompt: "Resuma os principais indicadores dos registros coletados." },
      },
    ],
  );

  const [busy, setBusy] = useState(false);
  const [decidingRunId, setDecidingRunId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [liveProgress, setLiveProgress] = useState<LiveStreamEvent | null>(null);
  const [newWebhookSecret, setNewWebhookSecret] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function selectAutomation(item: AutomationItem) {
    setSelectedId(item.id);
    setName(item.name);
    setDescription(item.description ?? "");
    setTriggerType(item.triggerType);
    setCronExpression(item.cronExpression ?? "*/15 * * * *");
    setIsActive(item.isActive);
    setSteps(item.workflowDefinition.steps);
    setLiveProgress(null);
    setNewWebhookSecret(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    const res = await fetch(`/api/automations/${item.id}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { runs?: AutomationRunItem[] };
      setRuns(data.runs ?? []);
    }
  }

  function handleNewAutomation() {
    setSelectedId(null);
    setName("Nova Automação");
    setDescription("");
    setTriggerType("manual");
    setCronExpression("*/15 * * * *");
    setIsActive(true);
    setSteps([
      {
        id: `step-${Date.now()}`,
        name: "Ler DataSet",
        type: "dataset_read",
        targetId: datasets[0]?.id ?? "",
        config: {},
      },
    ]);
    setRuns([]);
    setLiveProgress(null);
    setNewWebhookSecret(null);
    setErrorMsg(null);
    setSuccessMsg(null);
  }

  function addStep(type: WorkflowStepDefinition["type"]) {
    const id = `step-${Date.now()}-${steps.length + 1}`;
    const defaults: Record<WorkflowStepDefinition["type"], WorkflowStepDefinition> = {
      dataset_read: {
        id,
        name: "Consultar DataSet",
        type: "dataset_read",
        targetId: datasets[0]?.id ?? "",
        config: { forceRefresh: false },
      },
      condition: {
        id,
        name: "Condição (mín. linhas)",
        type: "condition",
        config: { minRows: 1 },
      },
      api_call: {
        id,
        name: "Chamar API",
        type: "api_call",
        targetId: connections[0]?.id ?? "",
        config: {},
      },
      llm_transform: {
        id,
        name: "Síntese IA",
        type: "llm_transform",
        config: { prompt: "Resuma o resultado das etapas anteriores." },
      },
      notify: {
        id,
        name: "Notificar Webhook (Discord/Slack)",
        type: "notify",
        config: {
          webhookUrl: "",
          message: "Resumo automático do Tokibi Studio",
        },
      },
    };
    setSteps((prev) => [...prev, defaults[type]]);
  }

  async function handleSave() {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setNewWebhookSecret(null);

    try {
      const endpoint = selectedId ? `/api/automations/${selectedId}` : "/api/automations";
      const method = selectedId ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: description || null,
          triggerType,
          cronExpression: triggerType === "cron" ? cronExpression : null,
          isActive,
          workflowDefinition: { version: 1, steps },
        }),
      });
      const data = (await res.json()) as {
        automation?: AutomationItem;
        plainWebhookSecret?: string | null;
        error?: string;
      };
      if (!res.ok || !data.automation) {
        setErrorMsg(data.error ?? "Erro ao salvar automação.");
        return;
      }

      const saved = data.automation;
      setSelectedId(saved.id);
      setAutomations((prev) => {
        const exists = prev.some((a) => a.id === saved.id);
        return exists ? prev.map((a) => (a.id === saved.id ? saved : a)) : [saved, ...prev];
      });
      if (data.plainWebhookSecret) {
        setNewWebhookSecret(data.plainWebhookSecret);
      }
      setSuccessMsg("Automação salva com sucesso!");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!selectedId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/automations/${selectedId}`, { method: "DELETE" });
      if (res.ok) {
        setAutomations((prev) => prev.filter((a) => a.id !== selectedId));
        handleNewAutomation();
      }
    } finally {
      setBusy(false);
    }
  }

  /** Aprova ou rejeita a escrita pendente e recarrega o histórico. */
  async function handleDecision(runId: string, decision: "approved" | "rejected") {
    setDecidingRunId(runId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/automations/runs/${runId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        run?: AutomationRunItem;
        error?: string;
      };
      if (!res.ok || !data.run) {
        setErrorMsg(data.error ?? "Não foi possível registrar a decisão.");
        return;
      }
      const updated = data.run;
      setRuns((prev) => prev.map((run) => (run.id === updated.id ? updated : run)));
      setLiveProgress(null);
      if (updated.status === "failed") {
        setErrorMsg(updated.errorMessage ?? "A execução falhou depois da aprovação.");
      } else {
        setSuccessMsg(decision === "approved" ? "Escrita aprovada." : "Escrita rejeitada.");
      }
    } finally {
      setDecidingRunId(null);
    }
  }

  async function handleRunNow() {
    if (!selectedId) {
      setErrorMsg("Salve a automação antes de executar.");
      return;
    }

    setRunning(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setLiveProgress({
      status: "running",
      stepsState: steps.map((s) => ({ stepId: s.id, name: s.name, status: "pending" })),
    });

    try {
      const res = await fetch(`/api/automations/${selectedId}/run`, {
        method: "POST",
      });

      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(err.error ?? "Falha ao iniciar execução.");
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const chunk of events) {
          const line = chunk.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const parsed = JSON.parse(line.slice(5).trim()) as LiveStreamEvent;
            setLiveProgress(parsed);
          } catch {
            // Ignora frame incompleto
          }
        }
      }

      // Recarrega histórico persistido
      const histRes = await fetch(`/api/automations/${selectedId}`, { cache: "no-store" });
      if (histRes.ok) {
        const data = (await histRes.json()) as { runs?: AutomationRunItem[] };
        setRuns(data.runs ?? []);
      }
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      {/* Sidebar esquerda */}
      <Card className="h-fit">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Automações ({automations.length})</CardTitle>
            <Button size="sm" onClick={handleNewAutomation}>
              <Plus className="h-3.5 w-3.5" />
              Nova
            </Button>
          </div>
          <CardDescription className="text-xs">
            Workflows multi-etapas com progresso ao vivo (CoAgents) e triggers Cron/Webhook.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          {automations.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nenhuma automação salva. Configure as etapas ao lado e clique em Salvar!
            </p>
          ) : (
            automations.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void selectAutomation(item)}
                className={`flex flex-col gap-1 rounded-md border px-3 py-2 text-left transition-colors ${
                  selectedId === item.id
                    ? "border-primary bg-muted"
                    : "border-transparent hover:bg-muted/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium">{item.name}</span>
                  <Badge variant={item.isActive ? "secondary" : "outline"} className="text-[10px]">
                    {item.triggerType}
                  </Badge>
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {item.workflowDefinition.steps.length} etapas ·{" "}
                  {item.isActive ? "Ativa" : "Pausada"}
                </span>
              </button>
            ))
          )}
        </CardContent>
      </Card>

      {/* Área principal */}
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Workflow className="h-4 w-4" />
                {selectedId ? `Workflow: ${name}` : "Criar Novo Workflow Multi-Etapas"}
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="default"
                  disabled={!selectedId || running}
                  onClick={() => void handleRunNow()}
                >
                  {running ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  Executar Agora
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void handleSave()}
                >
                  <Save className="h-3.5 w-3.5" />
                  Salvar
                </Button>
                {selectedId ? (
                  <Button
                    size="icon"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void handleDelete()}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                ) : null}
              </div>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">Nome</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-xs"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">Gatilho (Trigger)</label>
                <select
                  value={triggerType}
                  onChange={(e) => setTriggerType(e.target.value as "manual" | "cron" | "webhook")}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-xs"
                >
                  <option value="manual">Manual (UI / API)</option>
                  <option value="cron">Agendado (Cron)</option>
                  <option value="webhook">Webhook Externo</option>
                </select>
              </div>

              {triggerType === "cron" ? (
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium">Expressão Cron (5 campos)</label>
                  <input
                    type="text"
                    value={cronExpression}
                    onChange={(e) => setCronExpression(e.target.value)}
                    placeholder="*/15 * * * *"
                    className="h-9 rounded-md border border-border bg-background px-2.5 font-mono text-xs"
                  />
                </div>
              ) : (
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                    />
                    Automação Ativa
                  </label>
                </div>
              )}
            </div>

            {triggerType === "webhook" && selectedId ? (
              <div className="flex flex-col gap-1 rounded-md border border-border bg-muted/40 p-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Webhook className="h-3.5 w-3.5" />
                  Endpoint Webhook: <code>POST /api/webhooks/{selectedId}</code>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Envie o header <code>x-tokibi-webhook-secret</code> com o segredo gerado.
                </span>
                {newWebhookSecret ? (
                  <p className="mt-1 rounded bg-amber-100 px-2 py-1 font-mono text-[11px] text-amber-950">
                    Segredo (salve agora, exibido uma única vez): {newWebhookSecret}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Construtor de Etapas */}
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold">Etapas do Workflow ({steps.length})</span>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => addStep("dataset_read")}>
                    + DataSet
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => addStep("condition")}>
                    + Condição
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => addStep("api_call")}>
                    + API Call
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => addStep("llm_transform")}>
                    + Síntese IA
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => addStep("notify")}>
                    + Notificar
                  </Button>
                </div>
              </div>

              {steps.map((step, idx) => (
                <div
                  key={step.id}
                  className="grid items-center gap-2 rounded-md border border-border p-3 sm:grid-cols-[28px_130px_1fr_1fr_auto]"
                >
                  <span className="text-center font-mono text-xs font-bold text-muted-foreground">
                    {idx + 1}
                  </span>
                  <Badge variant="outline" className="justify-center text-[10px]">
                    {step.type}
                  </Badge>
                  <input
                    type="text"
                    value={step.name}
                    onChange={(e) =>
                      setSteps((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s)),
                      )
                    }
                    className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                  />

                  {step.type === "dataset_read" ? (
                    <select
                      value={step.targetId ?? ""}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, targetId: e.target.value } : s)),
                        )
                      }
                      className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                    >
                      <option value="">Selecione DataSet...</option>
                      {datasets.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  ) : step.type === "api_call" ? (
                    <select
                      value={step.targetId ?? ""}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, targetId: e.target.value } : s)),
                        )
                      }
                      className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                    >
                      <option value="">Selecione Conexão...</option>
                      {connections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.extra ? `[${c.extra}] ` : ""}
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : step.type === "condition" ? (
                    <input
                      type="number"
                      min={0}
                      value={Number(step.config.minRows ?? 1)}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((s, i) =>
                            i === idx
                              ? { ...s, config: { ...s.config, minRows: Number(e.target.value) } }
                              : s,
                          ),
                        )
                      }
                      placeholder="minRows"
                      className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                    />
                  ) : step.type === "notify" ? (
                    <input
                      type="url"
                      value={String(step.config.webhookUrl ?? "")}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((s, i) =>
                            i === idx
                              ? { ...s, config: { ...s.config, webhookUrl: e.target.value } }
                              : s,
                          ),
                        )
                      }
                      placeholder="https://discord.com/api/webhooks/..."
                      className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                    />
                  ) : (
                    <input
                      type="text"
                      value={String(step.config.prompt ?? "")}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((s, i) =>
                            i === idx
                              ? { ...s, config: { ...s.config, prompt: e.target.value } }
                              : s,
                          ),
                        )
                      }
                      placeholder="Prompt de síntese..."
                      className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                    />
                  )}

                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={steps.length <= 1}
                    onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </div>
              ))}
            </div>

            {errorMsg ? <p className="text-xs text-destructive">{errorMsg}</p> : null}
            {successMsg ? <p className="text-xs text-emerald-700">{successMsg}</p> : null}
          </CardContent>
        </Card>

        {/* Painel de Progresso em Tempo Real (CoAgents SSE) */}
        {liveProgress ? (
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">Progresso em Tempo Real (CoAgents Stream)</CardTitle>
                <Badge
                  variant={
                    liveProgress.status === "succeeded"
                      ? "secondary"
                      : liveProgress.status === "failed"
                        ? "outline"
                        : "default"
                  }
                >
                  {liveProgress.status}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {(liveProgress.stepsState ?? []).map((st) => (
                <div
                  key={st.stepId}
                  className="flex items-start gap-2.5 rounded-md border border-border p-2.5 text-xs"
                >
                  <StepStatusIcon status={st.status} />
                  <div className="flex flex-1 flex-col gap-0.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{st.name}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {st.status}
                      </Badge>
                    </div>
                    {st.summary ? (
                      <span className="text-[11px] text-muted-foreground">{st.summary}</span>
                    ) : null}
                    {st.error ? (
                      <span className="text-[11px] text-destructive">{st.error}</span>
                    ) : null}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {/* Histórico de Execuções */}
        {runs.length > 0 ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Histórico de Execuções ({runs.length})</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {runs.map((run) => {
                const pending =
                  run.status === "waiting_hitl"
                    ? (run.outputSummary?.pendingApproval as PendingAutomationApproval | undefined)
                    : undefined;
                return (
                  <div
                    key={run.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Badge variant={run.status === "succeeded" ? "secondary" : "outline"}>
                        {run.status}
                      </Badge>
                      <code className="text-[11px] text-muted-foreground">{run.triggeredBy}</code>
                      <span className="text-[11px] text-muted-foreground">
                        ({run.stepsState.length} etapas)
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(run.startedAt).toLocaleString("pt-BR")}
                    </span>
                    {pending ? (
                      <div className="flex w-full flex-col gap-2 border-t border-border pt-2">
                        <span className="font-medium">
                          Aprovar esta escrita em “{pending.connectionName}”?
                        </span>
                        <code className="break-all text-[11px]">
                          {pending.request.method} {pending.request.url}
                        </code>
                        {pending.request.body !== undefined ? (
                          <pre className="max-h-48 overflow-auto rounded bg-muted p-2 text-[11px]">
                            {JSON.stringify(pending.request.body, null, 2)}
                          </pre>
                        ) : null}
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            disabled={decidingRunId !== null}
                            onClick={() => void handleDecision(run.id, "approved")}
                          >
                            Aprovar e continuar
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={decidingRunId !== null}
                            onClick={() => void handleDecision(run.id, "rejected")}
                          >
                            Rejeitar
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
