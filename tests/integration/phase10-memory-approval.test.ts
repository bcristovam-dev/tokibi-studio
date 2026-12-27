import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { sendRequest } = vi.hoisted(() => ({ sendRequest: vi.fn() }));
vi.mock("@/server/proxy/http-client", () => ({
  executeSafeProxyRequest: (...args: unknown[]) => sendRequest(...args),
}));

import { db } from "@/db";
import { apiConnections, auditLogs, users, workspaces } from "@/db/schema";
import { executeAutomationWorkflow, resolveAutomationApproval } from "@/mastra/workflows/runner";
import { createWorkspaceAutomation } from "@/server/services/automation.service";
import {
  deleteMemory,
  listMemories,
  saveMemory,
  updateMemory,
} from "@/server/services/memory.service";
import { registerUserWithWorkspace } from "@/server/services/workspace.service";

type Owner = { workspaceId: string; userId: string };

async function createOwner(label: string): Promise<Owner> {
  const suffix = `${label}-${Date.now()}`;
  const created = await registerUserWithWorkspace({
    name: "Fase 10",
    email: `fase10-${suffix}@tokibi.studio`,
    password: "fase10-password-123",
    workspaceName: `WS ${suffix}`,
  });
  return { workspaceId: created.workspace.id, userId: created.user.id };
}

describe("Fase 10 — memória e aprovação no PostgreSQL", () => {
  let ana: Owner;
  let bia: Owner;

  beforeAll(async () => {
    ana = await createOwner("ana");
    bia = await createOwner("bia");
  });

  afterAll(async () => {
    for (const owner of [ana, bia]) {
      if (!owner) continue;
      await db.delete(workspaces).where(eq(workspaces.id, owner.workspaceId));
      await db.delete(users).where(eq(users.id, owner.userId));
    }
  });

  beforeEach(() => {
    sendRequest.mockReset();
    sendRequest.mockResolvedValue({ status: 201, durationMs: 5, data: { ok: true } });
  });

  it("guarda, corrige e apaga sem duplicar", async () => {
    const first = await saveMemory(ana, {
      content: "Prefere respostas curtas",
      category: "preference",
      source: "assistant",
    });
    await saveMemory(ana, {
      content: "prefere  respostas curtas",
      category: "preference",
      source: "user",
    });
    expect(await listMemories(ana)).toHaveLength(1);

    const updated = await updateMemory(ana, first.id, { content: "Prefere respostas longas" });
    expect(updated.content).toBe("Prefere respostas longas");
    await deleteMemory(ana, first.id);
    expect(await listMemories(ana)).toHaveLength(0);
  });

  it("isola a memória por usuário e workspace e recusa credenciais", async () => {
    const memory = await saveMemory(ana, {
      content: "Trabalha no Tokibi Studio",
      category: "project",
      source: "user",
    });
    expect(await listMemories(bia)).toHaveLength(0);
    expect(await listMemories({ ...ana, workspaceId: bia.workspaceId })).toHaveLength(0);
    await expect(deleteMemory(bia, memory.id)).rejects.toMatchObject({ httpStatus: 404 });
    await expect(
      saveMemory(ana, { content: "senha: abacaxi", category: "other", source: "user" }),
    ).rejects.toMatchObject({ httpStatus: 400 });
  });

  /** Cria uma conexão de escrita e uma automação que passa por ela e depois por uma condição. */
  async function startWriteRun() {
    const [connection] = await db
      .insert(apiConnections)
      .values({
        workspaceId: ana.workspaceId,
        name: "Criar item",
        method: "POST",
        accessMode: "write",
        url: "https://api.exemplo.com/itens",
        requiresHitl: true,
      })
      .returning();
    if (!connection) throw new Error("Conexão de teste não criada.");
    const definition = {
      version: 1,
      steps: [
        {
          id: "s1",
          name: "Criar",
          type: "api_call" as const,
          targetId: connection.id,
          config: { body: { nome: "teste" } },
        },
        { id: "s2", name: "Conferir", type: "condition" as const, config: { expectedStatus: 201 } },
      ],
    };
    const { automation } = await createWorkspaceAutomation(ana.workspaceId, ana.userId, {
      name: "Escrita com aprovação",
      triggerType: "manual",
      workflowDefinition: definition,
    });
    const run = await executeAutomationWorkflow({
      workspaceId: ana.workspaceId,
      automationId: automation.id,
      automationName: automation.name,
      triggeredBy: "teste",
      definition,
    });
    return { run, connection };
  }

  it("para antes da escrita e executa uma única vez após a aprovação", async () => {
    const { run, connection } = await startWriteRun();
    expect(run.status).toBe("waiting_hitl");
    expect(sendRequest).toHaveBeenCalledTimes(0);

    const decide = () => resolveAutomationApproval({ ...ana, runId: run.id, decision: "approved" });
    const results = await Promise.allSettled([decide(), decide()]);
    expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    expect(sendRequest).toHaveBeenCalledTimes(1);

    const done = results.find((item) => item.status === "fulfilled");
    expect(done?.status === "fulfilled" ? done.value.status : null).toBe("succeeded");
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.resourceId, connection.id));
    expect(logs.map((log) => log.hitlStatus)).toEqual(["approved"]);
  });

  it("não chama a API quando a pessoa rejeita", async () => {
    const { run } = await startWriteRun();
    const rejected = await resolveAutomationApproval({
      ...ana,
      runId: run.id,
      decision: "rejected",
    });
    expect(rejected.status).toBe("cancelled");
    expect(sendRequest).toHaveBeenCalledTimes(0);
  });

  it("recusa outro workspace e uma conexão alterada depois do pedido", async () => {
    const { run, connection } = await startWriteRun();
    await expect(
      resolveAutomationApproval({ ...bia, runId: run.id, decision: "approved" }),
    ).rejects.toMatchObject({ httpStatus: 404 });

    await db
      .update(apiConnections)
      .set({ url: "https://outro.exemplo.com" })
      .where(eq(apiConnections.id, connection.id));
    const failed = await resolveAutomationApproval({
      ...ana,
      runId: run.id,
      decision: "approved",
    });
    expect(failed.status).toBe("failed");
    expect(sendRequest).toHaveBeenCalledTimes(0);
  });

  it("falha de forma explícita quando não há IA configurada", async () => {
    const keys = ["LLM_API_KEY", "OPENAI_API_KEY", "LLM_BASE_URL"] as const;
    const saved = keys.map((key) => process.env[key]);
    keys.forEach((key) => delete process.env[key]);
    try {
      const definition = {
        version: 1,
        steps: [{ id: "s1", name: "Resumir", type: "llm_transform" as const, config: {} }],
      };
      const { automation } = await createWorkspaceAutomation(ana.workspaceId, ana.userId, {
        name: "Sem IA",
        triggerType: "manual",
        workflowDefinition: definition,
      });
      const run = await executeAutomationWorkflow({
        workspaceId: ana.workspaceId,
        automationId: automation.id,
        automationName: automation.name,
        triggeredBy: "teste",
        definition,
      });
      expect(run.status).toBe("failed");
      expect(run.errorMessage).toContain("Configure um provedor de IA");
    } finally {
      keys.forEach((key, index) => {
        const value = saved[index];
        if (value !== undefined) process.env[key] = value;
      });
    }
  });
});
