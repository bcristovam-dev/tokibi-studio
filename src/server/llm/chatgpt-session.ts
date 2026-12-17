import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import {
  deleteEncryptedCredentials,
  readEncryptedCredentials,
  readOrCreateHostId,
  saveEncryptedCredentials,
} from "./chatgpt-store";

const OPENAI_ISSUER = "https://auth.openai.com";
export const OPENAI_API_RESOURCE = "https://api.openai.com/v1";
const CALLBACK_PATH = "/auth/callback";
const SESSION_LIFETIME_SECONDS = 365 * 24 * 60 * 60;
const ATTEMPT_LIFETIME_SECONDS = 5 * 60;
const OAUTH_SCOPES = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
const REQUIRED_PERMISSION = "chatgpt.tokens.use.direct";
const jwks = createRemoteJWKSet(new URL("/.well-known/jwks.json", OPENAI_ISSUER));

export const CHATGPT_SESSION_COOKIE = "tokibi-studio-chatgpt-session";
export const CHATGPT_ATTEMPT_COOKIE = "tokibi-studio-chatgpt-attempt";
export const LOCAL_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
} as const;

const registrationSchema = z.object({
  clientId: z.string().min(1),
  subject: z.string().min(1),
});

export type ChatGPTRegistration = z.infer<typeof registrationSchema>;

const credentialSchema = z.object({
  registration: registrationSchema,
  email: z.string().optional(),
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1).optional(),
  expiresAt: z.number(),
});

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  id_token: z.string().min(1),
  token_type: z.string().regex(/^bearer$/i),
  expires_in: z.number().positive(),
  scope: z.string(),
});

export type ChatGPTCredentials = z.infer<typeof credentialSchema>;
export type ChatGPTConnection = ChatGPTCredentials & {
  abort: AbortController;
};

interface AuthAttempt {
  nonce: string;
  verifier: string;
  state: string;
  redirectUri: string;
  expiresAt: number;
  registration?: ChatGPTRegistration;
}

type AuthorizationOutcome =
  | { status: "connected"; credentials: ChatGPTCredentials }
  | { status: "denied"; registration?: ChatGPTRegistration }
  | { status: "failed" | "expired" };

export interface SessionOutcome {
  status: AuthorizationOutcome["status"];
  sessionId?: string;
  maxAge?: number;
}

const globalAuthStore = globalThis as typeof globalThis & {
  tokibiStudioChatGptAuth?: {
    attempts: Map<string, AuthAttempt>;
    sessions: Map<string, ChatGPTConnection>;
    registrations: Map<string, ChatGPTRegistration>;
    loading: Map<string, Promise<ChatGPTConnection | undefined>>;
    refreshing: Map<string, Promise<ChatGPTConnection | undefined>>;
    hostId?: Promise<string>;
  };
};

const authState = (globalAuthStore.tokibiStudioChatGptAuth ??= {
  attempts: new Map(),
  sessions: new Map(),
  registrations: new Map(),
  loading: new Map(),
  refreshing: new Map(),
  hostId: undefined,
});

const randomCode = () => randomBytes(32).toString("base64url");
const expiresInMs = (seconds: number) => Date.now() + seconds * 1000;

export function loopbackOrigin(request: Request): string | null {
  const host = request.headers.get("host");
  return host && /^127\.0\.0\.1(?::\d{1,5})?$/.test(host) ? `http://${host}` : null;
}

export function extractChatGPTSessionId(request: Request): string | undefined {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return undefined;
  const pattern = new RegExp(`(?:^|;\\s*)${CHATGPT_SESSION_COOKIE}=([A-Za-z0-9_-]{43})(?:;|$)`);
  return cookieHeader.match(pattern)?.[1];
}

async function loadConnection(sessionId?: string): Promise<ChatGPTConnection | undefined> {
  if (!sessionId || !/^[A-Za-z0-9_-]{43}$/.test(sessionId)) return undefined;

  const cached = authState.sessions.get(sessionId);
  if (cached) return cached;

  const inFlight = authState.loading.get(sessionId);
  if (inFlight) return inFlight;

  const pending = readEncryptedCredentials(sessionId)
    .then((stored) => {
      if (!stored) return undefined;
      const parsed = credentialSchema.safeParse(stored);
      if (!parsed.success) return undefined;
      const connection: ChatGPTConnection = {
        ...parsed.data,
        abort: new AbortController(),
      };
      authState.sessions.set(sessionId, connection);
      authState.registrations.set(sessionId, connection.registration);
      return connection;
    })
    .finally(() => {
      authState.loading.delete(sessionId);
    });

  authState.loading.set(sessionId, pending);
  return pending;
}

