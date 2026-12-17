import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  deleteWorkspaceDataset,
  getWorkspaceDataset,
  updateWorkspaceDataset,
} from "@/server/services/dataset.service";
import { requireAuthSession } from "@/server/services/workspace.service";

const semanticColumnSchema = z.object({
  sourceKey: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string().default(""),
  semanticType: z.enum(["metric", "dimension", "date", "id", "status", "currency"]),
  unit: z.string().optional(),
  isHidden: z.boolean().optional(),
});

const updateDatasetSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  rootPath: z.string().trim().min(1).optional(),
  cacheTtlSeconds: z.number().int().min(0).max(86400).optional(),
  isToolEnabled: z.boolean().optional(),
  semanticLayer: z
    .object({
      businessSummary: z.string().default(""),
      columns: z.array(semanticColumnSchema).default([]),
    })
    .optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    const dataset = await getWorkspaceDataset(session.activeWorkspace.id, id);
    return NextResponse.json({ dataset });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao buscar DataSet." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateDatasetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
        { status: 400 },
      );
    }

    const dataset = await updateWorkspaceDataset(session.activeWorkspace.id, id, parsed.data);
    return NextResponse.json({ dataset });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao atualizar DataSet." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    await deleteWorkspaceDataset(session.activeWorkspace.id, id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao remover DataSet." }, { status: 500 });
  }
}
