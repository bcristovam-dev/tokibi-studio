import { z } from "zod";

/** Chave de exemplo que já foi pública no repositório. Aceita só em desenvolvimento e nos testes. */
const PUBLIC_EXAMPLE_VAULT_KEY = "0123456789abcdef".repeat(4);

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().url("DATABASE_URL deve ser uma URL PostgreSQL válida"),
  TOKIBI_VAULT_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "TOKIBI_VAULT_KEY deve ter exatamente 64 caracteres hexadecimais"),
  LLM_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  LLM_BASE_URL: z.string().optional(),
  LLM_MODEL: z.string().min(1).default("gpt-4o-mini"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Configuração de ambiente inválida: ${details}`);
  }

  if (
    parsed.data.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build" &&
    parsed.data.TOKIBI_VAULT_KEY.toLowerCase() === PUBLIC_EXAMPLE_VAULT_KEY
  ) {
    throw new Error("TOKIBI_VAULT_KEY usa a chave pública de exemplo. Gere uma chave própria.");
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}
