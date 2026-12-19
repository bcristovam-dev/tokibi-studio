import "server-only";
import { jwtVerify, SignJWT } from "jose";
import { getServerEnv } from "@/lib/env";

export interface DashboardSharePayload {
  dashboardId: string;
  workspaceId: string;
  scope: "dashboard:read";
}

function getShareSigningKey(): Uint8Array {
  const { TOKIBI_VAULT_KEY } = getServerEnv();
  return new TextEncoder().encode(`tokibi-share:${TOKIBI_VAULT_KEY}`);
}

/**
 * Gera um token JWT HS256 assinado de leitura pública temporária para um dashboard.
 * @param workspaceId UUID do workspace dono do dashboard.
 * @param dashboardId UUID do dashboard compartilhado.
 * @param expiresIn Prazo de validade no formato jose (padrão: `"7d"`).
 * @returns Token JWT compacto pronto para uso em `/share/<token>`.
 */
export async function createDashboardShareToken(
  workspaceId: string,
  dashboardId: string,
  expiresIn = "7d",
): Promise<string> {
  return new SignJWT({
    dashboardId,
    workspaceId,
    scope: "dashboard:read",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getShareSigningKey());
}

/**
 * Valida e decodifica um token de compartilhamento de dashboard somente-leitura.
 * @param token Token JWT recebido na rota `/share/[token]`.
 * @returns Payload validado com `workspaceId` e `dashboardId`, ou `null` se expirado/adulterado.
 */
export async function verifyDashboardShareToken(
  token: string,
): Promise<DashboardSharePayload | null> {
  try {
    const { payload } = await jwtVerify(token, getShareSigningKey());
    if (
      payload.scope !== "dashboard:read" ||
      typeof payload.dashboardId !== "string" ||
      typeof payload.workspaceId !== "string"
    ) {
      return null;
    }
    return {
      dashboardId: payload.dashboardId,
      workspaceId: payload.workspaceId,
      scope: "dashboard:read",
    };
  } catch {
    return null;
  }
}
