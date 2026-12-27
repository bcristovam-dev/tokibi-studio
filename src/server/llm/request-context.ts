import "server-only";
import type { RequestContext } from "@mastra/core/request-context";
import { REQUEST_CONTEXT_KEYS } from "@/mastra/model";
import { resolveActiveChatGPTModel } from "@/server/llm/chatgpt-models";
import { extractChatGPTSessionId, getChatGPTConnection } from "@/server/llm/chatgpt-session";
import { getWorkspaceLlmRuntimeConfig } from "@/server/services/settings.service";

/** Copia para o contexto o provedor, o modelo e a chave escolhidos em `/settings`. */
export async function applyWorkspaceLlmConfig(
  requestContext: RequestContext,
  workspaceId: string,
): Promise<void> {
  const config = await getWorkspaceLlmRuntimeConfig(workspaceId);
  requestContext.set(REQUEST_CONTEXT_KEYS.llmProvider, config.provider);
  requestContext.set(REQUEST_CONTEXT_KEYS.llmModel, config.model);
  if (config.apiKey) requestContext.set(REQUEST_CONTEXT_KEYS.llmApiKey, config.apiKey);
  if (config.baseUrl) requestContext.set(REQUEST_CONTEXT_KEYS.llmBaseUrl, config.baseUrl);
}

/**
 * Acrescenta o token da assinatura ChatGPT quando o navegador tem uma sessão conectada.
 * Execuções agendadas não têm navegador, então não passam por aqui.
 */
export async function applyChatGPTSession(
  requestContext: RequestContext,
  request: Request,
): Promise<void> {
  const sessionId = extractChatGPTSessionId(request);
  if (!sessionId) return;
  try {
    const connection = await getChatGPTConnection(sessionId, true);
    if (!connection) return;
    requestContext.set(REQUEST_CONTEXT_KEYS.chatgptAccessToken, connection.accessToken);
    const signal = AbortSignal.any([
      connection.abort.signal,
      request.signal,
      AbortSignal.timeout(10_000),
    ]);
    const activeModel = await resolveActiveChatGPTModel(connection, signal).catch(() => null);
    if (activeModel?.slug) {
      requestContext.set(REQUEST_CONTEXT_KEYS.chatgptModel, activeModel.slug);
    }
  } catch {
    // Se o refresh falhar, segue sem token OAuth. Quem usa o modelo devolve um erro controlado.
  }
}
