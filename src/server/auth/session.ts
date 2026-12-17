import "server-only";
import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";

export const AUTH_SESSION_COOKIE = "tokibi-studio-session";
export const AUTH_SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const sessionPayloadSchema = z.object({
  userId: z.string().uuid(),
  email: z.string().email(),
  activeWorkspaceId: z.string().uuid(),
});

export type AuthTokenPayload = z.infer<typeof sessionPayloadSchema>;

function getSigningSecret(): Uint8Array {
  const { TOKIBI_VAULT_KEY } = getServerEnv();
  const digest = createHash("sha256")
    .update(`tokibi-studio-auth-v1:${TOKIBI_VAULT_KEY}`)
    .digest();
  return new Uint8Array(digest);
}

export async function createSessionToken(payload: AuthTokenPayload): Promise<string> {
  return new SignJWT({
    email: payload.email,
    activeWorkspaceId: payload.activeWorkspaceId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuer("tokibi-studio")
    .setIssuedAt()
    .setExpirationTime(`${AUTH_SESSION_MAX_AGE_SECONDS}s`)
    .sign(getSigningSecret());
}

export async function verifySessionToken(token: string): Promise<AuthTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSigningSecret(), {
      issuer: "tokibi-studio",
      algorithms: ["HS256"],
    });

    const parsed = sessionPayloadSchema.safeParse({
      userId: payload.sub,
      email: payload.email,
      activeWorkspaceId: payload.activeWorkspaceId,
    });

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function extractSessionTokenFromRequest(request: Request): string | undefined {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return undefined;
  const pattern = new RegExp(`(?:^|;\\s*)${AUTH_SESSION_COOKIE}=([^;]+)`);
  return cookieHeader.match(pattern)?.[1];
}

export async function readSessionTokenFromCookies(): Promise<string | undefined> {
  const cookieStore = await cookies();
  return cookieStore.get(AUTH_SESSION_COOKIE)?.value;
}

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: AUTH_SESSION_MAX_AGE_SECONDS,
  };
}

export class UnauthorizedError extends AppError {
  constructor(safeMessage = "Sessão não autenticada. Faça login para continuar.") {
    super({
      code: "UNAUTHORIZED",
      httpStatus: 401,
      safeMessage,
    });
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenWorkspaceError extends AppError {
  constructor(safeMessage = "Você não tem permissão para acessar este workspace.") {
    super({
      code: "FORBIDDEN_WORKSPACE",
      httpStatus: 403,
      safeMessage,
    });
    this.name = "ForbiddenWorkspaceError";
  }
}
