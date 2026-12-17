"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, LogOut, Plug, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface ChatGPTStatus {
  connected: boolean;
  email: string | null;
  expiresAt: number | null;
  isLoopback: boolean;
}

interface ModelOption {
  slug: string;
  name: string;
  efforts: string[];
  defaultEffort?: string;
}

interface ModelsResponse {
  models: ModelOption[];
  preference: { slug: string | null; name?: string | null; effort?: string } | null;
  automatic: ModelOption | null;
  error?: string;
}

const STATUS_MESSAGES: Record<string, { text: string; isError?: boolean }> = {
  connected: { text: "Conta ChatGPT conectada com sucesso! O Tokibi Assistant já está pronto." },
  denied: { text: "Autorização cancelada ou permissão negada na OpenAI.", isError: true },
  failed: { text: "Não foi possível concluir a autenticação com o ChatGPT.", isError: true },
  expired: { text: "A tentativa de login expirou. Tente conectar novamente.", isError: true },
  revocation: { text: "Sessão local removida, mas a revogação remota não respondeu.", isError: true },
};

export function ChatGPTConnectBar() {
  const [status, setStatus] = useState<ChatGPTStatus | null>(null);
  const [modelsData, setModelsData] = useState<ModelsResponse | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [savingModel, setSavingModel] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ text: string; isError?: boolean } | null>(null);
  const [loopbackHref, setLoopbackHref] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const params = new URLSearchParams(window.location.search);
      const flag = params.get("chatgpt");
      const nextBanner = flag ? (STATUS_MESSAGES[flag] ?? null) : null;
      const nextLoopbackHref =
        window.location.hostname !== "127.0.0.1"
          ? `http://127.0.0.1${window.location.port ? `:${window.location.port}` : ""}${window.location.pathname}`
          : null;

      try {
        const res = await fetch("/auth/chatgpt", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as ChatGPTStatus;
        if (cancelled) return;
        setBanner(nextBanner);
        setLoopbackHref(nextLoopbackHref);
        setStatus(data);

        if (data.connected && data.isLoopback) {
          const modelsRes = await fetch("/api/llm/chatgpt/models", { cache: "no-store" });
          const parsed = (await modelsRes.json()) as ModelsResponse;
          if (cancelled) return;
          if (!modelsRes.ok) {
            setErrorMsg(parsed.error ?? "Erro ao carregar modelos.");
            return;
          }
          setModelsData(parsed);
          setSelectedSlug(parsed.preference?.slug ?? "");
        }
      } catch {
        if (!cancelled) setErrorMsg("Não foi possível verificar o status da conexão ChatGPT.");
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleModelChange(nextSlug: string) {
    setSelectedSlug(nextSlug);
    setSavingModel(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/llm/chatgpt/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: nextSlug || null }),
      });
      const parsed = (await res.json()) as ModelsResponse;
      if (!res.ok) {
        setErrorMsg(parsed.error ?? "Erro ao salvar modelo.");
      } else {
        setModelsData(parsed);
      }
    } catch {
      setErrorMsg("Falha ao atualizar o modelo selecionado.");
    } finally {
      setSavingModel(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {status?.connected ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          ) : (
            <Plug className="h-4 w-4 text-muted-foreground" />
          )}
          <span className="text-sm font-medium text-foreground">Conexão LLM (ChatGPT OAuth)</span>

          {!status ? (
            <Badge variant="outline">
              <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              Verificando...
            </Badge>
          ) : status.connected ? (
            <>
              <Badge variant="secondary">Conectado</Badge>
              {status.email ? <Badge variant="outline">{status.email}</Badge> : null}
            </>
          ) : (
            <Badge variant="outline">Desconectado</Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status && !status.isLoopback && loopbackHref ? (
            <Button asChild size="sm" variant="default">
              <a href={loopbackHref}>
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir em 127.0.0.1 para conectar
              </a>
            </Button>
          ) : status?.connected ? (
            <>
              {modelsData?.models.length ? (
                <div className="flex items-center gap-2">
                  <label htmlFor="chatgpt-model-select" className="text-xs text-muted-foreground">
                    Modelo:
                  </label>
                  <select
                    id="chatgpt-model-select"
                    value={selectedSlug}
                    disabled={savingModel}
                    onChange={(e) => void handleModelChange(e.target.value)}
                    className="h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">
                      Automático ({modelsData.automatic?.name ?? "padrão"})
                    </option>
                    {modelsData.models.map((model) => (
                      <option key={model.slug} value={model.slug}>
                        {model.name}
                      </option>
                    ))}
                  </select>
                  {savingModel ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : null}
                </div>
              ) : null}

              <form method="POST" action="/auth/chatgpt">
                <input type="hidden" name="action" value="disconnect" />
                <Button type="submit" size="sm" variant="outline">
                  <LogOut className="h-3.5 w-3.5" />
                  Desconectar
                </Button>
              </form>
            </>
          ) : status ? (
            <form method="POST" action="/auth/chatgpt">
              <input type="hidden" name="action" value="connect" />
              <Button type="submit" size="sm" variant="default">
                <Plug className="h-3.5 w-3.5" />
                Conectar ChatGPT
              </Button>
            </form>
          ) : null}
        </div>
      </div>

      {banner ? (
        <p className={`text-xs ${banner.isError ? "text-destructive" : "text-emerald-600"}`}>
          {banner.text}
        </p>
      ) : null}

      {errorMsg ? <p className="text-xs text-destructive">{errorMsg}</p> : null}

      {status && !status.isLoopback ? (
        <p className="text-xs text-muted-foreground">
          O OAuth da OpenAI exige endereço loopback <code>127.0.0.1</code> (em vez de{" "}
          <code>localhost</code>). Clique no botão acima para abrir em <code>127.0.0.1</code> e
          autorizar o Tokibi Studio.
        </p>
      ) : null}
    </div>
  );
}
