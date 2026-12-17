import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { apiCredentials, type AuthType } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { encryptSecretPayload } from "@/server/vault/crypto";
import {
  resolveCredentialInjection,
  type CredentialSecretInput,
  type ResolvedAuthInjection,
} from "@/server/vault/credential-resolver";

export interface SafeCredentialDto {
  id: string;
  workspaceId: string;
  name: string;
  authType: AuthType;
  keyVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

export async function listWorkspaceCredentials(workspaceId: string): Promise<SafeCredentialDto[]> {
  return db
    .select({
      id: apiCredentials.id,
      workspaceId: apiCredentials.workspaceId,
      name: apiCredentials.name,
      authType: apiCredentials.authType,
      keyVersion: apiCredentials.keyVersion,
      createdAt: apiCredentials.createdAt,
      updatedAt: apiCredentials.updatedAt,
    })
    .from(apiCredentials)
    .where(eq(apiCredentials.workspaceId, workspaceId))
    .orderBy(asc(apiCredentials.name));
}

export async function createWorkspaceCredential(params: {
  workspaceId: string;
  userId: string;
  name: string;
  secret: CredentialSecretInput;
}): Promise<SafeCredentialDto> {
  const trimmedName = params.name.trim();
  const [existing] = await db
    .select({ id: apiCredentials.id })
    .from(apiCredentials)
    .where(
      and(eq(apiCredentials.workspaceId, params.workspaceId), eq(apiCredentials.name, trimmedName)),
    );

  if (existing) {
    throw new AppError({
      code: "CREDENTIAL_NAME_EXISTS",
      httpStatus: 409,
      safeMessage: "Já existe uma credencial com este nome neste workspace.",
    });
  }

  const encrypted = encryptSecretPayload(params.secret as Record<string, unknown>);

  const [created] = await db
    .insert(apiCredentials)
    .values({
      workspaceId: params.workspaceId,
      name: trimmedName,
      authType: params.secret.authType,
      encryptedPayload: encrypted.encryptedPayload,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyVersion: encrypted.keyVersion,
      createdBy: params.userId,
    })
    .returning({
      id: apiCredentials.id,
      workspaceId: apiCredentials.workspaceId,
      name: apiCredentials.name,
      authType: apiCredentials.authType,
      keyVersion: apiCredentials.keyVersion,
      createdAt: apiCredentials.createdAt,
      updatedAt: apiCredentials.updatedAt,
    });

  if (!created) {
    throw new AppError({
      code: "CREDENTIAL_CREATE_FAILED",
      httpStatus: 500,
      safeMessage: "Não foi possível salvar a credencial no cofre.",
    });
  }

  return created;
}

export async function deleteWorkspaceCredential(workspaceId: string, credentialId: string) {
  const [deleted] = await db
    .delete(apiCredentials)
    .where(
      and(eq(apiCredentials.id, credentialId), eq(apiCredentials.workspaceId, workspaceId)),
    )
    .returning({ id: apiCredentials.id });

  if (!deleted) {
    throw new AppError({
      code: "CREDENTIAL_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Credencial não encontrada neste workspace.",
    });
  }

  return deleted;
}

export async function resolveWorkspaceCredentialForProxy(
  workspaceId: string,
  credentialId: string,
): Promise<ResolvedAuthInjection> {
  const [record] = await db
    .select()
    .from(apiCredentials)
    .where(
      and(eq(apiCredentials.id, credentialId), eq(apiCredentials.workspaceId, workspaceId)),
    );

  if (!record) {
    throw new AppError({
      code: "CREDENTIAL_NOT_FOUND",
      httpStatus: 404,
      safeMessage: "Credencial selecionada não pertence a este workspace.",
    });
  }

  return resolveCredentialInjection(record);
}
