import "dotenv/config";
import { LLMock } from "@copilotkit/aimock";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { db } from "@/db";
import { automations, users, workspaces } from "@/db/schema";
import {
  evaluateWorkflowCondition,
  executeAutomationWorkflow,
} from "@/mastra/workflows/runner";
import {
  createWorkspaceAutomation,
  hashWebhookSecret,
  isValidCronExpression,
  verifyWebhookSecret,
} from "@/server/services/automation.service";
import { registerUserWithWorkspace } from "@/server/services/workspace.service";

describe("Fase 5 — Cron, Webhook Secret e Condições de Workflow", () => {
  it("valida expressões cron de 5 campos", () => {
    expect(isValidCronExpression("*/15 * * * *")).toBe(true);
    expect(isValidCronExpression("0 9 * * 1")).toBe(true);
    expect(isValidCronExpression("invalid cron")).toBe(false);
    expect(isValidCronExpression("* * *")).toBe(false);
  });

  it("gera hash SHA-256 e verifica segredo de webhook em tempo constante", () => {
    const secret = "tok_wh_segredo_teste_123";
    const hash = hashWebhookSecret(secret);
    expect(verifyWebhookSecret(secret, hash)).toBe(true);
    expect(verifyWebhookSecret("tok_wh_errado", hash)).toBe(false);
  });

  it("avalia condições de workflow (minRows e expectedStatus)", () => {
    expect(evaluateWorkflowCondition({ minRows: 5 }, { totalRows: 10 }).passed).toBe(true);
    expect(evaluateWorkflowCondition({ minRows: 5 }, { totalRows: 2 }).passed).toBe(false);
    expect(evaluateWorkflowCondition({ expectedStatus: 200 }, { status: 200 }).passed).toBe(true);
    expect(evaluateWorkflowCondition({ expectedStatus: 200 }, { status: 500 }).passed).toBe(false);
  });
});

describe("Fase 5 — Workflow Multi-Etapas + Chaos Testing com AIMock", () => {
  let mock: LLMock;
  let workspaceId: string;
  let userId: string;
  let automationId: string;
  const originalBaseUrl = process.env.LLM_BASE_URL;

  beforeAll(async () => {
    mock = new LLMock({ port: 0, host: "127.0.0.1", logLevel: "silent" });
    mock.onMessage(/.+/, { content: "Síntese determinística AIMock: 100% operacional." });
    await mock.start();
    process.env.LLM_BASE_URL = `${mock.url}/v1`;

    const suffix = Date.now();
    const created = await registerUserWithWorkspace({
      name: "Workflow Tester",
      email: `wf-tester-${suffix}@tokibi.studio`,
      password: "wf-password-123",
      workspaceName: `WS Workflow ${suffix}`,
    });
    userId = created.user.id;
    workspaceId = created.workspace.id;

    const { automation } = await createWorkspaceAutomation(workspaceId, userId, {
      name: "Pipeline Chaos Test",
      triggerType: "manual",
      workflowDefinition: {
        version: 1,
        steps: [
          {
            id: "s1",
            name: "Validar condição inicial",
            type: "condition",
            config: {},
          },
          {
            id: "s2",
            name: "Síntese IA via AIMock",
            type: "llm_transform",
            config: { prompt: "Gere um resumo executivo." },
          },
        ],
      },
    });
    automationId = automation.id;
  });

  afterAll(async () => {
    process.env.LLM_BASE_URL = originalBaseUrl;
    await mock.stop();
    if (automationId) await db.delete(automations).where(eq(automations.id, automationId));
    if (workspaceId) await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    if (userId) await db.delete(users).where(eq(users.id, userId));
  });

  it("executa workflow multi-etapas com sucesso emitindo progresso em tempo real (CoAgents)", async () => {
    const progressStatuses: string[] = [];

    const run = await executeAutomationWorkflow({
      workspaceId,
      automationId,
      automationName: "Pipeline Chaos Test",
      triggeredBy: `manual:${userId}`,
      actorUserId: userId,
      definition: {
        version: 1,
        steps: [
          { id: "s1", name: "Condição", type: "condition", config: {} },
          { id: "s2", name: "Síntese IA", type: "llm_transform", config: { prompt: "Resuma" } },
        ],
      },
      onProgress: (ev) => progressStatuses.push(ev.status),
    });

    expect(run.status).toBe("succeeded");
    expect(run.stepsState).toHaveLength(2);
    expect(run.stepsState[1]?.summary).toContain("Síntese determinística AIMock");
    expect(progressStatuses).toContain("running");
    expect(progressStatuses[progressStatuses.length - 1]).toBe("succeeded");
  });

  it("Chaos Testing: falha controlada quando AIMock injeta erro 500 na etapa de IA", async () => {
    mock.nextRequestError(500, {
      message: "Falha injetada via AIMock Chaos",
      type: "server_error",
    });

    const run = await executeAutomationWorkflow({
      workspaceId,
      automationId,
      automationName: "Pipeline Chaos Test",
      triggeredBy: `manual:${userId}`,
      actorUserId: userId,
      definition: {
        version: 1,
        steps: [
          { id: "s1", name: "Síntese IA Chaos", type: "llm_transform", config: { prompt: "Resuma" } },
        ],
      },
    });

    expect(run.status).toBe("failed");
    expect(run.errorMessage).toContain("HTTP 500");
    expect(run.stepsState[0]?.status).toBe("failed");
  });
});
