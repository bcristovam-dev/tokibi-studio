import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { KeyValueEntry } from "@/types/database";
import { apiCredentials } from "./api-credentials";
import { accessModeEnum, httpMethodEnum } from "./enums";
import { users } from "./users";
import { workspaces } from "./workspaces";

export const apiConnections = pgTable(
  "api_connections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    credentialId: uuid("credential_id").references(() => apiCredentials.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    description: text("description"),
    method: httpMethodEnum("method").notNull(),
    accessMode: accessModeEnum("access_mode").notNull(),
    url: text("url").notNull(),
    defaultHeaders: jsonb("default_headers").$type<KeyValueEntry[]>().default([]).notNull(),
    defaultQueryParams: jsonb("default_query_params")
      .$type<KeyValueEntry[]>()
      .default([])
      .notNull(),
    defaultBody: jsonb("default_body").$type<unknown>(),
    inputSchema: jsonb("input_schema").$type<Record<string, unknown>>(),
    responseSchema: jsonb("response_schema").$type<Record<string, unknown>>(),
    timeoutMs: integer("timeout_ms").default(15000).notNull(),
    requiresHitl: boolean("requires_hitl").default(true).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("api_connections_workspace_mode_idx").on(table.workspaceId, table.accessMode),
    index("api_connections_workspace_name_idx").on(table.workspaceId, table.name),
    check("api_connections_timeout_check", sql`${table.timeoutMs} BETWEEN 1000 AND 30000`),
  ],
);

export type ApiConnection = typeof apiConnections.$inferSelect;
export type NewApiConnection = typeof apiConnections.$inferInsert;
