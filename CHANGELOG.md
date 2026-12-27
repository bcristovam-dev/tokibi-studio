# Changelog — Tokibi Studio

Mudanças relevantes do projeto, das mais recentes para as mais antigas. A versão segue o `package.json`. [Procedimento de versionamento](docs/versionamento.md)

## [0.2.0] - Em desenvolvimento

- O Tokibi Assistant agora lembra de você, e a tela Memória permite ver, corrigir e apagar o que ele guardou.
- As automações agendadas disparam sozinhas enquanto o servidor está ligado, no fuso horário do servidor. `TOKIBI_SCHEDULER=off` desliga.
- Uma automação que escreve em uma API para e espera aprovação em **Automações**. Aprovar continua de onde parou; rejeitar cancela sem chamar a API.
- A etapa de IA das automações usa o provedor escolhido em **Configurações** e mostra um erro quando não há nenhum. Antes, devolvia um texto pronto como se tivesse funcionado.
- Uma automação agendada não se repete quando já enviou uma escrita ou notificação.
- Quem tem perfil `viewer` não cria, altera nem executa automações pela tela. O perfil `admin` passa a poder editar.
- O app recusa a chave de exemplo do cofre em produção.
- O repositório ganha README, licença, política de segurança, Dependabot, CodeQL, Gitleaks e testes de integração no CI.

**Para atualizar:** rode `npm run db:migrate`, que cria a tabela `assistant_memories`.

## [0.1.0] - Não publicada

### Fases 8 e 9: Produção V3, Command Center Visual & CI

#### Adicionado
- **`8.1` Cron Scheduler Real & Retry:**
  - `src/server/automations/cron-scheduler.ts` (`matchesCronExpression` de 5 campos + `runDueCronAutomations` com proteção por minuto e até 2 tentativas) e endpoint `POST /api/automations/tick`.
- **`8.2` Etapa de Notificação (`notify`) nas Automações:**
  - Suporte a webhooks Discord/Slack/genéricos via Proxy Anti-SSRF em `src/mastra/workflows/runner.ts` e botão `+ Notificar` em `/automations`.
- **`8.3` Colunas Calculadas Seguras em DataSets:**
  - Parser aritmético seguro sem `eval` em `src/lib/computed-columns.ts` integrado ao `fetchDatasetRows` (`src/server/services/dataset.service.ts`).
- **`8.4` RBAC Real & Compartilhamento de Dashboards:**
  - `assertWorkspaceRole` (`src/lib/rbac.ts`) bloqueando `viewer` (HTTP 403) em rotas de escrita (`/api/hitl/execute`, `/api/settings` PATCH, `/api/dashboards/[id]/share`, `/api/templates/install`).
  - Tokens JWT HS256 (`src/server/auth/share-token.ts`), rota `POST /api/dashboards/[id]/share`, página pública somente-leitura `/share/[token]` e botão **Compartilhar** em `/dashboards`.
- **`9.2` Gráficos Interativos Inline no Chat:**
  - `DatasetResultCard` atualizado com alternância **Gráfico / Tabela** direto na bolha do chat e botão **Fixar no Dashboard**.
- **`9.3` Galeria de Templates em 1 Clique & Redesign Command Center:**
  - `src/server/templates/blueprints.ts` + `POST /api/templates/install` (3 blueprints completos: *Monitor de APIs*, *Central de Tarefas*, *Suite CRM*).
  - Nova Home (`src/app/page.tsx` + `src/components/home/command-center-client.tsx`) inspirada nas referências visuais: cards de módulos ativos, Automation Hub visual horizontal, feed de Atividade Recente, faixa de Provedores IA e galeria de templates.
- **`9.4` GitHub Actions CI & Testes:**
  - Pipeline `.github/workflows/ci.yml` (`typecheck`, `lint`, `vitest`) e suíte `tests/unit/phase8-9-production-v3.test.ts` (44/44 testes passando).

### Fase 7: Multi-Provedor LLM, Memória Persistente & Experiência Pro

