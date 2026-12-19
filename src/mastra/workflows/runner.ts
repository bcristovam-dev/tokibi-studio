import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { apiConnections, automationRuns } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { recordAuditLog } from "@/server/audit/audit-logger";
import { executeSafeProxyRequest } from "@/server/proxy/http-client";
import { resolveWorkspaceCredentialForProxy } from "@/server/services/credential.service";
import { fetchDatasetRows } from "@/server/services/dataset.service";
import type {
  AutomationStepState,
  WorkflowDefinition,
  WorkflowStepDefinition,
} from "@/types/database";

export interface WorkflowExecutionContext {
  workspaceId: string;
  automationId: string;
  automationName: string;
  triggeredBy: string;
  actorUserId?: string | null;
  definition: WorkflowDefinition;
  webhookPayload?: unknown;
  onProgress?: (event: {
    runId: string;
    status: "running" | "succeeded" | "failed";
    stepsState: AutomationStepState[];
    outputSummary?: Record<string, unknown>;
    errorMessage?: string;
  }) => void;
}

export function evaluateWorkflowCondition(
  config: Record<string, unknown>,
  previousOutput: Record<string, unknown>,
): { passed: boolean; reason: string } {
  const minRows = typeof config.minRows === "number" ? config.minRows : undefined;
  const totalRows =
    typeof previousOutput.totalRows === "number" ? previousOutput.totalRows : undefined;

  if (minRows !== undefined && totalRows !== undefined) {
    const passed = totalRows >= minRows;
    return {
      passed,
      reason: passed
        ? `Condição satisfeita: ${totalRows} linhas >= mínimo ${minRows}.`
        : `Condição não atendida: ${totalRows} linhas < mínimo ${minRows}.`,
    };
  }

  const expectedStatus = typeof config.expectedStatus === "number" ? config.expectedStatus : undefined;
  const lastStatus = typeof previousOutput.status === "number" ? previousOutput.status : undefined;
  if (expectedStatus !== undefined && lastStatus !== undefined) {
    const passed = lastStatus === expectedStatus;
    return {
      passed,
      reason: passed
        ? `Status HTTP ${lastStatus} corresponde ao esperado (${expectedStatus}).`
        : `Status HTTP ${lastStatus} difere do esperado (${expectedStatus}).`,
    };
  }

  return { passed: true, reason: "Condição padrão aprovada." };
}

