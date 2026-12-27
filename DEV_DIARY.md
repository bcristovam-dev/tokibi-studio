# Diário de Desenvolvimento (DEV_DIARY) — Tokibi Studio

Registro cronológico de decisões técnicas, aprendizados, obstáculos encontrados e soluções aplicadas durante o desenvolvimento.

---

## 2026-12-27 — Versão 0.2.0: assistente pessoal e repositório público

### O que fizemos
- **Memória pessoal:** tabela `assistant_memories`, tools `remember-fact` e `forget-fact`, rotas `/api/memories` e tela `/memory`.
- **Automações:** agendador em `src/instrumentation.ts`, pausa para aprovação e retomada em `src/mastra/workflows/runner.ts`, e IA do workspace em `src/server/llm/workflow-llm.ts`.
- **Repositório:** README, licença proprietária, políticas, Dependabot, CodeQL, Gitleaks e CI com PostgreSQL. Versionamento adaptado do Tokibi Desktop.

### Decisões
- A memória usa tabela própria em vez do `@mastra/memory`. O pacote não pôde ser instalado nesta sessão, sem acesso ao npm, e a tabela já permite ver, corrigir e apagar. O histórico de conversas continua sem persistência.
- A aprovação guarda um hash do destino. Se a conexão mudar depois do pedido, a escrita é recusada.

### Verificações
- `tsc --noEmit` e ESLint sem erros.
- Testes executados fora do Vitest, com um executor compatível sobre `node:test`, porque os binários instalados são do Windows. Os de integração rodaram em um PostgreSQL 16 temporário, com as duas migrations aplicadas.
- `npm run build` concluído no Windows.
- `npm test` no Windows, com o Docker desligado: os testes sem banco passaram, exceto `phase10-personal-assistant.test.ts`, que não carregava o `.env`. Corrigido com `dotenv/config`.
- **Pendentes:** `npm test` com o PostgreSQL ligado, o app no navegador e os workflows no GitHub.

---

## 2026-12-17 — Fundação (Fase 0 Completa: Cards `0.1`, `0.2`, `0.3`, `0.3.1`, `0.4` e `0.5`)

### O que fizemos
1. **Arquitetura & DER (`0.1`):**
   - Consolidamos a arquitetura modular fullstack em TypeScript e validamos o **Drizzle ORM** como ORM oficial (schema TS nativo, `jsonb().$type<T>()`, integração direta com Zod).
   - Modelamos as 9 entidades principais (`users`, `workspaces`, `api_connections`, `api_credentials`, `datasets`, `dashboards`, `widgets`, `automations`, `audit_logs`) + 2 tabelas de suporte (`workspace_members` e `automation_runs`).
2. **Setup Base & Banco (`0.2`):**
   - Inicializamos Next.js 16.5.3 + Tailwind v4 + shadcn/ui + ESLint 9 + Prettier + Drizzle ORM com `npm`.
   - Subimos o PostgreSQL 16 via Docker Desktop (`docker/docker-compose.yml`, porta `5433`), aplicamos a migration inicial e rodamos o seed idempotente.
   - Validamos `/` (`HTTP 200`) e `/api/health` (`database: connected`).
3. **CopilotKit + Mastra + AG-UI (`0.3`):**
   - Integramos `@mastra/core@1.90.0` + `@ag-ui/mastra@2.1.1` + `@copilotkit/runtime@1.93.0`.
   - Validamos o handshake AG-UI `POST /api/copilotkit` (`{"method":"info"}`) confirmando `tokibiAssistant`, SSE streaming, tools e `humanInTheLoop` ativos.
4. **OAuth2 ChatGPT por Assinatura (`0.3.1`):**
   - Alinhamos a preferência de usar a conta ChatGPT via autorização no navegador, seguindo o padrão oficial **OpenAI Dynamic Agent Client OAuth2 + PKCE** (`dynamic_agent_client`, `chatgpt.tokens.use.direct`, `127.0.0.1`) já utilizado no `tokibi-agents`.
   - Implementamos armazenamento local cifrado com AES-256-GCM (`TOKIBI_VAULT_KEY`), catálogo dinâmico de modelos, injeção no `RequestContext` do Mastra (Responses API com `store: false`) e barra de conexão na UI.
5. **AIMock & Chaos Testing (`0.4`):**
   - Instalamos `@copilotkit/aimock` + `vitest`, criamos `tests/aimock/scenarios.ts` e `tests/aimock/server.ts` (`npm run aimock`) e validamos 6 testes automatizados em `tests/integration/aimock.test.ts` (saudação, tool call `getWorkspaceSummaryTool`, simulação HITL, `nextRequestError(500)`, fixture `429` e `setChaos({ dropRate: 1.0 })`).
6. **Autenticação & Isolamento Multi-Tenant (`0.5`):**
   - Implementamos autenticação local (`scrypt` + JWT HS256 `httpOnly`), rotas `/api/auth/*` e `/api/workspaces/*`, tela `/login`, `WorkspaceHeader` com switcher/criação de workspace e isolamento estrito por `activeWorkspaceId` no `RequestContext` do Mastra e `getWorkspaceSummaryTool`.
   - Validamos 9/9 testes automatizados (AIMock + isolamento cross-workspace com bloqueio 403 no PostgreSQL).

