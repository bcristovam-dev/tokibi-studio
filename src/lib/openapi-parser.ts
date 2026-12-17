import type { KeyValueEntry } from "@/types/database";

export type SupportedOpenApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ParsedOpenApiEndpoint {
  name: string;
  description: string | null;
  method: SupportedOpenApiMethod;
  url: string;
  defaultHeaders: KeyValueEntry[];
  defaultQueryParams: KeyValueEntry[];
  defaultBody: unknown;
  requiresHitl: boolean;
}

export interface ParsedOpenApiResult {
  specTitle: string;
  baseUrl: string;
  endpoints: ParsedOpenApiEndpoint[];
}

const SUPPORTED_METHODS: SupportedOpenApiMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

function convertPathPlaceholders(path: string): string {
  return path.replace(/\{([^}]+)\}/g, "{{$1}}");
}

function resolveBaseUrl(spec: Record<string, unknown>): string {
  // OpenAPI 3.x: servers[0].url
  if (Array.isArray(spec.servers) && spec.servers.length > 0) {
    const first = spec.servers[0];
    if (first && typeof first === "object" && typeof (first as { url?: unknown }).url === "string") {
      const url = (first as { url: string }).url.trim().replace(/\/$/, "");
      if (url.startsWith("http://") || url.startsWith("https://")) {
        return url;
      }
    }
  }

  // Swagger 2.0: schemes + host + basePath
  if (typeof spec.host === "string" && spec.host.trim()) {
    const schemes = Array.isArray(spec.schemes) ? spec.schemes : [];
    const scheme = typeof schemes[0] === "string" ? schemes[0] : "https";
    const basePath =
      typeof spec.basePath === "string" ? spec.basePath.trim().replace(/\/$/, "") : "";
    return `${scheme}://${spec.host.trim()}${basePath}`;
  }

  return "https://api.example.com";
}

function buildSampleFromSchema(schema: unknown, depth = 0): unknown {
  if (!schema || typeof schema !== "object" || depth > 3) return undefined;
  const s = schema as Record<string, unknown>;

  if (s.example !== undefined) return s.example;
  if (s.default !== undefined) return s.default;

  if (s.type === "object" || (s.properties && typeof s.properties === "object")) {
    const props = (s.properties ?? {}) as Record<string, unknown>;
    const obj: Record<string, unknown> = {};
    for (const [key, propSchema] of Object.entries(props).slice(0, 12)) {
      obj[key] = buildSampleFromSchema(propSchema, depth + 1) ?? "";
    }
    return obj;
  }

  if (s.type === "array") {
    const item = buildSampleFromSchema(s.items, depth + 1);
    return item !== undefined ? [item] : [];
  }

  if (s.type === "integer" || s.type === "number") return 0;
  if (s.type === "boolean") return true;
  return "";
}

function extractRequestBodySample(operation: Record<string, unknown>): unknown {
  const reqBody = operation.requestBody;
  if (!reqBody || typeof reqBody !== "object") return undefined;

  const content = (reqBody as { content?: unknown }).content;
  if (!content || typeof content !== "object") return undefined;

  const jsonMedia = (content as Record<string, unknown>)["application/json"];
  if (!jsonMedia || typeof jsonMedia !== "object") return undefined;

  const mediaObj = jsonMedia as Record<string, unknown>;
  if (mediaObj.example !== undefined) return mediaObj.example;
  if (mediaObj.schema) return buildSampleFromSchema(mediaObj.schema);
  return undefined;
}

