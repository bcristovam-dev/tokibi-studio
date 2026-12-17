import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { listWorkspaceAuditLogs } from "@/server/audit/audit-logger";
import { requireAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

const VALID_HITL = new Set(["not_required", "approved", "edited_and_approved", "rejected"]);

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const url = new URL(request.url);
    const rawStatus = url.searchParams.get("hitlStatus") ?? undefined;
    const hitlStatus =
      rawStatus && VALID_HITL.has(rawStatus)
        ? (rawStatus as "not_required" | "approved" | "edited_and_approved" | "rejected")
        : undefined;

    const rawLimit = Number(url.searchParams.get("limit") ?? 50);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 50;

    const logs = await listWorkspaceAuditLogs(session.activeWorkspace.id, {
      hitlStatus,
      limit,
    });

    return NextResponse.json({ logs }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao consultar trilha de auditoria." }, { status: 500 });
  }
}
