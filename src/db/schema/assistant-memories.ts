import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";
import { workspaces } from "./workspaces";

export const MEMORY_CATEGORIES = ["profile", "preference", "project", "other"] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

/** Fatos que o assistente pessoal guarda sobre um usuário dentro de um workspace. */
export const assistantMemories = pgTable(
  "assistant_memories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: text("category").$type<MemoryCategory>().default("other").notNull(),
    content: text("content").notNull(),
    source: text("source").$type<"assistant" | "user">().default("assistant").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("assistant_memories_owner_idx").on(table.workspaceId, table.userId, table.updatedAt),
  ],
);

export type AssistantMemory = typeof assistantMemories.$inferSelect;
export type NewAssistantMemory = typeof assistantMemories.$inferInsert;
