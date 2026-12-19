import "server-only";
import { createWorkspaceConnection } from "@/server/services/api-connection.service";
import { createWorkspaceAutomation } from "@/server/services/automation.service";
import {
  createDashboardWidget,
  createWorkspaceDashboard,
} from "@/server/services/dashboard.service";
import { createWorkspaceDataset } from "@/server/services/dataset.service";

export interface StudioBlueprint {
  id: "api-health-monitor" | "tasks-command" | "crm-users-suite";
  title: string;
  category: string;
  description: string;
  accent: string;
  includes: string[];
}

export const STUDIO_BLUEPRINTS: StudioBlueprint[] = [
  {
    id: "api-health-monitor",
    title: "Monitor de APIs & Conteúdo",
    category: "Observabilidade",
    description:
      "Conecta uma API REST de publicações, cria DataSet semântico, Dashboard com KPI + gráfico de barras e Automação de síntese.",
    accent: "from-indigo-500 to-violet-600",
    includes: ["API GET Posts", "DataSet Semântico", "Dashboard (3 widgets)", "Automação IA"],
  },
  {
    id: "tasks-command",
    title: "Central de Tarefas (Todos)",
    category: "Operações",
    description:
      "Monitora tarefas concluídas vs. pendentes com gráfico de pizza interativo, tabela filtrável e exportação CSV.",
    accent: "from-sky-500 to-indigo-600",
    includes: ["API GET Todos", "DataSet Tarefas", "Dashboard (Pizza + Tabela)", "Automação Cron"],
  },
  {
    id: "crm-users-suite",
    title: "Suite CRM & Ações HITL",
    category: "CRM & Vendas",
    description:
      "Instala base de clientes com endpoint de escrita protegido por aprovação humana (HITL) e trilha de auditoria.",
    accent: "from-emerald-500 to-teal-600",
    includes: ["API GET + POST (HITL)", "DataSet CRM", "Dashboard Executivo", "Automação Monitor"],
  },
];

/**
 * Instala um blueprint completo (Conexões API + DataSet + Dashboard + Widgets + Automação)
 * em 1 clique dentro do workspace autenticado.
 * @param workspaceId UUID do workspace ativo.
 * @param userId UUID do usuário que solicitou a instalação.
 * @param blueprintId Identificador do blueprint selecionado.
 */
