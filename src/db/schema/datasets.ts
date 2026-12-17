import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { DatasetSemanticLayer } from "@/types/database";
import { apiConnections } from "./api-connections";
import { users } from "./users";
import { workspaces } from "./workspaces";

export const datasets = pgTable(
  "datasets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    apiConnectionId: uuid("api_connection_id")
      .notNull()
      .references(() => apiConnections.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    rootPath: text("root_path").default("$").notNull(),
    inferredSchema: jsonb("inferred_schema").$type<Record<string, unknown>>().default({}).notNull(),
    semanticLayer: jsonb("semantic_layer")
      .$type<DatasetSemanticLayer>()
      .default({ businessSummary: "", columns: [] })
      .notNull(),
    cacheTtlSeconds: integer("cache_ttl_seconds").default(300).notNull(),
    cachedData: jsonb("cached_data").$type<unknown[]>(),
    cachedAt: timestamp("cached_at", { withTimezone: true }),
    isToolEnabled: boolean("is_tool_enabled").default(true).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("datasets_workspace_slug_idx").on(table.workspaceId, table.slug),
    index("datasets_workspace_tool_enabled_idx").on(table.workspaceId, table.isToolEnabled),
  ],
);

export type Dataset = typeof datasets.$inferSelect;
export type NewDataset = typeof datasets.$inferInsert;
