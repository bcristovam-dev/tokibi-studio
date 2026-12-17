import { z } from "zod";

export const tokibiSharedStateSchema = z.object({
  activeWorkspaceSlug: z.string().default("tokibi-demo"),
  activeModule: z
    .enum(["overview", "api-studio", "datasets", "dashboards", "automations", "audit"])
    .default("overview"),
  selectedDashboardSlug: z.string().nullable().default("overview"),
  activeFilters: z.record(z.string(), z.unknown()).default({}),
});

export type TokibiSharedState = z.infer<typeof tokibiSharedStateSchema>;

export const DEFAULT_TOKIBI_SHARED_STATE: TokibiSharedState = {
  activeWorkspaceSlug: "tokibi-demo",
  activeModule: "overview",
  selectedDashboardSlug: "overview",
  activeFilters: {},
};
