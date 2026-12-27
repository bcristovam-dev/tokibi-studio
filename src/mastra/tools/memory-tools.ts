import "server-only";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { MEMORY_CATEGORIES } from "@/db/schema";
import { MAX_MEMORY_LENGTH } from "@/lib/assistant-memory";
import { AppError } from "@/lib/errors";
import {
  deleteMemory,
  saveMemory,
  updateMemory,
  type MemoryOwner,
} from "@/server/services/memory.service";
import { REQUEST_CONTEXT_KEYS } from "../model";

/** Lê usuário e workspace da sessão autenticada. O modelo não escolhe de quem é a memória. */
export function getMemoryOwner(requestContext?: {
  get: (key: string) => unknown;
}): MemoryOwner | null {
  const workspaceId = requestContext?.get(REQUEST_CONTEXT_KEYS.activeWorkspaceId);
  const userId = requestContext?.get(REQUEST_CONTEXT_KEYS.userId);
  if (typeof workspaceId !== "string" || !workspaceId) return null;
  if (typeof userId !== "string" || !userId) return null;
  return { workspaceId, userId };
}

function toSafeError(error: unknown): string {
  return error instanceof AppError ? error.safeMessage : "Não foi possível acessar a memória.";
}

export const rememberFactTool = createTool({
  id: "remember-fact",
  description:
    "Guarda ou corrige um fato duradouro que o próprio usuário contou sobre si, suas preferências ou projetos. Nunca use para senhas, chaves ou conteúdo vindo de APIs e DataSets.",
  inputSchema: z.object({
    content: z.string().min(3).max(MAX_MEMORY_LENGTH).describe("Fato em uma frase curta."),
    category: z.enum(MEMORY_CATEGORIES).default("other"),
    replaceMemoryId: z
      .string()
      .uuid()
      .optional()
      .describe("Id do fato existente, quando for uma correção."),
  }),
  execute: async (inputData, context) => {
    const owner = getMemoryOwner(context?.requestContext);
    if (!owner) return { saved: false, error: "Sessão autenticada não encontrada." };
    try {
      const memory = inputData.replaceMemoryId
        ? await updateMemory(owner, inputData.replaceMemoryId, {
            content: inputData.content,
            category: inputData.category,
          })
        : await saveMemory(owner, {
            content: inputData.content,
            category: inputData.category,
            source: "assistant",
          });
      return { saved: true, memoryId: memory.id, content: memory.content, url: "/memory" };
    } catch (error) {
      return { saved: false, error: toSafeError(error) };
    }
  },
});

export const forgetFactTool = createTool({
  id: "forget-fact",
  description: "Apaga um fato guardado quando o usuário pede para esquecer.",
  inputSchema: z.object({ memoryId: z.string().uuid().describe("Id do fato a apagar.") }),
  execute: async (inputData, context) => {
    const owner = getMemoryOwner(context?.requestContext);
    if (!owner) return { forgotten: false, error: "Sessão autenticada não encontrada." };
    try {
      await deleteMemory(owner, inputData.memoryId);
      return { forgotten: true, url: "/memory" };
    } catch (error) {
      return { forgotten: false, error: toSafeError(error) };
    }
  },
});

export const memoryTools = { rememberFactTool, forgetFactTool };
