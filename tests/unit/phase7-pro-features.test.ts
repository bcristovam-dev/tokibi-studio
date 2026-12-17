import { describe, expect, it } from "vitest";
import { resolveSafeNavigationRoute } from "@/lib/generative-ui";
import { buildCsvFromRows, interpolateWorkspaceVars } from "@/lib/workspace-vars";

describe("Fase 7 — Variáveis de Workspace, Exportação CSV e Roteamento /settings", () => {
  it("interpola variáveis de ambiente {{BASE_URL}} e preserva placeholders desconhecidos (Card 7.4)", () => {
    const result = interpolateWorkspaceVars("{{BASE_URL}}/v1/{{ENV}}/users/{{userId}}", {
      BASE_URL: "https://api.tokibi.dev",
      ENV: "prod",
    });

    expect(result).toBe("https://api.tokibi.dev/v1/prod/users/{{userId}}");
  });

  it("gera CSV RFC 4180 com BOM UTF-8 escapando aspas, vírgulas e objetos (Card 7.3)", () => {
    const csv = buildCsvFromRows(
      [
        { id: 1, name: 'Ana "Dev", Ltda', meta: { active: true } },
        { id: 2, name: "Bruno", meta: null },
      ],
      ["id", "name", "meta"],
    );

    expect(csv.startsWith("\uFEFFid,name,meta\r\n")).toBe(true);
    expect(csv).toContain('1,"Ana ""Dev"", Ltda","{""active"":true}"');
    expect(csv).toContain("2,Bruno,");
  });

  it("permite navegação segura do agente para /settings e alias configuracoes (Card 7.1)", () => {
    expect(resolveSafeNavigationRoute("/settings")).toBe("/settings");
    expect(resolveSafeNavigationRoute("configurações")).toBe("/settings");
  });
});
