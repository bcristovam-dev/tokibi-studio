import type { HttpMethod } from "@/db/schema";
import type { KeyValueEntry } from "@/types/database";

export interface ParsedCurlRequest {
  method: HttpMethod;
  url: string;
  headers: KeyValueEntry[];
  queryParams: KeyValueEntry[];
  body: string;
}

const VALID_METHODS = new Set<HttpMethod>(["GET", "POST", "PUT", "PATCH", "DELETE"]);

function tokenizeShell(command: string): string[] {
  const normalized = command.replace(/\\\r?\n/g, " ").trim();
  const tokens: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i] ?? "";

    if (quote) {
      if (ch === "\\" && quote === '"' && i + 1 < normalized.length) {
        i += 1;
        current += normalized[i] ?? "";
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }

    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }

    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }

  return tokens;
}

export function parseCurlCommand(raw: string): ParsedCurlRequest {
  const tokens = tokenizeShell(raw);
  if (tokens.length === 0) {
    throw new Error("Comando cURL vazio.");
  }

  let method: HttpMethod | null = null;
  let rawUrl = "";
  const headers: KeyValueEntry[] = [];
  const dataParts: string[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i] ?? "";
    if (i === 0 && token.toLowerCase() === "curl") continue;

    if (token === "-X" || token === "--request") {
      const next = (tokens[i + 1] ?? "").toUpperCase() as HttpMethod;
      if (VALID_METHODS.has(next)) {
        method = next;
      }
      i += 1;
      continue;
    }

    if (token === "-H" || token === "--header") {
      const headerLine = tokens[i + 1] ?? "";
      const colonIdx = headerLine.indexOf(":");
      if (colonIdx > 0) {
        headers.push({
          key: headerLine.slice(0, colonIdx).trim(),
          value: headerLine.slice(colonIdx + 1).trim(),
          enabled: true,
        });
      }
      i += 1;
      continue;
    }

    if (
      token === "-d" ||
      token === "--data" ||
      token === "--data-raw" ||
      token === "--data-binary"
    ) {
      dataParts.push(tokens[i + 1] ?? "");
      i += 1;
      continue;
    }

    if (!token.startsWith("-") && /^https?:\/\//i.test(token)) {
      rawUrl = token;
    }
  }

  if (!rawUrl) {
    throw new Error("Nenhuma URL http:// ou https:// encontrada no comando cURL.");
  }

  const parsedUrl = new URL(rawUrl);
  const queryParams: KeyValueEntry[] = [];
  parsedUrl.searchParams.forEach((value, key) => {
    queryParams.push({ key, value, enabled: true });
  });
  parsedUrl.search = "";

  const body = dataParts.join("&");
  const finalMethod: HttpMethod = method ?? (body ? "POST" : "GET");

  return {
    method: finalMethod,
    url: parsedUrl.toString(),
    headers,
    queryParams,
    body,
  };
}
