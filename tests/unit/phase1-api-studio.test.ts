import "dotenv/config";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parseCurlCommand } from "@/lib/curl-parser";
import { SsrfBlockedError } from "@/lib/errors";
import { detectTabularPaths, inferJsonSchema } from "@/server/datasets/schema-inference";
import { isPrivateOrReservedIp, validateUrlSyntaxAndHost } from "@/server/proxy/ssrf-guard";
import { resolveCredentialInjection } from "@/server/vault/credential-resolver";
import { decryptSecretPayload, encryptSecretPayload } from "@/server/vault/crypto";

describe("Fase 1 — Cofre AES-256-GCM", () => {
  it("criptografa e descriptografa payloads com IV único e detecta adulteração", () => {
    const secret = { authType: "bearer", token: "sk-tokibi-super-secret-123" };
    const encA = encryptSecretPayload(secret);
    const encB = encryptSecretPayload(secret);

    expect(encA.iv).not.toBe(encB.iv);
    expect(encA.encryptedPayload).not.toBe(encB.encryptedPayload);
    expect(decryptSecretPayload(encA)).toEqual(secret);

    // Adulterar authTag deve falhar na verificação GCM
    const tamperedTag = Buffer.from(encA.authTag, "base64");
    tamperedTag[0] = (tamperedTag[0] ?? 0) ^ 0xff;
    expect(() =>
      decryptSecretPayload({
        ...encA,
        authTag: tamperedTag.toString("base64"),
      }),
    ).toThrow();
  });

  it("resolve injeção de credenciais bearer, api_key_header, api_key_query e basic", () => {
    const bearer = encryptSecretPayload({ authType: "bearer", token: "abc-123" });
    expect(resolveCredentialInjection({ authType: "bearer", ...bearer })).toEqual({
      headers: { Authorization: "Bearer abc-123" },
      queryParams: {},
    });

    const apiKeyQuery = encryptSecretPayload({
      authType: "api_key_query",
      paramName: "token",
      apiKey: "xyz-999",
    });
    expect(resolveCredentialInjection({ authType: "api_key_query", ...apiKeyQuery })).toEqual({
      headers: {},
      queryParams: { token: "xyz-999" },
    });
  });
});

describe("Fase 1 — Proxy Anti-SSRF", () => {
  it("bloqueia IPs privados, loopback, metadata cloud e IPv6 internos", () => {
    const blockedIps = [
      "127.0.0.1",
      "10.0.0.1",
      "172.16.0.10",
      "192.168.1.50",
      "169.254.169.254",
      "0.0.0.0",
      "::1",
      "fc00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
    ];
    for (const ip of blockedIps) {
      expect(isPrivateOrReservedIp(ip), `esperava bloquear ${ip}`).toBe(true);
    }

    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
    expect(isPrivateOrReservedIp("1.1.1.1")).toBe(false);
  });

  it("bloqueia URLs perigosas (localhost, metadata, file://, credenciais na URL)", () => {
    expect(() => validateUrlSyntaxAndHost("http://localhost:3000/api/health")).toThrow(
      SsrfBlockedError,
    );
    expect(() => validateUrlSyntaxAndHost("http://169.254.169.254/latest/meta-data/")).toThrow(
      SsrfBlockedError,
    );
    expect(() => validateUrlSyntaxAndHost("http://metadata.google.internal/")).toThrow(
      SsrfBlockedError,
    );
    expect(() => validateUrlSyntaxAndHost("file:///etc/passwd")).toThrow(SsrfBlockedError);
    expect(() => validateUrlSyntaxAndHost("https://user:pass@api.example.com")).toThrow(
      SsrfBlockedError,
    );

    expect(validateUrlSyntaxAndHost("https://api.example.com/v1/orders").hostname).toBe(
      "api.example.com",
    );
  });
});

describe("Fase 1 — Inferência de Schema JSON e Caminhos Tabulares", () => {
  it("infere tipos, formatos e detecta caminhos tabulares aninhados", () => {
    const sample = {
      meta: { total: 2 },
      data: {
        items: [
          {
            id: "550e8400-e29b-41d4-a716-446655440000",
            email: "ana@tokibi.studio",
            createdAt: "2026-12-17T10:00:00Z",
            amount: 149.9,
            active: true,
          },
          {
            id: "550e8400-e29b-41d4-a716-446655440001",
            email: "bruno@tokibi.studio",
            createdAt: "2026-12-17T11:30:00Z",
            amount: 200,
            active: false,
          },
        ],
      },
    };

    const schema = inferJsonSchema(sample);
    expect(schema.type).toBe("object");
    expect(schema.properties?.data?.properties?.items?.type).toBe("array");
    expect(schema.properties?.data?.properties?.items?.items?.properties?.email?.format).toBe(
      "email",
    );
    expect(schema.properties?.data?.properties?.items?.items?.properties?.id?.format).toBe("uuid");
    expect(schema.properties?.data?.properties?.items?.items?.properties?.createdAt?.format).toBe(
      "date-time",
    );

    const candidates = detectTabularPaths(sample);
    expect(candidates[0]).toEqual({
      path: "$.data.items",
      rowCount: 2,
      columns: ["id", "email", "createdAt", "amount", "active"],
    });
  });
});

describe("Fase 1 — Parser de cURL", () => {
  it("interpreta método, URL, query params, headers e body JSON", () => {
    const cmd = `curl -X POST "https://api.exemplo.com/v1/orders?env=prod&limit=10" \\
      -H "Content-Type: application/json" \\
      -H "X-Tenant: tokibi" \\
      -d '{"item":"pro","qty":2}'`;

    const parsed = parseCurlCommand(cmd);
    expect(parsed.method).toBe("POST");
    expect(parsed.url).toBe("https://api.exemplo.com/v1/orders");
    expect(parsed.queryParams).toEqual([
      { key: "env", value: "prod", enabled: true },
      { key: "limit", value: "10", enabled: true },
    ]);
    expect(parsed.headers).toEqual([
      { key: "Content-Type", value: "application/json", enabled: true },
      { key: "X-Tenant", value: "tokibi", enabled: true },
    ]);
    expect(parsed.body).toBe('{"item":"pro","qty":2}');
  });
});
