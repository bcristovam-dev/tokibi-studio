import "dotenv/config";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { applyComputedColumns, evaluateSafeArithmetic } from "@/lib/computed-columns";
import { AppError } from "@/lib/errors";
import { assertWorkspaceRole } from "@/lib/rbac";
import { createDashboardShareToken, verifyDashboardShareToken } from "@/server/auth/share-token";
import { matchesCronExpression } from "@/server/automations/cron-scheduler";
import { STUDIO_BLUEPRINTS } from "@/server/templates/blueprints";

describe("Fases 8 e 9 — Cron, Colunas Calculadas, RBAC, Share Token e Blueprints", () => {
  it("avalia expressões cron de 5 campos corretamente (Card 8.1)", () => {
    // 2026-12-18 (sexta-feira = dow 5) às 09:15
    const friday0915 = new Date(2026, 11, 18, 9, 15, 0);
    expect(matchesCronExpression("*/15 * * * *", friday0915)).toBe(true);
    expect(matchesCronExpression("15 9 * * 1-5", friday0915)).toBe(true);
    expect(matchesCronExpression("0 9 * * *", friday0915)).toBe(false);
    expect(matchesCronExpression("15 9 * * 0,6", friday0915)).toBe(false);
  });

  it("calcula expressões aritméticas seguras sem eval e bloqueia divisão por zero ou injeção (Card 8.3)", () => {
    expect(evaluateSafeArithmetic("price * quantity", { price: 25.5, quantity: 4 })).toBe(102);
    expect(
      evaluateSafeArithmetic("(revenue - cost) / revenue * 100", { revenue: 200, cost: 50 }),
    ).toBe(75);
    expect(evaluateSafeArithmetic("total / zero", { total: 10, zero: 0 })).toBeNull();
    expect(evaluateSafeArithmetic("process.exit(1)", {})).toBeNull();

    const rows = applyComputedColumns(
      [{ preco: 10, qtd: 3 }],
      [
        { key: "subtotal", label: "Subtotal", expression: "preco * qtd" },
        { key: "com_taxa", label: "Com Taxa", expression: "subtotal * 1.1" },
      ],
    );

    expect(rows[0]?.subtotal).toBe(30);
    expect(rows[0]?.com_taxa).toBe(33);
  });

  it("bloqueia perfil viewer em operações de escrita com HTTP 403 (Card 8.4)", () => {
    expect(() => assertWorkspaceRole("owner", ["owner", "editor"])).not.toThrow();
    expect(() => assertWorkspaceRole("editor", ["owner", "editor"])).not.toThrow();
    expect(() => assertWorkspaceRole("viewer", ["owner", "editor"], "aprovar HITL")).toThrowError(
      AppError,
    );
  });

  it("gera e valida JWT de compartilhamento de dashboard somente-leitura e rejeita adulteração (Card 8.4)", async () => {
    const token = await createDashboardShareToken("ws-1", "dash-99", "1h");
    const verified = await verifyDashboardShareToken(token);
    expect(verified).toEqual({
      workspaceId: "ws-1",
      dashboardId: "dash-99",
      scope: "dashboard:read",
    });

    const tampered = await verifyDashboardShareToken(`${token}invalid`);
    expect(tampered).toBeNull();
  });

  it("expõe catálogo de blueprints prontos para instalação em 1 clique (Card 9.3)", () => {
    expect(STUDIO_BLUEPRINTS.length).toBeGreaterThanOrEqual(3);
    expect(STUDIO_BLUEPRINTS.map((b) => b.id)).toContain("api-health-monitor");
  });
});
