import { describe, expect, it } from "vitest";
import {
  applyGlobalFilters,
  buildChartSeries,
  computeKpiValue,
} from "@/lib/dashboard-analytics";

describe("Fase 3 — Analytics de Dashboards e Widgets", () => {
  const sampleRows = [
    { id: 1, name: "Ana", region: "Sul", revenue: 1200, company: { name: "Acme" } },
    { id: 2, name: "Bruno", region: "Sudeste", revenue: 2500, company: { name: "Beta" } },
    { id: 3, name: "Carla", region: "Sul", revenue: 800, company: { name: "Acme" } },
  ];

  it("aplica filtros globais por busca textual e por coluna específica", () => {
    const bySearch = applyGlobalFilters(sampleRows, { search: "bruno" });
    expect(bySearch).toHaveLength(1);
    expect(bySearch[0]?.name).toBe("Bruno");

    const byColumn = applyGlobalFilters(sampleRows, { column: "region", value: "sul" });
    expect(byColumn).toHaveLength(2);
  });

  it("calcula e formata KPIs (count, sum, avg, currency, percent)", () => {
    expect(computeKpiValue(sampleRows, { aggregation: "count" }).raw).toBe(3);

    const sumBrl = computeKpiValue(sampleRows, {
      valueKey: "revenue",
      aggregation: "sum",
      format: "currency",
    });
    expect(sumBrl.raw).toBe(4500);
    expect(sumBrl.formatted).toContain("4.500");

    const avgPct = computeKpiValue(
      [{ rate: 25 }, { rate: 75 }],
      { valueKey: "rate", aggregation: "avg", format: "percent" },
    );
    expect(avgPct.raw).toBe(50);
    expect(avgPct.formatted).toBe("50.0%");
  });

  it("agrupa séries para gráficos de barra, linha e pizza (incluindo objetos aninhados)", () => {
    const byRegion = buildChartSeries(sampleRows, {
      xAxisKey: "region",
      yAxisKey: "revenue",
      aggregation: "sum",
    });
    expect(byRegion).toEqual([
      { label: "Sul", value: 2000 },
      { label: "Sudeste", value: 2500 },
    ]);

    const byCompanyCount = buildChartSeries(sampleRows, {
      xAxisKey: "company",
      aggregation: "count",
    });
    expect(byCompanyCount).toEqual([
      { label: "Acme", value: 2 },
      { label: "Beta", value: 1 },
    ]);
  });
});
