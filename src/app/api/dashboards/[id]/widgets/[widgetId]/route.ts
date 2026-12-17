import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  deleteDashboardWidget,
  updateDashboardWidget,
} from "@/server/services/dashboard.service";
import { requireAuthSession } from "@/server/services/workspace.service";

const updateWidgetSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  widgetType: z.enum(["kpi", "line_chart", "bar_chart", "pie_chart", "data_table"]).optional(),
  datasetId: z.string().uuid().nullable().optional(),
  position: z
    .object({
      x: z.number().int().min(0),
      y: z.number().int().min(0),
      w: z.number().int().min(1).max(12),
      h: z.number().int().min(1).max(12),
    })
    .optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; widgetId: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id, widgetId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateWidgetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados do widget inválidos." }, { status: 400 });
    }

    const widget = await updateDashboardWidget(
      session.activeWorkspace.id,
      id,
      widgetId,
      parsed.data,
    );
    return NextResponse.json({ widget });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao atualizar widget." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; widgetId: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id, widgetId } = await context.params;
    await deleteDashboardWidget(session.activeWorkspace.id, id, widgetId);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao remover widget." }, { status: 500 });
  }
}
