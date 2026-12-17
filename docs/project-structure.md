# Estrutura de Pastas e Convenções — Tokibi Studio

Este documento define a organização oficial de diretórios, fronteiras de responsabilidade entre módulos e convenções de código do **Tokibi Studio**.

---

## 1. Estrutura Completa de Pastas

```text
tokibi-studio/
├── docs/                                # Documentação oficial de arquitetura, DER e guias
│   ├── README.md
│   ├── architecture.md
│   ├── database-schema.md
│   └── project-structure.md
│
├── docker/                              # Infraestrutura local de desenvolvimento
│   └── docker-compose.yml               # PostgreSQL (+ extensões/init scripts)
│
├── public/                              # Assets estáticos (ícones, logos, fontes)
│
├── src/
│   ├── app/                             # Next.js App Router (rotas, layouts e API routes)
│   │   ├── (auth)/                      # Rotas públicas de autenticação (login, signup)
│   │   │   ├── login/page.tsx
│   │   │   └── layout.tsx
│   │   ├── (workspace)/                 # Shell autenticado da plataforma
│   │   │   ├── layout.tsx               # Sidebar, Topbar, CopilotKit Provider
│   │   │   ├── page.tsx                 # Visão geral / Home do workspace
│   │   │   ├── api-studio/              # Cadastro e teste de APIs + Cofre de credenciais
│   │   │   │   ├── page.tsx
│   │   │   │   └── [connectionId]/page.tsx
│   │   │   ├── datasets/                # DataSets tabulares, camada semântica e cache
│   │   │   │   ├── page.tsx
│   │   │   │   └── [datasetId]/page.tsx
│   │   │   ├── dashboards/              # Construtor de dashboards + Generative UI
│   │   │   │   ├── page.tsx
│   │   │   │   └── [dashboardId]/page.tsx
│   │   │   ├── automations/             # Workflows Mastra, triggers e monitor CoAgents
│   │   │   │   ├── page.tsx
│   │   │   │   └── [automationId]/page.tsx
│   │   │   ├── audit/                   # Trilha de auditoria e histórico HITL
│   │   │   │   └── page.tsx
│   │   │   └── settings/                # Workspace, membros, credenciais e preferências
│   │   │       └── page.tsx
│   │   ├── api/                         # Route Handlers (Next.js Server)
│   │   │   ├── copilotkit/route.ts      # CopilotKit Runtime <-> Mastra Agents (AG-UI)
│   │   │   ├── proxy/route.ts           # Proxy HTTP seguro anti-SSRF para o API Studio
│   │   │   ├── webhooks/[id]/route.ts   # Recepção de webhooks para Automações
│   │   │   └── health/route.ts          # Healthcheck (app + Postgres)
│   │   ├── layout.tsx                   # Root layout (theme, fonts, providers globais)
│   │   └── globals.css                  # Tailwind CSS + tokens shadcn/ui
│   │
│   ├── components/                      # Componentes React (client e server UI)
│   │   ├── ui/                          # Primitivos shadcn/ui (button, dialog, table, etc.)
│   │   ├── layout/                      # AppShell, Sidebar, WorkspaceSwitcher, Header
│   │   ├── api-studio/                  # RequestBuilder, ResponseViewer, ImportCurlModal, VaultPicker
│   │   ├── datasets/                    # SchemaTreeViewer, SemanticColumnEditor, CacheBadge
│   │   ├── canvas/                      # DashboardCanvas, GridItem, FilterBar, CanvasToolbar
│   │   ├── widgets/                     # Widgets renderizáveis no canvas e via Generative UI
│   │   │   ├── kpi-card.tsx
│   │   │   ├── line-chart-widget.tsx
│   │   │   ├── bar-chart-widget.tsx
│   │   │   ├── pie-chart-widget.tsx
│   │   │   ├── data-table-widget.tsx    # Inclui botões de ação conectados ao fluxo HITL
│   │   │   └── widget-renderer.tsx      # Dispatcher tipado por widget_type
│   │   ├── hitl/                        # Cards de Aprovação Humana (editáveis + diff/payload)
│   │   │   ├── approval-card.tsx
│   │   │   └── payload-editor.tsx
│   │   └── automations/                 # StepProgressPanel (CoAgents), TriggerConfigForm
│   │
│   ├── lib/                             # Integrações e utilitários compartilhados
│   │   ├── copilotkit/                  # Camada CopilotKit + AG-UI
│   │   │   ├── provider.tsx             # Wrapper <CopilotKit> configurado por workspace
│   │   │   ├── shared-state.ts          # Tipos e schemas Zod do Shared State (AG-UI)
│   │   │   ├── generative-ui.tsx        # Registro de renderizadores Generative UI & HITL
│   │   │   └── hooks.ts                 # Hooks customizados (useDashboardAgentState, etc.)
│   │   ├── env.ts                       # Validação de variáveis de ambiente com Zod
│   │   ├── utils.ts                     # Helpers puros (cn, formatadores, datas)
│   │   └── errors.ts                    # Classes de erro de domínio (AppError, SsrfError, etc.)
│   │
│   ├── mastra/                          # Backend de Agentes, Tools Dinâmicas e Workflows
│   │   ├── index.ts                     # Instância principal do Mastra
│   │   ├── agents/                      # Definições de agentes especializados
│   │   │   ├── dashboard-agent.ts       # Criação/edição de dashboards e filtros (AG-UI)
│   │   │   ├── api-assistant-agent.ts   # Importação de cURL/OpenAPI e debug de APIs
│   │   │   └── ops-agent.ts             # Execução de ações internas com HITL
│   │   ├── tools/                       # Motor de Tools Dinâmicas
│   │   │   ├── dynamic-registry.ts      # Compila DataSets (read) e APIs (write) em Tools Zod
│   │   │   ├── read-tool-factory.ts     # Fábrica de ferramentas de leitura (GET + cache)
│   │   │   ├── write-tool-factory.ts    # Fábrica de ferramentas de escrita (HITL + audit)
│   │   │   └── schema-to-zod.ts         # Converte JSON Schema / camada semântica em Zod
│   │   └── workflows/                   # Workflows multi-etapas (Fase 5)
│   │       ├── runner.ts                # Executor com emissão de progresso (CoAgents)
│   │       └── templates/               # Workflows base reutilizáveis
│   │
│   ├── server/                          # Código ESTRITAMENTE server-only (`import "server-only"`)
│   │   ├── proxy/                       # Motor de Proxy Seguro Anti-SSRF
│   │   │   ├── ssrf-guard.ts            # Validação de URL, resolução DNS e bloqueio de IPs privados
│   │   │   ├── http-client.ts           # Fetch com timeout, limite de bytes e redirect guard
│   │   │   └── index.ts
│   │   ├── vault/                       # Cofre de Credenciais
│   │   │   ├── crypto.ts                # AES-256-GCM (encrypt, decrypt, key validation)
│   │   │   ├── credential-resolver.ts   # Injeta Bearer, API Key, Basic ou OAuth2 nos headers/query
│   │   │   └── index.ts
│   │   ├── datasets/                    # Motor de DataSets
│   │   │   ├── schema-inference.ts      # Inferência automática de JSON Schema
│   │   │   ├── tabular-extractor.ts     # Extração via JSONPath para linhas/colunas
│   │   │   ├── cache.ts                 # Leitura/invalidação de cache com TTL
│   │   │   └── index.ts
│   │   ├── audit/                       # Trilha de Auditoria
│   │   │   ├── audit-logger.ts          # Escrita append-only + sanitização de segredos
│   │   │   └── index.ts
│   │   └── services/                    # Casos de uso por domínio (regras de negócio + RBAC)
│   │       ├── workspace.service.ts
│   │       ├── api-connection.service.ts
│   │       ├── credential.service.ts
│   │       ├── dataset.service.ts
│   │       ├── dashboard.service.ts
│   │       └── automation.service.ts
│   │
│   ├── db/                              # Camada de Banco de Dados (Drizzle ORM + PostgreSQL)
│   │   ├── index.ts                     # Pool/cliente Postgres + instância Drizzle
│   │   ├── schema/                      # Schemas modulares por entidade
│   │   │   ├── index.ts                 # Barrel export de todas as tabelas e relations
│   │   │   ├── users.ts
│   │   │   ├── workspaces.ts            # workspaces + workspace_members
│   │   │   ├── api-connections.ts
│   │   │   ├── api-credentials.ts
│   │   │   ├── datasets.ts
│   │   │   ├── dashboards.ts            # dashboards + widgets
│   │   │   ├── automations.ts           # automations + automation_runs
│   │   │   └── audit-logs.ts
│   │   ├── migrations/                  # Migrations SQL geradas pelo drizzle-kit
│   │   └── seed.ts                      # Dados iniciais para dev local
│   │
│   └── types/                           # Contratos TypeScript e DTOs compartilhados
│       ├── api-studio.ts
│       ├── dataset.ts
│       ├── dashboard.ts
│       ├── hitl.ts
│       └── automation.ts
│
├── tests/                               # Suíte completa de testes
│   ├── unit/                            # Testes unitários (ssrf-guard, crypto, schema-inference)
│   ├── integration/                     # Testes de serviços e queries Postgres
│   ├── e2e/                             # Fluxos ponta a ponta (Playwright)
│   └── aimock/                          # Cenários e fixtures com @copilotkit/aimock
│       ├── server.ts                    # Bootstrap do mock server LLM
│       ├── scenarios/                   # Respostas determinísticas (dashboard, HITL, workflows)
│       └── chaos/                       # Simulação de falhas, timeouts e payloads malformados
│
├── drizzle.config.ts                    # Configuração do drizzle-kit
├── next.config.ts
├── tailwind.config.ts
├── tsconfig.json
├── package.json
└── .env.example                         # Template de variáveis (sem valores reais)
```

