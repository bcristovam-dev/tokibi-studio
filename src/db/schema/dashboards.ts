import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  DashboardGlobalFilter,
  DashboardLayoutConfig,
  WidgetActionConfig,
  WidgetConfig,
  WidgetPosition,
} from "@/types/database";
import { datasets } from "./datasets";
import { widgetTypeEnum } from "./enums";
import { users } from "./users";
import { workspaces } from "./workspaces";

export const dashboards = pgTable(
  "dashboards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    globalFilters: jsonb("global_filters").$type<DashboardGlobalFilter[]>().default([]).notNull(),
    layoutConfig: jsonb("layout_config")
      .$type<DashboardLayoutConfig>()
      .default({ columns: 12, rowHeight: 80 })
      .notNull(),
    isPublished: boolean("is_published").default(false).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("dashboards_workspace_slug_idx").on(table.workspaceId, table.slug)],
);

export const widgets = pgTable(
  "widgets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    dashboardId: uuid("dashboard_id")
      .notNull()
      .references(() => dashboards.id, { onDelete: "cascade" }),
    datasetId: uuid("dataset_id").references(() => datasets.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    widgetType: widgetTypeEnum("widget_type").notNull(),
    position: jsonb("position").$type<WidgetPosition>().notNull(),
    config: jsonb("config").$type<WidgetConfig>().default({}).notNull(),
    actionsConfig: jsonb("actions_config").$type<WidgetActionConfig[]>().default([]).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("widgets_dashboard_idx").on(table.dashboardId),
    index("widgets_dataset_idx").on(table.datasetId),
  ],
);

export type Dashboard = typeof dashboards.$inferSelect;
export type NewDashboard = typeof dashboards.$inferInsert;
export type Widget = typeof widgets.$inferSelect;
export type NewWidget = typeof widgets.$inferInsert;
