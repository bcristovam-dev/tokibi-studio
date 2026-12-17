import "server-only";
import { Mastra } from "@mastra/core";
import { PostgresStore } from "@mastra/pg";
import { tokibiAssistant } from "./agents/tokibi-assistant";

function createMastraStorage() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString || process.env.VITEST === "true") {
    return undefined;
  }

  return new PostgresStore({
    id: "tokibi-mastra-pg",
    connectionString,
    schemaName: "mastra",
  });
}

export const mastraStorage = createMastraStorage();

export const mastra = new Mastra({
  agents: {
    tokibiAssistant,
  },
  ...(mastraStorage ? { storage: mastraStorage } : {}),
});

export type TokibiAgentId = "tokibiAssistant";
