import "server-only";
import { createTool } from "@mastra/core/tools";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { apiConnections, dashboards, datasets, workspaces } from "@/db/schema";
import { REQUEST_CONTEXT_KEYS } from "../model";

export const getWorkspaceSummaryTool = createTool({
  id: "get-workspace-summary",
  description:
    "Consulta no PostgreSQL um resumo em tempo real do workspace autenticado ativo no Tokibi Studio (conexões de API, DataSets e Dashboards cadastrados).",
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
      })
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

    const [connectionsList, datasetsList, dashboardsList] = await Promise.all([
      db.select().from(apiConnections).where(eq(apiConnections.workspaceId, workspace.id)),
      db.select().from(datasets).where(eq(datasets.workspaceId, workspace.id)),
      db.select().from(dashboards).where(eq(dashboards.workspaceId, workspace.id)),
    ]);

    return {
      found: true,
      workspaceName: workspace.name,
      workspaceSlug: workspace.slug,
      counts: {
        apiConnections: connectionsList.length,
        datasets: datasetsList.length,
        dashboards: dashboardsList.length,
      },
      datasets: inputData.includeDatasets
        ? datasetsList.map((d) => ({
            name: d.name,
            slug: d.slug,
            description: d.description,
          }))
        : undefined,
    };
  },
});
