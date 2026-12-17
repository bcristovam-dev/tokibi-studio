import { NextRequest, NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { suggestSemanticLayerWithAI } from "@/server/datasets/semantic-suggester";
import { fetchDatasetRows } from "@/server/services/dataset.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getAuthSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { id } = await context.params;
    const datasetData = await fetchDatasetRows(session.activeWorkspace.id, id, {
      forceRefresh: false,
    });

    const suggestion = await suggestSemanticLayerWithAI(
      datasetData.dataset.name,
      datasetData.rows,
    );

    return NextResponse.json({
      datasetId: id,
      source: suggestion.source,
      semanticLayer: suggestion.semanticLayer,
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json(
      { error: "Erro inesperado ao sugerir camada semântica." },
      { status: 500 },
    );
  }
}
