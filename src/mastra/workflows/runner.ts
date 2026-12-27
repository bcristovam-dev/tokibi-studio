import "server-only";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  apiConnections,
  automationRuns,
  automations,
  type ApiConnection,
  type AutomationRun,
} from "@/db/schema";
import { AppError } from "@/lib/errors";
import { recordAuditLog } from "@/server/audit/audit-logger";
import { generateWorkflowText } from "@/server/llm/workflow-llm";
import { executeSafeProxyRequest } from "@/server/proxy/http-client";
import { resolveWorkspaceCredentialForProxy } from "@/server/services/credential.service";
import { fetchDatasetRows } from "@/server/services/dataset.service";
import type {
  AutomationStepState,
  PendingAutomationApproval,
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
  /** Contexto do chat ou da requisição, usado para aproveitar a sessão ChatGPT ativa. */
  llmContext?: { get: (key: string) => unknown };
  onProgress?: (event: {
    runId: string;
    status: "running" | "waiting_hitl" | "succeeded" | "failed";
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

  const expectedStatus =
    typeof config.expectedStatus === "number" ? config.expectedStatus : undefined;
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

type PendingRequest = Omit<
  PendingAutomationApproval,
  "stepIndex" | "definition" | "resumeOutput" | "requestedAt"
>;

type StepResult =
  | { output: Record<string, unknown>; summary: string; skippedRest?: boolean }
  | { pendingApproval: PendingRequest };

/** Identifica o destino da escrita, para uma conexão editada depois do pedido não ser aprovada por engano. */
export function fingerprintConnection(
  connection: Pick<ApiConnection, "method" | "url" | "defaultHeaders" | "defaultQueryParams">,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        connection.method,
        connection.url,
        connection.defaultHeaders.map((item) => [item.key, item.value, item.enabled]),
        connection.defaultQueryParams.map((item) => [item.key, item.value, item.enabled]),
      ]),
    )
    .digest("hex");
}

async function findConnection(workspaceId: string, connectionId: string): Promise<ApiConnection> {
  const [connection] = await db
    .select()
    .from(apiConnections)
    .where(and(eq(apiConnections.id, connectionId), eq(apiConnections.workspaceId, workspaceId)));
  if (!connection) {
    throw new Error(`Conexão de API '${connectionId}' não encontrada no workspace.`);
  }
  return connection;
}

/**
 * Chama a API da etapa e registra as escritas na auditoria.
 * @param approvedBy Usuário que aprovou, ou `null` quando a conexão dispensa aprovação.
 */
async function callConnection(
  workspaceId: string,
  connection: ApiConnection,
  body: unknown,
  previousOutput: Record<string, unknown>,
  approvedBy: string | null,
) {
  const isWrite = connection.accessMode === "write";
  const audit = {
    workspaceId,
    actorUserId: approvedBy,
    actorType: "automation" as const,
    resourceType: "api_connection",
    resourceId: connection.id,
    hitlStatus: approvedBy ? ("approved" as const) : ("not_required" as const),
    approvedByUserId: approvedBy,
    requestSnapshot: { method: connection.method, url: connection.url, body },
  };

  try {
    const authInjection = connection.credentialId
      ? await resolveWorkspaceCredentialForProxy(workspaceId, connection.credentialId)
      : undefined;
    const res = await executeSafeProxyRequest({
      method: connection.method,
      url: connection.url,
      headers: connection.defaultHeaders,
      queryParams: connection.defaultQueryParams,
      body,
      timeoutMs: connection.timeoutMs,
      authInjection,
    });
    if (isWrite) {
      await recordAuditLog({
        ...audit,
        action: `api.write.executed:${connection.method}`,
        responseStatus: res.status,
        durationMs: res.durationMs,
      });
    }
    return {
      output: {
        ...previousOutput,
        status: res.status,
        durationMs: res.durationMs,
        responseData: res.data,
      },
      summary: `${connection.method} "${connection.name}" → HTTP ${res.status} (${res.durationMs}ms).`,
    };
  } catch (error) {
    if (isWrite) {
      await recordAuditLog({
        ...audit,
        action: `api.write.failed:${connection.method}`,
        errorMessage: describeError(error),
      });
    }
    throw error;
  }
}

