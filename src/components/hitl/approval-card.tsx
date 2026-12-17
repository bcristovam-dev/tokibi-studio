"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface WriteConnectionSummary {
  id: string;
  name: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  description: string | null;
  defaultBody?: unknown;
}

interface HitlApiResponse {
  executed: boolean;
  decision: "approved" | "edited_and_approved" | "rejected";
  response?: {
    status: number;
    durationMs: number;
    data: unknown;
  };
  auditLog: {
    id: string;
    hitlStatus: string;
  };
  error?: string;
}

interface ApprovalCardProps {
  connection: WriteConnectionSummary;
  initialBody?: unknown;
  actorType?: "user" | "agent";
  onCompleted?: (result: HitlApiResponse) => void;
  onCancel?: () => void;
}

export function ApprovalCard({
  connection,
  initialBody,
  actorType = "user",
  onCompleted,
  onCancel,
}: ApprovalCardProps) {
  const initialJson = JSON.stringify(initialBody ?? connection.defaultBody ?? {}, null, 2);
  const [bodyText, setBodyText] = useState(initialJson);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<HitlApiResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const wasEdited = bodyText.trim() !== initialJson.trim();

  async function submitDecision(mode: "approve" | "reject") {
    setBusy(true);
    setErrorMsg(null);

    let parsedBody: unknown = undefined;
    if (bodyText.trim()) {
      try {
        parsedBody = JSON.parse(bodyText);
      } catch {
        setErrorMsg("Payload JSON inválido. Corrija a sintaxe antes de aprovar.");
        setBusy(false);
        return;
      }
    }

    const decision =
      mode === "reject"
        ? "rejected"
        : wasEdited
          ? "edited_and_approved"
          : "approved";

    try {
      const res = await fetch("/api/hitl/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectionId: connection.id,
          actorType,
          decision,
          body: parsedBody,
        }),
      });
      const data = (await res.json()) as HitlApiResponse;
      if (!res.ok) {
        setErrorMsg(data.error ?? "Erro ao executar ação HITL.");
        return;
      }
      setResult(data);
      onCompleted?.(data);
    } catch {
      setErrorMsg("Falha de rede ao enviar decisão HITL.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50/40 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-amber-950">
          <ShieldAlert className="h-4 w-4 text-amber-600" />
          <span>Aprovação Humana (HITL) — {connection.name}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant="outline">{connection.method}</Badge>
          {wasEdited && !result ? <Badge variant="secondary">Editado</Badge> : null}
        </div>
      </div>

      <code className="truncate rounded bg-background/80 px-2 py-1 text-[11px] text-muted-foreground">
        {connection.url}
      </code>

      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-medium text-foreground">
          Payload JSON (editável antes de confirmar):
        </label>
        <textarea
          rows={5}
          disabled={Boolean(result) || busy}
          value={bodyText}
          onChange={(e) => setBodyText(e.target.value)}
          className="w-full rounded-md border border-border bg-background p-2 font-mono text-xs disabled:opacity-60"
        />
      </div>

      {errorMsg ? <p className="text-xs text-destructive">{errorMsg}</p> : null}

      {result ? (
        <div
          className={`flex flex-col gap-1.5 rounded-md border p-2.5 ${
            result.decision === "rejected"
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-800"
          }`}
        >
          <div className="flex items-center justify-between gap-2 font-medium">
            <span className="inline-flex items-center gap-1.5">
              {result.decision === "rejected" ? (
                <XCircle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {result.decision === "rejected"
                ? "Execução rejeitada pelo usuário"
                : `Executado com sucesso (HTTP ${result.response?.status ?? 200} · ${result.response?.durationMs ?? 0}ms)`}
            </span>
            <Badge variant="outline">Audit #{result.auditLog.id.slice(0, 8)}</Badge>
          </div>
          {result.response?.data ? (
            <pre className="max-h-32 overflow-auto rounded bg-background/80 p-2 font-mono text-[11px] text-foreground">
              {typeof result.response.data === "string"
                ? result.response.data
                : JSON.stringify(result.response.data, null, 2)}
            </pre>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => void submitDecision("approve")}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            {wasEdited ? "Editar e Aprovar" : "Aprovar e Executar"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={busy}
            onClick={() => void submitDecision("reject")}
          >
            <XCircle className="h-3.5 w-3.5" />
            Rejeitar
          </Button>
          {onCancel ? (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
              Fechar
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