export async function installStudioBlueprint(
  workspaceId: string,
  userId: string,
  blueprintId: StudioBlueprint["id"],
) {
  const suffix = Date.now().toString(36).slice(-4);

  if (blueprintId === "tasks-command") {
    const conn = await createWorkspaceConnection(workspaceId, userId, {
      name: `Todos API (${suffix})`,
      description: "Lista de tarefas operacionais (blueprint Central de Tarefas).",
      method: "GET",
      url: "https://jsonplaceholder.typicode.com/todos",
    });

    const dataset = await createWorkspaceDataset(workspaceId, userId, {
      apiConnectionId: conn.id,
      name: `Tarefas Operacionais (${suffix})`,
      description: "Tarefas com status de conclusão para monitoramento diário.",
      rootPath: "$",
      cacheTtlSeconds: 300,
      isToolEnabled: true,
    });

    const dashboard = await createWorkspaceDashboard(workspaceId, userId, {
      name: `Central de Tarefas (${suffix})`,
      description: "Visão executiva de tarefas concluídas e pendentes.",
    });

    await createDashboardWidget(workspaceId, dashboard.id, {
      title: "Total de Tarefas",
      widgetType: "kpi",
      datasetId: dataset.id,
      config: { valueKey: "id", aggregation: "count", format: "number" },
    });

    await createDashboardWidget(workspaceId, dashboard.id, {
      title: "Distribuição por Status",
      widgetType: "pie_chart",
      datasetId: dataset.id,
      config: { xAxisKey: "completed", valueKey: "id", aggregation: "count", format: "number" },
    });

    await createDashboardWidget(workspaceId, dashboard.id, {
      title: "Fila de Tarefas",
      widgetType: "data_table",
      datasetId: dataset.id,
      config: { columns: ["id", "title", "completed", "userId"] },
    });

    const { automation } = await createWorkspaceAutomation(workspaceId, userId, {
      name: `Resumo Diário de Tarefas (${suffix})`,
      description: "Lê a fila de tarefas e gera um resumo analítico.",
      triggerType: "cron",
      cronExpression: "0 9 * * *",
      isActive: true,
      workflowDefinition: {
        version: 1,
        steps: [
          {
            id: "step-1",
            name: "Consultar Tarefas",
            type: "dataset_read",
            targetId: dataset.id,
            config: { forceRefresh: false },
          },
          {
            id: "step-2",
            name: "Síntese Executiva IA",
            type: "llm_transform",
            config: { prompt: "Resuma quantas tarefas estão concluídas e pendentes." },
          },
        ],
      },
    });

    return {
      blueprintId,
      connectionId: conn.id,
      datasetId: dataset.id,
      dashboardId: dashboard.id,
      automationId: automation.id,
    };
  }

  if (blueprintId === "crm-users-suite") {
    const readConn = await createWorkspaceConnection(workspaceId, userId, {
      name: `CRM Clientes API (${suffix})`,
      description: "Lista de clientes do blueprint Suite CRM.",
      method: "GET",
      url: "https://jsonplaceholder.typicode.com/users",
    });

    await createWorkspaceConnection(workspaceId, userId, {
      name: `CRM Registrar Contato HITL (${suffix})`,
      description: "Endpoint de escrita protegido por aprovação humana.",
      method: "POST",
      url: "https://jsonplaceholder.typicode.com/posts",
      defaultBody: { title: "Follow-up CRM", body: "Contato aprovado via Tokibi Studio", userId: 1 },
      requiresHitl: true,
    });

    const dataset = await createWorkspaceDataset(workspaceId, userId, {
      apiConnectionId: readConn.id,
      name: `Base CRM (${suffix})`,
      description: "Clientes ativos com nome, e-mail e website.",
      rootPath: "$",
      cacheTtlSeconds: 300,
      isToolEnabled: true,
    });

    const dashboard = await createWorkspaceDashboard(workspaceId, userId, {
      name: `Visão CRM (${suffix})`,
      description: "Indicadores e tabela acionável com HITL.",
    });

    await createDashboardWidget(workspaceId, dashboard.id, {
      title: "Clientes Ativos",
      widgetType: "kpi",
      datasetId: dataset.id,
      config: { valueKey: "id", aggregation: "count", format: "number" },
    });

    await createDashboardWidget(workspaceId, dashboard.id, {
      title: "Carteira de Clientes",
      widgetType: "data_table",
      datasetId: dataset.id,
      config: { columns: ["id", "name", "email", "phone"] },
    });

    const { automation } = await createWorkspaceAutomation(workspaceId, userId, {
      name: `Monitoramento CRM (${suffix})`,
      description: "Analisa a base de clientes e gera insights.",
      triggerType: "manual",
      isActive: true,
      workflowDefinition: {
        version: 1,
        steps: [
          {
            id: "step-1",
            name: "Ler Base CRM",
            type: "dataset_read",
            targetId: dataset.id,
            config: { forceRefresh: false },
          },
          {
            id: "step-2",
            name: "Síntese de Carteira",
            type: "llm_transform",
            config: { prompt: "Resuma os principais clientes da base CRM." },
          },
        ],
      },
    });

    return {
      blueprintId,
      connectionId: readConn.id,
      datasetId: dataset.id,
      dashboardId: dashboard.id,
      automationId: automation.id,
    };
  }

  // Padrão: api-health-monitor
  const conn = await createWorkspaceConnection(workspaceId, userId, {
    name: `Posts API Monitor (${suffix})`,
    description: "Endpoint de publicações para monitoramento contínuo.",
    method: "GET",
    url: "https://jsonplaceholder.typicode.com/posts",
  });

  const dataset = await createWorkspaceDataset(workspaceId, userId, {
    apiConnectionId: conn.id,
    name: `Publicações (${suffix})`,
    description: "Publicações indexadas por autor (userId).",
    rootPath: "$",
    cacheTtlSeconds: 300,
    isToolEnabled: true,
  });

  const dashboard = await createWorkspaceDashboard(workspaceId, userId, {
    name: `Monitor de Conteúdo (${suffix})`,
    description: "Volume por autor e tabela completa.",
  });

  await createDashboardWidget(workspaceId, dashboard.id, {
    title: "Total de Publicações",
    widgetType: "kpi",
    datasetId: dataset.id,
    config: { valueKey: "id", aggregation: "count", format: "number" },
  });

  await createDashboardWidget(workspaceId, dashboard.id, {
    title: "Publicações por Autor",
    widgetType: "bar_chart",
    datasetId: dataset.id,
    config: { xAxisKey: "userId", valueKey: "id", aggregation: "count", format: "number" },
  });

  await createDashboardWidget(workspaceId, dashboard.id, {
    title: "Últimas Publicações",
    widgetType: "data_table",
    datasetId: dataset.id,
    config: { columns: ["id", "userId", "title"] },
  });

  const { automation } = await createWorkspaceAutomation(workspaceId, userId, {
    name: `Síntese de Conteúdo (${suffix})`,
    description: "Pipeline de monitoramento com verificação mínima e resumo IA.",
    triggerType: "manual",
    isActive: true,
    workflowDefinition: {
      version: 1,
      steps: [
        {
          id: "step-1",
          name: "Ler Publicações",
          type: "dataset_read",
          targetId: dataset.id,
          config: { forceRefresh: false },
        },
        {
          id: "step-2",
          name: "Validar mínimo de registros",
          type: "condition",
          config: { minRows: 1 },
        },
        {
          id: "step-3",
          name: "Síntese IA",
          type: "llm_transform",
          config: { prompt: "Gere um resumo executivo das publicações coletadas." },
        },
      ],
    },
  });

  return {
    blueprintId,
    connectionId: conn.id,
    datasetId: dataset.id,
    dashboardId: dashboard.id,
    automationId: automation.id,
  };
}