function describeError(error: unknown): string {
  if (error instanceof AppError) return error.safeMessage;
  return error instanceof Error ? error.message : "Erro desconhecido na etapa.";
}

async function runSingleStep(
  workspaceId: string,
  step: WorkflowStepDefinition,
  previousOutput: Record<string, unknown>,
  webhookPayload: unknown,
  llmContext?: WorkflowExecutionContext["llmContext"],
): Promise<StepResult> {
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
    const connection = await findConnection(workspaceId, step.targetId);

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

    if (connection.accessMode === "write" && connection.requiresHitl) {
      return {
        pendingApproval: {
          stepId: step.id,
          connectionId: connection.id,
          connectionName: connection.name,
          connectionFingerprint: fingerprintConnection(connection),
          request: { method: connection.method, url: connection.url, body: bodyPayload },
        },
      };
    }

    return callConnection(workspaceId, connection, bodyPayload, previousOutput, null);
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

  // llm_transform: usa a IA escolhida em /settings e falha de forma explícita sem provedor.
  const prompt =
    typeof step.config.prompt === "string" && step.config.prompt.trim()
      ? step.config.prompt.trim()
      : "Resuma os dados coletados nas etapas anteriores.";

  const content = await generateWorkflowText(
    workspaceId,
    `${prompt}\n\nContexto: ${JSON.stringify(previousOutput).slice(0, 1500)}`,
    llmContext,
  );
  return {
    output: { ...previousOutput, aiSummary: content },
    summary: content.slice(0, 160),
  };
}

