import { NextResponse } from "next/server";
import { z } from "zod";
import { MEMORY_CATEGORIES } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { deleteMemory, updateMemory } from "@/server/services/memory.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();
const updateMemorySchema = z.object({
  content: z.string().optional(),
  category: z.enum(MEMORY_CATEGORIES).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuthSession(request);
    const id = idSchema.safeParse((await context.params).id);
    const parsed = updateMemorySchema.safeParse(await request.json().catch(() => null));
    if (!id.success || !parsed.success) {
      return NextResponse.json({ error: "Dados da memória inválidos." }, { status: 400 });
    }
    const memory = await updateMemory(
      { workspaceId: session.activeWorkspace.id, userId: session.user.id },
      id.data,
      parsed.data,
    );
    return NextResponse.json({ memory });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao atualizar a memória." }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuthSession(request);
    const id = idSchema.safeParse((await context.params).id);
    if (!id.success) {
      return NextResponse.json({ error: "Memória inválida." }, { status: 400 });
    }
    await deleteMemory(
      { workspaceId: session.activeWorkspace.id, userId: session.user.id },
      id.data,
    );
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao apagar a memória." }, { status: 500 });
  }
}
