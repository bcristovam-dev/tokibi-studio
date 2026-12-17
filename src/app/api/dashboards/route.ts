import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  createWorkspaceDashboard,
  listWorkspaceDashboards,
} from "@/server/services/dashboard.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

const createDashboardSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do dashboard.").max(120),
  description: z.string().max(500).nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const items = await listWorkspaceDashboards(session.activeWorkspace.id);
    return NextResponse.json({ dashboards: items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao listar dashboards." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const body = await request.json().catch(() => null);
    const parsed = createDashboardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados do dashboard inválidos." },
        { status: 400 },
      );
    }

    const dashboard = await createWorkspaceDashboard(
      session.activeWorkspace.id,
      session.user.id,
      parsed.data,
    );

    return NextResponse.json({ dashboard }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao criar dashboard." }, { status: 500 });
  }
}
