"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Code2,
  KeyRound,
  Loader2,
  Play,
  Plus,
  Save,
  ShieldAlert,
  Terminal,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { parseCurlCommand } from "@/lib/curl-parser";
import type { KeyValueEntry } from "@/types/database";

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ConnectionItem {
  id: string;
  name: string;
  description: string | null;
  method: HttpMethod;
  accessMode: "read" | "write";
  url: string;
  credentialId: string | null;
  defaultHeaders: KeyValueEntry[];
  defaultQueryParams: KeyValueEntry[];
  defaultBody: unknown;
  responseSchema: Record<string, unknown> | null;
  timeoutMs: number;
  requiresHitl: boolean;
}

export interface CredentialItem {
  id: string;
  name: string;
  authType: string;
}

interface ProxyResponseState {
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  contentType: string;
  headers: Record<string, string>;
  data: unknown;
  rawText: string;
  finalUrl: string;
  inferredSchema: Record<string, unknown> | null;
  tabularCandidates: Array<{
    path: string;
    rowCount: number;
    columns: string[];
  }>;
}

interface ApiStudioClientProps {
  initialConnections: ConnectionItem[];
  initialCredentials: CredentialItem[];
}

const METHOD_COLORS: Record<HttpMethod, string> = {
  GET: "bg-emerald-100 text-emerald-800 border-emerald-200",
  POST: "bg-blue-100 text-blue-800 border-blue-200",
  PUT: "bg-amber-100 text-amber-800 border-amber-200",
  PATCH: "bg-purple-100 text-purple-800 border-purple-200",
  DELETE: "bg-red-100 text-red-800 border-red-200",
};

