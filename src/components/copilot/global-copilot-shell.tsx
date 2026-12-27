"use client";

import { useMemo } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  useCopilotAction,
  useDefaultTool,
  useRenderToolCall,
} from "@copilotkit/react-core";
import { CopilotSidebar, useCopilotChatSuggestions } from "@copilotkit/react-ui";
import {
  AutomationRunCard,
  CreatedResourceCard,
  DatasetResultCard,
  MemoryCard,
} from "@/components/copilot/generative-ui-cards";
import {
  getContextualSuggestionsForPath,
  resolveSafeNavigationRoute,
} from "@/lib/generative-ui";

interface GlobalCopilotShellProps {
  activeWorkspaceSlug: string;
}

export function GlobalCopilotShell({ activeWorkspaceSlug }: GlobalCopilotShellProps) {
  const router = useRouter();
  const pathname = usePathname() || "/";

  const suggestions = useMemo(() => getContextualSuggestionsForPath(pathname), [pathname]);

  // Sugestões contextuais estáticas (0 tokens extras de LLM) adaptadas à página atual
  useCopilotChatSuggestions(
    {
      suggestions,
      available: "always",
    },
    [pathname],
  );

  // Navegação guiada pelo agente integrada ao Next.js App Router
  useCopilotAction({
    name: "navigateTo",
    description:
      "Navega o usuário diretamente para uma página do Tokibi Studio (/ , /api-studio, /datasets, /dashboards, /audit, /automations ou /memory).",
    parameters: [
      {
        name: "route",
        type: "string",
        description:
          "Rota de destino (ex: '/dashboards', '/datasets', '/api-studio', '/audit', '/automations', '/memory' ou '/').",
        required: true,
      },
    ],
    handler: ({ route }) => {
      const safeRoute = resolveSafeNavigationRoute(route);
      if (!safeRoute) {
        return `Rota "${route}" não reconhecida. Use /, /api-studio, /datasets, /dashboards, /audit, /automations ou /memory.`;
      }
      router.push(safeRoute);
      router.refresh();
      return `Navegando para ${safeRoute}.`;
    },
  });

  // Renderizadores Generative UI específicos para criação de recursos e CoAgents
  useRenderToolCall({
    name: "create-dashboard",
    render: ({ status, result }) => (
      <CreatedResourceCard kind="dashboard" status={status} result={result} />
    ),
  });

  useRenderToolCall({
    name: "add-widget-to-dashboard",
    render: ({ status, result }) => (
      <CreatedResourceCard kind="widget" status={status} result={result} />
    ),
  });

  useRenderToolCall({
    name: "create-automation",
    render: ({ status, result }) => (
      <CreatedResourceCard kind="automation" status={status} result={result} />
    ),
  });

  useRenderToolCall({
    name: "run-automation",
    render: ({ status, result }) => <AutomationRunCard status={status} result={result} />,
  });

  // Catch-all Generative UI: cobre tanto tool IDs quanto chaves Mastra (camelCase) e dataset_read_*
  useDefaultTool({
    render: ({ name, status, result }) => {
      if (typeof name !== "string") return <></>;

      if (name.startsWith("dataset_read_")) {
        return <DatasetResultCard toolName={name} status={status} result={result} />;
      }
      if (name === "createDashboardTool" || name === "create-dashboard") {
        return <CreatedResourceCard kind="dashboard" status={status} result={result} />;
      }
      if (name === "addWidgetToDashboardTool" || name === "add-widget-to-dashboard") {
        return <CreatedResourceCard kind="widget" status={status} result={result} />;
      }
      if (name === "createAutomationTool" || name === "create-automation") {
        return <CreatedResourceCard kind="automation" status={status} result={result} />;
      }
      if (name === "runAutomationTool" || name === "run-automation") {
        return <AutomationRunCard status={status} result={result} />;
      }
      if (name === "rememberFactTool" || name === "remember-fact") {
        return <MemoryCard status={status} result={result} />;
      }

      return <></>;
    },
  });

  const isDashboards = pathname.startsWith("/dashboards");

  return (
    <CopilotSidebar
      defaultOpen={false}
      clickOutsideToClose={false}
      labels={{
        title: isDashboards ? "Tokibi Dashboard Copilot" : "Tokibi Assistant",
        initial: isDashboards
          ? `Olá! Estou conectado aos seus dashboards (workspace ${activeWorkspaceSlug}) via AG-UI. Peça para criar KPIs, gráficos, filtros ou consultar DataSets com botão "Fixar no Dashboard".`
          : `Olá! Sou o assistente global do Tokibi Studio (workspace ${activeWorkspaceSlug}). Posso consultar DataSets com cards visuais, criar dashboards, executar automações ao vivo e navegar pelos módulos.`,
        placeholder: isDashboards
          ? "Ex: Adicione um gráfico de barras ou filtre a tabela..."
          : "Pergunte algo ou peça uma ação ao Tokibi Assistant...",
      }}
    />
  );
}
