import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";

const BASE_DIR = join(process.cwd(), ".tokibi", "chatgpt");
const SESSIONS_DIR = join(BASE_DIR, "sessions");
const PREFS_DIR = join(BASE_DIR, "preferences");
const HOST_ID_FILE = join(BASE_DIR, "host-id");

const encryptedEnvelopeSchema = z.object({
  v: z.literal(1),
  iv: z.string().min(1),
  authTag: z.string().min(1),
  ciphertext: z.string().min(1),
});

export const modelPreferenceSchema = z.object({
  slug: z.string().min(1).max(200).nullable(),
  name: z.string().min(1).max(200).nullable().optional(),
  effort: z.enum(["none", "minimal", "low", "medium", "high", "xhigh"]).optional(),
});

export type ChatGPTModelPreference = z.infer<typeof modelPreferenceSchema>;

function getVaultKeyBuffer(): Buffer {
  const { TOKIBI_VAULT_KEY } = getServerEnv();
  return Buffer.from(TOKIBI_VAULT_KEY, "hex");
}

function encryptJson(payload: unknown): string {
  const key = getVaultKeyBuffer();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return JSON.stringify({
    v: 1,
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  });
}

function decryptJson(raw: string): unknown {
  const envelope = encryptedEnvelopeSchema.parse(JSON.parse(raw));
  const key = getVaultKeyBuffer();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
  decipher.setAuthTag(Buffer.from(envelope.authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "base64")),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString("utf8"));
}

function sessionFilePath(sessionId: string): string {
  const safeHash = createHash("sha256").update(sessionId).digest("hex");
  return join(SESSIONS_DIR, `${safeHash}.enc.json`);
}

function preferenceFilePath(registration: { clientId: string; subject: string }): string {
  const safeHash = createHash("sha256")
    .update(`${registration.clientId}:${registration.subject}`)
    .digest("hex");
  return join(PREFS_DIR, `${safeHash}.json`);
}

export async function readOrCreateHostId(): Promise<string> {
  await mkdir(dirname(HOST_ID_FILE), { recursive: true });
  try {
    await writeFile(HOST_ID_FILE, `urn:uuid:${randomUUID()}`, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const value = (await readFile(HOST_ID_FILE, "utf8")).trim();
  return z
    .string()
    .regex(/^urn:uuid:[a-f0-9-]{36}$/)
    .parse(value);
}

export async function saveEncryptedCredentials(sessionId: string, data: unknown): Promise<void> {
  const filePath = sessionFilePath(sessionId);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, encryptJson(data), "utf8");
}

export async function readEncryptedCredentials(sessionId: string): Promise<unknown | null> {
  try {
    const raw = await readFile(sessionFilePath(sessionId), "utf8");
    return decryptJson(raw);
  } catch {
    return null;
  }
}

export async function deleteEncryptedCredentials(sessionId: string): Promise<void> {
  await rm(sessionFilePath(sessionId), { force: true }).catch(() => {});
}

export async function readModelPreference(registration: {
  clientId: string;
  subject: string;
}): Promise<ChatGPTModelPreference | null> {
  try {
    const raw = await readFile(preferenceFilePath(registration), "utf8");
    return modelPreferenceSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function saveModelPreference(
  registration: { clientId: string; subject: string },
  preference: ChatGPTModelPreference | null,
): Promise<void> {
  const filePath = preferenceFilePath(registration);
  if (!preference) {
    await rm(filePath, { force: true }).catch(() => {});
    return;
  }
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(preference, null, 2), "utf8");
}
