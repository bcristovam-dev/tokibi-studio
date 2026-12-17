import { pgEnum } from "drizzle-orm/pg-core";

export const workspaceRoleEnum = pgEnum("workspace_role", ["owner", "admin", "editor", "viewer"]);
export type WorkspaceRole = (typeof workspaceRoleEnum.enumValues)[number];

export const authTypeEnum = pgEnum("auth_type", [
  "bearer",
  "api_key_header",
  "api_key_query",
  "basic",
  "oauth2_client_credentials",
  "custom_headers",
]);
export type AuthType = (typeof authTypeEnum.enumValues)[number];

export const httpMethodEnum = pgEnum("http_method", ["GET", "POST", "PUT", "PATCH", "DELETE"]);
export type HttpMethod = (typeof httpMethodEnum.enumValues)[number];

export const accessModeEnum = pgEnum("access_mode", ["read", "write"]);
export type AccessMode = (typeof accessModeEnum.enumValues)[number];

export const widgetTypeEnum = pgEnum("widget_type", [
  "kpi",
  "line_chart",
  "bar_chart",
  "pie_chart",
  "data_table",
]);

export const triggerTypeEnum = pgEnum("trigger_type", ["manual", "cron", "webhook"]);

export const runStatusEnum = pgEnum("run_status", [
  "pending",
  "running",
  "waiting_hitl",
  "succeeded",
  "failed",
  "cancelled",
]);

export const actorTypeEnum = pgEnum("actor_type", ["user", "agent", "automation"]);

export const hitlStatusEnum = pgEnum("hitl_status", [
  "not_required",
  "approved",
  "edited_and_approved",
  "rejected",
]);
