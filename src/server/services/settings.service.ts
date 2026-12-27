import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { decryptSecretPayload, encryptSecretPayload } from "@/server/vault/crypto";
import type { WorkspaceLlmProvider, WorkspaceSettings } from "@/types/database";

export interface PublicWorkspaceSettings {
  llmProvider: WorkspaceLlmProvider;
  llmModel: string;
  llmBaseUrl: string;
  hasApiKey: boolean;
  apiKeyHint: string | null;
  envVars: Record<string, string>;
}

export interface RuntimeWorkspaceLlmConfig {
  provider: WorkspaceLlmProvider;
  model: string;
  baseUrl?: string;
  apiKey?: string;
}

export const DEFAULT_MODELS_BY_PROVIDER: Record<WorkspaceLlmProvider, string> = {
  auto: "gpt-4o-mini",
  chatgpt_oauth: "gpt-4o-mini",
  gemini: "gemini-2.5-flash",
  openai: "gpt-4o-mini",
  openrouter: "google/gemini-2.5-flash",
  aimock: "gpt-4o-mini",
};

function maskSecretHint(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 6) return "••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

async function getRawWorkspaceSettings(workspaceId: string): Promise<WorkspaceSettings> {
  const [ws] = await db
    .select({ settings: workspaces.settings })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));

  if (!ws) {
    throw new AppError({
      code: "WORKSPACE_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Workspace não encontrado.",
    });
  }

  return ws.settings ?? {};
}

export async function getWorkspaceSettingsPublic(
  workspaceId: string,
): Promise<PublicWorkspaceSettings> {
  const settings = await getRawWorkspaceSettings(workspaceId);
  const provider: WorkspaceLlmProvider = settings.llmProvider ?? "auto";

  return {
    llmProvider: provider,
    llmModel: settings.llmModel ?? settings.defaultLlmModel ?? DEFAULT_MODELS_BY_PROVIDER[provider],
    llmBaseUrl: settings.llmBaseUrl ?? "",
    hasApiKey: Boolean(settings.llmEncryptedApiKey?.encryptedData),
    apiKeyHint: settings.llmEncryptedApiKey?.hint ?? null,
    envVars: settings.envVars ?? {},
  };
}

export async function getWorkspaceLlmRuntimeConfig(
  workspaceId: string,
): Promise<RuntimeWorkspaceLlmConfig> {
  const settings = await getRawWorkspaceSettings(workspaceId);
  const provider: WorkspaceLlmProvider = settings.llmProvider ?? "auto";
  const model =
    settings.llmModel?.trim() ||
    settings.defaultLlmModel?.trim() ||
    (provider === "auto" ? process.env.LLM_MODEL?.trim() : undefined) ||
    DEFAULT_MODELS_BY_PROVIDER[provider];

  let apiKey: string | undefined;
  if (settings.llmEncryptedApiKey?.encryptedData) {
    try {
      const decrypted = decryptSecretPayload<{ apiKey?: string }>({
        encryptedPayload: settings.llmEncryptedApiKey.encryptedData,
        iv: settings.llmEncryptedApiKey.iv,
        authTag: settings.llmEncryptedApiKey.authTag,
      });
      if (typeof decrypted.apiKey === "string" && decrypted.apiKey.trim()) {
        apiKey = decrypted.apiKey.trim();
      }
    } catch {
      // Se chave mestra rotacionou ou blob estiver inválido, ignora silenciosamente
    }
  }

  return {
    provider,
    model,
    baseUrl: settings.llmBaseUrl?.trim() || undefined,
    apiKey,
  };
}

export async function getWorkspaceEnvVars(workspaceId: string): Promise<Record<string, string>> {
  const settings = await getRawWorkspaceSettings(workspaceId);
  return settings.envVars ?? {};
}

export async function updateWorkspaceSettings(
  workspaceId: string,
  input: {
    llmProvider?: WorkspaceLlmProvider;
    llmModel?: string;
    llmBaseUrl?: string;
    llmApiKey?: string | null;
    clearApiKey?: boolean;
    envVars?: Record<string, string>;
  },
): Promise<PublicWorkspaceSettings> {
  const current = await getRawWorkspaceSettings(workspaceId);
  const next: WorkspaceSettings = { ...current };

  if (input.llmProvider !== undefined) {
    next.llmProvider = input.llmProvider;
  }
  if (input.llmModel !== undefined) {
    next.llmModel = input.llmModel.trim();
    next.defaultLlmModel = input.llmModel.trim();
  }
  if (input.llmBaseUrl !== undefined) {
    next.llmBaseUrl = input.llmBaseUrl.trim();
  }
  if (input.clearApiKey) {
    next.llmEncryptedApiKey = null;
  } else if (typeof input.llmApiKey === "string" && input.llmApiKey.trim().length > 0) {
    const encrypted = encryptSecretPayload({ apiKey: input.llmApiKey.trim() });
    next.llmEncryptedApiKey = {
      encryptedData: encrypted.encryptedPayload,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      hint: maskSecretHint(input.llmApiKey),
    };
  }
  if (input.envVars !== undefined) {
    const cleanVars: Record<string, string> = {};
    for (const [k, v] of Object.entries(input.envVars)) {
      const key = k.trim();
      if (key && /^[A-Za-z0-9_.-]+$/.test(key)) {
        cleanVars[key] = String(v ?? "");
      }
    }
    next.envVars = cleanVars;
  }

  await db
    .update(workspaces)
    .set({
      settings: next,
      updatedAt: new Date(),
    })
    .where(eq(workspaces.id, workspaceId));

  return getWorkspaceSettingsPublic(workspaceId);
}
