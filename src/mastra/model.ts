import "server-only";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { RequestContext } from "@mastra/core/request-context";
import { getServerEnv } from "@/lib/env";
import { OPENAI_API_RESOURCE } from "@/server/llm/chatgpt-session";
import type { WorkspaceLlmProvider } from "@/types/database";

export const REQUEST_CONTEXT_KEYS = {
  chatgptAccessToken: "chatgptAccessToken",
  chatgptModel: "chatgptModel",
  llmProvider: "llmProvider",
  llmModel: "llmModel",
  llmApiKey: "llmApiKey",
  llmBaseUrl: "llmBaseUrl",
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
 * Resolve o modelo LLM para os agentes Mastra com roteamento multi-provedor:
 * 1) Provedor explicitamente configurado no Workspace (/settings):
 *    - `gemini`: Google Gemini API via `@ai-sdk/google`
 *    - `openai`: OpenAI API Key
 *    - `openrouter`: OpenRouter (compatível OpenAI)
 *    - `aimock`: Servidor local AIMock (http://127.0.0.1:4010/v1)
 *    - `chatgpt_oauth`: Assinatura ChatGPT via OAuth2 + Responses API (`store: false`)
 * 2) Modo `auto`: prioriza ChatGPT OAuth conectado; fallback para variáveis `.env`.
 */
export function getTokibiModel(requestContext?: RequestContext, modelOverride?: string) {
  const providerRaw = requestContext?.get(REQUEST_CONTEXT_KEYS.llmProvider);
  const providerChoice: WorkspaceLlmProvider =
    providerRaw === "chatgpt_oauth" ||
    providerRaw === "gemini" ||
    providerRaw === "openai" ||
    providerRaw === "openrouter" ||
    providerRaw === "aimock"
      ? providerRaw
      : "auto";

  const wsModel = requestContext?.get(REQUEST_CONTEXT_KEYS.llmModel);
  const wsApiKey = requestContext?.get(REQUEST_CONTEXT_KEYS.llmApiKey);
  const wsBaseUrl = requestContext?.get(REQUEST_CONTEXT_KEYS.llmBaseUrl);

  const oauthToken = requestContext?.get(REQUEST_CONTEXT_KEYS.chatgptAccessToken);
  const oauthModel = requestContext?.get(REQUEST_CONTEXT_KEYS.chatgptModel);

  const env = getServerEnv();

  if (providerChoice === "gemini") {
    const apiKey =
      (typeof wsApiKey === "string" && wsApiKey.trim()) ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      "";
    const google = createGoogleGenerativeAI({ apiKey });
    const modelName =
      modelOverride ||
      (typeof wsModel === "string" && wsModel.trim() ? wsModel.trim() : "gemini-2.5-flash");
    return google(modelName);
  }

  if (providerChoice === "openrouter") {
    const apiKey =
      (typeof wsApiKey === "string" && wsApiKey.trim()) ||
      env.LLM_API_KEY ||
      "tokibi-openrouter-key";
    const baseURL =
      (typeof wsBaseUrl === "string" && wsBaseUrl.trim()) || "https://openrouter.ai/api/v1";
    const modelName =
      modelOverride ||
      (typeof wsModel === "string" && wsModel.trim()
        ? wsModel.trim()
        : "google/gemini-2.5-flash");
    const openrouter = createOpenAI({ apiKey, baseURL });
    return openrouter(modelName);
  }

  if (providerChoice === "aimock") {
    const baseURL =
      (typeof wsBaseUrl === "string" && wsBaseUrl.trim()) ||
      env.LLM_BASE_URL?.trim() ||
      "http://127.0.0.1:4010/v1";
    const modelName =
      modelOverride ||
      (typeof wsModel === "string" && wsModel.trim() ? wsModel.trim() : "gpt-4o-mini");
    const aimock = createOpenAI({
      apiKey: (typeof wsApiKey === "string" && wsApiKey.trim()) || "aimock-local-key",
      baseURL,
    });
    return aimock(modelName);
  }

  if (providerChoice === "openai") {
    const apiKey =
      (typeof wsApiKey === "string" && wsApiKey.trim()) ||
      env.OPENAI_API_KEY ||
      env.LLM_API_KEY ||
      "tokibi-openai-key";
    const baseURL = (typeof wsBaseUrl === "string" && wsBaseUrl.trim()) || undefined;
    const modelName =
      modelOverride ||
      (typeof wsModel === "string" && wsModel.trim() ? wsModel.trim() : "gpt-4o-mini");
    const openai = createOpenAI({ apiKey, baseURL });
    return openai(modelName);
  }

  if (
    (providerChoice === "chatgpt_oauth" || providerChoice === "auto") &&
    typeof oauthToken === "string" &&
    oauthToken.length > 0
  ) {
    const provider = createOpenAI({
      apiKey: oauthToken,
      baseURL: OPENAI_API_RESOURCE,
      fetch: createChatGPTResponsesFetch(),
    });
    const selectedModel =
      modelOverride ||
      (typeof oauthModel === "string" && oauthModel.length > 0 ? oauthModel : "gpt-4o-mini");
    return provider.responses(selectedModel);
  }

  const apiKey =
    (typeof wsApiKey === "string" && wsApiKey.trim()) ||
    env.LLM_API_KEY ||
    env.OPENAI_API_KEY ||
    "tokibi-local-dev-key";
  const baseURL =
    (typeof wsBaseUrl === "string" && wsBaseUrl.trim()) || env.LLM_BASE_URL?.trim() || undefined;
  const modelName =
    modelOverride ||
    (typeof wsModel === "string" && wsModel.trim() ? wsModel.trim() : env.LLM_MODEL);

  const provider = createOpenAI({
    apiKey,
    baseURL,
  });

  return provider(modelName);
}