#### Adicionado
- **`7.1` Seletor Multi-Provedor LLM & Tela `/settings`:**
  - `@ai-sdk/google` integrado em `src/mastra/model.ts` com roteamento dinâmico (`auto`, `gemini`, `chatgpt_oauth`, `openai`, `openrouter`, `aimock`).
  - Persistência cifrada em **AES-256-GCM** na coluna `workspaces.settings` (`src/server/services/settings.service.ts`), rotas `/api/settings` e `/api/settings/test-llm` e tela `/settings` (`SettingsClient`).
- **`7.2` Memória Persistente do Mastra no PostgreSQL:**
  - `@mastra/pg` (`PostgresStore` com schema isolado `mastra`) configurado em `src/mastra/index.ts`, com isolamento `ws:<workspaceId>:user:<userId>` em `/api/copilotkit`.
- **`7.3` Dashboards Pro (Cross-Filtering, Drag-and-Drop & Exportação CSV):**
  - Cross-filtering clicável em `BarChartWidget` e `PieChartWidget`, reordenação Drag-and-Drop de widgets persistida via `PATCH /api/dashboards/[id]/widgets/[widgetId]`, e exportação CSV UTF-8 com BOM (`src/lib/workspace-vars.ts`) na `DataTableWidget` e no preview de DataSets.
- **`7.4` Dark Mode & Variáveis de Ambiente por Workspace:**
  - `ThemeToggle` no `WorkspaceHeader` com persistência em `localStorage` e script anti-flicker em `src/app/layout.tsx`.
  - Editor de variáveis `{{CHAVE}}` em `/settings` com interpolação automática em URLs, headers e query params no Proxy Anti-SSRF (`/api/proxy`).
  - Suíte unitária `tests/unit/phase7-pro-features.test.ts` (39/39 testes passando).

### Fase 6: CopilotKit Avançado, Generative UI Rica & CoAgents

#### Adicionado
- **`6.1` Generative UI Rica no Chat com "Fixar no Dashboard":**
  - `src/lib/generative-ui.ts` e `src/components/copilot/generative-ui-cards.tsx` (`DatasetResultCard`, `CreatedResourceCard`, `AutomationRunCard`).
  - Renderizadores `useRenderToolCall` (`create-dashboard`, `add-widget-to-dashboard`, `create-automation`, `run-automation`) e `useDefaultTool` para `dataset_read_*` com mini-tabela/KPI inline e botão **"Fixar no Dashboard"** em 1 clique.
- **`6.2` CoAgents no Chat (Execução de Workflows Inline):**
  - Tool global `run-automation` em `src/mastra/tools/studio-builder-tools.ts` integrada ao `executeAutomationWorkflow` com persistência em `automation_runs` e `audit_logs`.
  - Stepper de progresso etapa a etapa (`succeeded`/`failed`/`running`/`skipped`) renderizado diretamente dentro do chat.
- **`6.3` Sugestões Contextuais, Navegação Guiada e Copiloto Global:**
  - `src/components/copilot/global-copilot-shell.tsx` montado no `WorkspaceHeader`, garantindo `CopilotSidebar` única e persistente em todas as rotas autenticadas.
  - `useCopilotChatSuggestions` dinâmicas por módulo (zero tokens extras) + ação `navigateTo` integrada ao Next.js App Router.
- **`6.4` Importador OpenAPI 3.0 em Lote & Auto-Semântica nos DataSets:**
  - `src/lib/openapi-parser.ts` + `POST /api/connections/import-openapi` + painel **OpenAPI** no `/api-studio` (converte `{id}` → `{{id}}` e separa `GET` Read vs `POST/PUT/PATCH/DELETE` Write com HITL).
  - `src/server/datasets/semantic-suggester.ts` + `POST /api/datasets/[id]/suggest-semantics` + botão **"Preencher Camada Semântica com IA"** no `/datasets` (com fallback heurístico determinístico PT-BR).
  - Suíte unitária `tests/unit/phase6-copilot-advanced.test.ts` (36/36 testes passando).

### Fase 0: Fundação, Arquitetura & Setup

