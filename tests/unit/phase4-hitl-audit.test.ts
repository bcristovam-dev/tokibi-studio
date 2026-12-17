import "dotenv/config";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { sanitizeAuditSnapshot } from "@/server/audit/audit-logger";
import { interpolateWriteUrl } from "@/server/services/hitl.service";

describe("Fase 4 — Redaction de Auditoria e Interpolação HITL", () => {
  it("redige recursivamente headers, query params e campos sensíveis do body", () => {
    const sanitized = sanitizeAuditSnapshot({
      method: "POST",
      url: "https://api.exemplo.com/orders/42/refund",
      headers: {
        Authorization: "Bearer super-secret-token",
        "X-Api-Key": "key-123",
        "Content-Type": "application/json",
      },
      query: {
        api_key: "query-secret",
        env: "prod",
      },
      body: {
        orderId: 42,
        userPassword: "my-password",
        nested: {
          accessToken: "tok-999",
          reason: "duplicate charge",
        },
      },
    });

    expect(sanitized?.headers?.Authorization).toBe("[REDACTED]");
    expect(sanitized?.headers?.["X-Api-Key"]).toBe("[REDACTED]");
    expect(sanitized?.headers?.["Content-Type"]).toBe("application/json");
    expect(sanitized?.query?.api_key).toBe("[REDACTED]");
    expect(sanitized?.query?.env).toBe("prod");
    expect((sanitized?.body as Record<string, unknown>)?.userPassword).toBe("[REDACTED]");
    expect(
      ((sanitized?.body as Record<string, unknown>)?.nested as Record<string, unknown>)
        ?.accessToken,
    ).toBe("[REDACTED]");
    expect(
      ((sanitized?.body as Record<string, unknown>)?.nested as Record<string, unknown>)?.reason,
    ).toBe("duplicate charge");
  });

  it("interpola placeholders {{chave}} com encodeURIComponent seguro", () => {
    const url = interpolateWriteUrl("https://api.exemplo.com/orders/{{orderId}}/items/{{sku}}", {
      orderId: "1042",
      sku: "PRO PLAN/2026",
    });

    expect(url).toBe("https://api.exemplo.com/orders/1042/items/PRO%20PLAN%2F2026");
  });
});