function exchangeToken(parameters: Record<string, string>, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(15_000);
  return fetch(`${OPENAI_ISSUER}/api/accounts/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({ ...parameters, resource: OPENAI_API_RESOURCE }),
    cache: "no-store",
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
}

async function verifyOpenAIIdentity(idToken: string, clientId: string) {
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: OPENAI_ISSUER,
    audience: clientId,
    algorithms: ["RS256"],
    requiredClaims: ["sub", "iat", "exp"],
  });

  if (
    !payload.sub ||
    (payload.azp !== undefined && payload.azp !== clientId) ||
    (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== clientId)
  ) {
    throw new Error("Identidade OAuth do ChatGPT inválida.");
  }

  return {
    sub: payload.sub,
    nonce: payload.nonce,
    email: typeof payload.email === "string" ? payload.email : undefined,
  };
}

async function refreshConnection(
  sessionId: string,
  connection: ChatGPTConnection,
): Promise<ChatGPTConnection | undefined> {
  if (!connection.refreshToken) return undefined;

  const response = await exchangeToken({
    grant_type: "refresh_token",
    client_id: connection.registration.clientId,
    refresh_token: connection.refreshToken,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    const terminalErrors = [
      "invalid_grant",
      "invalid_refresh_token",
      "token_expired",
      "refresh_token_expired",
      "refresh_token_invalidated",
      "refresh_token_reused",
    ];
    if (!body?.error || !terminalErrors.includes(body.error)) {
      throw new Error("O ChatGPT não conseguiu renovar a sessão.");
    }
    await deleteEncryptedCredentials(sessionId);
    connection.abort.abort();
    authState.sessions.delete(sessionId);
    return undefined;
  }

  const tokens = tokenResponseSchema.parse(await response.json());
  const identity = await verifyOpenAIIdentity(tokens.id_token, connection.registration.clientId);

  if (
    identity.sub !== connection.registration.subject ||
    !tokens.scope.split(/\s+/).includes(REQUIRED_PERMISSION)
  ) {
    await deleteEncryptedCredentials(sessionId);
    connection.abort.abort();
    authState.sessions.delete(sessionId);
    return undefined;
  }

  const updated = credentialSchema.parse({
    ...connection,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? connection.refreshToken,
    expiresAt: expiresInMs(tokens.expires_in),
  });

  await saveEncryptedCredentials(sessionId, updated);
  Object.assign(connection, updated);
  return connection.abort.signal.aborted ? undefined : connection;
}

export async function getChatGPTConnection(
  sessionId?: string,
  renew = false,
): Promise<ChatGPTConnection | undefined> {
  const connection = await loadConnection(sessionId);
  if (!sessionId || !connection || connection.abort.signal.aborted) return undefined;

  if (connection.expiresAt > Date.now() + 30_000) return connection;
  if (!connection.refreshToken) return undefined;
  if (!renew) return connection;

  const activeRefresh = authState.refreshing.get(sessionId);
  if (activeRefresh) return activeRefresh;

  const pending = refreshConnection(sessionId, connection).finally(() => {
    authState.refreshing.delete(sessionId);
  });
  authState.refreshing.set(sessionId, pending);
  return pending;
}

export async function beginChatGPTAuthorization(origin: string, browserSessionId?: string) {
  for (const [id, attempt] of authState.attempts) {
    if (attempt.expiresAt <= Date.now()) authState.attempts.delete(id);
  }

  await loadConnection(browserSessionId);

  const hostId = await (authState.hostId ??= readOrCreateHostId().catch((error: unknown) => {
    authState.hostId = undefined;
    throw error;
  }));

  const attemptId = randomCode();
  const registration = browserSessionId ? authState.registrations.get(browserSessionId) : undefined;
  const attempt: AuthAttempt = {
    nonce: randomCode(),
    state: randomCode(),
    verifier: randomCode(),
    redirectUri: `${origin}${CALLBACK_PATH}`,
    expiresAt: expiresInMs(ATTEMPT_LIFETIME_SECONDS),
    registration,
  };

  authState.attempts.set(attemptId, attempt);

  const authorizeUrl = new URL("/api/accounts/authorize", OPENAI_ISSUER);
  authorizeUrl.search = new URLSearchParams({
    client_id: registration?.clientId ?? "dynamic_agent_client",
    ext_agent_host_id: hostId,
    ...(!registration && { agent_name_hint: "Tokibi Studio" }),
    ...(registration && { prompt: "consent" }),
    response_type: "code",
    redirect_uri: attempt.redirectUri,
    scope: OAUTH_SCOPES,
    resource: OPENAI_API_RESOURCE,
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
  }).toString();

  return {
    id: attemptId,
    url: authorizeUrl,
    maxAge: ATTEMPT_LIFETIME_SECONDS,
  };
}

async function exchangeAuthorizationCode(
  attempt: AuthAttempt,
  callbackUrl: URL,
): Promise<AuthorizationOutcome> {
  if (callbackUrl.searchParams.has("error")) {
    return {
      status: callbackUrl.searchParams.get("error") === "access_denied" ? "denied" : "failed",
    };
  }

  const code = callbackUrl.searchParams.get("code");
  const issuedClientId = callbackUrl.searchParams.get("client_id");
  const clientId = attempt.registration?.clientId ?? issuedClientId;

  if (!code || !clientId?.startsWith("oaiapp_") || (issuedClientId && issuedClientId !== clientId)) {
    return { status: "failed" };
  }

  try {
    const response = await exchangeToken({
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      code_verifier: attempt.verifier,
      redirect_uri: attempt.redirectUri,
    });

    if (!response.ok) return { status: "failed" };

    const tokens = tokenResponseSchema.parse(await response.json());
    const identity = await verifyOpenAIIdentity(tokens.id_token, clientId);

    if (
      identity.nonce !== attempt.nonce ||
      (attempt.registration && attempt.registration.subject !== identity.sub)
    ) {
      return { status: "failed" };
    }

    const registration: ChatGPTRegistration = { clientId, subject: identity.sub };
    if (!tokens.scope.split(/\s+/).includes(REQUIRED_PERMISSION)) {
      return { status: "denied", registration };
    }

    return {
      status: "connected",
      credentials: {
        registration,
        email: identity.email,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: expiresInMs(tokens.expires_in),
      },
    };
  } catch {
    return { status: "failed" };
  }
}

export async function completeChatGPTAuthorization(
  attemptId: string | undefined,
  callbackUrl: URL,
): Promise<SessionOutcome> {
  const attempt = attemptId ? authState.attempts.get(attemptId) : undefined;
  const matches =
    attempt &&
    attempt.expiresAt > Date.now() &&
    callbackUrl.origin + callbackUrl.pathname === attempt.redirectUri &&
    callbackUrl.searchParams.get("state") === attempt.state;

  if (!attemptId || !attempt || !matches) {
    return { status: "expired" };
  }

  authState.attempts.delete(attemptId);
  const outcome = await exchangeAuthorizationCode(attempt, callbackUrl);

  const registration =
    outcome.status === "connected"
      ? outcome.credentials.registration
      : outcome.status === "denied"
        ? outcome.registration
        : undefined;

  if (!registration) {
    return { status: outcome.status };
  }

  const sessionId = randomCode();
  try {
    if (outcome.status === "connected") {
      await saveEncryptedCredentials(sessionId, outcome.credentials);
      authState.sessions.set(sessionId, {
        ...outcome.credentials,
        abort: new AbortController(),
      });
    }
    authState.registrations.set(sessionId, registration);
    return {
      status: outcome.status,
      sessionId,
      maxAge: SESSION_LIFETIME_SECONDS,
    };
  } catch {
    return { status: "failed" };
  }
}

export async function disconnectChatGPT(sessionId?: string): Promise<boolean> {
  const connection = await loadConnection(sessionId);
  if (!sessionId || !connection) return true;

  connection.abort.abort();
  await authState.refreshing.get(sessionId)?.catch(() => {});
  await deleteEncryptedCredentials(sessionId);
  authState.sessions.delete(sessionId);

  if (!connection.refreshToken) return true;

  try {
    const discovery = await fetch(`${OPENAI_ISSUER}/.well-known/openid-configuration`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (!discovery.ok) return false;

    const { revocation_endpoint } = z
      .object({ revocation_endpoint: z.string().url() })
      .parse(await discovery.json());

    if (new URL(revocation_endpoint).origin !== OPENAI_ISSUER) return false;

    const response = await fetch(revocation_endpoint, {
      method: "POST",
      redirect: "error",
      body: new URLSearchParams({
        token: connection.refreshToken,
        token_type_hint: "refresh_token",
        client_id: connection.registration.clientId,
      }),
      signal: AbortSignal.timeout(5_000),
    });

    return response.ok;
  } catch {
    return false;
  }
}
