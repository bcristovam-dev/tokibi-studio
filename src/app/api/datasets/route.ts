import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  createWorkspaceDataset,
  listWorkspaceDatasets,
} from "@/server/services/dataset.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

const semanticColumnSchema = z.object({
  sourceKey: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string().default(""),
  semanticType: z.enum(["metric", "dimension", "date", "id", "status", "currency"]),
  unit: z.string().optional(),
  isHidden: z.boolean().optional(),
});

const createDatasetSchema = z.object({
  apiConnectionId: z.string().uuid("Selecione uma conexão de API válida."),
  name: z.string().trim().min(2, "Informe um nome para o DataSet.").max(120),
  slug: z.string().trim().max(60).optional(),
  description: z.string().max(500).nullable().optional(),
  rootPath: z.string().trim().min(1).default("$"),
  cacheTtlSeconds: z.number().int().min(0).max(86400).default(300),
  isToolEnabled: z.boolean().default(true),
  semanticLayer: z
    .object({
      businessSummary: z.string().default(""),
      columns: z.array(semanticColumnSchema).default([]),
    })
    .optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const items = await listWorkspaceDatasets(session.activeWorkspace.id);
    return NextResponse.json({ datasets: items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao listar DataSets." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const body = await request.json().catch(() => null);
    const parsed = createDatasetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados do DataSet inválidos." },
        { status: 400 },
      );
    }

    const dataset = await createWorkspaceDataset(
      session.activeWorkspace.id,
      session.user.id,
      parsed.data,
    );

    return NextResponse.json({ dataset }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao criar DataSet." }, { status: 500 });
  }
}
