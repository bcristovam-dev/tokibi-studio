import "server-only";
import { RequestContext } from "@mastra/core/request-context";
import { AppError } from "@/lib/errors";
import { getTokibiModel, REQUEST_CONTEXT_KEYS } from "@/mastra/model";
import { applyWorkspaceLlmConfig } from "@/server/llm/request-context";

function readText(context: RequestContext, key: string): string {
  const value = context.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function missingProvider(safeMessage: string) {
  return new AppError({ code: "WORKFLOW_LLM_NOT_CONFIGURED", httpStatus: 422, safeMessage });
}

/** Recusa a etapa quando não há provedor utilizável, em vez de devolver um texto fingindo sucesso. */
function assertProviderReady(context: RequestContext): void {
  const provider = readText(context, REQUEST_CONTEXT_KEYS.llmProvider) || "auto";
  const hasOAuth = Boolean(readText(context, REQUEST_CONTEXT_KEYS.chatgptAccessToken));
  const hasKey = Boolean(readText(context, REQUEST_CONTEXT_KEYS.llmApiKey));
  const env = process.env;

  if (provider === "aimock" || hasKey) return;
  if ((provider === "auto" || provider === "chatgpt_oauth") && hasOAuth) return;
  if (provider === "chatgpt_oauth") {
    throw missingProvider(
      "A assinatura ChatGPT só funciona com o navegador conectado. Para automações agendadas, escolha um provedor com chave em Configurações.",
    );
  }
  const envKeys = {
    gemini: [env.GOOGLE_GENERATIVE_AI_API_KEY, env.GEMINI_API_KEY],
    openai: [env.OPENAI_API_KEY, env.LLM_API_KEY],
    openrouter: [env.LLM_API_KEY],
    auto: [env.LLM_API_KEY, env.OPENAI_API_KEY, env.LLM_BASE_URL],
  }[provider];
  if (!envKeys?.some((value) => value?.trim())) {
    throw missingProvider("Configure um provedor de IA em Configurações para usar esta etapa.");
  }
}

/**
 * Gera texto para uma etapa de workflow com a IA escolhida no workspace.
 * @param workspaceId Workspace dono da automação.
 * @param prompt Texto enviado ao modelo, já com o contexto das etapas anteriores.
 * @param source Contexto do chat ou da requisição, usado só para aproveitar a sessão ChatGPT ativa.
 */
export async function generateWorkflowText(
  workspaceId: string,
  prompt: string,
  source?: { get: (key: string) => unknown },
): Promise<string> {
  const context = new RequestContext();
  await applyWorkspaceLlmConfig(context, workspaceId);
  // Leva apenas os dados da sessão ChatGPT. O restante vem sempre do workspace dono da automação.
  for (const key of [REQUEST_CONTEXT_KEYS.chatgptAccessToken, REQUEST_CONTEXT_KEYS.chatgptModel]) {
    const value = source?.get(key);
    if (typeof value === "string" && value) context.set(key, value);
  }
  const envBaseUrl = process.env.LLM_BASE_URL?.trim();
  if (
    envBaseUrl &&
    readText(context, REQUEST_CONTEXT_KEYS.llmProvider) === "auto" &&
    !readText(context, REQUEST_CONTEXT_KEYS.llmBaseUrl)
  ) {
    context.set(REQUEST_CONTEXT_KEYS.llmBaseUrl, envBaseUrl);
  }
  assertProviderReady(context);

  try {
    const result = await getTokibiModel(context).doGenerate({
      prompt: [{ role: "user", content: [{ type: "text", text: prompt }] }],
      abortSignal: AbortSignal.timeout(60_000),
    });
    const text = result.content
      .map((part) => (part.type === "text" ? part.text : ""))
      .join("")
      .trim();
    if (!text) throw new Error("Resposta vazia");
    return text;
  } catch (error) {
    const status =
      error && typeof error === "object" && "statusCode" in error ? Number(error.statusCode) : 0;
    throw new AppError({
      code: "WORKFLOW_LLM_ERROR",
      httpStatus: status || 502,
      safeMessage: status
        ? `Etapa de IA falhou com HTTP ${status}.`
        : "Etapa de IA falhou: o provedor não respondeu com texto.",
      cause: error,
    });
  }
}