export function ApiStudioClient({
  initialConnections,
  initialCredentials,
}: ApiStudioClientProps) {
  const [connections, setConnections] = useState<ConnectionItem[]>(initialConnections);
  const [credentials, setCredentials] = useState<CredentialItem[]>(initialCredentials);

  const firstConn = initialConnections[0] ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(firstConn?.id ?? null);
  const [name, setName] = useState(firstConn?.name ?? "Nova Requisição");
  const [description, setDescription] = useState(firstConn?.description ?? "");
  const [method, setMethod] = useState<HttpMethod>(firstConn?.method ?? "GET");
  const [url, setUrl] = useState(firstConn?.url ?? "https://jsonplaceholder.typicode.com/users");
  const [credentialId, setCredentialId] = useState<string>(firstConn?.credentialId ?? "");
  const [timeoutMs, setTimeoutMs] = useState<number>(firstConn?.timeoutMs ?? 15000);
  const [headers, setHeaders] = useState<KeyValueEntry[]>(firstConn?.defaultHeaders ?? []);
  const [queryParams, setQueryParams] = useState<KeyValueEntry[]>(
    firstConn?.defaultQueryParams ?? [],
  );
  const [bodyText, setBodyText] = useState<string>(
    firstConn?.defaultBody ? JSON.stringify(firstConn.defaultBody, null, 2) : "",
  );

  const [inputTab, setInputTab] = useState<"params" | "headers" | "body">("params");
  const [outputTab, setOutputTab] = useState<"response" | "schema" | "headers">("response");

  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [proxyResult, setProxyResult] = useState<ProxyResponseState | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Importar cURL
  const [showCurl, setShowCurl] = useState(false);
  const [curlText, setCurlText] = useState("");

  // Importar OpenAPI 3.0
  const [showOpenApi, setShowOpenApi] = useState(false);
  const [openApiText, setOpenApiText] = useState("");
  const [importingOpenApi, setImportingOpenApi] = useState(false);

  // Cofre de Credenciais
  const [showVault, setShowVault] = useState(false);
  const [credName, setCredName] = useState("");
  const [credType, setCredType] = useState<"bearer" | "api_key_header" | "api_key_query" | "basic">(
    "bearer",
  );
  const [credValueA, setCredValueA] = useState("");
  const [credValueB, setCredValueB] = useState("");
  const [vaultBusy, setVaultBusy] = useState(false);

  function loadConnection(conn: ConnectionItem) {
    setSelectedId(conn.id);
    setName(conn.name);
    setDescription(conn.description ?? "");
    setMethod(conn.method);
    setUrl(conn.url);
    setCredentialId(conn.credentialId ?? "");
    setTimeoutMs(conn.timeoutMs);
    setHeaders(conn.defaultHeaders ?? []);
    setQueryParams(conn.defaultQueryParams ?? []);
    setBodyText(conn.defaultBody ? JSON.stringify(conn.defaultBody, null, 2) : "");
    setProxyResult(null);
    setErrorMsg(null);
    setSuccessMsg(null);
  }

  function handleNewRequest() {
    setSelectedId(null);
    setName("Nova Requisição");
    setDescription("");
    setMethod("GET");
    setUrl("https://");
    setCredentialId("");
    setTimeoutMs(15000);
    setHeaders([]);
    setQueryParams([]);
    setBodyText("");
    setProxyResult(null);
    setErrorMsg(null);
    setSuccessMsg(null);
  }

  function handleImportCurl() {
    setErrorMsg(null);
    try {
      const parsed = parseCurlCommand(curlText);
      setMethod(parsed.method);
      setUrl(parsed.url);
      setHeaders(parsed.headers);
      setQueryParams(parsed.queryParams);
      setBodyText(parsed.body);
      setShowCurl(false);
      setCurlText("");
      setSuccessMsg("Comando cURL importado com sucesso!");
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Erro ao interpretar comando cURL.");
    }
  }

  function parseBodyForRequest(): unknown {
    if (method === "GET" || !bodyText.trim()) return undefined;
    try {
      return JSON.parse(bodyText);
    } catch {
      return bodyText;
    }
  }

  async function handleSend() {
    setSending(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectionId: selectedId ?? undefined,
          method,
          url,
          headers,
          queryParams,
          body: parseBodyForRequest(),
          credentialId: credentialId || null,
          timeoutMs,
        }),
      });
      const data = (await res.json()) as ProxyResponseState & { error?: string; code?: string };
      if (!res.ok) {
        setProxyResult(null);
        setErrorMsg(data.error ?? "Falha ao executar requisição no proxy.");
        return;
      }
      setProxyResult(data);
    } catch {
      setErrorMsg("Erro de rede ao contatar o proxy do Tokibi Studio.");
    } finally {
      setSending(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const endpoint = selectedId ? `/api/connections/${selectedId}` : "/api/connections";
      const httpMethod = selectedId ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method: httpMethod,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: description || null,
          method,
          url,
          credentialId: credentialId || null,
          defaultHeaders: headers,
          defaultQueryParams: queryParams,
          defaultBody: parseBodyForRequest() ?? null,
          timeoutMs,
        }),
      });
      const data = (await res.json()) as { connection?: ConnectionItem; error?: string };
      if (!res.ok || !data.connection) {
        setErrorMsg(data.error ?? "Não foi possível salvar a requisição.");
        return;
      }

      const saved = data.connection;
      setSelectedId(saved.id);
      setConnections((prev) => {
        const exists = prev.some((item) => item.id === saved.id);
        return exists
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev];
      });
      setSuccessMsg("Requisição salva no workspace!");
    } catch {
      setErrorMsg("Erro ao salvar requisição.");
    } finally {
      setSaving(false);
    }
  }

  async function handleImportOpenApi() {
    if (!openApiText.trim()) return;
    setImportingOpenApi(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/connections/import-openapi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ specText: openApiText }),
      });
      const data = (await res.json()) as {
        importedCount?: number;
        specTitle?: string;
        connections?: ConnectionItem[];
        error?: string;
      };
      if (!res.ok || !data.connections) {
        setErrorMsg(data.error ?? "Erro ao importar especificação OpenAPI 3.0.");
        return;
      }
      setConnections((prev) => [...data.connections!, ...prev]);
      const firstImported = data.connections[0];
      if (firstImported) {
        loadConnection(firstImported);
      }
      setShowOpenApi(false);
      setOpenApiText("");
      setSuccessMsg(
        `Importados ${data.importedCount ?? data.connections.length} endpoint(s) de "${data.specTitle ?? "OpenAPI"}".`,
      );
    } catch {
      setErrorMsg("Erro de rede ao importar OpenAPI.");
    } finally {
      setImportingOpenApi(false);
    }
  }

  function loadOpenApiSample() {
    setOpenApiText(
      JSON.stringify(
        {
          openapi: "3.0.0",
          info: { title: "JSONPlaceholder Demo API", version: "1.0.0" },
          servers: [{ url: "https://jsonplaceholder.typicode.com" }],
          paths: {
            "/posts": {
              get: {
                summary: "Listar Posts",
                parameters: [{ name: "userId", in: "query", schema: { type: "integer" } }],
              },
              post: {
                summary: "Criar Novo Post",
                requestBody: {
                  content: {
                    "application/json": {
                      example: { title: "Novo Post", body: "Conteúdo via OpenAPI", userId: 1 },
                    },
                  },
                },
              },
            },
            "/todos": {
              get: {
                summary: "Listar Tarefas (Todos)",
              },
            },
          },
        },
        null,
        2,
      ),
    );
  }

  async function handleDeleteConnection() {
    if (!selectedId) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/connections/${selectedId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(data.error ?? "Não foi possível excluir a requisição.");
        return;
      }
      setConnections((prev) => prev.filter((item) => item.id !== selectedId));
      handleNewRequest();
      setSuccessMsg("Requisição removida.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateCredential(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVaultBusy(true);
    setErrorMsg(null);
    try {
      let secret: Record<string, unknown>;
      if (credType === "bearer") {
        secret = { authType: "bearer", token: credValueA };
      } else if (credType === "api_key_header") {
        secret = {
          authType: "api_key_header",
          headerName: credValueA || "X-API-Key",
          apiKey: credValueB,
        };
      } else if (credType === "api_key_query") {
        secret = {
          authType: "api_key_query",
          paramName: credValueA || "api_key",
          apiKey: credValueB,
        };
      } else {
        secret = { authType: "basic", username: credValueA, password: credValueB };
      }

      const res = await fetch("/api/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: credName, secret }),
      });
      const data = (await res.json()) as { credential?: CredentialItem; error?: string };
      if (!res.ok || !data.credential) {
        setErrorMsg(data.error ?? "Erro ao criar credencial.");
        return;
      }

      setCredentials((prev) => [...prev, data.credential!]);
      setCredentialId(data.credential.id);
      setCredName("");
      setCredValueA("");
      setCredValueB("");
      setSuccessMsg("Credencial salva criptografada (AES-256-GCM) no Cofre!");
    } finally {
      setVaultBusy(false);
    }
  }

  async function handleDeleteCredential(id: string) {
    setVaultBusy(true);
    try {
      const res = await fetch(`/api/credentials/${id}`, { method: "DELETE" });
      if (res.ok) {
        setCredentials((prev) => prev.filter((c) => c.id !== id));
        if (credentialId === id) setCredentialId("");
      }
    } finally {
      setVaultBusy(false);
    }
  }

  function renderKeyValueEditor(
    items: KeyValueEntry[],
    setItems: React.Dispatch<React.SetStateAction<KeyValueEntry[]>>,
    label: string,
  ) {
    return (
      <div className="flex flex-col gap-2">
        {items.map((item, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={item.enabled}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((row, i) => (i === idx ? { ...row, enabled: e.target.checked } : row)),
                )
              }
            />
            <input
              type="text"
              value={item.key}
              placeholder="Chave"
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((row, i) => (i === idx ? { ...row, key: e.target.value } : row)),
                )
              }
              className="h-8 flex-1 rounded-md border border-border bg-background px-2.5 text-xs"
            />
            <input
              type="text"
              value={item.value}
              placeholder="Valor"
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((row, i) => (i === idx ? { ...row, value: e.target.value } : row)),
                )
              }
              className="h-8 flex-1 rounded-md border border-border bg-background px-2.5 text-xs"
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
            >
              <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-fit"
          onClick={() => setItems((prev) => [...prev, { key: "", value: "", enabled: true }])}
        >
          <Plus className="h-3.5 w-3.5" />
          Adicionar {label}
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      {/* Sidebar esquerda: Conexões salvas */}
      <Card className="h-fit">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Conexões ({connections.length})</CardTitle>
            <Button size="sm" variant="default" onClick={handleNewRequest}>
              <Plus className="h-3.5 w-3.5" />
              Nova
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-2">
            <Button
              size="sm"
              variant="outline"
              className="flex-1 text-xs"
              onClick={() => setShowCurl((v) => !v)}
            >
              <Terminal className="h-3.5 w-3.5" />
              cURL
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1 text-xs"
              onClick={() => setShowOpenApi((v) => !v)}
            >
              <Code2 className="h-3.5 w-3.5" />
              OpenAPI
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="w-full text-xs"
              onClick={() => setShowVault((v) => !v)}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Cofre ({credentials.length})
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          {connections.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nenhuma requisição salva neste workspace ainda.
            </p>
          ) : (
            connections.map((conn) => (
              <button
                key={conn.id}
                type="button"
                onClick={() => loadConnection(conn)}
                className={`flex flex-col gap-1 rounded-md border px-3 py-2 text-left transition-colors ${
                  selectedId === conn.id
                    ? "border-primary bg-muted"
                    : "border-transparent hover:bg-muted/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${METHOD_COLORS[conn.method]}`}
                  >
                    {conn.method}
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    {conn.accessMode === "read" ? "READ" : "WRITE (HITL)"}
                  </Badge>
                </div>
                <span className="truncate text-xs font-medium text-foreground">{conn.name}</span>
                <span className="truncate text-[11px] text-muted-foreground">{conn.url}</span>
              </button>
            ))
          )}
        </CardContent>
      </Card>

      {/* Área principal */}
      <div className="flex flex-col gap-4">
        {showOpenApi ? (
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">Importar OpenAPI 3.0 / Swagger JSON</CardTitle>
                  <CardDescription className="text-xs">
                    Importa múltiplos endpoints GET (Read) e POST/PUT/PATCH/DELETE (Write com HITL)
                    em lote para o workspace ativo.
                  </CardDescription>
                </div>
                <Button type="button" size="sm" variant="ghost" onClick={loadOpenApiSample}>
                  Carregar exemplo
                </Button>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <textarea
                rows={7}
                value={openApiText}
                onChange={(e) => setOpenApiText(e.target.value)}
                placeholder='{"openapi":"3.0.0","info":{"title":"Minha API"},"servers":[{"url":"https://api.exemplo.com"}],"paths":{"/items":{"get":{"summary":"Listar Itens"}}}}'
                className="w-full rounded-md border border-border bg-background p-2.5 font-mono text-xs"
              />
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={importingOpenApi || !openApiText.trim()}
                  onClick={() => void handleImportOpenApi()}
                >
                  {importingOpenApi ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Code2 className="h-3.5 w-3.5" />
                  )}
                  Importar Endpoints em Lote
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowOpenApi(false)}
                >
                  Fechar
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}
        {/* Painel Importar cURL */}
        {showCurl ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Importar Comando cURL</CardTitle>
              <CardDescription>
                Cole um comando <code>curl</code> para preencher método, URL, headers, query params
                e body automaticamente.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <textarea
                rows={4}
                value={curlText}
                onChange={(e) => setCurlText(e.target.value)}
                placeholder={`curl -X GET "https://jsonplaceholder.typicode.com/posts?userId=1" -H "Accept: application/json"`}
                className="w-full rounded-md border border-border bg-background p-2.5 font-mono text-xs"
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={handleImportCurl}>
                  Importar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowCurl(false)}>
                  Fechar
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Painel Cofre de Credenciais AES-256-GCM */}
        {showVault ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Cofre de Credenciais (AES-256-GCM)</CardTitle>
              <CardDescription>
                Segredos são criptografados no servidor e injetados apenas em memória durante o
                proxy.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <form
                onSubmit={(e) => void handleCreateCredential(e)}
                className="grid gap-2 sm:grid-cols-2"
              >
                <input
                  type="text"
                  required
                  value={credName}
                  onChange={(e) => setCredName(e.target.value)}
                  placeholder="Nome (ex: Stripe Prod)"
                  className="h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                />
                <select
                  value={credType}
                  onChange={(e) =>
                    setCredType(
                      e.target.value as "bearer" | "api_key_header" | "api_key_query" | "basic",
                    )
                  }
                  className="h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                >
                  <option value="bearer">Bearer Token</option>
                  <option value="api_key_header">API Key (Header)</option>
                  <option value="api_key_query">API Key (Query Param)</option>
                  <option value="basic">Basic Auth</option>
                </select>
                <input
                  type={credType === "bearer" ? "password" : "text"}
                  required
                  value={credValueA}
                  onChange={(e) => setCredValueA(e.target.value)}
                  placeholder={
                    credType === "bearer"
                      ? "Token secreto"
                      : credType === "api_key_header"
                        ? "Nome do Header (ex: X-API-Key)"
                        : credType === "api_key_query"
                          ? "Nome do Param (ex: api_key)"
                          : "Usuário"
                  }
                  className="h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                />
                {credType !== "bearer" ? (
                  <input
                    type="password"
                    required={credType !== "basic"}
                    value={credValueB}
                    onChange={(e) => setCredValueB(e.target.value)}
                    placeholder={credType === "basic" ? "Senha" : "Valor da API Key"}
                    className="h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                  />
                ) : null}
                <div className="sm:col-span-2 flex gap-2">
                  <Button type="submit" size="sm" disabled={vaultBusy}>
                    Salvar no Cofre
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowVault(false)}
                  >
                    Fechar
                  </Button>
                </div>
              </form>

              {credentials.length > 0 ? (
                <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                  {credentials.map((cred) => (
                    <div
                      key={cred.id}
                      className="flex items-center justify-between rounded-md border border-border px-3 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="font-medium">{cred.name}</span>
                        <Badge variant="outline">{cred.authType}</Badge>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={vaultBusy}
                        onClick={() => void handleDeleteCredential(cred.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {/* Editor de Requisição */}
        <Card>
          <CardHeader className="pb-3">
            <div className="grid gap-2 sm:grid-cols-[1fr_180px_120px]">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nome da requisição"
                className="h-9 rounded-md border border-border bg-background px-3 text-sm font-medium"
              />
              <select
                value={credentialId}
                onChange={(e) => setCredentialId(e.target.value)}
                className="h-9 rounded-md border border-border bg-background px-2.5 text-xs"
              >
                <option value="">Sem credencial</option>
                {credentials.map((c) => (
                  <option key={c.id} value={c.id}>
                    🔑 {c.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1000}
                max={30000}
                step={1000}
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(Number(e.target.value) || 15000)}
                title="Timeout em milissegundos (1000–30000)"
                className="h-9 rounded-md border border-border bg-background px-2.5 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as HttpMethod)}
                className="h-9 rounded-md border border-border bg-background px-2.5 text-xs font-semibold"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
                <option value="DELETE">DELETE</option>
              </select>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://api.exemplo.com/v1/recurso"
                className="h-9 flex-1 min-w-56 rounded-md border border-border bg-background px-3 font-mono text-xs"
              />
              <Button size="sm" disabled={sending} onClick={() => void handleSend()}>
                {sending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Enviar
              </Button>
              <Button size="sm" variant="secondary" disabled={saving} onClick={() => void handleSave()}>
                <Save className="h-3.5 w-3.5" />
                Salvar
              </Button>
              {selectedId ? (
                <Button
                  size="icon"
                  variant="outline"
                  disabled={saving}
                  onClick={() => void handleDeleteConnection()}
                >
                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                </Button>
              ) : null}
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-3">
            <div className="flex gap-2 border-b border-border pb-2">
              <Button
                type="button"
                size="sm"
                variant={inputTab === "params" ? "default" : "ghost"}
                onClick={() => setInputTab("params")}
              >
                Params ({queryParams.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={inputTab === "headers" ? "default" : "ghost"}
                onClick={() => setInputTab("headers")}
              >
                Headers ({headers.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={inputTab === "body" ? "default" : "ghost"}
                onClick={() => setInputTab("body")}
              >
                Body (JSON)
              </Button>
            </div>

            {inputTab === "params"
              ? renderKeyValueEditor(queryParams, setQueryParams, "Param")
              : inputTab === "headers"
                ? renderKeyValueEditor(headers, setHeaders, "Header")
                : (
                  <textarea
                    rows={6}
                    value={bodyText}
                    onChange={(e) => setBodyText(e.target.value)}
                    placeholder='{"chave": "valor"}'
                    className="w-full rounded-md border border-border bg-background p-3 font-mono text-xs"
                  />
                )}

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
          </CardContent>
        </Card>

        {/* Painel de Resposta & Schema Inferido */}
        {proxyResult ? (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Code2 className="h-4 w-4" />
                  Resposta do Proxy Seguro
                </CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      proxyResult.status >= 200 && proxyResult.status < 300
                        ? "secondary"
                        : "outline"
                    }
                  >
                    HTTP {proxyResult.status} {proxyResult.statusText}
                  </Badge>
                  <Badge variant="outline">{proxyResult.durationMs} ms</Badge>
                  <Badge variant="outline">
                    {(proxyResult.sizeBytes / 1024).toFixed(1)} KB
                  </Badge>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  size="sm"
                  variant={outputTab === "response" ? "default" : "ghost"}
                  onClick={() => setOutputTab("response")}
                >
                  JSON / Corpo
                </Button>
                <Button
                  size="sm"
                  variant={outputTab === "schema" ? "default" : "ghost"}
                  onClick={() => setOutputTab("schema")}
                >
                  Schema Inferido ({proxyResult.tabularCandidates.length} tabulares)
                </Button>
                <Button
                  size="sm"
                  variant={outputTab === "headers" ? "default" : "ghost"}
                  onClick={() => setOutputTab("headers")}
                >
                  Headers ({Object.keys(proxyResult.headers).length})
                </Button>
              </div>
            </CardHeader>

            <CardContent className="flex flex-col gap-3">
              {outputTab === "response" ? (
                <pre className="max-h-96 overflow-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">
                  {typeof proxyResult.data === "string"
                    ? proxyResult.data
                    : JSON.stringify(proxyResult.data, null, 2)}
                </pre>
              ) : outputTab === "schema" ? (
                <div className="flex flex-col gap-3">
                  {proxyResult.tabularCandidates.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-medium text-foreground">
                        Caminhos tabulares detectados (prontos para DataSets na Fase 2):
                      </span>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {proxyResult.tabularCandidates.map((cand) => (
                          <div
                            key={cand.path}
                            className="rounded-md border border-border bg-muted/30 p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <code className="font-semibold text-foreground">{cand.path}</code>
                              <Badge variant="secondary">{cand.rowCount} linhas</Badge>
                            </div>
                            <p className="mt-1 truncate text-[11px] text-muted-foreground">
                              Colunas: {cand.columns.join(", ")}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <pre className="max-h-80 overflow-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">
                    {proxyResult.inferredSchema
                      ? JSON.stringify(proxyResult.inferredSchema, null, 2)
                      : "Resposta não é um JSON estruturado."}
                  </pre>
                </div>
              ) : (
                <pre className="max-h-80 overflow-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">
                  {JSON.stringify(proxyResult.headers, null, 2)}
                </pre>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