---

## 2. Regras de Fronteira entre Camadas (Import Boundaries)

Para manter o monólito modular limpo e seguro, seguimos regras rígidas de dependência:

| Camada                  | Pode importar de                                                        | **NUNCA** pode importar de                            |
| :---------------------- | :---------------------------------------------------------------------- | :---------------------------------------------------- |
| `src/components/**`     | `src/components/ui`, `src/lib/copilotkit`, `src/lib/utils`, `src/types` | `src/server/**`, `src/db/**`, `src/mastra/**`         |
| `src/lib/copilotkit/**` | `src/types`, `src/components/widgets`, `src/components/hitl`            | `src/server/vault/**`, `src/db/**`                    |
| `src/mastra/**`         | `src/server/**`, `src/types`, `src/lib/errors`                          | `src/components/**`, `src/app/**`                     |
| `src/server/**`         | `src/db/**`, `src/types`, `src/lib/env`, `src/lib/errors`               | `src/components/**`, `src/app/**`                     |
| `src/db/**`             | `src/types` (somente tipos de colunas `jsonb`)                          | `src/server/**`, `src/mastra/**`, `src/components/**` |

> **Regra de ouro de segurança:** todo arquivo em `src/server/` e `src/db/` deve incluir `import "server-only";` no topo para garantir em tempo de build que nenhum segredo, driver Postgres ou chave do Vault vaze para o bundle do cliente.

