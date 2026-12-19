import { NextRequest, NextResponse } from "next/server";
import { runDueCronAutomations } from "@/server/automations/cron-scheduler";
import { getAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Avalia e dispara imediatamente automações `cron` elegíveis no workspace ativo.
 * @param req Requisição HTTP autenticada (ou acionada por agendador externo).
 */
export async function POST(req: NextRequest) {
  const session = await getAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const result = await runDueCronAutomations(new Date(), session.activeWorkspace.id);
  return NextResponse.json(result);
}
