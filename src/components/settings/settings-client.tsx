"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Cpu,
  KeyRound,
  Loader2,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Variable,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PublicWorkspaceSettings } from "@/server/services/settings.service";
import type { WorkspaceLlmProvider } from "@/types/database";

interface SettingsClientProps {
  initialSettings: PublicWorkspaceSettings;
  workspaceName: string;
}

const PROVIDER_OPTIONS: Array<{
  id: WorkspaceLlmProvider;
  label: string;
  description: string;
  defaultModel: string;
  modelPresets: string[];
  needsApiKey: boolean;
  defaultBaseUrl?: string;
}> = [
  {
    id: "auto",
    label: "Automático (Padrão)",
    description: "Usa ChatGPT OAuth se conectado, ou fallback para variáveis do .env.",
    defaultModel: "gpt-4o-mini",
    modelPresets: ["gpt-4o-mini", "gpt-4.1-mini"],
    needsApiKey: false,
  },
  {
    id: "gemini",
    label: "Google Gemini API",
    description: "Usa @ai-sdk/google com sua chave cifrada em AES-256-GCM no workspace.",
    defaultModel: "gemini-2.5-flash",
    modelPresets: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
    needsApiKey: true,
  },
  {
    id: "chatgpt_oauth",
    label: "ChatGPT OAuth (Assinatura)",
    description: "Força o uso da sessão OAuth2 oficial do ChatGPT conectada na home.",
    defaultModel: "gpt-4o-mini",
    modelPresets: ["gpt-4o-mini", "gpt-5.4"],
    needsApiKey: false,
  },
  {
    id: "openai",
    label: "OpenAI API Key",
    description: "Conexão direta com a API oficial da OpenAI via chave cifrada.",
    defaultModel: "gpt-4o-mini",
    modelPresets: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4o"],
    needsApiKey: true,
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    description: "Acesso unificado a Claude, Gemini, DeepSeek e Llama via OpenRouter.",
    defaultModel: "google/gemini-2.5-flash",
    modelPresets: [
      "google/gemini-2.5-flash",
      "anthropic/claude-3.7-sonnet",
      "openai/gpt-4o-mini",
    ],
    needsApiKey: true,
    defaultBaseUrl: "https://openrouter.ai/api/v1",
  },
  {
    id: "aimock",
    label: "AIMock Offline (Testes)",
    description: "Servidor local determinístico (npm run aimock) com custo zero de tokens.",
    defaultModel: "gpt-4o-mini",
    modelPresets: ["gpt-4o-mini"],
    needsApiKey: false,
    defaultBaseUrl: "http://127.0.0.1:4010/v1",
  },
];

