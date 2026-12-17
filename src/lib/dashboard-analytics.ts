import type { WidgetConfig } from "@/types/database";

export type DataRow = Record<string, unknown>;

export interface ActiveDashboardFilter {
  search?: string;
  column?: string;
  value?: string;
}

export interface ChartDatum {
  label: string;
  value: number;
}

export function applyGlobalFilters(rows: DataRow[], filter: ActiveDashboardFilter): DataRow[] {
  let result = rows;

  if (filter.column && filter.value && filter.value.trim()) {
    const col = filter.column;
    const expected = filter.value.trim().toLowerCase();
    result = result.filter((row) => {
      const raw = row[col];
      const text =
        raw === null || raw === undefined
          ? ""
          : typeof raw === "object"
            ? JSON.stringify(raw)
            : String(raw);
      return text.toLowerCase().includes(expected);
    });
  }

  if (filter.search && filter.search.trim()) {
    const q = filter.search.trim().toLowerCase();
    result = result.filter((row) =>
      Object.values(row).some((val) => {
        if (val === null || val === undefined) return false;
        const text = typeof val === "object" ? JSON.stringify(val) : String(val);
        return text.toLowerCase().includes(q);
      }),
    );
  }

  return result;
}

export function computeKpiValue(
  rows: DataRow[],
  config: WidgetConfig,
): { raw: number; formatted: string } {
  const agg = config.aggregation ?? "count";
  const valueKey = config.valueKey;
  let raw = 0;

  if (agg === "count" || !valueKey) {
    raw = rows.length;
  } else {
    const nums = rows
      .map((row) => Number(row[valueKey]))
      .filter((num) => Number.isFinite(num));

    if (nums.length > 0) {
      switch (agg) {
        case "sum":
          raw = nums.reduce((acc, n) => acc + n, 0);
          break;
        case "avg":
          raw = nums.reduce((acc, n) => acc + n, 0) / nums.length;
          break;
        case "min":
          raw = Math.min(...nums);
          break;
        case "max":
          raw = Math.max(...nums);
          break;
        case "latest":
          raw = nums[nums.length - 1] ?? 0;
          break;
      }
    }
  }

  const format = config.format ?? "number";
  let formatted: string;
  if (format === "currency") {
    formatted = new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(raw);
  } else if (format === "percent") {
    formatted = `${raw.toFixed(1)}%`;
  } else {
    formatted = new Intl.NumberFormat("pt-BR", {
      maximumFractionDigits: 2,
    }).format(raw);
  }

  return { raw, formatted };
}

function readNestedLabel(row: DataRow, key: string): string {
  const value = row[key];
  if (value === null || value === undefined) return "N/A";
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (typeof obj.name === "string") return obj.name;
    if (typeof obj.city === "string") return obj.city;
    return JSON.stringify(value).slice(0, 24);
  }
  return String(value);
}

export function buildChartSeries(
  rows: DataRow[],
  params: {
    xAxisKey?: string;
    yAxisKey?: string;
    aggregation?: "count" | "sum" | "avg" | "min" | "max" | "latest";
    maxPoints?: number;
  },
): ChartDatum[] {
  if (rows.length === 0) return [];

  const firstRow = rows[0] ?? {};
  const xKey = params.xAxisKey || Object.keys(firstRow)[0] || "id";
  const yKey = params.yAxisKey;
  const agg = params.aggregation ?? (yKey ? "sum" : "count");

  const groups = new Map<string, number[]>();

  for (const row of rows) {
    const label = readNestedLabel(row, xKey);
    const list = groups.get(label) ?? [];
    if (agg === "count" || !yKey) {
      list.push(1);
    } else {
      const numeric = Number(row[yKey]);
      list.push(Number.isFinite(numeric) ? numeric : 1);
    }
    groups.set(label, list);
  }

  const series: ChartDatum[] = [];
  for (const [label, values] of groups.entries()) {
    let value = values.length;
    if (agg === "sum") value = values.reduce((a, b) => a + b, 0);
    else if (agg === "avg") value = values.reduce((a, b) => a + b, 0) / values.length;
    else if (agg === "min") value = Math.min(...values);
    else if (agg === "max") value = Math.max(...values);
    else if (agg === "latest") value = values[values.length - 1] ?? 0;

    series.push({ label, value: Math.round(value * 100) / 100 });
  }

  return series.slice(0, params.maxPoints ?? 12);
}
