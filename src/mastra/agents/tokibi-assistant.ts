import "server-only";
import { Agent } from "@mastra/core/agent";
import { getTokibiModel } from "../model";
import { getWorkspaceSummaryTool } from "../tools/workspace-status-tool";

export const tokibiAssistant = new Agent({
  id: "tokibiAssistant",
  name: "Tokibi Assistant",
  instructions: `Você é o assistente nativo do Tokibi Studio.
Ajude o usuário a explorar seu workspace, entender conexões de API, DataSets semânticos, Dashboards e Automações.
Regras:
- Responda sempre em português do Brasil de forma objetiva e clara.
- Quando o usuário perguntar sobre o estado atual do workspace, APIs, DataSets ou Dashboards cadastrados, utilize a ferramenta get-workspace-summary.
- Nunca invente dados que não vieram das ferramentas ou do contexto compartilhado (AG-UI).`,
  model: ({ requestContext }) => getTokibiModel(requestContext),
  tools: {
    getWorkspaceSummaryTool,
  },
});
