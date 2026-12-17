import "dotenv/config";
import { RequestContext } from "@mastra/core/request-context";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { db } from "@/db";
import { automations, dashboards, users, workspaces } from "@/db/schema";
import { REQUEST_CONTEXT_KEYS } from "@/mastra/model";
import {
  addWidgetToDashboardTool,
  createAutomationTool,
  createDashboardTool,
} from "@/mastra/tools/studio-builder-tools";
import { registerUserWithWorkspace } from "@/server/services/workspace.service";

describe("Global Mastra Studio Builder Tools", () => {
  let userId = "";
  let workspaceId = "";

  beforeAll(async () => {
    const suffix = Date.now();
    const created = await registerUserWithWorkspace({
      name: "Builder Tester",
      email: `builder-${suffix}@tokibi.studio`,
      password: "builder-password-123",
      workspaceName: `WS Builder ${suffix}`,
    });
    userId = created.user.id;
    workspaceId = created.workspace.id;
  });

  afterAll(async () => {
    if (workspaceId) {
      await db.delete(automations).where(eq(automations.workspaceId, workspaceId));
      await db.delete(dashboards).where(eq(dashboards.workspaceId, workspaceId));
      await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    }
    if (userId) {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  it("rejeita criação quando não há sessão autenticada no RequestContext", async () => {
    const res = await createDashboardTool.execute!(
      { name: "Sem Sessão" },
      { requestContext: new RequestContext() },
    );
    expect((res as { created: boolean }).created).toBe(false);
  });

  it("cria dashboard com widget inicial, adiciona novo widget e cria automação via tools globais", async () => {
    const requestContext = new RequestContext();
    requestContext.set(REQUEST_CONTEXT_KEYS.userId, userId);
    requestContext.set(REQUEST_CONTEXT_KEYS.activeWorkspaceId, workspaceId);

    const dashRes = (await createDashboardTool.execute!(
      {
        name: "Painel Executivo Chat",
        initialWidgets: [
          {
            title: "Total Geral",
            widgetType: "kpi",
            aggregation: "count",
            format: "number",
          },
        ],
      },
      { requestContext },
    )) as { created: boolean; dashboardId: string; widgetsCreated: unknown[] };

    expect(dashRes.created).toBe(true);
    expect(dashRes.widgetsCreated).toHaveLength(1);

    const widgetRes = (await addWidgetToDashboardTool.execute!(
      {
        dashboardSlugOrId: dashRes.dashboardId,
        widget: {
          title: "Tabela Dinâmica",
          widgetType: "data_table",
          aggregation: "count",
          format: "number",
        },
      },
      { requestContext },
    )) as { created: boolean; title: string };

    expect(widgetRes.created).toBe(true);
    expect(widgetRes.title).toBe("Tabela Dinâmica");

    const autoRes = (await createAutomationTool.execute!(
      {
        name: "Resumo Diário via Chat",
        triggerType: "cron",
        cronExpression: "0 9 * * *",
        aiPrompt: "Resuma os KPIs diários.",
      },
      { requestContext },
    )) as { created: boolean; triggerType: string };

    expect(autoRes.created).toBe(true);
    expect(autoRes.triggerType).toBe("cron");
  });
});
