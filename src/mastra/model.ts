import "server-only";
import { createOpenAI } from "@ai-sdk/openai";
import type { RequestContext } from "@mastra/core/request-context";
import { getServerEnv } from "@/lib/env";
import { OPENAI_API_RESOURCE } from "@/server/llm/chatgpt-session";

export const REQUEST_CONTEXT_KEYS = {
  chatgptAccessToken: "chatgptAccessToken",
  chatgptModel: "chatgptModel",
  activeWorkspaceId: "activeWorkspaceId",
  activeWorkspaceSlug: "activeWorkspaceSlug",
  userId: "userId",
} as const;

/**
 * Garante `store: false` nas chamadas `/responses` feitas com token OAuth direto do ChatGPT
 * (`chatgpt.tokens.use.direct`), requisito do endpoint oficial da OpenAI.
 */
function createChatGPTResponsesFetch(): typeof fetch {
  return async (input, init) => {
    if (init?.method === "POST" && typeof init.body === "string") {
      try {
        const parsed = JSON.parse(init.body) as Record<string, unknown>;
        if (parsed && typeof parsed === "object" && parsed.store !== false) {
          parsed.store = false;
          return fetch(input, { ...init, body: JSON.stringify(parsed) });
        }
      } catch {
        // Se não for JSON, segue sem modificar o body.
      }
    }
    return fetch(input, init);
  };
}

/**
 * Resolve o modelo LLM para os agentes Mastra:
 * 1) Se houver sessão OAuth ativa do ChatGPT no RequestContext, usa a assinatura conectada via Responses API.
 * 2) Caso contrário, usa LLM_API_KEY / LLM_BASE_URL / LLM_MODEL (compatível com OpenAI, OpenRouter, Ollama ou AIMock).
 */
export function getTokibiModel(requestContext?: RequestContext, modelOverride?: string) {
  const oauthToken = requestContext?.get(REQUEST_CONTEXT_KEYS.chatgptAccessToken);
  const oauthModel = requestContext?.get(REQUEST_CONTEXT_KEYS.chatgptModel);

  if (typeof oauthToken === "string" && oauthToken.length > 0) {
    const provider = createOpenAI({
      apiKey: oauthToken,
      baseURL: OPENAI_API_RESOURCE,
      fetch: createChatGPTResponsesFetch(),
    });
    const selectedModel =
      modelOverride || (typeof oauthModel === "string" && oauthModel.length > 0 ? oauthModel : "gpt-4o-mini");
    return provider.responses(selectedModel);
  }

  const env = getServerEnv();
  const apiKey = env.LLM_API_KEY || env.OPENAI_API_KEY || "tokibi-local-dev-key";
  const baseURL = env.LLM_BASE_URL?.trim() || undefined;
  const modelName = modelOverride || env.LLM_MODEL;

  const provider = createOpenAI({
    apiKey,
    baseURL,
  });

  return provider(modelName);
}
