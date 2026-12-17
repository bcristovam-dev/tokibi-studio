import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getServerEnv } from "@/lib/env";

export interface EncryptedSecret {
  encryptedPayload: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

function getMasterKey(): Buffer {
  const { TOKIBI_VAULT_KEY } = getServerEnv();
  return Buffer.from(TOKIBI_VAULT_KEY, "hex");
}

export function encryptSecretPayload(payload: Record<string, unknown>): EncryptedSecret {
  const key = getMasterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);

  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedPayload: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyVersion: 1,
  };
}

export function decryptSecretPayload<T = Record<string, unknown>>(secret: {
  encryptedPayload: string;
  iv: string;
  authTag: string;
}): T {
  const key = getMasterKey();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(secret.iv, "base64"));
  decipher.setAuthTag(Buffer.from(secret.authTag, "base64"));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(secret.encryptedPayload, "base64")),
    decipher.final(),
  ]);

  return JSON.parse(decrypted.toString("utf8")) as T;
}
