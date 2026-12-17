import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { dashboards, widgets, type Dashboard, type Widget } from "@/db/schema";
import { AppError } from "@/lib/errors";
import type {
  DashboardGlobalFilter,
  WidgetActionConfig,
  WidgetConfig,
  WidgetPosition,
} from "@/types/database";

export type WidgetType = Widget["widgetType"];

export interface CreateWidgetInput {
  datasetId?: string | null;
  title: string;
  widgetType: WidgetType;
  position?: WidgetPosition;
  config?: WidgetConfig;
  actionsConfig?: WidgetActionConfig[];
}

function slugifyDashboardName(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "dashboard";
}

async function generateUniqueDashboardSlug(workspaceId: string, name: string): Promise<string> {
  const base = slugifyDashboardName(name);
  let candidate = base;
  let suffix = 1;

  while (true) {
    const [existing] = await db
      .select({ id: dashboards.id })
      .from(dashboards)
      .where(and(eq(dashboards.workspaceId, workspaceId), eq(dashboards.slug, candidate)));
    if (!existing) return candidate;
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
}

export async function listWorkspaceDashboards(workspaceId: string): Promise<Dashboard[]> {
  return db
    .select()
    .from(dashboards)
    .where(eq(dashboards.workspaceId, workspaceId))
    .orderBy(desc(dashboards.updatedAt));
}

export async function getWorkspaceDashboard(
  workspaceId: string,
  dashboardId: string,
): Promise<{ dashboard: Dashboard; widgets: Widget[] }> {
  const [dashboard] = await db
    .select()
    .from(dashboards)
    .where(and(eq(dashboards.id, dashboardId), eq(dashboards.workspaceId, workspaceId)));

  if (!dashboard) {
    throw new AppError({
      code: "DASHBOARD_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Dashboard não encontrado neste workspace.",
    });
  }

  const dashboardWidgets = await db
    .select()
    .from(widgets)
    .where(eq(widgets.dashboardId, dashboard.id))
    .orderBy(asc(widgets.createdAt));

  return { dashboard, widgets: dashboardWidgets };
}

export async function createWorkspaceDashboard(
  workspaceId: string,
  userId: string,
  input: { name: string; description?: string | null },
): Promise<Dashboard> {
  const slug = await generateUniqueDashboardSlug(workspaceId, input.name);

  const [created] = await db
    .insert(dashboards)
    .values({
      workspaceId,
      name: input.name.trim(),
      slug,
      description: input.description?.trim() || null,
      globalFilters: [],
      layoutConfig: { columns: 12, rowHeight: 80 },
      isPublished: false,
      createdBy: userId,
    })
    .returning();

  if (!created) {
    throw new AppError({
      code: "DASHBOARD_CREATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível criar o dashboard.",
    });
  }

  return created;
}

export async function updateWorkspaceDashboard(
  workspaceId: string,
  dashboardId: string,
  input: {
    name?: string;
    description?: string | null;
    globalFilters?: DashboardGlobalFilter[];
    isPublished?: boolean;
  },
): Promise<Dashboard> {
  const { dashboard: existing } = await getWorkspaceDashboard(workspaceId, dashboardId);

  const [updated] = await db
    .update(dashboards)
    .set({
      name: input.name !== undefined ? input.name.trim() : existing.name,
      description:
        input.description !== undefined ? input.description?.trim() || null : existing.description,
      globalFilters: input.globalFilters ?? existing.globalFilters,
      isPublished: input.isPublished ?? existing.isPublished,
      updatedAt: new Date(),
    })
    .where(and(eq(dashboards.id, dashboardId), eq(dashboards.workspaceId, workspaceId)))
    .returning();

  if (!updated) {
    throw new AppError({
      code: "DASHBOARD_UPDATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível atualizar o dashboard.",
    });
  }

  return updated;
}

export async function deleteWorkspaceDashboard(workspaceId: string, dashboardId: string) {
  const [deleted] = await db
    .delete(dashboards)
    .where(and(eq(dashboards.id, dashboardId), eq(dashboards.workspaceId, workspaceId)))
    .returning({ id: dashboards.id });

  if (!deleted) {
    throw new AppError({
      code: "DASHBOARD_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Dashboard não encontrado neste workspace.",
    });
  }

  return deleted;
}

export async function createDashboardWidget(
  workspaceId: string,
  dashboardId: string,
  input: CreateWidgetInput,
): Promise<Widget> {
  const { widgets: existingWidgets } = await getWorkspaceDashboard(workspaceId, dashboardId);

  const defaultWidth =
    input.widgetType === "kpi" ? 4 : input.widgetType === "data_table" ? 12 : 6;
  const defaultHeight = input.widgetType === "kpi" ? 2 : 4;

  const [created] = await db
    .insert(widgets)
    .values({
      dashboardId,
      datasetId: input.datasetId ?? null,
      title: input.title.trim(),
      widgetType: input.widgetType,
      position: input.position ?? {
        x: 0,
        y: existingWidgets.length * 2,
        w: defaultWidth,
        h: defaultHeight,
      },
      config: input.config ?? {},
      actionsConfig: input.actionsConfig ?? [],
    })
    .returning();

  if (!created) {
    throw new AppError({
      code: "WIDGET_CREATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível adicionar o widget.",
    });
  }

  return created;
}

export async function updateDashboardWidget(
  workspaceId: string,
  dashboardId: string,
  widgetId: string,
  input: Partial<CreateWidgetInput>,
): Promise<Widget> {
  await getWorkspaceDashboard(workspaceId, dashboardId);

  const [existing] = await db
    .select()
    .from(widgets)
    .where(and(eq(widgets.id, widgetId), eq(widgets.dashboardId, dashboardId)));

  if (!existing) {
    throw new AppError({
      code: "WIDGET_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Widget não encontrado neste dashboard.",
    });
  }

  const [updated] = await db
    .update(widgets)
    .set({
      title: input.title !== undefined ? input.title.trim() : existing.title,
      widgetType: input.widgetType ?? existing.widgetType,
      datasetId: input.datasetId !== undefined ? input.datasetId : existing.datasetId,
      position: input.position ?? existing.position,
      config: input.config ?? existing.config,
      actionsConfig: input.actionsConfig ?? existing.actionsConfig,
      updatedAt: new Date(),
    })
    .where(and(eq(widgets.id, widgetId), eq(widgets.dashboardId, dashboardId)))
    .returning();

  if (!updated) {
    throw new AppError({
      code: "WIDGET_UPDATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível atualizar o widget.",
    });
  }

  return updated;
}

export async function deleteDashboardWidget(
  workspaceId: string,
  dashboardId: string,
  widgetId: string,
) {
  await getWorkspaceDashboard(workspaceId, dashboardId);

  const [deleted] = await db
    .delete(widgets)
    .where(and(eq(widgets.id, widgetId), eq(widgets.dashboardId, dashboardId)))
    .returning({ id: widgets.id });

  if (!deleted) {
    throw new AppError({
      code: "WIDGET_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Widget não encontrado neste dashboard.",
    });
  }

  return deleted;
}
