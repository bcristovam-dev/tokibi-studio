import "server-only";
import { createTool } from "@mastra/core/tools";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { apiConnections, automations, dashboards, datasets, workspaces } from "@/db/schema";
import { REQUEST_CONTEXT_KEYS } from "../model";

export const getWorkspaceSummaryTool = createTool({
  id: "get-workspace-summary",
  description:
    "Consulta no PostgreSQL um resumo completo em tempo real do workspace autenticado ativo no Tokibi Studio (conexões de API com método e modo read/write, DataSets, Dashboards e Automações cadastradas).",
  inputSchema: z.object({
    includeDatasets: z
      .boolean()
      .default(true)
      .describe("Incluir a lista resumida de DataSets cadastrados no workspace ativo."),
  }),
  outputSchema: z.object({
    found: z.boolean(),
    workspaceName: z.string().optional(),
    workspaceSlug: z.string().optional(),
    counts: z
      .object({
        apiConnections: z.number(),
        datasets: z.number(),
        dashboards: z.number(),
        automations: z.number(),
      })
      .optional(),
    apiConnections: z
      .array(
        z.object({
          name: z.string(),
          method: z.string(),
          accessMode: z.string(),
          requiresHitl: z.boolean(),
          url: z.string(),
        }),
      )
      .optional(),
    datasets: z
      .array(
        z.object({
          name: z.string(),
          slug: z.string(),
          description: z.string().nullable(),
        }),
      )
      .optional(),
    dashboards: z
      .array(
        z.object({
          name: z.string(),
          slug: z.string(),
        }),
      )
      .optional(),
    automations: z
      .array(
        z.object({
          name: z.string(),
          triggerType: z.string(),
          isActive: z.boolean(),
        }),
      )
      .optional(),
  }),
  execute: async (inputData, context) => {
    const activeWorkspaceId = context?.requestContext?.get(
      REQUEST_CONTEXT_KEYS.activeWorkspaceId,
    );

    if (typeof activeWorkspaceId !== "string" || !activeWorkspaceId) {
      return { found: false };
    }

    const [workspace] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, activeWorkspaceId));

    if (!workspace) {
      return { found: false };
    }

    const [connectionsList, datasetsList, dashboardsList, automationsList] = await Promise.all([
      db.select().from(apiConnections).where(eq(apiConnections.workspaceId, workspace.id)),
      db.select().from(datasets).where(eq(datasets.workspaceId, workspace.id)),
      db.select().from(dashboards).where(eq(dashboards.workspaceId, workspace.id)),
      db.select().from(automations).where(eq(automations.workspaceId, workspace.id)),
    ]);

    return {
      found: true,
      workspaceName: workspace.name,
      workspaceSlug: workspace.slug,
      counts: {
        apiConnections: connectionsList.length,
        datasets: datasetsList.length,
        dashboards: dashboardsList.length,
        automations: automationsList.length,
      },
      apiConnections: connectionsList.map((c) => ({
        name: c.name,
        method: c.method,
        accessMode: c.accessMode,
        requiresHitl: c.requiresHitl,
        url: c.url,
      })),
      datasets: inputData.includeDatasets
        ? datasetsList.map((d) => ({
            name: d.name,
            slug: d.slug,
            description: d.description,
          }))
        : undefined,
      dashboards: dashboardsList.map((d) => ({
        name: d.name,
        slug: d.slug,
      })),
      automations: automationsList.map((a) => ({
        name: a.name,
        triggerType: a.triggerType,
        isActive: a.isActive,
      })),
    };
  },
});
