/**
 * Interpola variáveis de ambiente do workspace no formato `{{CHAVE}}`.
 * Preserva placeholders desconhecidos intactos para não quebrar path params dinâmicos.
 */
export function interpolateWorkspaceVars(
  input: string,
  envVars?: Record<string, string> | null,
): string {
  if (!input || !envVars) return input;
  return input.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(envVars, key)) {
      return envVars[key] ?? "";
    }
    return match;
  });
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Converte linhas tabulares em CSV RFC 4180 com BOM UTF-8 (`\uFEFF`) para abertura limpa no Excel.
 */
export function buildCsvFromRows(
  rows: Array<Record<string, unknown>>,
  columns?: string[],
): string {
  const cols =
    columns && columns.length > 0
      ? columns
      : rows[0]
        ? Object.keys(rows[0])
        : [];

  if (cols.length === 0) return "\uFEFF";

  const headerLine = cols.map(escapeCsvCell).join(",");
  const dataLines = rows.map((row) => cols.map((col) => escapeCsvCell(row[col])).join(","));
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
}
