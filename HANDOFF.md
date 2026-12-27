# HANDOFF — Tokibi Studio

> Última atualização: 2026-12-27 — versão 0.2.0 em desenvolvimento  
> Workspace: `H:\.Projetos\tokibi-studio`  
> Gerenciador de pacotes preferencial: `npm`

---

## 0. Próximos passos

**Antes de usar a 0.2.0:** `npm run db:migrate`, `npm test`, `npm run build` e uma conferência no navegador das telas Memória e Automações. O que já foi verificado está no [`DEV_DIARY.md`](./DEV_DIARY.md).

**Direção:** o Studio é o assistente pessoal da família Tokibi.

1. ~~Base e memória pessoal~~ (0.2.0)
2. Histórico de conversas com `@mastra/memory`
3. Dia a dia: tarefas, lembretes e resumo diário
4. Mídia: imagem e vídeo pelo chat, com Higgsfield, open-motion ou muse4ai
5. Equipe de agentes especializados
6. Integração com o Tokibi Desktop ([`docs/ecossistema-tokibi.md`](./docs/ecossistema-tokibi.md))

---

## 1. Estado Atual do Projeto (Fase 0 — Fundação, Arquitetura & Setup)

| Card | Título | Estado Técnico | Estado no ClickUp |
| :--- | :--- | :--- | :--- |
| `0.1` | Arquitetura e Modelagem Inicial do Banco de Dados | Concluído (`docs/`) | Concluído |
| `0.2` | Setup do Projeto Next.js, Postgres e ORM | Concluído (Docker PG 16 + Drizzle 11 tabelas + seed) | Concluído |
| `0.3` | Integração Base CopilotKit + Mastra (AG-UI) | Concluído (`/api/copilotkit`, `tokibiAssistant`, Shared State) | Concluído |
| `0.3.1` | Conexão OAuth2 ChatGPT (Assinatura) + Seletor de Modelos | Concluído (OAuth2/PKCE + AES-256-GCM + `RequestContext`) | **Pendente criar/atualizar no ClickUp** |
| `0.4` | Setup do AIMock para Desenvolvimento Local e Testes | Concluído (`@copilotkit/aimock` + Vitest + 6 testes verdes) | **Pendente atualizar no ClickUp** |
| `0.5` | Autenticação e Isolamento por Workspace | Concluído (`scrypt` + JWT `httpOnly` + `/login` + Workspace Switcher + 9 testes verdes) | **Pendente atualizar no ClickUp** |
| `Fase 1` | API Studio, Proxy Anti-SSRF, Cofre AES-256-GCM e Schema Inference | Concluído (`/api-studio`, `/api/proxy`, `/api/credentials`, `/api/connections` + 15/15 testes verdes) | **Pendente atualizar no ClickUp** |
| `Fase 2` | DataSets Tabulares, Camada Semântica, Cache TTL e Dynamic Tool Registry | Concluído (`/datasets`, `/api/datasets/*`, `/api/tools/registry`, Mastra Dynamic Tools Read vs. Write) | **Pendente atualizar no ClickUp** |
| `Fase 3` | Construtor de Dashboards com Generative UI (CopilotKit + AG-UI + Widgets) | Concluído (`/dashboards`, `/api/dashboards/*`, KPI/Bar/Line/Pie/Table + `useCopilotAction`) | **Pendente atualizar no ClickUp** |
| `Fase 4` | Ferramenta Interna, HITL com Cards Editáveis e Auditoria Imutável | Concluído (`/audit`, `/api/hitl/execute`, `/api/audit`, `ApprovalCard` em Tabelas e Chat HITL) | **Pendente atualizar no ClickUp** |
| `Fase 5` | Automações Multi-Etapas (Workflows, CoAgents SSE, Cron/Webhook & Chaos AIMock) | Concluído (`/automations`, `/api/automations/*`, `/api/webhooks/[id]`, `runner.ts` + testes Chaos) | **Pendente atualizar no ClickUp** |
| `Fase 6` | CopilotKit Avançado, Generative UI Rica, CoAgents no Chat, OpenAPI 3.0 & Auto-Semântica | Concluído (`GlobalCopilotShell`, `useRenderToolCall`, `useDefaultTool`, `run-automation`, `navigateTo`, OpenAPI import, Auto-Semântica + 36/36 testes verdes) | **Standby (criar no ClickUp via `docs/roadmap-v2-clickup.md`)** |
| `Fase 7` | Multi-Provider LLM (Gemini/OpenAI/OpenRouter/AIMock), Memória Postgres (`@mastra/pg`), Dashboard Pro (Cross-Filter/DnD/CSV), Dark Mode & Env Vars | Concluído (`/settings`, `/api/settings/*`, `@ai-sdk/google`, `@mastra/pg`, Cross-Filter, DnD, CSV, Dark Mode) | **Standby (criar no ClickUp via `docs/roadmap-v2-clickup.md`)** |
| `Fase 8 & 9` | Cron Scheduler Real, Etapa `notify` (Discord/Slack), Colunas Calculadas, RBAC + Share Links (`/share/[token]`), Gráficos Inline no Chat, Templates 1-Clique, Redesign Command Center & GitHub Actions CI | Concluído (`/api/automations/tick`, `/api/dashboards/[id]/share`, `/share/[token]`, `/api/templates/install`, `CommandCenterClient`, `.github/workflows/ci.yml` + 44/44 testes verdes) | **Standby (criar no ClickUp)** |

