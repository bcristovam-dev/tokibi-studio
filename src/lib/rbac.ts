import { AppError } from "@/lib/errors";

export type WorkspaceRole = "owner" | "admin" | "editor" | "viewer";

/** Papéis que podem alterar recursos do workspace. */
export const EDITOR_ROLES: WorkspaceRole[] = ["owner", "admin", "editor"];

/**
 * Verifica se o papel (`role`) do usuário no workspace tem permissão para a operação solicitada.
 * Lança `AppError` (HTTP 403) quando o papel não está na lista permitida.
 * @param currentRole Papel atual do membro no workspace (`owner`, `admin`, `editor` ou `viewer`).
 * @param allowedRoles Lista de papéis autorizados para a ação.
 * @param actionDescription Descrição legível da ação bloqueada para mensagem de erro segura.
 */
export function assertWorkspaceRole(
  currentRole: string,
  allowedRoles: WorkspaceRole[],
  actionDescription = "executar esta operação",
): void {
  if (!allowedRoles.includes(currentRole as WorkspaceRole)) {
    throw new AppError({
      code: "FORBIDDEN_ROLE",
      httpStatus: 403,
      safeMessage: `Seu perfil (${currentRole}) não tem permissão para ${actionDescription}.`,
    });
  }
}