/** Cria a execução e percorre as etapas até concluir, falhar ou parar em uma aprovação. */
export async function executeAutomationWorkflow(ctx: WorkflowExecutionContext) {
  const stepsState: AutomationStepState[] = ctx.definition.steps.map((step) => ({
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
      stepsState,
    })
    .returning();

  if (!run) {
    throw new Error("Não foi possível inicializar a execução da automação.");
  }

  ctx.onProgress?.({ runId: run.id, status: "running", stepsState: [...stepsState] });
  return runSteps(ctx, run, stepsState, 0, { webhookPayload: ctx.webhookPayload ?? null });
}

/**
 * Percorre as etapas a partir de `startIndex`.
 * @param approved Escrita já aprovada, executada no lugar da primeira etapa percorrida.
 */
async function runSteps(
  ctx: WorkflowExecutionContext,
  run: AutomationRun,
  stepsState: AutomationStepState[],
  startIndex: number,
  initialOutput: Record<string, unknown>,
  approved?: () => Promise<StepResult>,
) {
  let currentOutput = initialOutput;
  let skipRemaining = false;
  const notifyRunning = () =>
    ctx.onProgress?.({ runId: run.id, status: "running", stepsState: [...stepsState] });

  try {
    // Uma etapa por vez, porque cada uma usa a saída da anterior.
    for (let i = startIndex; i < ctx.definition.steps.length; i += 1) {
      const step = ctx.definition.steps[i];
      const stateEntry = stepsState[i];
      if (!step || !stateEntry) continue;

      if (skipRemaining) {
        stateEntry.status = "skipped";
        stateEntry.summary = "Ignorada pela condição anterior.";
        notifyRunning();
        continue;
      }

      stateEntry.status = "running";
      stateEntry.startedAt ??= new Date().toISOString();
      notifyRunning();

      try {
        const res =
          approved && i === startIndex
            ? await approved()
            : await runSingleStep(
                ctx.workspaceId,
                step,
                currentOutput,
                ctx.webhookPayload,
                ctx.llmContext,
              );

        if ("pendingApproval" in res) {
          stateEntry.status = "waiting_hitl";
          stateEntry.summary = `Aguardando aprovação: ${res.pendingApproval.request.method} "${res.pendingApproval.connectionName}".`;
          const pendingApproval: PendingAutomationApproval = {
            ...res.pendingApproval,
            stepIndex: i,
            definition: ctx.definition,
            resumeOutput: currentOutput,
            requestedAt: new Date().toISOString(),
          };
          const [waiting] = await db
            .update(automationRuns)
            .set({ status: "waiting_hitl", stepsState, outputSummary: { pendingApproval } })
            .where(eq(automationRuns.id, run.id))
            .returning();
          ctx.onProgress?.({
            runId: run.id,
            status: "waiting_hitl",
            stepsState: [...stepsState],
            outputSummary: { pendingApproval },
          });
          return waiting ?? run;
        }

        currentOutput = res.output;
        stateEntry.status = "succeeded";
        stateEntry.summary = res.summary;
        stateEntry.finishedAt = new Date().toISOString();
        if (res.skippedRest) {
          skipRemaining = true;
        }
      } catch (stepError) {
        const errText = describeError(stepError);
        stateEntry.status = "failed";
        stateEntry.error = errText;
        stateEntry.finishedAt = new Date().toISOString();
        throw new Error(errText);
      }

      await db.update(automationRuns).set({ stepsState }).where(eq(automationRuns.id, run.id));
      notifyRunning();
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
        // Remove o pedido de aprovação já consumido, para ele não ser reaproveitado.
        outputSummary: currentOutput,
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

/**
 * Aprova ou rejeita a escrita que deixou uma execução em espera.
 * A troca de status é atômica, então dois cliques não executam a escrita duas vezes.
 */
export async function resolveAutomationApproval(input: {
  workspaceId: string;
  runId: string;
  userId: string;
  decision: "approved" | "rejected";
  llmContext?: WorkflowExecutionContext["llmContext"];
}) {
  const alreadyResolved = () =>
    new AppError({
      code: "RUN_NOT_WAITING",
      httpStatus: 409,
      safeMessage: "Esta execução não está aguardando aprovação.",
    });

  const [found] = await db
    .select({ run: automationRuns, automationName: automations.name })
    .from(automationRuns)
    .innerJoin(automations, eq(automations.id, automationRuns.automationId))
    .where(
      and(eq(automationRuns.id, input.runId), eq(automationRuns.workspaceId, input.workspaceId)),
    );
  if (!found) {
    throw new AppError({
      code: "RUN_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Execução não encontrada neste workspace.",
    });
  }
  const pending = found.run.outputSummary?.pendingApproval as PendingAutomationApproval | undefined;
  if (found.run.status !== "waiting_hitl" || !pending) throw alreadyResolved();

  const [claimed] = await db
    .update(automationRuns)
    .set({ status: input.decision === "approved" ? "running" : "cancelled" })
    .where(and(eq(automationRuns.id, input.runId), eq(automationRuns.status, "waiting_hitl")))
    .returning();
  if (!claimed) throw alreadyResolved();

  const stepsState = claimed.stepsState.map((state) => ({ ...state }));

  if (input.decision === "rejected") {
    const finishedAt = new Date();
    stepsState.forEach((state, index) => {
      if (index < pending.stepIndex) return;
      state.status = "skipped";
      state.summary =
        index === pending.stepIndex ? "Rejeitada por uma pessoa." : "Ignorada após a rejeição.";
      state.finishedAt = finishedAt.toISOString();
    });
    const [cancelled] = await db
      .update(automationRuns)
      .set({ stepsState, outputSummary: pending.resumeOutput, finishedAt })
      .where(eq(automationRuns.id, input.runId))
      .returning();
    await recordAuditLog({
      workspaceId: input.workspaceId,
      actorUserId: input.userId,
      actorType: "automation",
      action: `api.write.rejected:${pending.request.method}`,
      resourceType: "api_connection",
      resourceId: pending.connectionId,
      hitlStatus: "rejected",
      approvedByUserId: input.userId,
      requestSnapshot: pending.request,
    });
    return cancelled ?? claimed;
  }

  return runSteps(
    {
      workspaceId: input.workspaceId,
      automationId: claimed.automationId,
      automationName: found.automationName,
      triggeredBy: claimed.triggeredBy,
      actorUserId: input.userId,
      definition: pending.definition,
      webhookPayload: pending.resumeOutput.webhookPayload,
      llmContext: input.llmContext,
    },
    claimed,
    stepsState,
    pending.stepIndex,
    pending.resumeOutput,
    async () => {
      const connection = await findConnection(input.workspaceId, pending.connectionId);
      if (fingerprintConnection(connection) !== pending.connectionFingerprint) {
        throw new Error("A conexão mudou depois do pedido. Execute a automação de novo.");
      }
      return callConnection(
        input.workspaceId,
        connection,
        pending.request.body,
        pending.resumeOutput,
        input.userId,
      );
    },
  );
}
