import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { fetchDatasetRows } from "@/server/services/dataset.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const previewSchema = z.object({
  forceRefresh: z.boolean().default(false),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = previewSchema.safeParse(body);

    const result = await fetchDatasetRows(session.activeWorkspace.id, id, {
      forceRefresh: parsed.success ? parsed.data.forceRefresh : false,
    });

    return NextResponse.json({
      dataset: result.dataset,
      totalRows: result.totalRows,
      fromCache: result.fromCache,
      cachedAt: result.cachedAt,
      semanticLayer: result.semanticLayer,
      rows: result.rows.slice(0, 50),
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: error.safeMessage, code: error.code },
        { status: error.httpStatus },
      );
    }
    return NextResponse.json({ error: "Erro ao carregar preview do DataSet." }, { status: 500 });
  }
}