---

## 2. Como Subir o Ambiente Local

1. **Subir o PostgreSQL (Docker Desktop ligado):**
   ```bash
   npm run db:up
   ```
2. **Aplicar migrations e seed (caso seja um ambiente novo):**
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
3. **Subir a aplicação Next.js:**
   ```bash
   npm run dev
   ```
4. **Acessar o Tokibi Studio (obrigatório `127.0.0.1` para OAuth ChatGPT):**
   - `http://127.0.0.1:3000` (redireciona para `/login` se não autenticado)
   - Conta demo do seed: `dev@tokibi.studio` / `tokibi123`
   - Healthcheck: `http://127.0.0.1:3000/api/health`
   - Runtime AG-UI: `http://127.0.0.1:3000/api/copilotkit`
5. **Desenvolvimento offline e testes com AIMock:**
   ```bash
   npm run aimock   # sobe servidor OpenAI-compatible em http://127.0.0.1:4010/v1
   npm test         # executa suíte Vitest (cenários determinísticos + Chaos Testing)
   ```

---

## 3. Decisões Técnicas Importantes

- **Next.js 16 + Tailwind CSS v4 + shadcn/ui + TypeScript `strict: true` (`noUncheckedIndexedAccess: true`)**.
- **PostgreSQL 16** via `docker/docker-compose.yml` na porta `5433` + **Drizzle ORM** (`src/db/schema/*`, migration inicial em `src/db/migrations/0000_charming_thaddeus_ross.sql`).
- **CopilotKit `1.93.0` + `@ag-ui/mastra` `2.1.1` + `@mastra/core` `1.90.0`**:
  - `next.config.ts` usa `serverExternalPackages: ["@mastra/*"]`.
  - O endpoint `/api/copilotkit` injeta `chatgptAccessToken` e `chatgptModel` no `RequestContext` do Mastra quando há sessão OAuth ativa, usando a **Responses API** com `store: false`.
  - Sem sessão OAuth, o modelo faz fallback automático para `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` (compatível com **AIMock**, OpenAI, OpenRouter ou Ollama).
- **Segurança de Credenciais OAuth:** salvas em `.tokibi/chatgpt/` (ignorado no `.gitignore`) cifradas em **AES-256-GCM** com `TOKIBI_VAULT_KEY`.

---

## 4. Pendências de Sincronização no ClickUp (para amanhã)

A cota diária do MCP do ClickUp (`100/100`) foi atingida em 2026-12-17. Assim que renovar, sincronizar na lista **Fase 0 — Fundação, Arquitetura & Setup** (`901329290394`):
1. Criar card **`0.3.1 Conexao OAuth2 ChatGPT (Assinatura) + Seletor de Modelos`** (tags: `oauth`, `llm`, `chatgpt`, `mastra`, prioridade: urgente, status: `em revisao` ou `concluido` após validação) com as 4 sub-tarefas:
   - `Implementar armazenamento cifrado AES-256-GCM e sessao OAuth2 + PKCE com validacao JWKS`
   - `Criar rotas /auth/chatgpt, /auth/callback e /api/llm/chatgpt/models com protecao loopback 127.0.0.1`
   - `Integrar token OAuth e modelo selecionado no RequestContext do Mastra e /api/copilotkit`
   - `Criar barra de conexao ChatGPT e seletor de modelos na interface`
2. Mover o card **`0.4 Setup do AIMock para Desenvolvimento Local e Testes`** (`86akw2caz`) e suas sub-tarefas para **Concluído**.
3. Mover o card **`0.5 Autenticacao e Isolamento por Workspace`** (`86akw2cb0`) e suas sub-tarefas para **Concluído** (Fase 0 100% fechada!).
4. Atualizar os cards da **Fase 1 (API Studio, Proxy Anti-SSRF, Cofre AES-256-GCM, Inferência de Schema e Importador cURL)** para **Em Revisão / Concluído**.
5. Atualizar os cards da **Fase 2 (DataSets, Camada Semântica, Cache TTL e Dynamic Tool Registry)** para **Em Revisão / Concluído**.
6. Atualizar os cards da **Fase 3 (Construtor de Dashboards, Widgets e Generative UI com AG-UI)** para **Em Revisão / Concluído**.
7. Atualizar os cards da **Fase 4 (HITL com Cards Editáveis, Ações nas Tabelas e Auditoria Imutável)** para **Em Revisão / Concluído**.
8. Atualizar os cards da **Fase 5 (Automações Multi-Etapas, CoAgents SSE, Cron/Webhook e Chaos Testing com AIMock)** para **Concluído**.
9. Criar as listas da **V2** no espaço `Tokibi Studio` (`901314692547`) conforme [`docs/roadmap-v2-clickup.md`](./docs/roadmap-v2-clickup.md):
   - **Fase 6 — CopilotKit Avançado, Generative UI Rica & CoAgents** (4 cards, 12 sub-tarefas — **já implementada, marcar como Concluído**).
   - **Fase 7 — Multi-Provedor LLM, Memória Persistente & Experiência Pro** (4 cards, 12 sub-tarefas — **já implementada, marcar como Concluído**).
