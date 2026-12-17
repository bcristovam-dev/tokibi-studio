"use client";

import { useState } from "react";
import { Activity, Loader2, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import {
  ApprovalCard,
  type WriteConnectionSummary,
} from "@/components/hitl/approval-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AuditRequestSnapshot } from "@/types/database";

export interface AuditLogItem {
  id: string;
  actorType: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  hitlStatus: string;
  requestSnapshot: AuditRequestSnapshot | null;
  responseStatus: number | null;
  durationMs: number | null;
  errorMessage: string | null;
  createdAt: string | Date;
}

interface AuditConsoleClientProps {
  initialLogs: AuditLogItem[];
  initialWriteConnections: WriteConnectionSummary[];
}

const HITL_BADGE_STYLES: Record<string, string> = {
  approved: "bg-emerald-100 text-emerald-800 border-emerald-200",
  edited_and_approved: "bg-blue-100 text-blue-800 border-blue-200",
  rejected: "bg-red-100 text-red-800 border-red-200",
  not_required: "bg-slate-100 text-slate-700 border-slate-200",
};

export function AuditConsoleClient({
  initialLogs,
  initialWriteConnections,
}: AuditConsoleClientProps) {
  const [logs, setLogs] = useState<AuditLogItem[]>(initialLogs);
  const [writeConnections, setWriteConnections] =
    useState<WriteConnectionSummary[]>(initialWriteConnections);
  const [selectedConnId, setSelectedConnId] = useState<string>(
    initialWriteConnections[0]?.id ?? "",
  );
  const [cardKey, setCardKey] = useState(0);
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [creatingDemo, setCreatingDemo] = useState(false);

  const selectedConnection =
    writeConnections.find((c) => c.id === selectedConnId) ?? writeConnections[0] ?? null;

  async function refreshLogs(statusFilter = filterStatus) {
    setLoadingLogs(true);
    try {
      const qs = statusFilter !== "all" ? `?hitlStatus=${encodeURIComponent(statusFilter)}` : "";
      const res = await fetch(`/api/audit${qs}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { logs: AuditLogItem[] };
        setLogs(data.logs);
      }
    } finally {
      setLoadingLogs(false);
    }
  }

  async function handleCreateDemoWriteConnection() {
    setCreatingDemo(true);
    try {
      const res = await fetch("/api/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Criar Post Demo (HITL)",
          description: "Endpoint POST de demonstração para testar aprovação humana e auditoria.",
          method: "POST",
          url: "https://jsonplaceholder.typicode.com/posts",
          defaultHeaders: [{ key: "Content-Type", value: "application/json", enabled: true }],
          defaultBody: {
            title: "Ação aprovada no Tokibi Studio",
            body: "Executada via Card HITL editável com trilha imutável.",
            userId: 1,
          },
          requiresHitl: true,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { connection: WriteConnectionSummary };
        setWriteConnections((prev) => [data.connection, ...prev]);
        setSelectedConnId(data.connection.id);
        setCardKey((k) => k + 1);
      }
    } finally {
      setCreatingDemo(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
      {/* Coluna esquerda: Executor HITL */}
      <Card className="h-fit">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-amber-600" />
            Executor de Ações com HITL
          </CardTitle>
          <CardDescription>
            Teste endpoints de escrita (POST/PUT/PATCH/DELETE) passando pelo Card de Aprovação
            Humana editável.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {writeConnections.length === 0 ? (
            <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-4 text-center">
              <p className="text-xs text-muted-foreground">
                Nenhuma conexão de escrita cadastrada neste workspace ainda.
              </p>
              <Button
                size="sm"
                disabled={creatingDemo}
                onClick={() => void handleCreateDemoWriteConnection()}
              >
                {creatingDemo ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Criar Conexão POST Demo
              </Button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <select
                  value={selectedConnection?.id ?? ""}
                  onChange={(e) => {
                    setSelectedConnId(e.target.value);
                    setCardKey((k) => k + 1);
                  }}
                  className="h-9 flex-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium"
                >
                  {writeConnections.map((conn) => (
                    <option key={conn.id} value={conn.id}>
                      [{conn.method}] {conn.name}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  title="Nova simulação"
                  onClick={() => setCardKey((k) => k + 1)}
                >
                  Reset
                </Button>
              </div>

              {selectedConnection ? (
                <ApprovalCard
                  key={`${selectedConnection.id}-${cardKey}`}
                  connection={selectedConnection}
                  actorType="user"
                  onCompleted={() => void refreshLogs()}
                />
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      {/* Coluna direita: Trilha de Auditoria Imutável */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4" />
              Trilha de Auditoria Imutável ({logs.length})
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterStatus}
                onChange={(e) => {
                  const next = e.target.value;
                  setFilterStatus(next);
                  void refreshLogs(next);
                }}
                className="h-8 rounded-md border border-border bg-background px-2.5 text-xs"
              >
                <option value="all">Todos os status HITL</option>
                <option value="approved">approved</option>
                <option value="edited_and_approved">edited_and_approved</option>
                <option value="rejected">rejected</option>
                <option value="not_required">not_required</option>
              </select>
              <Button
                size="sm"
                variant="outline"
                disabled={loadingLogs}
                onClick={() => void refreshLogs()}
              >
                {loadingLogs ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Atualizar
              </Button>
            </div>
          </div>
          <CardDescription>
            Eventos append-only com redaction automático de headers e segredos sensíveis.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-2.5">
          {logs.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              Nenhum evento de auditoria registrado ainda. Aprove ou rejeite uma ação HITL ao lado!
            </p>
          ) : (
            logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-1.5 rounded-md border border-border p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        HITL_BADGE_STYLES[log.hitlStatus] ?? HITL_BADGE_STYLES.not_required
                      }`}
                    >
                      {log.hitlStatus}
                    </span>
                    <code className="font-semibold text-foreground">{log.action}</code>
                    <Badge variant="outline" className="text-[10px]">
                      actor: {log.actorType}
                    </Badge>
                    {log.responseStatus ? (
                      <Badge variant="secondary" className="text-[10px]">
                        HTTP {log.responseStatus}
                      </Badge>
                    ) : null}
                    {log.durationMs ? (
                      <span className="text-[11px] text-muted-foreground">
                        {log.durationMs}ms
                      </span>
                    ) : null}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString("pt-BR")}
                  </span>
                </div>

                {log.errorMessage ? (
                  <p className="text-[11px] text-destructive">Erro: {log.errorMessage}</p>
                ) : null}

                {log.requestSnapshot ? (
                  <details className="text-[11px] text-muted-foreground">
                    <summary className="cursor-pointer font-medium hover:text-foreground">
                      Ver request snapshot (redigido)
                    </summary>
                    <pre className="mt-1.5 max-h-40 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px] text-foreground">
                      {JSON.stringify(log.requestSnapshot, null, 2)}
                    </pre>
                  </details>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
