import "server-only";
import { Mastra } from "@mastra/core";
import { tokibiAssistant } from "./agents/tokibi-assistant";

export const mastra = new Mastra({
  agents: {
    tokibiAssistant,
  },
});

export type TokibiAgentId = "tokibiAssistant";
