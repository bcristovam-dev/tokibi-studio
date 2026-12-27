import "server-only";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { assistantMemories, type AssistantMemory, type MemoryCategory } from "@/db/schema";
import {
  looksLikeSecret,
  MAX_MEMORIES_PER_USER,
  MAX_MEMORY_LENGTH,
  normalizeMemoryContent,
} from "@/lib/assistant-memory";
import { AppError, ValidationError } from "@/lib/errors";

/** Dono da memória. Toda consulta filtra pelos dois campos. */
export interface MemoryOwner {
  workspaceId: string;
  userId: string;
}

function ownedBy(owner: MemoryOwner) {
  return and(
    eq(assistantMemories.workspaceId, owner.workspaceId),
    eq(assistantMemories.userId, owner.userId),
  );
}

function validateContent(raw: string): string {
  const content = normalizeMemoryContent(raw);
  if (content.length < 3) throw new ValidationError("Escreva um fato com pelo menos 3 caracteres.");
  if (content.length > MAX_MEMORY_LENGTH) {
    throw new ValidationError(`O fato pode ter até ${MAX_MEMORY_LENGTH} caracteres.`);
  }
  if (looksLikeSecret(content)) {
    throw new ValidationError(
      "Isso parece uma senha ou chave. Guarde credenciais no cofre do API Studio, não na memória.",
    );
  }
  return content;
}

function notFound() {
  return new AppError({
    code: "MEMORY_NOT_FOUND",
    httpStatus: 404,
    safeMessage: "Memória não encontrada.",
  });
}

export async function listMemories(owner: MemoryOwner): Promise<AssistantMemory[]> {
  return db
    .select()
    .from(assistantMemories)
    .where(ownedBy(owner))
    .orderBy(desc(assistantMemories.updatedAt))
    .limit(MAX_MEMORIES_PER_USER);
}

/**
 * Guarda um fato. Se o mesmo texto já existe, atualiza o registro em vez de duplicar.
 * @param owner Usuário e workspace donos do fato.
 * @param input Texto, categoria e origem (`assistant` no chat, `user` na tela Memória).
 */
export async function saveMemory(
  owner: MemoryOwner,
  input: { content: string; category: MemoryCategory; source: "assistant" | "user" },
): Promise<AssistantMemory> {
  const content = validateContent(input.content);

  const [existing] = await db
    .select({ id: assistantMemories.id })
    .from(assistantMemories)
    .where(and(ownedBy(owner), sql`lower(${assistantMemories.content}) = lower(${content})`));
  if (existing) {
    return updateMemory(owner, existing.id, { content, category: input.category });
  }

  const [total] = await db.select({ value: count() }).from(assistantMemories).where(ownedBy(owner));
  if ((total?.value ?? 0) >= MAX_MEMORIES_PER_USER) {
    throw new ValidationError(
      `A memória chegou ao limite de ${MAX_MEMORIES_PER_USER} fatos. Apague algum em /memory.`,
    );
  }

  const [created] = await db
    .insert(assistantMemories)
    .values({ ...owner, content, category: input.category, source: input.source })
    .returning();
  if (!created) throw new Error("Falha ao gravar a memória.");
  return created;
}

export async function updateMemory(
  owner: MemoryOwner,
  memoryId: string,
  input: { content?: string; category?: MemoryCategory },
): Promise<AssistantMemory> {
  const [updated] = await db
    .update(assistantMemories)
    .set({
      ...(input.content !== undefined ? { content: validateContent(input.content) } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      updatedAt: new Date(),
    })
    .where(and(ownedBy(owner), eq(assistantMemories.id, memoryId)))
    .returning();
  if (!updated) throw notFound();
  return updated;
}

export async function deleteMemory(owner: MemoryOwner, memoryId: string): Promise<void> {
  const [deleted] = await db
    .delete(assistantMemories)
    .where(and(ownedBy(owner), eq(assistantMemories.id, memoryId)))
    .returning({ id: assistantMemories.id });
  if (!deleted) throw notFound();
}
