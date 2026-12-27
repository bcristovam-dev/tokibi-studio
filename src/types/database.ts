export type WorkspaceLlmProvider =
  | "auto"
  | "chatgpt_oauth"
  | "gemini"
  | "openai"
  | "openrouter"
  | "aimock";

export interface EncryptedSecretBlob {
  encryptedData: string;
  iv: string;
  authTag: string;
  hint?: string;
}

export interface WorkspaceSettings {
  defaultLlmModel?: string;
  llmProvider?: WorkspaceLlmProvider;
  llmModel?: string;
  llmBaseUrl?: string;
  llmEncryptedApiKey?: EncryptedSecretBlob | null;
  envVars?: Record<string, string>;
  timezone?: string;
  maxProxyTimeoutMs?: number;
}

export interface KeyValueEntry {
  key: string;
  value: string;
  enabled: boolean;
}

export interface DatasetSemanticColumn {
  sourceKey: string;
  displayName: string;
  description: string;
  semanticType: "metric" | "dimension" | "date" | "id" | "status" | "currency";
  unit?: string;
  isHidden?: boolean;
}

export interface ComputedColumnDefinition {
  /** Identificador único da coluna gerada nas linhas tabulares. */
  key: string;
  /** Rótulo amigável exibido em tabelas, gráficos e tooltips. */
  label: string;
  /** Expressão aritmética segura (+, -, *, /, parênteses e chaves de coluna). */
  expression: string;
}

export interface DatasetSemanticLayer {
  businessSummary: string;
  columns: DatasetSemanticColumn[];
  computedColumns?: ComputedColumnDefinition[];
}

export interface DashboardGlobalFilter {
  id: string;
  label: string;
  field: string;
  operator: "eq" | "neq" | "in" | "gte" | "lte" | "contains";
  defaultValue?: unknown;
}

export interface DashboardLayoutConfig {
  columns: number;
  rowHeight: number;
  breakpoints?: Record<string, number>;
}

export interface WidgetPosition {
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
}

export interface WidgetConfig {
  xAxisKey?: string;
  yAxisKeys?: string[];
  valueKey?: string;
  aggregation?: "sum" | "avg" | "count" | "min" | "max" | "latest";
  format?: "number" | "currency" | "percent" | "date" | "text";
  columns?: string[];
  [key: string]: unknown;
}

export interface WidgetActionConfig {
  id: string;
  label: string;
  apiConnectionId: string;
  requiresHitl: boolean;
  payloadMapping: Record<string, string>;
}

export interface WorkflowStepDefinition {
  id: string;
  name: string;
  type: "dataset_read" | "api_call" | "llm_transform" | "condition" | "notify";
  targetId?: string;
  config: Record<string, unknown>;
}

export interface WorkflowDefinition {
  version: number;
  steps: WorkflowStepDefinition[];
}

export interface AutomationStepState {
  stepId: string;
  name: string;
  status: "pending" | "running" | "waiting_hitl" | "succeeded" | "failed" | "skipped";
  startedAt?: string;
  finishedAt?: string;
  summary?: string;
  error?: string;
}

/** Escrita de uma automação parada à espera de uma pessoa, com o necessário para retomar. */
export interface PendingAutomationApproval {
  stepIndex: number;
  stepId: string;
  connectionId: string;
  connectionName: string;
  /** Hash do destino no momento do pedido. */
  connectionFingerprint: string;
  request: { method: string; url: string; body?: unknown };
  definition: WorkflowDefinition;
  resumeOutput: Record<string, unknown>;
  requestedAt: string;
}

export interface AuditRequestSnapshot {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  query?: Record<string, unknown>;
  body?: unknown;
}
