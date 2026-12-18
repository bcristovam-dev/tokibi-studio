import { NextRequest, NextResponse } from "next/server";
import { extractChatGPTSessionId, getChatGPTConnection } from "@/server/llm/chatgpt-session";
import { getWorkspaceLlmRuntimeConfig } from "@/server/services/settings.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getAuthSession(req);
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const startedAt = Date.now();
  const config = await getWorkspaceLlmRuntimeConfig(session.activeWorkspace.id);

  try {
    if (config.provider === "chatgpt_oauth") {
      const sid = extractChatGPTSessionId(req);
      const conn = sid ? await getChatGPTConnection(sid, false) : null;
      return NextResponse.json({
        ok: Boolean(conn),
        provider: config.provider,
        model: config.model,
        latencyMs: Date.now() - startedAt,
        message: conn
          ? `Assinatura ChatGPT conectada (${conn.email ?? "sessão ativa"}).`
          : "Nenhuma sessão ChatGPT OAuth conectada. Conecte na página inicial.",
      });
    }

    if (config.provider === "gemini") {
      const apiKey =
        config.apiKey ||
        process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
        process.env.GEMINI_API_KEY?.trim();

      if (!apiKey) {
        return NextResponse.json({
          ok: false,
          provider: "gemini",
          model: config.model,
          latencyMs: Date.now() - startedAt,
          message: "Informe e salve sua Gemini API Key para testar a conexão.",
        });
      }

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}?key=${encodeURIComponent(apiKey)}`,
        { signal: AbortSignal.timeout(10_000) },
      );

      if (!res.ok) {
        return NextResponse.json({
          ok: false,
          provider: "gemini",
          model: config.model,
          latencyMs: Date.now() - startedAt,
          message: `Google Gemini retornou HTTP ${res.status}. Verifique a chave ou o nome do modelo.`,
        });
      }

      return NextResponse.json({
        ok: true,
        provider: "gemini",
        model: config.model,
        latencyMs: Date.now() - startedAt,
        message: `Conexão com Google Gemini (${config.model}) validada com sucesso!`,
      });
    }

    const baseUrl =
      config.provider === "openrouter"
        ? config.baseUrl || "https://openrouter.ai/api/v1"
        : config.provider === "aimock"
          ? config.baseUrl || "http://127.0.0.1:4010/v1"
          : config.baseUrl || "https://api.openai.com/v1";

    const apiKey = config.apiKey || process.env.OPENAI_API_KEY || process.env.LLM_API_KEY || "local";

    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8_000),
    });

    return NextResponse.json({
      ok: res.ok,
      provider: config.provider,
      model: config.model,
      latencyMs: Date.now() - startedAt,
      message: res.ok
        ? `Provedor ${config.provider} respondeu HTTP ${res.status} em ${Date.now() - startedAt}ms.`
        : `Endpoint ${baseUrl}/models retornou HTTP ${res.status}.`,
    });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      provider: config.provider,
      model: config.model,
      latencyMs: Date.now() - startedAt,
      message:
        error instanceof Error
          ? `Falha ao conectar: ${error.message}`
          : "Falha de rede ao testar o provedor LLM.",
    });
  }
}
