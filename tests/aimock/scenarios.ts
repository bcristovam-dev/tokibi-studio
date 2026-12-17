import type { LLMock } from "@copilotkit/aimock";

/**
 * Registra cenários determinísticos do Tokibi Studio no servidor AIMock
 * para desenvolvimento offline, testes automatizados e Chaos Testing.
 */
export function registerTokibiScenarios(mock: LLMock): LLMock {
  // 1. Cenário de Chaos: erro 500 explícito por gatilho
  mock.onMessage(/__chaos_500__/i, {
    error: {
      message: "Erro interno simulado pelo AIMock (Chaos 500).",
      type: "server_error",
      code: "internal_error",
    },
    status: 500,
  });

  // 2. Cenário de Chaos: rate limit 429 explícito por gatilho
  mock.onMessage(/__chaos_429__/i, {
    error: {
      message: "Limite de requisições simulado pelo AIMock (Chaos 429).",
      type: "rate_limit_error",
      code: "rate_limit_exceeded",
    },
    status: 429,
  });

  // 3. Cenário de Tool Call: resumo do workspace via getWorkspaceSummaryTool
  mock.onMessage(/(resumo|workspace|datasets|dashboards)/i, {
    toolCalls: [
      {
        name: "getWorkspaceSummaryTool",
        arguments: JSON.stringify({ workspaceSlug: "tokibi-demo" }),
      },
    ],
  });

  // 4. Cenário HITL: simulação de pedido de aprovação humana antes de escrita
  mock.onMessage(/(reembolso|aprovar|excluir|delete|mutação)/i, {
    content:
      "Esta ação executa uma operação de escrita e requer aprovação humana (HITL) antes do envio ao endpoint externo. Revise os parâmetros no card de aprovação para continuar.",
  });

  // 5. Cenário Generative UI: criação de dashboard/gráfico
  mock.onMessage(/(gráfico|dashboard|kpi)/i, {
    content:
      "Posso adicionar um KPI Card e um gráfico de barras ao dashboard usando o DataSet 'Usuários de Exemplo' sincronizado via AG-UI Shared State.",
  });

  // 6. Saudação / teste rápido
  mock.onMessage(/(olá|oi|testando|hello|ping)/i, {
    content:
      "Olá! Sou o Tokibi Assistant rodando via AIMock determinístico. Posso consultar o resumo do workspace, simular dashboards ou testar cenários de Chaos.",
  });

  // 7. Catch-all amigável para dev offline (evita erro 404/no-match)
  mock.onMessage(/.+/, {
    content:
      "[AIMock] Resposta determinística padrão do Tokibi Studio. Envie 'resumo do workspace', 'criar gráfico', 'aprovar reembolso' ou '__chaos_500__' para testar cenários específicos.",
  });

  return mock;
}
