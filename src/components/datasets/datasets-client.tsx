"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Database,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Table as TableIcon,
  Trash2,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buildCsvFromRows } from "@/lib/workspace-vars";
import type { DynamicToolDescriptor } from "@/mastra/tools/dynamic-registry";
import type { DatasetSemanticColumn, DatasetSemanticLayer } from "@/types/database";

export interface DatasetItem {
  id: string;
  apiConnectionId: string;
  name: string;
  slug: string;
  description: string | null;
  rootPath: string;
  semanticLayer: DatasetSemanticLayer;
  cacheTtlSeconds: number;
  cachedAt: string | Date | null;
  isToolEnabled: boolean;
}

export interface ReadConnectionOption {
  id: string;
  name: string;
  url: string;
}

interface PreviewData {
  totalRows: number;
  fromCache: boolean;
  cachedAt: string | null;
  rows: Array<Record<string, unknown>>;
}

interface DatasetsClientProps {
  initialDatasets: DatasetItem[];
  readConnections: ReadConnectionOption[];
  initialCatalog: {
    readTools: DynamicToolDescriptor[];
    writeTools: DynamicToolDescriptor[];
  };
}

export function DatasetsClient({
  initialDatasets,
  readConnections,
  initialCatalog,
}: DatasetsClientProps) {
  const [datasets, setDatasets] = useState<DatasetItem[]>(initialDatasets);
  const [catalog, setCatalog] = useState(initialCatalog);

  const first = initialDatasets[0] ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(first?.id ?? null);
  const [name, setName] = useState(first?.name ?? "");
  const [description, setDescription] = useState(first?.description ?? "");
  const [apiConnectionId, setApiConnectionId] = useState(
    first?.apiConnectionId ?? readConnections[0]?.id ?? "",
  );
  const [rootPath, setRootPath] = useState(first?.rootPath ?? "$");
  const [cacheTtlSeconds, setCacheTtlSeconds] = useState(first?.cacheTtlSeconds ?? 300);
  const [isToolEnabled, setIsToolEnabled] = useState(first?.isToolEnabled ?? true);
  const [businessSummary, setBusinessSummary] = useState(
    first?.semanticLayer.businessSummary ?? "",
  );
  const [columns, setColumns] = useState<DatasetSemanticColumn[]>(
    first?.semanticLayer.columns ?? [],
  );

  const [activeTab, setActiveTab] = useState<"semantic" | "preview" | "tools">("semantic");
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function refreshToolCatalog() {
    const res = await fetch("/api/tools/registry", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as {
        readTools: DynamicToolDescriptor[];
        writeTools: DynamicToolDescriptor[];
      };
      setCatalog({ readTools: data.readTools, writeTools: data.writeTools });
    }
  }

  function selectDataset(ds: DatasetItem) {
    setSelectedId(ds.id);
    setName(ds.name);
    setDescription(ds.description ?? "");
    setApiConnectionId(ds.apiConnectionId);
    setRootPath(ds.rootPath);
    setCacheTtlSeconds(ds.cacheTtlSeconds);
    setIsToolEnabled(ds.isToolEnabled);
    setBusinessSummary(ds.semanticLayer.businessSummary ?? "");
    setColumns(ds.semanticLayer.columns ?? []);
    setPreview(null);
    setErrorMsg(null);
    setSuccessMsg(null);
  }

  function handleNewDataset() {
    setSelectedId(null);
    setName("Novo DataSet");
    setDescription("");
    setApiConnectionId(readConnections[0]?.id ?? "");
    setRootPath("$");
    setCacheTtlSeconds(300);
    setIsToolEnabled(true);
    setBusinessSummary("");
    setColumns([]);
    setPreview(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    setActiveTab("semantic");
  }

  async function handleSave() {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const endpoint = selectedId ? `/api/datasets/${selectedId}` : "/api/datasets";
      const method = selectedId ? "PATCH" : "POST";

      const payload = selectedId
        ? {
            name,
            description: description || null,
            rootPath,
            cacheTtlSeconds,
            isToolEnabled,
            semanticLayer: {
              businessSummary,
              columns,
            },
          }
        : {
            apiConnectionId,
            name,
            description: description || null,
            rootPath,
            cacheTtlSeconds,
            isToolEnabled,
            semanticLayer: {
              businessSummary,
              columns,
            },
          };

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { dataset?: DatasetItem; error?: string };
      if (!res.ok || !data.dataset) {
        setErrorMsg(data.error ?? "Erro ao salvar DataSet.");
        return;
      }

      const saved = data.dataset;
      setSelectedId(saved.id);
      setDatasets((prev) => {
        const exists = prev.some((d) => d.id === saved.id);
        return exists ? prev.map((d) => (d.id === saved.id ? saved : d)) : [saved, ...prev];
      });
      setSuccessMsg("DataSet e camada semântica salvos!");
      await refreshToolCatalog();
    } finally {
      setBusy(false);
    }
  }

  async function handleSuggestSemantics() {
    if (!selectedId) return;
    setSuggesting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/datasets/${selectedId}/suggest-semantics`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        semanticLayer?: DatasetSemanticLayer;
        source?: "llm" | "heuristic";
        error?: string;
      };
      if (!res.ok || !data.semanticLayer) {
        setErrorMsg(data.error ?? "Não foi possível sugerir a camada semântica.");
        return;
      }
      setBusinessSummary(data.semanticLayer.businessSummary);
      setColumns(data.semanticLayer.columns);
      setSuccessMsg(
        `Camada semântica preenchida automaticamente (${data.source === "llm" ? "via IA" : "análise inteligente"}) com ${data.semanticLayer.columns.length} coluna(s). Clique em Salvar para confirmar.`,
      );
    } catch {
      setErrorMsg("Erro de rede ao sugerir camada semântica.");
    } finally {
      setSuggesting(false);
    }
  }

  async function handleDelete() {
    if (!selectedId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/datasets/${selectedId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(data.error ?? "Erro ao remover DataSet.");
        return;
      }
      setDatasets((prev) => prev.filter((d) => d.id !== selectedId));
      handleNewDataset();
      setSuccessMsg("DataSet removido.");
      await refreshToolCatalog();
    } finally {
      setBusy(false);
    }
  }

  async function handleLoadPreview(forceRefresh = false) {
    if (!selectedId) {
      setErrorMsg("Salve o DataSet antes de carregar o preview tabular.");
      return;
    }
    setPreviewing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/datasets/${selectedId}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceRefresh }),
      });
      const data = (await res.json()) as PreviewData & {
        dataset?: DatasetItem;
        semanticLayer?: DatasetSemanticLayer;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error ?? "Erro ao carregar preview do DataSet.");
        return;
      }
      setPreview({
        totalRows: data.totalRows,
        fromCache: data.fromCache,
        cachedAt: data.cachedAt,
        rows: data.rows,
      });
      if (data.semanticLayer && columns.length === 0) {
        setColumns(data.semanticLayer.columns);
      }
      if (data.dataset) {
        setDatasets((prev) => prev.map((d) => (d.id === data.dataset!.id ? data.dataset! : d)));
      }
      setActiveTab("preview");
      await refreshToolCatalog();
    } finally {
      setPreviewing(false);
    }
  }

  function updateColumn(index: number, patch: Partial<DatasetSemanticColumn>) {
    setColumns((prev) => prev.map((col, idx) => (idx === index ? { ...col, ...patch } : col)));
  }

  const previewColumns =
    preview?.rows[0] ? Object.keys(preview.rows[0]).slice(0, 8) : columns.map((c) => c.sourceKey);

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      {/* Sidebar esquerda */}
      <Card className="h-fit">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">DataSets ({datasets.length})</CardTitle>
            <Button size="sm" onClick={handleNewDataset}>
              <Plus className="h-3.5 w-3.5" />
              Novo
            </Button>
          </div>
          <CardDescription className="text-xs">
            Fontes tabulares semânticas expostas como Read Tools para os agentes.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          {datasets.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nenhum DataSet criado ainda. Promova uma conexão GET do API Studio!
            </p>
          ) : (
            datasets.map((ds) => (
              <button
                key={ds.id}
                type="button"
                onClick={() => selectDataset(ds)}
                className={`flex flex-col gap-1 rounded-md border px-3 py-2 text-left transition-colors ${
                  selectedId === ds.id
                    ? "border-primary bg-muted"
                    : "border-transparent hover:bg-muted/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium">{ds.name}</span>
                  <Badge variant={ds.isToolEnabled ? "secondary" : "outline"} className="text-[10px]">
                    {ds.isToolEnabled ? "Tool ON" : "Tool OFF"}
                  </Badge>
                </div>
                <span className="truncate font-mono text-[11px] text-muted-foreground">
                  {ds.slug} · {ds.rootPath} · TTL {ds.cacheTtlSeconds}s
                </span>
              </button>
            ))
          )}
        </CardContent>
      </Card>

      {/* Área principal */}
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Database className="h-4 w-4" />
                {selectedId ? `Editando DataSet: ${name}` : "Criar Novo DataSet"}
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!selectedId || previewing}
                  onClick={() => void handleLoadPreview(false)}
                >
                  {previewing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <TableIcon className="h-3.5 w-3.5" />
                  )}
                  Carregar Preview
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!selectedId || previewing}
                  onClick={() => void handleLoadPreview(true)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Forçar Refresh
                </Button>
                <Button size="sm" disabled={busy} onClick={() => void handleSave()}>
                  <Save className="h-3.5 w-3.5" />
                  Salvar
                </Button>
                {selectedId ? (
                  <Button
                    size="icon"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void handleDelete()}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                ) : null}
              </div>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">Nome</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-xs"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">Conexão Fonte (GET)</label>
                <select
                  value={apiConnectionId}
                  disabled={Boolean(selectedId)}
                  onChange={(e) => setApiConnectionId(e.target.value)}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-xs disabled:opacity-60"
                >
                  {readConnections.length === 0 ? (
                    <option value="">Cadastre uma API GET no API Studio</option>
                  ) : (
                    readConnections.map((conn) => (
                      <option key={conn.id} value={conn.id}>
                        {conn.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">Root Path (JSONPath)</label>
                <input
                  type="text"
                  value={rootPath}
                  onChange={(e) => setRootPath(e.target.value)}
                  placeholder="$, $.data.items"
                  className="h-9 rounded-md border border-border bg-background px-2.5 font-mono text-xs"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">Cache TTL (segundos)</label>
                <input
                  type="number"
                  min={0}
                  max={86400}
                  value={cacheTtlSeconds}
                  onChange={(e) => setCacheTtlSeconds(Number(e.target.value) || 0)}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descrição resumida do DataSet..."
                className="h-9 flex-1 min-w-60 rounded-md border border-border bg-background px-3 text-xs"
              />
              <label className="inline-flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={isToolEnabled}
                  onChange={(e) => setIsToolEnabled(e.target.checked)}
                />
                Expor como Read Tool para o Tokibi Assistant
              </label>
            </div>

            {errorMsg ? (
              <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            ) : null}

            {successMsg ? (
              <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            ) : null}

            {/* Abas */}
            <div className="flex flex-wrap gap-2 border-b border-border pb-2">
              <Button
                size="sm"
                variant={activeTab === "semantic" ? "default" : "ghost"}
                onClick={() => setActiveTab("semantic")}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Camada Semântica ({columns.length})
              </Button>
              <Button
                size="sm"
                variant={activeTab === "preview" ? "default" : "ghost"}
                onClick={() => setActiveTab("preview")}
              >
                <TableIcon className="h-3.5 w-3.5" />
                Preview Tabular {preview ? `(${preview.totalRows})` : ""}
              </Button>
              <Button
                size="sm"
                variant={activeTab === "tools" ? "default" : "ghost"}
                onClick={() => setActiveTab("tools")}
              >
                <Wrench className="h-3.5 w-3.5" />
                Tools Dinâmicas ({catalog.readTools.length + catalog.writeTools.length})
              </Button>
            </div>

            {activeTab === "semantic" ? (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium">
                    Contexto de Negócio para o LLM (Business Summary)
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!selectedId || suggesting}
                    onClick={() => void handleSuggestSemantics()}
                  >
                    {suggesting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                    )}
                    Preencher Camada Semântica com IA
                  </Button>
                </div>
                <div className="flex flex-col gap-1">
                  <textarea
                    rows={2}
                    value={businessSummary}
                    onChange={(e) => setBusinessSummary(e.target.value)}
                    placeholder="Explique em linguagem de negócio o que este DataSet representa para melhorar a precisão das queries do agente..."
                    className="w-full rounded-md border border-border bg-background p-2.5 text-xs"
                  />
                </div>

                {columns.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Clique em <strong>Carregar Preview</strong> para inferir automaticamente as
                    colunas a partir da API, ou adicione manualmente abaixo.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {columns.map((col, idx) => (
                      <div
                        key={col.sourceKey + idx}
                        className="grid items-center gap-2 rounded-md border border-border p-2 sm:grid-cols-[120px_140px_110px_1fr_auto]"
                      >
                        <code className="truncate text-xs font-semibold">{col.sourceKey}</code>
                        <input
                          type="text"
                          value={col.displayName}
                          onChange={(e) => updateColumn(idx, { displayName: e.target.value })}
                          placeholder="Nome amigável"
                          className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                        />
                        <select
                          value={col.semanticType}
                          onChange={(e) =>
                            updateColumn(idx, {
                              semanticType: e.target.value as DatasetSemanticColumn["semanticType"],
                            })
                          }
                          className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                        >
                          <option value="dimension">dimension</option>
                          <option value="metric">metric</option>
                          <option value="currency">currency</option>
                          <option value="date">date</option>
                          <option value="id">id</option>
                          <option value="status">status</option>
                        </select>
                        <input
                          type="text"
                          value={col.description}
                          onChange={(e) => updateColumn(idx, { description: e.target.value })}
                          placeholder="Descrição semântica para o LLM"
                          className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setColumns((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : activeTab === "preview" ? (
              <div className="flex flex-col gap-3">
                {preview ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={preview.fromCache ? "secondary" : "default"}>
                        {preview.fromCache ? "CACHE HIT" : "CACHE MISS (API LIVE)"}
                      </Badge>
                      <Badge variant="outline">{preview.totalRows} linhas totais</Badge>
                      {preview.cachedAt ? (
                        <Badge variant="outline">
                          Atualizado: {new Date(preview.cachedAt).toLocaleTimeString("pt-BR")}
                        </Badge>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="ml-auto h-7 text-xs"
                        onClick={() => {
                          const csv = buildCsvFromRows(preview.rows, previewColumns);
                          const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "dataset"}.csv`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Exportar CSV
                      </Button>
                    </div>

                    <div className="max-h-96 overflow-auto rounded-md border border-border">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-muted/60">
                          <tr>
                            {previewColumns.map((colKey) => (
                              <th key={colKey} className="border-b border-border px-3 py-2 font-medium">
                                {colKey}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {preview.rows.slice(0, 25).map((row, rIdx) => (
                            <tr key={rIdx} className="border-b border-border last:border-0">
                              {previewColumns.map((colKey) => {
                                const val = row[colKey];
                                const formatted =
                                  val === null || val === undefined
                                    ? "—"
                                    : typeof val === "object"
                                      ? JSON.stringify(val)
                                      : String(val);
                                return (
                                  <td key={colKey} className="max-w-52 truncate px-3 py-1.5">
                                    {formatted}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Clique em <strong>Carregar Preview</strong> para executar a extração tabular e
                    testar o cache TTL.
                  </p>
                )}
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <h4 className="text-xs font-semibold text-emerald-700">
                    READ TOOLS — DataSets ({catalog.readTools.length})
                  </h4>
                  {catalog.readTools.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhuma Read Tool habilitada neste workspace.
                    </p>
                  ) : (
                    catalog.readTools.map((tool) => (
                      <div
                        key={tool.id}
                        className="flex flex-col gap-1 rounded-md border border-emerald-200 bg-emerald-50/40 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <code className="font-semibold text-emerald-900">{tool.id}</code>
                          <Badge variant="outline">GET · {tool.semanticColumnsCount} cols</Badge>
                        </div>
                        <p className="line-clamp-3 text-[11px] text-muted-foreground">
                          {tool.description}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <h4 className="text-xs font-semibold text-amber-700">
                    WRITE TOOLS — Mutações com HITL ({catalog.writeTools.length})
                  </h4>
                  {catalog.writeTools.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhum endpoint de escrita (POST/PUT/PATCH/DELETE) cadastrado no API Studio.
                    </p>
                  ) : (
                    catalog.writeTools.map((tool) => (
                      <div
                        key={tool.id}
                        className="flex flex-col gap-1 rounded-md border border-amber-200 bg-amber-50/40 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <code className="font-semibold text-amber-900">{tool.id}</code>
                          <Badge variant="outline">
                            {tool.method} · {tool.requiresHitl ? "HITL ON" : "AUTO"}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">{tool.description}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
