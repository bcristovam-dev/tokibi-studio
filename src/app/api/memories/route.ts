import { NextResponse } from "next/server";
import { z } from "zod";
import { MEMORY_CATEGORIES } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { listMemories, saveMemory } from "@/server/services/memory.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createMemorySchema = z.object({
  content: z.string(),
  category: z.enum(MEMORY_CATEGORIES).default("other"),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const memories = await listMemories({
      workspaceId: session.activeWorkspace.id,
      userId: session.user.id,
    });
    return NextResponse.json({ memories }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao carregar a memória." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const parsed = createMemorySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados da memória inválidos." }, { status: 400 });
    }
    const memory = await saveMemory(
      { workspaceId: session.activeWorkspace.id, userId: session.user.id },
      { ...parsed.data, source: "user" },
    );
    return NextResponse.json({ memory }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao salvar a memória." }, { status: 500 });
  }
}
