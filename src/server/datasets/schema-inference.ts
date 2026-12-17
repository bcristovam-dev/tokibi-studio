export interface InferredJsonSchema {
  type: string | string[];
  format?: string;
  properties?: Record<string, InferredJsonSchema>;
  items?: InferredJsonSchema;
  required?: string[];
}

export interface TabularPathCandidate {
  path: string;
  rowCount: number;
  columns: string[];
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?)?$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function detectStringFormat(value: string): string | undefined {
  if (UUID_REGEX.test(value)) return "uuid";
  if (ISO_DATE_REGEX.test(value)) return value.includes("T") ? "date-time" : "date";
  if (EMAIL_REGEX.test(value)) return "email";
  if (/^https?:\/\//i.test(value)) return "uri";
  return undefined;
}

function mergeTypes(a: string | string[], b: string | string[]): string | string[] {
  const set = new Set<string>([...(Array.isArray(a) ? a : [a]), ...(Array.isArray(b) ? b : [b])]);
  const arr = [...set];
  return arr.length === 1 ? (arr[0] ?? "string") : arr;
}

function mergeSchemas(a: InferredJsonSchema, b: InferredJsonSchema): InferredJsonSchema {
  if (a.type === "object" && b.type === "object" && a.properties && b.properties) {
    const mergedProps: Record<string, InferredJsonSchema> = { ...a.properties };
    for (const [key, propSchema] of Object.entries(b.properties)) {
      const existing = mergedProps[key];
      mergedProps[key] = existing ? mergeSchemas(existing, propSchema) : propSchema;
    }
    const reqA = new Set(a.required ?? []);
    const reqB = new Set(b.required ?? []);
    const required = [...reqA].filter((key) => reqB.has(key));
    return {
      type: "object",
      properties: mergedProps,
      ...(required.length ? { required } : {}),
    };
  }

  return {
    type: mergeTypes(a.type, b.type),
    ...(a.format && a.format === b.format ? { format: a.format } : {}),
  };
}

export function inferJsonSchema(value: unknown, depth = 0): InferredJsonSchema {
  if (value === null) return { type: "null" };
  if (depth > 8) return { type: "object" };

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { type: "array", items: { type: "object" } };
    }
    const sample = value.slice(0, 25);
    let mergedItem = inferJsonSchema(sample[0], depth + 1);
    for (let i = 1; i < sample.length; i += 1) {
      mergedItem = mergeSchemas(mergedItem, inferJsonSchema(sample[i], depth + 1));
    }
    return { type: "array", items: mergedItem };
  }

  switch (typeof value) {
    case "string": {
      const format = detectStringFormat(value);
      return format ? { type: "string", format } : { type: "string" };
    }
    case "number":
      return { type: Number.isInteger(value) ? "integer" : "number" };
    case "boolean":
      return { type: "boolean" };
    case "object": {
      const record = value as Record<string, unknown>;
      const properties: Record<string, InferredJsonSchema> = {};
      const required: string[] = [];
      for (const [key, propVal] of Object.entries(record)) {
        properties[key] = inferJsonSchema(propVal, depth + 1);
        if (propVal !== null && propVal !== undefined) {
          required.push(key);
        }
      }
      return {
        type: "object",
        properties,
        ...(required.length ? { required } : {}),
      };
    }
    default:
      return { type: "string" };
  }
}

export function detectTabularPaths(value: unknown, currentPath = "$", depth = 0): TabularPathCandidate[] {
  if (depth > 4 || value === null || value === undefined) return [];

  const candidates: TabularPathCandidate[] = [];

  if (Array.isArray(value)) {
    const objectItems = value.filter(
      (item): item is Record<string, unknown> =>
        typeof item === "object" && item !== null && !Array.isArray(item),
    );
    if (objectItems.length > 0) {
      const columnSet = new Set<string>();
      for (const item of objectItems.slice(0, 20)) {
        for (const key of Object.keys(item)) {
          columnSet.add(key);
        }
      }
      candidates.push({
        path: currentPath,
        rowCount: value.length,
        columns: [...columnSet],
      });
    }
    return candidates;
  }

  if (typeof value === "object") {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      const nextPath = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)
        ? `${currentPath}.${key}`
        : `${currentPath}["${key}"]`;
      candidates.push(...detectTabularPaths(child, nextPath, depth + 1));
    }
  }

  return candidates.sort((a, b) => b.rowCount - a.rowCount);
}