#### Adicionado
- **`0.1` Arquitetura e Modelagem do Banco (`docs/`):**
  - Documentação oficial em `docs/README.md`, `docs/architecture.md`, `docs/project-structure.md` e `docs/database-schema.md`.
  - Diagramas Mermaid de arquitetura, fluxos de dados (Proxy Anti-SSRF, DataSets/Tools, AG-UI, HITL, Workflows) e DER das 11 tabelas PostgreSQL.
- **`0.2` Setup Next.js, PostgreSQL e Drizzle ORM:**
  - Projeto Next.js 16 (App Router) + TypeScript strict + Tailwind CSS v4 + shadcn/ui + ESLint 9 flat config + Prettier.
  - `docker/docker-compose.yml` com PostgreSQL 16 (porta `5433`) e healthcheck.
  - Schema modular Drizzle em `src/db/schema/` (11 tabelas, enums, FKs, índices e checks), migration inicial SQL (`0000_charming_thaddeus_ross.sql`), seed idempotente (`src/db/seed.ts`) e endpoint `/api/health`.
- **`0.3` Integração Base CopilotKit + Mastra (AG-UI):**
  - Instância Mastra em `src/mastra/index.ts`, agente `tokibiAssistant` e tool real `get-workspace-summary` conectada ao PostgreSQL.
  - Endpoint `/api/copilotkit` usando `@ag-ui/mastra` (`getLocalAgents`) e `@copilotkit/runtime` com SSE e suporte a HITL.
  - Provider `TokibiCopilotProvider`, Shared State `TokibiSharedState` (`useCoAgent`) e `CopilotSidebar` integrados na UI.
- **`0.3.1` Conexão OAuth2 ChatGPT (Assinatura) + Seletor de Modelos:**
  - Fluxo oficial OpenAI Dynamic Agent Client OAuth2 + PKCE (`src/server/llm/chatgpt-session.ts`) com validação JWKS (`jose`), refresh automático e revogação.
  - Armazenamento cifrado em AES-256-GCM (`src/server/llm/chatgpt-store.ts`) usando `TOKIBI_VAULT_KEY`.
  - Rotas `/auth/chatgpt`, `/auth/callback` e `/api/llm/chatgpt/models` com proteção loopback `127.0.0.1`.
  - Injeção dinâmica do token OAuth e modelo no `RequestContext` do Mastra (`/api/copilotkit` → Responses API com `store: false`) e componente `ChatGPTConnectBar` na home.
- **`0.4` Setup do AIMock para Desenvolvimento Local e Testes:**
  - `@copilotkit/aimock` (`1.59.2`) e `vitest` (`5.1.2`) configurados com `vitest.config.ts`.
  - Cenários determinísticos e de Chaos Testing em `tests/aimock/scenarios.ts` (saudação, `getWorkspaceSummaryTool`, HITL, Dashboard/KPI, `__chaos_500__`, `__chaos_429__`).
  - Servidor offline executável via `npm run aimock` (`tests/aimock/server.ts`, porta padrão `4010`) e suíte automatizada em `tests/integration/aimock.test.ts` (6 testes passando via `npm test`).
- **`0.5` Autenticação e Isolamento por Workspace (Fechamento da Fase 0):**
  - Hashing de senhas com `crypto.scrypt` + salt aleatório e comparação constante (`src/server/auth/password.ts`) e sessões JWT HS256 `httpOnly` (`src/server/auth/session.ts`).
  - Serviço multi-tenant `src/server/services/workspace.service.ts` com `assertWorkspaceMembership`, criação/troca de workspaces e proteção cross-tenant (HTTP 403).
  - Rotas `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`, `/api/workspaces` e `/api/workspaces/switch`.
  - Tela `/login` (Entrar / Criar conta), `WorkspaceHeader` (seletor + criação de workspace + logout) e isolamento estrito de `activeWorkspaceId` no `RequestContext` do Mastra (`getWorkspaceSummaryTool`).
  - Suíte de testes de autenticação e isolamento multi-tenant em `tests/integration/auth-workspace.test.ts` (9/9 testes passando).

### Fase 1: API Studio, Proxy Anti-SSRF & Cofre de Credenciais

