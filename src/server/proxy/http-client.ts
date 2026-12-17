import "server-only";
import type { HttpMethod } from "@/db/schema";
import { AppError } from "@/lib/errors";
import type { KeyValueEntry } from "@/types/database";
import type { ResolvedAuthInjection } from "@/server/vault/credential-resolver";
import { assertSafeTargetUrl } from "./ssrf-guard";

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_REDIRECTS = 3;
const SENSITIVE_HEADER_PATTERN = /^(authorization|cookie|set-cookie|x-api-key|proxy-authorization)$/i;

export interface ProxyExecutionInput {
  method: HttpMethod;
  url: string;
  headers?: KeyValueEntry[];
  queryParams?: KeyValueEntry[];
  body?: unknown;
  timeoutMs?: number;
  authInjection?: ResolvedAuthInjection;
}

export interface ProxyExecutionResult {
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  contentType: string;
  headers: Record<string, string>;
  data: unknown;
  rawText: string;
  finalUrl: string;
}

export function sanitizeHeaders(headers: Record<string, string>): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    clean[key] = SENSITIVE_HEADER_PATTERN.test(key) ? "[REDACTED]" : value;
  }
  return clean;
}

async function readResponseWithLimit(response: Response, limitBytes: number): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    const buf = Buffer.from(text, "utf8");
    if (buf.byteLength > limitBytes) {
      throw new AppError({
        code: "PAYLOAD_TOO_LARGE",
        httpStatus: 413,
        safeMessage: `Resposta excedeu o limite máximo de ${Math.round(limitBytes / 1024 / 1024)} MB.`,
      });
    }
    return buf;
  }

  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > limitBytes) {
          await reader.cancel();
          throw new AppError({
            code: "PAYLOAD_TOO_LARGE",
            httpStatus: 413,
            safeMessage: `Resposta excedeu o limite máximo de ${Math.round(limitBytes / 1024 / 1024)} MB.`,
          });
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks);
}

export async function executeSafeProxyRequest(
  input: ProxyExecutionInput,
): Promise<ProxyExecutionResult> {
  const timeoutMs = Math.min(30_000, Math.max(1_000, input.timeoutMs ?? 15_000));
  const initialUrl = await assertSafeTargetUrl(input.url);

  for (const entry of input.queryParams ?? []) {
    if (entry.enabled && entry.key.trim()) {
      initialUrl.searchParams.set(entry.key.trim(), entry.value);
    }
  }

  if (input.authInjection?.queryParams) {
    for (const [key, value] of Object.entries(input.authInjection.queryParams)) {
      initialUrl.searchParams.set(key, value);
    }
  }

  const requestHeaders = new Headers();
  requestHeaders.set("User-Agent", "TokibiStudio-Proxy/1.0");
  requestHeaders.set("Accept", "application/json, text/plain;q=0.9, */*;q=0.8");

  for (const entry of input.headers ?? []) {
    if (entry.enabled && entry.key.trim()) {
      requestHeaders.set(entry.key.trim(), entry.value);
    }
  }

  if (input.authInjection?.headers) {
    for (const [key, value] of Object.entries(input.authInjection.headers)) {
      requestHeaders.set(key, value);
    }
  }

  const hasBody =
    input.method !== "GET" && input.body !== undefined && input.body !== null && input.body !== "";
  let serializedBody: string | undefined;
  if (hasBody) {
    if (typeof input.body === "string") {
      serializedBody = input.body;
    } else {
      serializedBody = JSON.stringify(input.body);
      if (!requestHeaders.has("Content-Type")) {
        requestHeaders.set("Content-Type", "application/json");
      }
    }
  }

  const startedAt = Date.now();
  let currentUrl = initialUrl;
  let response: Response | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      response = await fetch(currentUrl.toString(), {
        method: input.method,
        headers: requestHeaders,
        body: serializedBody,
        redirect: "manual",
        cache: "no-store",
        signal: controller.signal,
      });
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === "AbortError";
      throw new AppError({
        code: isTimeout ? "PROXY_TIMEOUT" : "PROXY_NETWORK_ERROR",
        httpStatus: isTimeout ? 504 : 502,
        safeMessage: isTimeout
          ? `A API externa não respondeu dentro do limite de ${timeoutMs}ms.`
          : "Falha de rede ao conectar à API externa.",
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) break;
      if (hop === MAX_REDIRECTS) {
        throw new AppError({
          code: "PROXY_TOO_MANY_REDIRECTS",
          httpStatus: 502,
          safeMessage: `Limite de ${MAX_REDIRECTS} redirecionamentos excedido.`,
        });
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = await assertSafeTargetUrl(nextUrl);
      continue;
    }

    break;
  }

  if (!response) {
    throw new AppError({
      code: "PROXY_NO_RESPONSE",
      httpStatus: 502,
      safeMessage: "Nenhuma resposta recebida da API externa.",
    });
  }

  const buffer = await readResponseWithLimit(response, MAX_RESPONSE_BYTES);
  const durationMs = Date.now() - startedAt;
  const rawText = buffer.toString("utf8");
  const contentType = response.headers.get("content-type") ?? "application/octet-stream";

  let parsedData: unknown = rawText;
  if (contentType.includes("json") || rawText.trim().startsWith("{") || rawText.trim().startsWith("[")) {
    try {
      parsedData = JSON.parse(rawText);
    } catch {
      parsedData = rawText;
    }
  }

  const rawHeaders: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    rawHeaders[key] = value;
  });

  return {
    status: response.status,
    statusText: response.statusText,
    durationMs,
    sizeBytes: buffer.byteLength,
    contentType,
    headers: sanitizeHeaders(rawHeaders),
    data: parsedData,
    rawText,
    finalUrl: currentUrl.toString(),
  };
}
