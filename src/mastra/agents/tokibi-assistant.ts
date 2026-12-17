import "server-only";
import { Agent } from "@mastra/core/agent";
import { getTokibiModel, REQUEST_CONTEXT_KEYS } from "../model";
import { buildWorkspaceDynamicTools } from "../tools/dynamic-registry";
import { studioBuilderTools } from "../tools/studio-builder-tools";
import { getWorkspaceSummaryTool } from "../tools/workspace-status-tool";

export const tokibiAssistant = new Agent({
  id: "tokibiAssistant",
  name: "Tokibi Assistant",
  instructions: `Você é o assistente nativo do Tokibi Studio.
Ajude o usuário a explorar seu workspace, consultar DataSets semânticos, criar dashboards e widgets, montar automações multi-etapas e acionar APIs com segurança.
Regras:
- Responda sempre em português do Brasil de forma objetiva e clara.
- Use get-workspace-summary para listar conexões, DataSets e Dashboards do workspace ativo.
- Use create-dashboard e add-widget-to-dashboard sempre que o usuário pedir para criar dashboards, KPIs, gráficos ou tabelas — e informe o caminho /dashboards ao concluir.
- Use create-automation quando o usuário pedir para criar um workflow ou automação — e informe o caminho /automations ao concluir.
- Use run-automation quando o usuário pedir para rodar/executar um workflow ou automação do workspace — o progresso de cada etapa será exibido ao vivo no chat.
- Use a ação de interface navigateTo quando o usuário pedir para abrir ou ir até uma página (/api-studio, /datasets, /dashboards, /audit, /automations ou /).
- Use as ferramentas dataset_read_* disponíveis para consultar dados reais (com cache TTL e camada semântica).
- Para ferramentas api_write_*, sempre explique claramente a ação proposta pois operações de escrita passam por aprovação humana (HITL).
- Nunca invente dados que não vieram das ferramentas ou do contexto compartilhado (AG-UI).`,
  model: ({ requestContext }) => getTokibiModel(requestContext),
  tools: async ({ requestContext }) => {
    const activeWorkspaceId = requestContext?.get(REQUEST_CONTEXT_KEYS.activeWorkspaceId);
    if (typeof activeWorkspaceId !== "string" || !activeWorkspaceId) {
      return { getWorkspaceSummaryTool };
    }

    const dynamicTools = await buildWorkspaceDynamicTools(activeWorkspaceId);
    return {
      getWorkspaceSummaryTool,
      ...studioBuilderTools,
      ...dynamicTools,
    };
  },
});
