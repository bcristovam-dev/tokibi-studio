import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { db } from "@/db";
import { users, workspaces } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  createSessionToken,
  ForbiddenWorkspaceError,
  verifySessionToken,
} from "@/server/auth/session";
import {
  assertWorkspaceMembership,
  registerUserWithWorkspace,
} from "@/server/services/workspace.service";

describe("Card 0.5 — Autenticação e Isolamento por Workspace", () => {
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];

  afterAll(async () => {
    for (const wsId of createdWorkspaceIds) {
      await db.delete(workspaces).where(eq(workspaces.id, wsId));
    }
    for (const userId of createdUserIds) {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  it("gera hash scrypt com salt único e valida senha corretamente", async () => {
    const hashA = await hashPassword("senha-segura-123");
    const hashB = await hashPassword("senha-segura-123");

    expect(hashA).not.toBe(hashB);
    expect(await verifyPassword("senha-segura-123", hashA)).toBe(true);
    expect(await verifyPassword("senha-errada", hashA)).toBe(false);
  });

  it("assina e verifica token JWT de sessão e rejeita token adulterado", async () => {
    const payload = {
      userId: "11111111-1111-4111-8111-111111111111",
      email: "teste@tokibi.studio",
      activeWorkspaceId: "22222222-2222-4222-8222-222222222222",
    };

    const token = await createSessionToken(payload);
    const verified = await verifySessionToken(token);
    expect(verified).toEqual(payload);

    const tampered = `${token.slice(0, -4)}xxxx`;
    expect(await verifySessionToken(tampered)).toBeNull();
  });

  it("garante isolamento multi-tenant bloqueando acesso cross-workspace (403)", async () => {
    const suffix = Date.now();
    const tenantA = await registerUserWithWorkspace({
      name: "Tenant A",
      email: `tenant-a-${suffix}@tokibi.studio`,
      password: "password-a-123",
      workspaceName: `WS Tenant A ${suffix}`,
    });
    createdUserIds.push(tenantA.user.id);
    createdWorkspaceIds.push(tenantA.workspace.id);

    const tenantB = await registerUserWithWorkspace({
      name: "Tenant B",
      email: `tenant-b-${suffix}@tokibi.studio`,
      password: "password-b-123",
      workspaceName: `WS Tenant B ${suffix}`,
    });
    createdUserIds.push(tenantB.user.id);
    createdWorkspaceIds.push(tenantB.workspace.id);

    // Tenant A acessa o próprio workspace normalmente
    const allowed = await assertWorkspaceMembership(tenantA.user.id, tenantA.workspace.id);
    expect(allowed.workspaceId).toBe(tenantA.workspace.id);
    expect(allowed.role).toBe("owner");

    // Tenant A tenta acessar workspace do Tenant B → bloqueado com 403
    await expect(
      assertWorkspaceMembership(tenantA.user.id, tenantB.workspace.id),
    ).rejects.toBeInstanceOf(ForbiddenWorkspaceError);
  });
});
