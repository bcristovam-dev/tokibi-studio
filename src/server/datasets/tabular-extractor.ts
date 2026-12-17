import type { DatasetSemanticColumn, DatasetSemanticLayer } from "@/types/database";

export type TabularRow = Record<string, unknown>;

/**
 * Navega por um rootPath estilo JSONPath simples (ex: "$", "$.data", "$.data.items", '$.results["rows"]')
 * e retorna o valor encontrado.
 */
export function resolveRootPath(payload: unknown, rootPath: string): unknown {
  const trimmed = rootPath.trim();
  if (!trimmed || trimmed === "$") {
    return payload;
  }

  const normalized = trimmed.startsWith("$") ? trimmed.slice(1) : trimmed;
  const segments: string[] = [];
  const tokenRegex = /\.([a-zA-Z0-9_$-]+)|\["([^"]+)"\]|\['([^']+)'\]|\[(\d+)\]/g;

  let match: RegExpExecArray | null = tokenRegex.exec(normalized);
  while (match !== null) {
    const seg = match[1] ?? match[2] ?? match[3] ?? match[4];
    if (seg !== undefined) {
      segments.push(seg);
    }
    match = tokenRegex.exec(normalized);
  }

  let current: unknown = payload;
  for (const seg of segments) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const idx = Number(seg);
      current = Number.isInteger(idx) ? current[idx] : undefined;
    } else if (typeof current === "object") {
      current = (current as Record<string, unknown>)[seg];
    } else {
      return undefined;
    }
  }

  return current;
}

/**
 * Extrai um array de linhas tabulares a partir do retorno JSON da API e do rootPath configurado.
 */
export function extractTabularRows(payload: unknown, rootPath = "$"): TabularRow[] {
  const target = resolveRootPath(payload, rootPath);
  if (Array.isArray(target)) {
    return target.map((item) => {
      if (typeof item === "object" && item !== null && !Array.isArray(item)) {
        return item as TabularRow;
      }
      return { value: item };
    });
  }

  if (typeof target === "object" && target !== null) {
    return [target as TabularRow];
  }

  return [];
}

function humanizeColumnName(key: string): string {
  return key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function guessSemanticType(key: string, sampleValue: unknown): DatasetSemanticColumn["semanticType"] {
  const lower = key.toLowerCase();
  if (lower === "id" || lower.endsWith("_id") || lower.endsWith("id")) return "id";
  if (lower.includes("status") || lower.includes("state")) return "status";
  if (
    lower.includes("price") ||
    lower.includes("amount") ||
    lower.includes("total") ||
    lower.includes("revenue") ||
    lower.includes("valor") ||
    lower.includes("receita")
  ) {
    return "currency";
  }
  if (
    lower.includes("date") ||
    lower.includes("created") ||
    lower.includes("updated") ||
    lower.includes("data")
  ) {
    return "date";
  }
  if (typeof sampleValue === "number") return "metric";
  return "dimension";
}

export function buildDefaultSemanticLayer(
  rows: TabularRow[],
  summary = "",
): DatasetSemanticLayer {
  const keys = new Set<string>();
  const sampleValues = new Map<string, unknown>();

  for (const row of rows.slice(0, 20)) {
    for (const [key, value] of Object.entries(row)) {
      keys.add(key);
      if (!sampleValues.has(key) && value !== null && value !== undefined) {
        sampleValues.set(key, value);
      }
    }
  }

  const columns: DatasetSemanticColumn[] = [...keys].map((sourceKey) => ({
    sourceKey,
    displayName: humanizeColumnName(sourceKey),
    description: `Coluna '${sourceKey}' extraída da API.`,
    semanticType: guessSemanticType(sourceKey, sampleValues.get(sourceKey)),
  }));

  return {
    businessSummary: summary,
    columns,
  };
}

export interface TabularQueryOptions {
  search?: string;
  filterColumn?: string;
  filterValue?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
  limit?: number;
}

export function queryTabularRows(
  rows: TabularRow[],
  options: TabularQueryOptions = {},
): TabularRow[] {
  let result = [...rows];

  if (options.filterColumn && options.filterValue !== undefined && options.filterValue !== "") {
    const col = options.filterColumn;
    const expected = options.filterValue.toLowerCase();
    result = result.filter((row) => String(row[col] ?? "").toLowerCase().includes(expected));
  }

  if (options.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase();
    result = result.filter((row) =>
      Object.values(row).some((val) => {
        if (val === null || val === undefined) return false;
        const text = typeof val === "object" ? JSON.stringify(val) : String(val);
        return text.toLowerCase().includes(q);
      }),
    );
  }

  if (options.sortBy) {
    const sortCol = options.sortBy;
    const dir = options.sortDir === "desc" ? -1 : 1;
    result.sort((a, b) => {
      const va = a[sortCol];
      const vb = b[sortCol];
      if (typeof va === "number" && typeof vb === "number") {
        return (va - vb) * dir;
      }
      return String(va ?? "").localeCompare(String(vb ?? "")) * dir;
    });
  }

  const maxRows = Math.min(200, Math.max(1, options.limit ?? 50));
  return result.slice(0, maxRows);
}

export function computeMetric(
  rows: TabularRow[],
  params: { column?: string; aggregation: "count" | "sum" | "avg" | "min" | "max" },
): number {
  if (params.aggregation === "count") {
    return rows.length;
  }

  if (!params.column) return 0;

  const numbers = rows
    .map((row) => Number(row[params.column!]))
    .filter((num) => Number.isFinite(num));

  if (numbers.length === 0) return 0;

  switch (params.aggregation) {
    case "sum":
      return numbers.reduce((acc, n) => acc + n, 0);
    case "avg":
      return numbers.reduce((acc, n) => acc + n, 0) / numbers.length;
    case "min":
      return Math.min(...numbers);
    case "max":
      return Math.max(...numbers);
  }
}
