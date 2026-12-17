import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users, workspaceMembers, workspaces, type WorkspaceRole } from "@/db/schema";
import { AppError, ValidationError } from "@/lib/errors";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  extractSessionTokenFromRequest,
  ForbiddenWorkspaceError,
  readSessionTokenFromCookies,
  UnauthorizedError,
  verifySessionToken,
} from "@/server/auth/session";

export interface AuthenticatedContext {
  user: {
    id: string;
    email: string;
    name: string;
    avatarUrl: string | null;
  };
  activeWorkspace: {
    id: string;
    name: string;
    slug: string;
    role: WorkspaceRole;
  };
  workspaces: Array<{
    id: string;
    name: string;
    slug: string;
    role: WorkspaceRole;
  }>;
}

function slugifyWorkspaceName(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

  return base || "workspace";
}

async function generateUniqueWorkspaceSlug(name: string): Promise<string> {
  const base = slugifyWorkspaceName(name);
  let candidate = base;
  let suffix = 1;

  while (true) {
    const [existing] = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.slug, candidate));
    if (!existing) return candidate;
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
}

export async function listUserWorkspaces(userId: string) {
  const rows = await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaces.createdAt));

  return rows;
}

export async function assertWorkspaceMembership(
  userId: string,
  workspaceId: string,
  allowedRoles?: WorkspaceRole[],
) {
  const [membership] = await db
    .select({
      workspaceId: workspaceMembers.workspaceId,
      role: workspaceMembers.role,
      name: workspaces.name,
      slug: workspaces.slug,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.workspaceId, workspaceId)));

  if (!membership) {
    throw new ForbiddenWorkspaceError();
  }

  if (allowedRoles && !allowedRoles.includes(membership.role)) {
    throw new ForbiddenWorkspaceError("Seu papel neste workspace não permite esta ação.");
  }

  return membership;
}

async function resolveContextFromToken(token?: string): Promise<AuthenticatedContext | null> {
  if (!token) return null;

  const payload = await verifySessionToken(token);
  if (!payload) return null;

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      avatarUrl: users.avatarUrl,
    })
    .from(users)
    .where(eq(users.id, payload.userId));

  if (!user) return null;

  const userWorkspaces = await listUserWorkspaces(user.id);
  if (userWorkspaces.length === 0) return null;

  const activeWorkspace =
    userWorkspaces.find((ws) => ws.id === payload.activeWorkspaceId) ?? userWorkspaces[0];

  if (!activeWorkspace) return null;

  return {
    user,
    activeWorkspace,
    workspaces: userWorkspaces,
  };
}

export async function getAuthSession(request?: Request): Promise<AuthenticatedContext | null> {
  const token = request
    ? extractSessionTokenFromRequest(request)
    : await readSessionTokenFromCookies();
  return resolveContextFromToken(token);
}

export async function requireAuthSession(request?: Request): Promise<AuthenticatedContext> {
  const session = await getAuthSession(request);
  if (!session) {
    throw new UnauthorizedError();
  }
  return session;
}

export async function registerUserWithWorkspace(params: {
  name: string;
  email: string;
  password: string;
  workspaceName?: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail));

  if (existing) {
    throw new AppError({
      code: "EMAIL_ALREADY_EXISTS",
      httpStatus: 409,
      safeMessage: "Já existe uma conta cadastrada com este e-mail.",
    });
  }

  const passwordHash = await hashPassword(params.password);
  const wsName = params.workspaceName?.trim() || `Workspace de ${params.name.trim()}`;
  const slug = await generateUniqueWorkspaceSlug(wsName);

  const created = await db.transaction(async (tx) => {
    const [newUser] = await tx
      .insert(users)
      .values({
        email: normalizedEmail,
        name: params.name.trim(),
        passwordHash,
      })
      .returning();

    if (!newUser) {
      throw new AppError({
        code: "USER_CREATE_FAILED",
        httpStatus: 500,
        safeMessage: "Não foi possível criar a conta.",
      });
    }

    const [newWorkspace] = await tx
      .insert(workspaces)
      .values({
        name: wsName,
        slug,
        ownerId: newUser.id,
        settings: {
          timezone: "America/Sao_Paulo",
          maxProxyTimeoutMs: 15000,
        },
      })
      .returning();

    if (!newWorkspace) {
      throw new AppError({
        code: "WORKSPACE_CREATE_FAILED",
        httpStatus: 500,
        safeMessage: "Não foi possível criar o workspace inicial.",
      });
    }

    await tx.insert(workspaceMembers).values({
      workspaceId: newWorkspace.id,
      userId: newUser.id,
      role: "owner",
    });

    return { user: newUser, workspace: newWorkspace };
  });

  return created;
}

export async function authenticateUser(params: { email: string; password: string }) {
  const normalizedEmail = params.email.trim().toLowerCase();

  const [user] = await db.select().from(users).where(eq(users.email, normalizedEmail));

  if (!user || !user.passwordHash) {
    throw new AppError({
      code: "INVALID_CREDENTIALS",
      httpStatus: 401,
      safeMessage: "E-mail ou senha inválidos.",
    });
  }

  const valid = await verifyPassword(params.password, user.passwordHash);
  if (!valid) {
    throw new AppError({
      code: "INVALID_CREDENTIALS",
      httpStatus: 401,
      safeMessage: "E-mail ou senha inválidos.",
    });
  }

  const userWorkspaces = await listUserWorkspaces(user.id);
  const defaultWorkspace = userWorkspaces[0];

  if (!defaultWorkspace) {
    throw new ValidationError("Usuário sem workspace associado.");
  }

  return {
    user,
    activeWorkspace: defaultWorkspace,
    workspaces: userWorkspaces,
  };
}

export async function createWorkspaceForUser(userId: string, name: string) {
  const trimmedName = name.trim();
  if (trimmedName.length < 2) {
    throw new ValidationError("O nome do workspace deve ter pelo menos 2 caracteres.");
  }

  const slug = await generateUniqueWorkspaceSlug(trimmedName);

  return db.transaction(async (tx) => {
    const [workspace] = await tx
      .insert(workspaces)
      .values({
        name: trimmedName,
        slug,
        ownerId: userId,
        settings: {
          timezone: "America/Sao_Paulo",
          maxProxyTimeoutMs: 15000,
        },
      })
      .returning();

    if (!workspace) {
      throw new AppError({
        code: "WORKSPACE_CREATE_FAILED",
        httpStatus: 500,
        safeMessage: "Não foi possível criar o workspace.",
      });
    }

    await tx.insert(workspaceMembers).values({
      workspaceId: workspace.id,
      userId,
      role: "owner",
    });

    return workspace;
  });
}
