import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { automationRuns, automations } from "@/db/schema";
import { executeAutomationWorkflow } from "@/mastra/workflows/runner";
import type { AutomationStepState, WorkflowDefinition } from "@/types/database";

/**
 * Avalia um único campo de expressão cron (ex: `*`, `*\/15`, `9-17`, `1,3,5`, `0`).
 * @param field Expressão textual do campo cron sem espaços.
 * @param value Valor inteiro atual da unidade de tempo (minuto, hora, dia, mês ou dia da semana).
 * @returns `true` quando o valor atual satisfaz a regra do campo.
 */
function matchesCronField(field: string, value: number): boolean {
  const trimmed = field.trim();
  if (trimmed === "*") return true;

  const segments = trimmed.split(",");
  // Percorre cada segmento separado por vírgula; retorna assim que encontrar uma correspondência válida.
  for (const segment of segments) {
    const [rangePart, stepPart] = segment.split("/");
    const step = stepPart ? Number.parseInt(stepPart, 10) : 1;
    if (!Number.isFinite(step) || step <= 0) continue;

    if (!rangePart || rangePart === "*") {
      if (value % step === 0) return true;
      continue;
    }

    if (rangePart.includes("-")) {
      const [startStr, endStr] = rangePart.split("-");
      const start = Number.parseInt(startStr ?? "", 10);
      const end = Number.parseInt(endStr ?? "", 10);
      if (Number.isFinite(start) && Number.isFinite(end) && value >= start && value <= end) {
        if ((value - start) % step === 0) return true;
      }
      continue;
    }

    const exact = Number.parseInt(rangePart, 10);
    if (Number.isFinite(exact) && value === exact) return true;
  }

  return false;
}

/**
 * Verifica se uma data/hora corresponde a uma expressão cron padrão de 5 campos
 * (`minuto hora dia-do-mes mes dia-da-semana`).
 * @param expr Expressão cron de 5 campos separada por espaços.
 * @param date Instante de referência a avaliar (horário local do servidor).
 * @returns `true` se todos os 5 campos coincidirem com `date`.
 */
export function matchesCronExpression(expr: string, date: Date): boolean {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return false;

  const [minField, hourField, domField, monthField, dowField] = parts;
  if (!minField || !hourField || !domField || !monthField || !dowField) return false;

  return (
    matchesCronField(minField, date.getMinutes()) &&
    matchesCronField(hourField, date.getHours()) &&
    matchesCronField(domField, date.getDate()) &&
    matchesCronField(monthField, date.getMonth() + 1) &&
    matchesCronField(dowField, date.getDay())
  );
}

// Fica no `globalThis` porque o agendador e a rota `/tick` podem carregar cópias diferentes deste módulo.
const globalForCron = globalThis as unknown as { tokibiCronLastMinute?: Map<string, string> };
const lastMinuteExecuted = (globalForCron.tokibiCronLastMinute ??= new Map<string, string>());

/** Repetir a execução depois de uma escrita ou notificação concluída duplicaria o efeito. */
export function canRetryRun(
  definition: WorkflowDefinition,
  stepsState: AutomationStepState[],
): boolean {
  return !definition.steps.some(
    (step, index) =>
      (step.type === "api_call" || step.type === "notify") &&
      (stepsState[index]?.status === "succeeded" || stepsState[index]?.status === "failed"),
  );
}

function minuteKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}-${date.getHours()}-${date.getMinutes()}`;
}

/**
 * Executa todas as automações `cron` ativas elegíveis para o minuto atual,
 * com proteção contra duplicidade no mesmo minuto e retry automático (até 2 tentativas).
 * @param now Data/hora de referência para avaliação das expressões cron.
 * @param workspaceIdFilter Quando informado, restringe o disparo apenas ao workspace especificado.
 */
export async function runDueCronAutomations(now = new Date(), workspaceIdFilter?: string) {
  const conditions = [eq(automations.triggerType, "cron"), eq(automations.isActive, true)];
  if (workspaceIdFilter) {
    conditions.push(eq(automations.workspaceId, workspaceIdFilter));
  }

  const activeCronList = await db
    .select()
    .from(automations)
    .where(and(...conditions));

  const currentMinute = minuteKey(now);
  const triggered: Array<{ automationId: string; name: string; status: string; attempts: number }> =
    [];

  // Percorre as automações cron elegíveis; evita disparos duplicados no mesmo minuto e tenta até 2x em falha transitória.
  for (const auto of activeCronList) {
    if (!auto.cronExpression || !matchesCronExpression(auto.cronExpression, now)) {
      continue;
    }

    if (lastMinuteExecuted.get(auto.id) === currentMinute) {
      continue;
    }
    lastMinuteExecuted.set(auto.id, currentMinute);

    // Não empilha pedidos: enquanto houver um aguardando aprovação, a automação espera.
    const [waiting] = await db
      .select({ id: automationRuns.id })
      .from(automationRuns)
      .where(
        and(eq(automationRuns.automationId, auto.id), eq(automationRuns.status, "waiting_hitl")),
      )
      .limit(1);
    if (waiting) {
      triggered.push({
        automationId: auto.id,
        name: auto.name,
        status: "waiting_hitl",
        attempts: 0,
      });
      continue;
    }

    let attempts = 0;
    let finalStatus = "failed";

    // Loop de retry com limite rígido de 2 tentativas para mitigar falhas transitórias de rede/LLM.
    while (attempts < 2) {
      attempts += 1;
      const run = await executeAutomationWorkflow({
        workspaceId: auto.workspaceId,
        automationId: auto.id,
        automationName: auto.name,
        triggeredBy: `cron:${auto.cronExpression}`,
        actorUserId: auto.createdBy,
        definition: auto.workflowDefinition,
      });
      finalStatus = run.status;
      if (run.status !== "failed" || !canRetryRun(auto.workflowDefinition, run.stepsState)) break;
    }

    triggered.push({
      automationId: auto.id,
      name: auto.name,
      status: finalStatus,
      attempts,
    });
  }

  return {
    checkedCount: activeCronList.length,
    triggeredCount: triggered.length,
    triggered,
    evaluatedAt: now.toISOString(),
  };
}
