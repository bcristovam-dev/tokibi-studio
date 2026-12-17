import { NextRequest, NextResponse } from "next/server";
import {
  beginChatGPTAuthorization,
  CHATGPT_ATTEMPT_COOKIE,
  CHATGPT_SESSION_COOKIE,
  disconnectChatGPT,
  extractChatGPTSessionId,
  getChatGPTConnection,
  LOCAL_COOKIE_OPTIONS,
  loopbackOrigin,
} from "@/server/llm/chatgpt-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin = loopbackOrigin(request);
  const sessionId = extractChatGPTSessionId(request);
  const connection = await getChatGPTConnection(sessionId, false);

  return NextResponse.json(
    {
      connected: Boolean(connection),
      email: connection?.email ?? null,
      expiresAt: connection?.expiresAt ?? null,
      isLoopback: Boolean(origin),
    },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export async function POST(request: NextRequest) {
  const origin = loopbackOrigin(request);
  if (!origin || request.headers.get("origin") !== origin) {
    return new Response("Abra o Tokibi Studio pelo endereço local 127.0.0.1 para conectar.", {
      status: 403,
    });
  }

  const sessionId = request.cookies.get(CHATGPT_SESSION_COOKIE)?.value;
  const form = await request.formData();
  const action = form.get("action");

  if (action === "disconnect") {
    const revoked = await disconnectChatGPT(sessionId);
    const response = NextResponse.redirect(
      new URL(revoked ? "/" : "/?chatgpt=revocation", origin),
      303,
    );
    response.cookies.delete(CHATGPT_ATTEMPT_COOKIE);
    response.cookies.delete(CHATGPT_SESSION_COOKIE);
    return response;
  }

  if (action !== "connect") {
    return new Response(null, { status: 400 });
  }

  try {
    const attempt = await beginChatGPTAuthorization(origin, sessionId);
    const response = NextResponse.redirect(attempt.url, 303);
    response.cookies.set(CHATGPT_ATTEMPT_COOKIE, attempt.id, {
      ...LOCAL_COOKIE_OPTIONS,
      maxAge: attempt.maxAge,
    });
    return response;
  } catch {
    return NextResponse.redirect(new URL("/?chatgpt=failed", origin), 303);
  }
}
