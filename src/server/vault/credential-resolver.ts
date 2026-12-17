import "server-only";
import { z } from "zod";
import type { AuthType } from "@/db/schema";
import { decryptSecretPayload } from "./crypto";

export const credentialPayloadSchema = z.discriminatedUnion("authType", [
  z.object({
    authType: z.literal("bearer"),
    token: z.string().min(1, "Informe o Bearer token."),
  }),
  z.object({
    authType: z.literal("api_key_header"),
    headerName: z.string().min(1, "Informe o nome do header.").default("X-API-Key"),
    apiKey: z.string().min(1, "Informe a API Key."),
  }),
  z.object({
    authType: z.literal("api_key_query"),
    paramName: z.string().min(1, "Informe o nome do query param.").default("api_key"),
    apiKey: z.string().min(1, "Informe a API Key."),
  }),
  z.object({
    authType: z.literal("basic"),
    username: z.string().min(1, "Informe o usuário."),
    password: z.string().default(""),
  }),
  z.object({
    authType: z.literal("custom_headers"),
    headers: z.record(z.string().min(1), z.string()),
  }),
]);

export type CredentialSecretInput = z.infer<typeof credentialPayloadSchema>;

export interface ResolvedAuthInjection {
  headers: Record<string, string>;
  queryParams: Record<string, string>;
}

export function resolveCredentialInjection(record: {
  authType: AuthType;
  encryptedPayload: string;
  iv: string;
  authTag: string;
}): ResolvedAuthInjection {
  const raw = decryptSecretPayload<Record<string, unknown>>(record);
  const parsed = credentialPayloadSchema.parse({
    ...raw,
    authType: record.authType,
  });

  switch (parsed.authType) {
    case "bearer":
      return {
        headers: { Authorization: `Bearer ${parsed.token}` },
        queryParams: {},
      };
    case "api_key_header":
      return {
        headers: { [parsed.headerName]: parsed.apiKey },
        queryParams: {},
      };
    case "api_key_query":
      return {
        headers: {},
        queryParams: { [parsed.paramName]: parsed.apiKey },
      };
    case "basic": {
      const encoded = Buffer.from(`${parsed.username}:${parsed.password}`, "utf8").toString(
        "base64",
      );
      return {
        headers: { Authorization: `Basic ${encoded}` },
        queryParams: {},
      };
    }
    case "custom_headers":
      return {
        headers: { ...parsed.headers },
        queryParams: {},
      };
  }
}
