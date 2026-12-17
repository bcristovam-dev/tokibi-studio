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

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function createCopilotAgents(resourceId: string, requestContext?: RequestContext) {
  return getLocalAgents({
    mastra,
    resourceId,
    requestContext,
  });
}

export async function GET() {
  const agents = createCopilotAgents("tokibi-demo");
  return NextResponse.json({
    status: "ok",
    protocol: "ag-ui",
    agents: Object.keys(agents),
    timestamp: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  const resourceId = req.headers.get("x-tokibi-workspace") ?? "tokibi-demo";
  const requestContext = new RequestContext();

  const sessionId = extractChatGPTSessionId(req);
  if (sessionId) {
    try {
      const connection = await getChatGPTConnection(sessionId, true);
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