### Obstáculos e Soluções
- **ESLint 9 + `eslint-config-next@16`:** `FlatCompat` gerou erro de referência circular; resolvido importando diretamente `nextVitals` e `nextTs` no formato flat config nativo.
- **Regra React 19 (`react-hooks/set-state-in-effect`):** `setState` síncrono dentro de `useEffect` no `ChatGPTConnectBar` foi refatorado para dentro do callback assíncrono de carregamento.
- **Cota MCP do ClickUp:** atingimos o limite diário de `100/100` chamadas após criar toda a trilha do projeto; sincronização do `0.3.1` e `0.4` ficou agendada no `HANDOFF.md` para amanhã.

### Próximos Passos
- Sincronizar cards `0.3.1`, `0.4`, `0.5`, `Fase 1`, `Fase 2`, `Fase 3`, `Fase 4` e `Fase 5` no ClickUp assim que a cota diária do MCP renovar.
- Revisão final e merge da branch `bcristovam-dev` → `main` após testes manuais completos.

---

## 2026-12-17 — Fase 5: Automações Multi-Etapas, CoAgents SSE & Chaos Testing

### O que fizemos
- Implementamos o motor de workflows multi-etapas (`src/mastra/workflows/runner.ts`), o serviço `automation.service.ts` (validação cron + webhooks SHA-256), o endpoint SSE `/api/automations/[id]/run` e o receptor `/api/webhooks/[id]`.
- Entregamos a tela `/automations` com construtor de etapas, painel de progresso em tempo real (CoAgents Stream) e histórico de execuções (`automation_runs`).
- Validamos toda a plataforma com a suíte de testes de integração + Chaos Testing via AIMock (`tests/integration/phase5-automations-chaos.test.ts`).

---

## 2026-12-17 — Fase 4: Ferramenta Interna, HITL & Auditoria Imutável

### O que fizemos
- Implementamos o Audit Logger append-only (`src/server/audit/audit-logger.ts`) com redaction recursivo e o executor HITL (`src/server/services/hitl.service.ts` + `/api/hitl/execute` + `/api/audit`).
- Criamos o `ApprovalCard` editável e integramos nos botões de ação das Tabelas de Dashboards, no chat CopilotKit (`proposeWriteAction` via `renderAndWaitForResponse`) e na central `/audit`.

---

## 2026-12-17 — Fase 3: Construtor de Dashboards com Generative UI (CopilotKit + AG-UI)

### O que fizemos
- Implementamos o motor de analytics (`src/lib/dashboard-analytics.ts`) e o CRUD completo de dashboards e widgets (`dashboard.service.ts` + `/api/dashboards/*`).
- Criamos os 5 widgets responsivos em `src/components/widgets/` (`kpi`, `bar_chart`, `line_chart`, `pie_chart`, `data_table`) + `WidgetRenderer` em grid de 12 colunas.
- Entregamos o **Construtor de Dashboards** em `/dashboards` com **AG-UI Shared State**, barra de filtros globais e ações Generative UI (`addDashboardWidget`, `setDashboardFilter`, `removeDashboardWidget`) via CopilotKit.

---

## 2026-12-17 — Fase 2: DataSets, Camada Semântica & Dynamic Tool Registry

### O que fizemos
- Implementamos o extrator tabular (`tabular-extractor.ts`) e o serviço multi-tenant `dataset.service.ts` com cache TTL no PostgreSQL.
- Criamos o **Dynamic Tool Registry** (`src/mastra/tools/dynamic-registry.ts`) separando Read Tools (`dataset_read_*`) de Write Tools (`api_write_*` com `requireApproval: true`) e integramos dinamicamente no `tokibiAssistant` via `RequestContext`.
- Construímos as rotas `/api/datasets/*` e `/api/tools/registry` e a tela `/datasets` (camada semântica editável, preview tabular com indicador `CACHE HIT/MISS` e catálogo de tools).

---

## 2026-12-17 — Fase 1: API Studio, Proxy Anti-SSRF & Cofre AES-256-GCM

### O que fizemos
- Implementamos o Cofre de Credenciais AES-256-GCM (`src/server/vault/crypto.ts` e `credential-resolver.ts`) e o serviço multi-tenant `credential.service.ts`.
- Construímos o Proxy HTTP Anti-SSRF (`src/server/proxy/ssrf-guard.ts` e `http-client.ts`) com resolução DNS, bloqueio IPv4/IPv6 privados e metadata de cloud, proteção contra redirects, timeout configurável e limite de 5 MB.
- Criamos a inferência automática de JSON Schema + detecção de caminhos tabulares (`schema-inference.ts`) e o parser `cURL` (`src/lib/curl-parser.ts`).
- Entregamos a tela completa do **API Studio** em `/api-studio` com atalho direto na Home e validamos 15/15 testes automatizados (`npm test`).
