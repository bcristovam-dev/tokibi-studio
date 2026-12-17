import { NextRequest, NextResponse } from "next/server";
import {
  CHATGPT_ATTEMPT_COOKIE,
  CHATGPT_SESSION_COOKIE,
  completeChatGPTAuthorization,
  disconnectChatGPT,
  LOCAL_COOKIE_OPTIONS,
  loopbackOrigin,
} from "@/server/llm/chatgpt-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin = loopbackOrigin(request);
  if (!origin) {
    return new Response(null, { status: 403 });
  }

  const callbackUrl = new URL(request.nextUrl.pathname + request.nextUrl.search, origin);
  const attemptId = request.cookies.get(CHATGPT_ATTEMPT_COOKIE)?.value;
  const result = await completeChatGPTAuthorization(attemptId, callbackUrl);

  const destination = result.status === "connected" ? "/?chatgpt=connected" : `/?chatgpt=${result.status}`;
  const response = NextResponse.redirect(new URL(destination, origin), 303);
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "no-store");
  response.cookies.delete(CHATGPT_ATTEMPT_COOKIE);

  if (result.sessionId) {
    const previousSessionId = request.cookies.get(CHATGPT_SESSION_COOKIE)?.value;
    if (previousSessionId) {
      await disconnectChatGPT(previousSessionId);
    }
    response.cookies.set(CHATGPT_SESSION_COOKIE, result.sessionId, {
      ...LOCAL_COOKIE_OPTIONS,
      maxAge: result.maxAge,
    });
  }

  return response;
}