#### Adicionado
- **Cofre de Credenciais AES-256-GCM (`src/server/vault/`):**
  - Criptografia autenticada com IV aleatório único de 12 bytes e `authTag` de 16 bytes usando `TOKIBI_VAULT_KEY`, com injeção em memória (`bearer`, `api_key_header`, `api_key_query`, `basic`, `custom_headers`) sem exposição de segredos ao frontend.
  - Serviço multi-tenant `src/server/services/credential.service.ts` e rotas `/api/credentials` e `/api/credentials/[id]`.
- **Proxy HTTP Seguro Anti-SSRF (`src/server/proxy/`):**
  - Validação de protocolo (`http`/`https`), resolução DNS com bloqueio de ranges privados/loopback/link-local/metadata (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`, `::1`, `fc00::/7`, `fe80::/10`, `::ffff:*`), revalidação de redirects (máx. 3), timeout rígido (`1s–30s`), limite de resposta (`5 MB`) e sanitização de headers sensíveis.
  - Rota `POST /api/proxy` integrada ao Cofre e à inferência de schema.
- **Inferência de Schema JSON & Importador cURL:**
  - `src/server/datasets/schema-inference.ts`: inferência recursiva de JSON Schema (tipos + formatos `uuid`, `email`, `date-time`, `uri`) e detecção automática de caminhos tabulares (`rootPath`) prontos para DataSets.
  - `src/lib/curl-parser.ts`: parser completo de comandos `curl` para importação em 1 clique.
- **Interface API Studio (`/api-studio`):**
  - CRUD completo de conexões (`/api/connections`, `/api/connections/[id]`) e UI estilo Postman em `src/app/api-studio/page.tsx` + `src/components/api-studio/api-studio-client.tsx` (Params, Headers, Body JSON, seletor de credencial, gerenciador do Cofre, Importar cURL e visualização de resposta + Schema Inferido).
  - Suíte unitária em `tests/unit/phase1-api-studio.test.ts` (15/15 testes passando no total).

### Fase 2: DataSets, Camada Semântica & Dynamic Tool Registry

#### Adicionado
- **Extração Tabular, Filtros & Cache TTL (`src/server/datasets/` e `dataset.service.ts`):**
  - `tabular-extractor.ts`: navegação por `rootPath` (JSONPath), inferência de camada semântica inicial, filtros/busca/ordenação (`queryTabularRows`) e agregações (`count`, `sum`, `avg`, `min`, `max`).
  - `dataset.service.ts`: CRUD multi-tenant de DataSets com cache TTL no PostgreSQL (`cachedData`/`cachedAt`) e suporte a `forceRefresh`.
- **Dynamic Tool Registry no Mastra (`src/mastra/tools/dynamic-registry.ts`):**
  - Compilação dinâmica por workspace de **Read Tools** (`dataset_read_*`, tipadas com Zod e enriquecidas com `businessSummary` + metadados semânticos) e **Write Tools** (`api_write_*`, com `requireApproval: true` para HITL).
  - Conectado dinamicamente ao `tokibiAssistant` via `tools: async ({ requestContext }) => ...`.
- **Rotas & Interface (`/datasets`):**
  - Rotas `/api/datasets`, `/api/datasets/[id]`, `/api/datasets/[id]/preview` e `/api/tools/registry`.
  - Interface completa em `src/app/datasets/page.tsx` + `src/components/datasets/datasets-client.tsx` (editor semântico, preview tabular com badge `CACHE HIT/MISS`, e painel ao vivo de Read vs. Write Tools).
  - Suíte de testes em `tests/unit/phase2-datasets-tools.test.ts`.

### Fase 3: Construtor de Dashboards com Generative UI (CopilotKit + AG-UI)

#### Adicionado
- **Motor de Analytics & Serviço de Dashboards (`src/lib/dashboard-analytics.ts`, `dashboard.service.ts`):**
  - Filtros globais (`applyGlobalFilters`), cálculo/formatação de KPIs (`computeKpiValue`) e agrupamento de séries para gráficos (`buildChartSeries`).
  - CRUD multi-tenant de dashboards e widgets em `/api/dashboards`, `/api/dashboards/[id]`, `/api/dashboards/[id]/widgets` e `/api/dashboards/[id]/widgets/[widgetId]`.
- **Biblioteca de Widgets Responsivos (`src/components/widgets/`):**
  - `KpiCardWidget`, `BarChartWidget`, `LineChartWidget`, `PieChartWidget`, `DataTableWidget` (com busca e ordenação) e `WidgetRenderer` (grid 12 colunas com redimensionamento `4/6/12`).
- **Canvas Generative UI & AG-UI Shared State (`/dashboards`):**
  - `src/app/dashboards/page.tsx` + `src/components/canvas/dashboard-builder-client.tsx` integrando `useCoAgent`, `useCopilotReadable` e `useCopilotAction` (`addDashboardWidget` com card Generative UI inline, `setDashboardFilter` e `removeDashboardWidget`).
  - Suíte unitária em `tests/unit/phase3-dashboards.test.ts`.

### Fase 4: Ferramenta Interna, Human-in-the-Loop (HITL) & Auditoria

#### Adicionado
- **Log de Auditoria Imutável (`src/server/audit/audit-logger.ts`):**
  - Escrita append-only em `audit_logs` com `sanitizeAuditSnapshot` redigindo recursivamente headers, query params e campos sensíveis (`Authorization`, `X-Api-Key`, `password`, `token`, `secret`).
- **Executor HITL (`src/server/services/hitl.service.ts` + `/api/hitl/execute` + `/api/audit`):**
  - Execução controlada de endpoints de escrita (`POST/PUT/PATCH/DELETE`) com decisões `approved`, `edited_and_approved` e `rejected` (rejeições gravam auditoria sem chamar a API externa).
- **Card de Aprovação Humana Editável (`src/components/hitl/approval-card.tsx`):**
  - Integrado nas linhas da `DataTableWidget` nos Dashboards, no chat CopilotKit (`proposeWriteAction` via `renderAndWaitForResponse`) e na central `/audit`.
- **Central de Operações HITL & Auditoria (`/audit`):**
  - `src/app/audit/page.tsx` + `src/components/audit/audit-console-client.tsx` com executor HITL, criador rápido de conexão POST demo e visualização filtrável dos `audit_logs` com snapshot redigido expansível.
  - Suíte unitária em `tests/unit/phase4-hitl-audit.test.ts`.

### Fase 5: Automações Multi-Etapas, CoAgents & Chaos Testing

#### Adicionado
- **Motor de Workflows Multi-Etapas (`src/mastra/workflows/runner.ts` e `automation.service.ts`):**
  - Encadeamento de etapas `dataset_read`, `condition`, `api_call` (via Proxy Anti-SSRF + Cofre) e `llm_transform` (compatível com AIMock/OpenAI) com persistência de execuções em `automation_runs` e registro em `audit_logs`.
  - Suporte a gatilhos `manual`, `cron` (validação 5 campos) e `webhook` (segredo armazenado via hash SHA-256 com verificação em tempo constante `timingSafeEqual`).
- **Rotas SSE & Webhooks:**
  - `/api/automations`, `/api/automations/[id]`, `/api/automations/[id]/run` (Server-Sent Events com progresso em tempo real por etapa) e `/api/webhooks/[id]`.
- **Interface de Automações & Painel CoAgents (`/automations`):**
  - `src/app/automations/page.tsx` + `src/components/automations/automations-client.tsx` com construtor visual de etapas, progresso em tempo real estilo CoAgents e histórico de execuções.
  - Suíte de integração + Chaos Testing com AIMock em `tests/integration/phase5-automations-chaos.test.ts`.
- **Navegação Global & Tools Globais de Criação pelo Chat:**
  - Barra de navegação global com indicador de rota ativa adicionada em `WorkspaceHeader` (`Início`, `API Studio`, `DataSets`, `Dashboards`, `HITL & Auditoria`, `Automações`).
  - Tools server-side globais no Mastra (`src/mastra/tools/studio-builder-tools.ts`: `create-dashboard`, `add-widget-to-dashboard`, `create-automation`) permitindo criar dashboards, widgets e workflows pelo chat a partir de qualquer tela.
