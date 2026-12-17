import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { createDashboardWidget } from "@/server/services/dashboard.service";
import { requireAuthSession } from "@/server/services/workspace.service";

const createWidgetSchema = z.object({
  datasetId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2, "Informe o título do widget.").max(120),
  widgetType: z.enum(["kpi", "line_chart", "bar_chart", "pie_chart", "data_table"]),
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

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = createWidgetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Configuração de widget inválida." },
        { status: 400 },
      );
    }

    const widget = await createDashboardWidget(session.activeWorkspace.id, id, parsed.data);
    return NextResponse.json({ widget }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao criar widget." }, { status: 500 });
  }
}