export function SettingsClient({ initialSettings, workspaceName }: SettingsClientProps) {
  const [provider, setProvider] = useState<WorkspaceLlmProvider>(initialSettings.llmProvider);
  const [model, setModel] = useState(initialSettings.llmModel);
  const [baseUrl, setBaseUrl] = useState(initialSettings.llmBaseUrl);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [hasApiKey, setHasApiKey] = useState(initialSettings.hasApiKey);
  const [apiKeyHint, setApiKeyHint] = useState<string | null>(initialSettings.apiKeyHint);

  const [envPairs, setEnvPairs] = useState<Array<{ key: string; value: string }>>(
    Object.entries(initialSettings.envVars).map(([key, value]) => ({ key, value })),
  );

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs: number;
  } | null>(null);

  const activeMeta =
    PROVIDER_OPTIONS.find((item) => item.id === provider) ?? PROVIDER_OPTIONS[0]!;

  function handleSelectProvider(nextProvider: WorkspaceLlmProvider) {
    setProvider(nextProvider);
    const meta = PROVIDER_OPTIONS.find((item) => item.id === nextProvider);
    if (meta) {
      setModel(meta.defaultModel);
      if (meta.defaultBaseUrl) {
        setBaseUrl(meta.defaultBaseUrl);
      } else if (nextProvider === "gemini" || nextProvider === "chatgpt_oauth") {
        setBaseUrl("");
      }
    }
    setTestResult(null);
  }

  async function handleSave(clearApiKey = false) {
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const envVars: Record<string, string> = {};
      for (const pair of envPairs) {
        if (pair.key.trim()) {
          envVars[pair.key.trim()] = pair.value;
        }
      }

      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          llmProvider: provider,
          llmModel: model,
          llmBaseUrl: baseUrl,
          llmApiKey: apiKeyInput.trim() || undefined,
          clearApiKey,
          envVars,
        }),
      });
      const data = (await res.json()) as {
        settings?: PublicWorkspaceSettings;
        error?: string;
      };
      if (!res.ok || !data.settings) {
        setErrorMsg(data.error ?? "Erro ao salvar configurações.");
        return;
      }

      setHasApiKey(data.settings.hasApiKey);
      setApiKeyHint(data.settings.apiKeyHint);
      setApiKeyInput("");
      setSuccessMsg(
        "Configurações salvas! O Tokibi Assistant já usará este provedor nas próximas mensagens.",
      );
    } catch {
      setErrorMsg("Erro de rede ao salvar configurações.");
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    setErrorMsg(null);
    try {
      // Salva antes se o usuário digitou uma nova chave
      if (apiKeyInput.trim()) {
        await handleSave(false);
      }
      const res = await fetch("/api/settings/test-llm", { method: "POST" });
      const data = (await res.json()) as {
        ok: boolean;
        message: string;
        latencyMs: number;
      };
      setTestResult(data);
    } catch {
      setTestResult({
        ok: false,
        message: "Erro de rede ao testar conexão com o provedor LLM.",
        latencyMs: 0,
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {errorMsg ? (
        <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      {successMsg ? (
        <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      ) : null}

      {/* Card 7.1: Provedor LLM do Workspace */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4 text-primary" />
                Provedor de IA do Workspace ({workspaceName})
              </CardTitle>
              <CardDescription className="text-xs">
                Alterne em 1 clique entre Google Gemini, ChatGPT OAuth, OpenAI, OpenRouter ou
                AIMock. Chaves são criptografadas em AES-256-GCM no PostgreSQL.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={testing || saving}
                onClick={() => void handleTestConnection()}
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Zap className="h-3.5 w-3.5" />
                )}
                Testar Conexão
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving}
                onClick={() => void handleSave(false)}
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Salvar Configurações
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {PROVIDER_OPTIONS.map((item) => {
              const selected = provider === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectProvider(item.id)}
                  className={`flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors ${
                    selected
                      ? "border-primary bg-muted/70"
                      : "border-border hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{item.label}</span>
                    {selected ? <Badge variant="secondary">Ativo</Badge> : null}
                  </div>
                  <p className="text-[11px] text-muted-foreground">{item.description}</p>
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium">Modelo</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={activeMeta.defaultModel}
                className="h-9 rounded-md border border-border bg-background px-2.5 font-mono text-xs"
              />
              <div className="flex flex-wrap gap-1">
                {activeMeta.modelPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setModel(preset)}
                    className="rounded border border-border px-2 py-0.5 font-mono text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="flex items-center gap-1.5 text-xs font-medium">
                <KeyRound className="h-3.5 w-3.5 text-primary" />
                API Key (AES-256-GCM)
                {hasApiKey ? (
                  <Badge variant="outline" className="text-[10px]">
                    Salva: {apiKeyHint ?? "••••"}
                  </Badge>
                ) : null}
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    hasApiKey
                      ? "Digite apenas se desejar substituir a chave atual..."
                      : "Cole sua chave de API (ex: AIza... para Gemini)"
                  }
                  className="h-9 flex-1 rounded-md border border-border bg-background px-2.5 font-mono text-xs"
                />
                {hasApiKey ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void handleSave(true)}
                  >
                    Remover
                  </Button>
                ) : null}
              </div>
              <p className="text-[11px] text-muted-foreground">
                A chave nunca retorna em texto claro para o navegador — é descriptografada apenas
                em memória no backend.
              </p>
            </div>
          </div>

          {provider === "openrouter" || provider === "openai" || provider === "aimock" ? (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium">Base URL (opcional)</label>
              <input
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={activeMeta.defaultBaseUrl ?? "https://api.openai.com/v1"}
                className="h-9 rounded-md border border-border bg-background px-2.5 font-mono text-xs"
              />
            </div>
          ) : null}

          {testResult ? (
            <div
              className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs ${
                testResult.ok
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-destructive/40 bg-destructive/10 text-destructive"
              }`}
            >
              <span className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                {testResult.message}
              </span>
              <Badge variant="outline">{testResult.latencyMs}ms</Badge>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Card 7.4: Variáveis de Ambiente do Workspace */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Variable className="h-4 w-4 text-primary" />
                Variáveis de Ambiente do Workspace
              </CardTitle>
              <CardDescription className="text-xs">
                Use <code>{"{{NOME_DA_VARIAVEL}}"}</code> em URLs e headers do API Studio. O Proxy
                Anti-SSRF interpola os valores automaticamente no servidor.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setEnvPairs((prev) => [...prev, { key: "", value: "" }])}
            >
              <Plus className="h-3.5 w-3.5" />
              Nova Variável
            </Button>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-2.5">
          {envPairs.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nenhuma variável cadastrada. Exemplo: chave <code>BASE_URL</code> com valor{" "}
              <code>https://jsonplaceholder.typicode.com</code>.
            </p>
          ) : (
            envPairs.map((pair, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={pair.key}
                  onChange={(e) =>
                    setEnvPairs((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, key: e.target.value } : item)),
                    )
                  }
                  placeholder="BASE_URL"
                  className="h-8 w-48 rounded-md border border-border bg-background px-2.5 font-mono text-xs"
                />
                <input
                  type="text"
                  value={pair.value}
                  onChange={(e) =>
                    setEnvPairs((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, value: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="https://api.exemplo.com"
                  className="h-8 flex-1 min-w-56 rounded-md border border-border bg-background px-2.5 font-mono text-xs"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={() => setEnvPairs((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
