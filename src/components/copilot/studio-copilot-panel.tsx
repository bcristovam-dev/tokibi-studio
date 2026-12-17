"use client";

import { useCoAgent } from "@copilotkit/react-core";
import { CopilotSidebar } from "@copilotkit/react-ui";
import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_TOKIBI_SHARED_STATE,
  type TokibiSharedState,
} from "@/lib/copilotkit/shared-state";

interface StudioCopilotPanelProps {
  activeWorkspaceSlug: string;
}

export function StudioCopilotPanel({ activeWorkspaceSlug }: StudioCopilotPanelProps) {
  const { state } = useCoAgent<TokibiSharedState>({
    name: "tokibiAssistant",
    initialState: {
      ...DEFAULT_TOKIBI_SHARED_STATE,
      activeWorkspaceSlug,
    },
  });

  const displayWorkspace = state?.activeWorkspaceSlug || activeWorkspaceSlug;
  const displayModule = state?.activeModule || DEFAULT_TOKIBI_SHARED_STATE.activeModule;
  const displayDashboard =
    state?.selectedDashboardSlug ?? DEFAULT_TOKIBI_SHARED_STATE.selectedDashboardSlug;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
        <Sparkles className="h-4 w-4 text-primary" />
        <span className="font-medium text-foreground">AG-UI Shared State ativo</span>
        <Badge variant="secondary">workspace: {displayWorkspace}</Badge>
        <Badge variant="outline">módulo: {displayModule}</Badge>
        {displayDashboard ? <Badge variant="outline">dashboard: {displayDashboard}</Badge> : null}
      </div>

      <CopilotSidebar
        defaultOpen={false}
        clickOutsideToClose={false}
        labels={{
          title: "Tokibi Assistant",
          initial: `Olá! Sou o assistente do Tokibi Studio (workspace ${displayWorkspace}). Pergunte sobre o resumo do seu workspace, APIs, DataSets ou Dashboards.`,
          placeholder: "Pergunte algo ao Tokibi Assistant...",
        }}
      />
    </>
  );
}