async function runSingleStep(
  workspaceId: string,
  step: WorkflowStepDefinition,
  previousOutput: Record<string, unknown>,
  webhookPayload: unknown,
): Promise<{ output: Record<string, unknown>; summary: string; skippedRest?: boolean }> {
  if (step.type === "dataset_read") {
    if (!step.targetId) {
      throw new Error(`Etapa '${step.name}' não possui DataSet (targetId) configurado.`);
    }
    const result = await fetchDatasetRows(workspaceId, step.targetId, {
      forceRefresh: Boolean(step.config.forceRefresh),
    });
    return {
      output: {
        datasetId: step.targetId,
        datasetName: result.dataset.name,
        totalRows: result.totalRows,
        fromCache: result.fromCache,
        sampleRows: result.rows.slice(0, 5),
      },
      summary: `Lido DataSet "${result.dataset.name}" (${result.totalRows} linhas, ${result.fromCache ? "cache" : "live"}).`,
    };
  }

  if (step.type === "condition") {
    const evaluated = evaluateWorkflowCondition(step.config, previousOutput);
    return {
      output: { ...previousOutput, conditionPassed: evaluated.passed },
      summary: evaluated.reason,
      skippedRest: !evaluated.passed,
    };
  }

  if (step.type === "api_call") {
    if (!step.targetId) {
      throw new Error(`Etapa '${step.name}' não possui conexão de API (targetId) configurada.`);
    }
    const [connection] = await db
      .select()
      .from(apiConnections)
      .where(
        and(eq(apiConnections.id, step.targetId), eq(apiConnections.workspaceId, workspaceId)),
      );

    if (!connection) {
      throw new Error(`Conexão de API '${step.targetId}' não encontrada no workspace.`);
    }

    const authInjection = connection.credentialId
      ? await resolveWorkspaceCredentialForProxy(workspaceId, connection.credentialId)
      : undefined;

    const bodyPayload =
      connection.method === "GET"
        ? undefined
        : {
            ...(typeof connection.defaultBody === "object" && connection.defaultBody !== null
              ? (connection.defaultBody as Record<string, unknown>)
              : {}),
            ...(typeof step.config.body === "object" && step.config.body !== null
              ? (step.config.body as Record<string, unknown>)
              : {}),
            _workflowContext: {
              totalRows: previousOutput.totalRows,
              webhookPayload,
            },
          };

    const res = await executeSafeProxyRequest({
      method: connection.method,
      url: connection.url,
      headers: connection.defaultHeaders,
      queryParams: connection.defaultQueryParams,
      body: bodyPayload,
      timeoutMs: connection.timeoutMs,
      authInjection,
    });

    return {
      output: {
        ...previousOutput,
        status: res.status,
        durationMs: res.durationMs,
        responseData: res.data,
      },
      summary: `${connection.method} "${connection.name}" → HTTP ${res.status} (${res.durationMs}ms).`,
    };
  }

  if (step.type === "notify") {
    const webhookUrl =
      typeof step.config.webhookUrl === "string" ? step.config.webhookUrl.trim() : "";
    if (!webhookUrl) {
      throw new Error(`Etapa '${step.name}' não possui webhookUrl de notificação configurado.`);
    }

    const template =
      typeof step.config.message === "string" && step.config.message.trim()
        ? step.config.message.trim()
        : "Alerta Tokibi Studio";

    const summaryText =
      typeof previousOutput.aiSummary === "string"
        ? previousOutput.aiSummary
        : typeof previousOutput.totalRows === "number"
          ? `${previousOutput.totalRows} registros processados.`
          : "Workflow concluído.";

    const formattedMessage = `[Tokibi Studio] ${template}\n${summaryText}`;

    const res = await executeSafeProxyRequest({
      method: "POST",
      url: webhookUrl,
      headers: [{ key: "Content-Type", value: "application/json", enabled: true }],
      body: {
        content: formattedMessage,
        text: formattedMessage,
        source: "tokibi-studio",
        totalRows: previousOutput.totalRows ?? null,
      },
      timeoutMs: 10_000,
    });

    return {
      output: {
        ...previousOutput,
        notifyStatus: res.status,
      },
      summary: `Notificação enviada via webhook → HTTP ${res.status} (${res.durationMs}ms).`,
    };
  }

  // llm_transform: usa LLM_BASE_URL (incluindo AIMock) se configurado, ou síntese determinística local
  const prompt =
    typeof step.config.prompt === "string" && step.config.prompt.trim()
      ? step.config.prompt.trim()
      : "Resuma os dados coletados nas etapas anteriores.";

  const llmBaseUrl = process.env.LLM_BASE_URL?.trim();
  const llmApiKey = process.env.LLM_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim();

  if (llmBaseUrl) {
    const response = await fetch(`${llmBaseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${llmApiKey || "aimock-workflow-key"}`,
      },
      body: JSON.stringify({
        model: process.env.LLM_MODEL || "gpt-4o-mini",
        messages: [
          {
            role: "user",
            content: `${prompt}\n\nContexto: ${JSON.stringify(previousOutput).slice(0, 1500)}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      throw new AppError({
        code: "WORKFLOW_LLM_ERROR",
        httpStatus: response.status,
        safeMessage: `Etapa de IA falhou com HTTP ${response.status}.`,
      });
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const content = json.choices?.[0]?.message?.content ?? "Transformação concluída.";
    return {
      output: { ...previousOutput, aiSummary: content },
      summary: content.slice(0, 160),
    };
  }

  const fallbackSummary = `Síntese executada (${prompt.slice(0, 60)}): ${
    typeof previousOutput.totalRows === "number"
      ? `${previousOutput.totalRows} registros processados.`
      : "contexto consolidado com sucesso."
  }`;

  return {
    output: { ...previousOutput, aiSummary: fallbackSummary },
    summary: fallbackSummary,
  };
}

export async function executeAutomationWorkflow(ctx: WorkflowExecutionContext) {
  const initialSteps: AutomationStepState[] = ctx.definition.steps.map((step) => ({
    stepId: step.id,
    name: step.name,
    status: "pending",
  }));

  const [run] = await db
    .insert(automationRuns)
    .values({
      automationId: ctx.automationId,
      workspaceId: ctx.workspaceId,
      status: "running",
      triggeredBy: ctx.triggeredBy,
      stepsState: initialSteps,
    })
    .returning();

  if (!run) {
    throw new Error("Não foi possível inicializar a execução da automação.");
  }

  const stepsState: AutomationStepState[] = initialSteps.map((s) => ({ ...s }));
  let currentOutput: Record<string, unknown> = {
    webhookPayload: ctx.webhookPayload ?? null,
  };
  let skipRemaining = false;

  ctx.onProgress?.({
    runId: run.id,
    status: "running",
    stepsState: [...stepsState],
  });

  try {
    for (let i = 0; i < ctx.definition.steps.length; i += 1) {
      const step = ctx.definition.steps[i];
      const stateEntry = stepsState[i];
      if (!step || !stateEntry) continue;

      if (skipRemaining) {
        stateEntry.status = "skipped";
        stateEntry.summary = "Ignorada pela condição anterior.";
        ctx.onProgress?.({
          runId: run.id,
          status: "running",
          stepsState: [...stepsState],
        });
        continue;
      }

      stateEntry.status = "running";
      stateEntry.startedAt = new Date().toISOString();
      ctx.onProgress?.({
        runId: run.id,
        status: "running",
        stepsState: [...stepsState],
      });

      try {
        const res = await runSingleStep(
          ctx.workspaceId,
          step,
          currentOutput,
          ctx.webhookPayload,
        );
        currentOutput = res.output;
        stateEntry.status = "succeeded";
        stateEntry.summary = res.summary;
        stateEntry.finishedAt = new Date().toISOString();
        if (res.skippedRest) {
          skipRemaining = true;
        }
      } catch (stepError) {
        const errText =
          stepError instanceof AppError
            ? stepError.safeMessage
            : stepError instanceof Error
              ? stepError.message
              : "Erro desconhecido na etapa.";
        stateEntry.status = "failed";
        stateEntry.error = errText;
        stateEntry.finishedAt = new Date().toISOString();
        throw new Error(errText);
      }

      await db
        .update(automationRuns)
        .set({ stepsState })
        .where(eq(automationRuns.id, run.id));

      ctx.onProgress?.({
        runId: run.id,
        status: "running",
        stepsState: [...stepsState],
      });
    }

    const finishedAt = new Date();
    const [completed] = await db
      .update(automationRuns)
      .set({
        status: "succeeded",
        stepsState,
        outputSummary: currentOutput,
        finishedAt,
      })
      .where(eq(automationRuns.id, run.id))
      .returning();

    await recordAuditLog({
      workspaceId: ctx.workspaceId,
      actorUserId: ctx.actorUserId ?? null,
      actorType: "automation",
      action: `automation.succeeded:${ctx.automationName}`,
      resourceType: "automation",
      resourceId: ctx.automationId,
      hitlStatus: "not_required",
      responseStatus: 200,
    });

    ctx.onProgress?.({
      runId: run.id,
      status: "succeeded",
      stepsState: [...stepsState],
      outputSummary: currentOutput,
    });

    return completed ?? run;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Falha na automação.";
    const [failed] = await db
      .update(automationRuns)
      .set({
        status: "failed",
        stepsState,
        errorMessage,
        finishedAt: new Date(),
      })
      .where(eq(automationRuns.id, run.id))
      .returning();

    await recordAuditLog({
      workspaceId: ctx.workspaceId,
      actorUserId: ctx.actorUserId ?? null,
      actorType: "automation",
      action: `automation.failed:${ctx.automationName}`,
      resourceType: "automation",
      resourceId: ctx.automationId,
      hitlStatus: "not_required",
      errorMessage,
    });

    ctx.onProgress?.({
      runId: run.id,
      status: "failed",
      stepsState: [...stepsState],
      errorMessage,
    });

    return failed ?? run;
  }
}
