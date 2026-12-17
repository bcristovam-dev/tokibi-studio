import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, type AuditLog } from "@/db/schema";
import type { AuditRequestSnapshot } from "@/types/database";

const SENSITIVE_KEY_PATTERN =
  /(authorization|cookie|set-cookie|api[_-]?key|token|password|secret|credential)/i;

function redactUnknown(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => redactUnknown(item, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SENSITIVE_KEY_PATTERN.test(key) ? "[REDACTED]" : redactUnknown(val, depth + 1);
    }
    return out;
  }
  return value;
}

export function sanitizeAuditSnapshot(
  snapshot?: AuditRequestSnapshot | null,
): AuditRequestSnapshot | null {
  if (!snapshot) return null;

  const cleanHeaders: Record<string, string> | undefined = snapshot.headers
    ? Object.fromEntries(
        Object.entries(snapshot.headers).map(([k, v]) => [
          k,
          SENSITIVE_KEY_PATTERN.test(k) ? "[REDACTED]" : v,
        ]),
      )
    : undefined;

  return {
    method: snapshot.method,
    url: snapshot.url,
    headers: cleanHeaders,
    query: snapshot.query
      ? (redactUnknown(snapshot.query) as Record<string, unknown>)
      : undefined,
    body: snapshot.body !== undefined ? redactUnknown(snapshot.body) : undefined,
  };
}

export interface RecordAuditLogInput {
  workspaceId: string;
  actorUserId?: string | null;
  actorType: "user" | "agent" | "automation";
  action: string;
  resourceType: string;
  resourceId?: string | null;
  hitlStatus?: "not_required" | "approved" | "edited_and_approved" | "rejected";
  approvedByUserId?: string | null;
  requestSnapshot?: AuditRequestSnapshot | null;
  responseStatus?: number | null;
  durationMs?: number | null;
  errorMessage?: string | null;
}

/**
 * Gravação append-only em audit_logs (sem UPDATE ou DELETE expostos na aplicação).
 */
export async function recordAuditLog(input: RecordAuditLogInput): Promise<AuditLog> {
  const [created] = await db
    .insert(auditLogs)
    .values({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId ?? null,
      actorType: input.actorType,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      hitlStatus: input.hitlStatus ?? "not_required",
      approvedByUserId: input.approvedByUserId ?? null,
      requestSnapshot: sanitizeAuditSnapshot(input.requestSnapshot),
      responseStatus: input.responseStatus ?? null,
      durationMs: input.durationMs ?? null,
      errorMessage: input.errorMessage ?? null,
    })
    .returning();

  if (!created) {
    throw new Error("Falha ao gravar registro de auditoria.");
  }

  return created;
}

export async function listWorkspaceAuditLogs(
  workspaceId: string,
  filters: {
    hitlStatus?: "not_required" | "approved" | "edited_and_approved" | "rejected";
    limit?: number;
  } = {},
): Promise<AuditLog[]> {
  const conditions = [eq(auditLogs.workspaceId, workspaceId)];
  if (filters.hitlStatus) {
    conditions.push(eq(auditLogs.hitlStatus, filters.hitlStatus));
  }

  const maxRows = Math.min(200, Math.max(1, filters.limit ?? 50));

  return db
    .select()
    .from(auditLogs)
    .where(and(...conditions))
    .orderBy(desc(auditLogs.createdAt))
    .limit(maxRows);
}