---

## 3. Convenções de Código e Engenharia

### 3.1 Nomenclatura

- **Arquivos e pastas:** `kebab-case` (ex.: `ssrf-guard.ts`, `kpi-card.tsx`, `api-connections.ts`).
- **Componentes React:** `PascalCase` (ex.: `ApprovalCard`, `DashboardCanvas`).
- **Funções, variáveis e hooks:** `camelCase` (`useDashboardAgentState`, `inferJsonSchema`).
- **Constantes de ambiente e enums de protocolo:** `SCREAMING_SNAKE_CASE` (`TOKIBI_VAULT_KEY`, `SSRF_BLOCKED`).
- **Tabelas e colunas no PostgreSQL:** `snake_case` plural para tabelas (`api_connections`, `audit_logs`) e `snake_case` singular para colunas (`workspace_id`, `created_at`). No TypeScript (Drizzle), mapear propriedades para `camelCase`.

### 3.2 Tipagem, Validação e Erros

- TypeScript em modo `strict: true`, proibindo `any` implícito ou explícito (usar `unknown` + narrowing com Zod).
- Toda entrada externa (Route Handlers, Server Actions, Tools do Mastra e Webhooks) deve ser validada com **Zod** antes de tocar a camada de serviços.
- Erros de domínio devem usar subclasses de `AppError` (`code`, `httpStatus`, `safeMessage`, `details`) para nunca vazar stack traces ou segredos para o cliente ou para o LLM.

### 3.3 Commits e Fluxo no ClickUp

- Padrão **Conventional Commits**: `feat(api-studio): ...`, `fix(proxy): ...`, `docs(architecture): ...`, `test(aimock): ...`, `chore(setup): ...`.
- Cada card/sub-tarefa do ClickUp segue o ciclo: `backlog` → `em desenvolvimento` → `em revisao` → `concluido`.
