import { getLocalAgents } from "@ag-ui/mastra";
import {
  CopilotRuntime,
  ExperimentalEmptyAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";
import { RequestContext } from "@mastra/core/request-context";
import { NextRequest, NextResponse } from "next/server";
import { mastra } from "@/mastra";
import { REQUEST_CONTEXT_KEYS } from "@/mastra/model";
import { resolveActiveChatGPTModel } from "@/server/llm/chatgpt-models";
import { extractChatGPTSessionId, getChatGPTConnection } from "@/server/llm/chatgpt-session";
import { getWorkspaceLlmRuntimeConfig } from "@/server/services/settings.service";
import { getAuthSession } from "@/server/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function createCopilotAgents(resourceId: string, requestContext?: RequestContext) {
  return getLocalAgents({
    mastra,
    resourceId,
    requestContext,
  });
}

export async function GET(req: NextRequest) {
  const session = await getAuthSession(req);
  const resourceId = session?.activeWorkspace.id ?? "anonymous";
  const agents = createCopilotAgents(resourceId);
  return NextResponse.json({
    status: "ok",
    protocol: "ag-ui",
    authenticated: Boolean(session),
    activeWorkspaceSlug: session?.activeWorkspace.slug ?? null,
    agents: Object.keys(agents),
    timestamp: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  const session = await getAuthSession(req);

  // Permite handshake de metadados ("info") mesmo antes do login, mas bloqueia execuções sem sessão.
  const cloned = req.clone();
  const bodyJson = (await cloned.json().catch(() => null)) as { method?: string } | null;
  const isInfoOnly = bodyJson?.method === "info";

  if (!session && !isInfoOnly) {
    return NextResponse.json(
      { error: "Sessão não autenticada. Faça login para usar o Tokibi Assistant." },
      { status: 401 },
    );
  }

  const resourceId = session
    ? `ws:${session.activeWorkspace.id}:user:${session.user.id}`
    : "public-info";
  const requestContext = new RequestContext();

  if (session) {
    requestContext.set(REQUEST_CONTEXT_KEYS.userId, session.user.id);
    requestContext.set(REQUEST_CONTEXT_KEYS.activeWorkspaceId, session.activeWorkspace.id);
    requestContext.set(REQUEST_CONTEXT_KEYS.activeWorkspaceSlug, session.activeWorkspace.slug);

    const llmConfig = await getWorkspaceLlmRuntimeConfig(session.activeWorkspace.id).catch(
      () => null,
    );
    if (llmConfig) {
      requestContext.set(REQUEST_CONTEXT_KEYS.llmProvider, llmConfig.provider);
      requestContext.set(REQUEST_CONTEXT_KEYS.llmModel, llmConfig.model);
      if (llmConfig.apiKey) {
        requestContext.set(REQUEST_CONTEXT_KEYS.llmApiKey, llmConfig.apiKey);
      }
      if (llmConfig.baseUrl) {
        requestContext.set(REQUEST_CONTEXT_KEYS.llmBaseUrl, llmConfig.baseUrl);
      }
    }
  }

  const chatgptSessionId = extractChatGPTSessionId(req);
  if (session && chatgptSessionId) {
    try {
      const connection = await getChatGPTConnection(chatgptSessionId, true);
      if (connection) {
        requestContext.set(REQUEST_CONTEXT_KEYS.chatgptAccessToken, connection.accessToken);
        const signal = AbortSignal.any([
          connection.abort.signal,
          req.signal,
          AbortSignal.timeout(10_000),
        ]);
        const activeModel = await resolveActiveChatGPTModel(connection, signal).catch(() => null);
        if (activeModel?.slug) {
          requestContext.set(REQUEST_CONTEXT_KEYS.chatgptModel, activeModel.slug);
        }
      }
    } catch {
      // Se o refresh falhar, segue sem token OAuth (fallback para env/AIMock ou erro controlado).
    }
  }

  const agents = createCopilotAgents(resourceId, requestContext);

  const copilotRuntime = new CopilotRuntime({
    agents,
  });

  const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
    runtime: copilotRuntime,
    serviceAdapter: new ExperimentalEmptyAdapter(),
    endpoint: "/api/copilotkit",
  });

  return handleRequest(req);
}
