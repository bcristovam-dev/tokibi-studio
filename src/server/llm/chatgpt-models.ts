import "server-only";
import { z } from "zod";
import { OPENAI_API_RESOURCE, type ChatGPTConnection } from "./chatgpt-session";
import { readModelPreference } from "./chatgpt-store";

export type ReasoningEffort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh";

const REASONING_EFFORTS = new Set<string>(["none", "minimal", "low", "medium", "high", "xhigh"]);

function isReasoningEffort(value: string | null | undefined): value is ReasoningEffort {
  return typeof value === "string" && REASONING_EFFORTS.has(value);
}

export interface ChatGPTModelOption {
  slug: string;
  name: string;
  efforts: ReasoningEffort[];
  defaultEffort?: ReasoningEffort;
}

export class ChatGPTApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatGPTApiError";
  }
}

const modelCatalogCache = new WeakMap<
  ChatGPTConnection,
  { expiresAt: number; models: ChatGPTModelOption[] }
>();

export async function listChatGPTModels(
  connection: ChatGPTConnection,
  signal: AbortSignal,
): Promise<ChatGPTModelOption[]> {
  const cached = modelCatalogCache.get(connection);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.models;
  }

  const response = await fetch(`${OPENAI_API_RESOURCE}/models`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${connection.accessToken}`,
    },
    cache: "no-store",
    redirect: "error",
    signal,
  });

  if (response.status === 401) {
    connection.abort.abort();
    throw new ChatGPTApiError("A sessão do ChatGPT expirou. Conecte sua conta novamente.");
  }
  if (response.status === 403) {
    throw new ChatGPTApiError("O ChatGPT recusou o acesso a este plano ou modelo.");
  }
  if (response.status === 429) {
    throw new ChatGPTApiError("O limite de uso do ChatGPT foi atingido. Tente novamente em breve.");
  }
  if (!response.ok) {
    throw new ChatGPTApiError("Não foi possível consultar os modelos disponíveis no ChatGPT.");
  }

  const catalog = z
    .object({
      models: z.array(
        z.object({
          slug: z.string().min(1),
          display_name: z.string().optional(),
          visibility: z.string(),
          supported_reasoning_levels: z.array(z.object({ effort: z.string() })).nullish(),
          default_reasoning_level: z.string().nullish(),
        }),
      ),
    })
    .parse(await response.json());

  const models: ChatGPTModelOption[] = catalog.models
    .filter(({ visibility }) => visibility === "list")
    .map(({ slug, display_name, supported_reasoning_levels, default_reasoning_level }) => ({
      slug,
      name: display_name || slug,
      efforts: [
        ...new Set(
          (supported_reasoning_levels ?? [])
            .map(({ effort }) => effort)
            .filter(isReasoningEffort),
        ),
      ],
      defaultEffort: isReasoningEffort(default_reasoning_level)
        ? default_reasoning_level
        : undefined,
    }));

  modelCatalogCache.set(connection, {
    expiresAt: Date.now() + 300_000,
    models,
  });

  return models;
}

export async function resolveActiveChatGPTModel(
  connection: ChatGPTConnection,
  signal: AbortSignal,
): Promise<{ slug: string; effort?: ReasoningEffort }> {
  const [preference, models] = await Promise.all([
    readModelPreference(connection.registration),
    listChatGPTModels(connection, signal),
  ]);

  if (!models.length) {
    throw new ChatGPTApiError("O ChatGPT não disponibilizou modelos para esta conta.");
  }

  const chosen = preference?.slug
    ? models.find((item) => item.slug === preference.slug) ?? models[0]
    : models[0];

  if (!chosen) {
    throw new ChatGPTApiError("Nenhum modelo disponível para a conta conectada.");
  }

  const effort =
    preference?.effort && chosen.efforts.includes(preference.effort)
      ? preference.effort
      : undefined;

  return { slug: chosen.slug, effort };
}