export function parseOpenApiSpec(rawInput: string | Record<string, unknown>): ParsedOpenApiResult {
  let spec: Record<string, unknown>;
  if (typeof rawInput === "string") {
    try {
      const parsed: unknown = JSON.parse(rawInput);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("A especificação OpenAPI deve ser um objeto JSON válido.");
      }
      spec = parsed as Record<string, unknown>;
    } catch (error) {
      throw new Error(
        error instanceof Error && error.message.includes("OpenAPI")
          ? error.message
          : "JSON inválido. Cole uma especificação OpenAPI 3.0 ou Swagger 2.0 em formato JSON.",
      );
    }
  } else {
    spec = rawInput;
  }

  const info =
    spec.info && typeof spec.info === "object" ? (spec.info as Record<string, unknown>) : {};
  const specTitle =
    typeof info.title === "string" && info.title.trim() ? info.title.trim() : "OpenAPI Spec";
  const baseUrl = resolveBaseUrl(spec);

  const paths = spec.paths;
  if (!paths || typeof paths !== "object" || Array.isArray(paths)) {
    throw new Error("A especificação OpenAPI não contém o campo 'paths'.");
  }

  const endpoints: ParsedOpenApiEndpoint[] = [];

  for (const [rawPath, pathItem] of Object.entries(paths as Record<string, unknown>)) {
    if (!pathItem || typeof pathItem !== "object" || Array.isArray(pathItem)) continue;
    const pathObj = pathItem as Record<string, unknown>;
    const pathLevelParams = Array.isArray(pathObj.parameters) ? pathObj.parameters : [];

    for (const method of SUPPORTED_METHODS) {
      const operation = pathObj[method.toLowerCase()];
      if (!operation || typeof operation !== "object" || Array.isArray(operation)) continue;
      const op = operation as Record<string, unknown>;

      const normalizedPath = convertPathPlaceholders(rawPath.startsWith("/") ? rawPath : `/${rawPath}`);
      const fullUrl = `${baseUrl}${normalizedPath}`;

      const opParams = Array.isArray(op.parameters) ? op.parameters : [];
      const allParams = [...pathLevelParams, ...opParams];

      const defaultQueryParams: KeyValueEntry[] = [];
      const defaultHeaders: KeyValueEntry[] = [];

      for (const param of allParams) {
        if (!param || typeof param !== "object") continue;
        const p = param as Record<string, unknown>;
        const paramName = typeof p.name === "string" ? p.name : "";
        if (!paramName) continue;

        const paramSchema =
          p.schema && typeof p.schema === "object" ? (p.schema as Record<string, unknown>) : {};
        const exampleVal =
          p.example !== undefined
            ? String(p.example)
            : paramSchema.default !== undefined
              ? String(paramSchema.default)
              : "";

        if (p.in === "query") {
          defaultQueryParams.push({
            key: paramName,
            value: exampleVal,
            enabled: Boolean(p.required),
          });
        } else if (p.in === "header") {
          defaultHeaders.push({
            key: paramName,
            value: exampleVal,
            enabled: Boolean(p.required),
          });
        }
      }

      const defaultBody = method === "GET" ? undefined : extractRequestBodySample(op);
      if (defaultBody !== undefined) {
        const hasContentType = defaultHeaders.some(
          (h) => h.key.toLowerCase() === "content-type",
        );
        if (!hasContentType) {
          defaultHeaders.push({
            key: "Content-Type",
            value: "application/json",
            enabled: true,
          });
        }
      }

      const summary = typeof op.summary === "string" ? op.summary.trim() : "";
      const operationId = typeof op.operationId === "string" ? op.operationId.trim() : "";
      const name = summary || operationId || `${method} ${rawPath}`;
      const description =
        typeof op.description === "string" && op.description.trim()
          ? op.description.trim()
          : `${specTitle} — ${method} ${rawPath}`;

      endpoints.push({
        name: name.slice(0, 120),
        description: description.slice(0, 400),
        method,
        url: fullUrl,
        defaultHeaders,
        defaultQueryParams,
        defaultBody,
        requiresHitl: method !== "GET",
      });
    }
  }

  if (endpoints.length === 0) {
    throw new Error("Nenhum endpoint suportado (GET/POST/PUT/PATCH/DELETE) encontrado no OpenAPI.");
  }

  return {
    specTitle,
    baseUrl,
    endpoints,
  };
}
