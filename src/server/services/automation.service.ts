import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  automationRuns,
  automations,
  type Automation,
  type AutomationRun,
} from "@/db/schema";
import { AppError, ValidationError } from "@/lib/errors";
import type { WorkflowDefinition } from "@/types/database";

const CRON_FIELD_REGEX = /^(\*|\d+(-\d+)?(,\d+(-\d+)?)*)(\/\d+)?$/;

export function isValidCronExpression(expr: string): boolean {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  return parts.every((field) => CRON_FIELD_REGEX.test(field));
}

export function hashWebhookSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function verifyWebhookSecret(providedSecret: string, storedHash: string): boolean {
  const providedHash = Buffer.from(hashWebhookSecret(providedSecret), "hex");
  const expectedHash = Buffer.from(storedHash, "hex");
  if (providedHash.length !== expectedHash.length) return false;
  return timingSafeEqual(providedHash, expectedHash);
}

export interface CreateAutomationInput {
  name: string;
  description?: string | null;
  triggerType: "manual" | "cron" | "webhook";
  cronExpression?: string | null;
  workflowDefinition: WorkflowDefinition;
  isActive?: boolean;
}

export async function listWorkspaceAutomations(workspaceId: string): Promise<Automation[]> {
  return db
    .select()
    .from(automations)
    .where(eq(automations.workspaceId, workspaceId))
    .orderBy(desc(automations.updatedAt));
}

export async function getWorkspaceAutomationWithRuns(
  workspaceId: string,
  automationId: string,
): Promise<{ automation: Automation; runs: AutomationRun[] }> {
  const [automation] = await db
    .select()
    .from(automations)
    .where(and(eq(automations.id, automationId), eq(automations.workspaceId, workspaceId)));

  if (!automation) {
    throw new AppError({
      code: "AUTOMATION_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Automação não encontrada neste workspace.",
    });
  }

  const runs = await db
    .select()
    .from(automationRuns)
    .where(
      and(
        eq(automationRuns.automationId, automation.id),
        eq(automationRuns.workspaceId, workspaceId),
      ),
    )
    .orderBy(desc(automationRuns.startedAt))
    .limit(20);

  return { automation, runs };
}

export async function createWorkspaceAutomation(
  workspaceId: string,
  userId: string,
  input: CreateAutomationInput,
): Promise<{ automation: Automation; plainWebhookSecret?: string }> {
  if (input.triggerType === "cron") {
    if (!input.cronExpression || !isValidCronExpression(input.cronExpression)) {
      throw new ValidationError(
        "Expressão cron inválida. Use o formato padrão de 5 campos (ex: '*/15 * * * *').",
      );
    }
  }

  if (!input.workflowDefinition.steps.length) {
    throw new ValidationError("Adicione pelo menos uma etapa ao workflow.");
  }

  const plainWebhookSecret =
    input.triggerType === "webhook" ? `tok_wh_${randomBytes(24).toString("hex")}` : undefined;

  const [created] = await db
    .insert(automations)
    .values({
      workspaceId,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      triggerType: input.triggerType,
      cronExpression: input.triggerType === "cron" ? input.cronExpression?.trim() || null : null,
      webhookSecretHash: plainWebhookSecret ? hashWebhookSecret(plainWebhookSecret) : null,
      workflowDefinition: input.workflowDefinition,
      isActive: input.isActive ?? true,
      createdBy: userId,
    })
    .returning();

  if (!created) {
    throw new AppError({
      code: "AUTOMATION_CREATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível criar a automação.",
    });
  }

  return { automation: created, plainWebhookSecret };
}

export async function updateWorkspaceAutomation(
  workspaceId: string,
  automationId: string,
  input: Partial<CreateAutomationInput>,
): Promise<Automation> {
  const { automation: existing } = await getWorkspaceAutomationWithRuns(workspaceId, automationId);
  const nextTrigger = input.triggerType ?? existing.triggerType;

  if (nextTrigger === "cron") {
    const expr = input.cronExpression ?? existing.cronExpression;
    if (!expr || !isValidCronExpression(expr)) {
      throw new ValidationError("Expressão cron inválida (formato de 5 campos).");
    }
  }

  const [updated] = await db
    .update(automations)
    .set({
      name: input.name !== undefined ? input.name.trim() : existing.name,
      description:
        input.description !== undefined ? input.description?.trim() || null : existing.description,
      triggerType: nextTrigger,
      cronExpression:
        nextTrigger === "cron" ? (input.cronExpression ?? existing.cronExpression) : null,
      workflowDefinition: input.workflowDefinition ?? existing.workflowDefinition,
      isActive: input.isActive ?? existing.isActive,
      updatedAt: new Date(),
    })
    .where(and(eq(automations.id, automationId), eq(automations.workspaceId, workspaceId)))
    .returning();

  if (!updated) {
    throw new AppError({
      code: "AUTOMATION_UPDATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível atualizar a automação.",
    });
  }

  return updated;
}

export async function deleteWorkspaceAutomation(workspaceId: string, automationId: string) {
  const [deleted] = await db
    .delete(automations)
    .where(and(eq(automations.id, automationId), eq(automations.workspaceId, workspaceId)))
    .returning({ id: automations.id });

  if (!deleted) {
    throw new AppError({
      code: "AUTOMATION_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Automação não encontrada neste workspace.",
    });
  }

  return deleted;
}
