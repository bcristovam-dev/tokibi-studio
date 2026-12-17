import { boolean, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { AutomationStepState, WorkflowDefinition } from "@/types/database";
import { runStatusEnum, triggerTypeEnum } from "./enums";
import { users } from "./users";
import { workspaces } from "./workspaces";

export const automations = pgTable(
  "automations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    triggerType: triggerTypeEnum("trigger_type").notNull(),
    cronExpression: text("cron_expression"),
    webhookSecretHash: text("webhook_secret_hash"),
    workflowDefinition: jsonb("workflow_definition").$type<WorkflowDefinition>().notNull(),
    isActive: boolean("is_active").default(false).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("automations_workspace_active_idx").on(table.workspaceId, table.isActive)],
);

export const automationRuns = pgTable(
  "automation_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    status: runStatusEnum("status").default("pending").notNull(),
    triggeredBy: text("triggered_by").notNull(),
    stepsState: jsonb("steps_state").$type<AutomationStepState[]>().default([]).notNull(),
    outputSummary: jsonb("output_summary").$type<Record<string, unknown>>(),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("automation_runs_automation_started_idx").on(table.automationId, table.startedAt),
    index("automation_runs_workspace_status_idx").on(table.workspaceId, table.status),
  ],
);

export type Automation = typeof automations.$inferSelect;
export type NewAutomation = typeof automations.$inferInsert;
export type AutomationRun = typeof automationRuns.$inferSelect;
export type NewAutomationRun = typeof automationRuns.$inferInsert;
