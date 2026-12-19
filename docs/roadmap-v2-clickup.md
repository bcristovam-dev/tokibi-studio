# Roadmap V2 — Planejamento de Cards para o ClickUp (Fases 6 e 7)

> **Status:** Em standby para criação no ClickUp assim que a cota diária do MCP (`100/100`) renovar.  
> **Espaço ClickUp:** `Tokibi Studio` (ID: `901314692547`)

---

## Pendências de Sincronização da V1 (Fases 0 a 5 — Já Implementadas)

Antes de criar as Fases 6 e 7, sincronizar no ClickUp:
1. **Fase 0 (`901329290394`):**
   - Criar card `0.3.1 Conexao OAuth2 ChatGPT (Assinatura) + Seletor de Modelos` (tags: `oauth`, `llm`, `chatgpt`, `mastra`, prioridade: `urgent`, status: `concluido`) com 4 sub-tarefas.
   - Mover `0.4` (`86akw2caz`) e `0.5` (`86akw2cb0`) + sub-tarefas para `concluido`.
2. **Fases 1 a 5:**
   - Mover todos os cards e sub-tarefas das Fases 1, 2, 3, 4 e 5 para `concluido`.

---

## Lista Nova: `Fase 6 — CopilotKit Avançado, Generative UI Rica & CoAgents`

### Card `6.1` — Generative UI Rica no Chat com Botão "Fixar no Dashboard"
- **Prioridade:** `urgent` | **Tags:** `copilotkit`, `generative-ui`, `ag-ui`, `frontend`
- **Descrição:** Renderizar resultados de chamadas de ferramentas (`dataset_read_*`, `get-workspace-summary`, `create-dashboard`) diretamente como componentes visuais interativos (KPI Cards, mini-gráficos e mini-tabelas) dentro das mensagens do chat, com botão **"Fixar no Dashboard"** em 1 clique.
- **Critérios de aceite:**
  - `useRenderToolCall` / renderizadores Generative UI ativos para consultas de DataSets e criação de recursos
  - Botão "Fixar no Dashboard" persiste o widget no dashboard ativo via `/api/dashboards/[id]/widgets`
  - Cobertura de testes unitários para o mapeamento de tool result → widget
- **Sub-tarefas:**
  1. `Criar renderizadores Generative UI para dataset_read_* (KPI, mini-tabela e resumo)`
  2. `Adicionar botao "Fixar no Dashboard" nos cards renderizados no chat`
  3. `Criar card visual clicavel no chat para dashboards e automacoes recem-criados`

### Card `6.2` — CoAgents no Chat (Execução e Progresso de Workflows Inline)
- **Prioridade:** `high` | **Tags:** `copilotkit`, `coagents`, `mastra`, `automations`
- **Descrição:** Permitir disparar automações multi-etapas diretamente pelo chat e renderizar o stepper de progresso ao vivo (`pending` → `running` → `succeeded`/`failed`) inline na conversa via `useCoAgentStateRender` / streaming.
- **Critérios de aceite:**
  - Tool global `run-automation` disponível no `tokibiAssistant`
  - Stepper de progresso renderizado ao vivo dentro da bolha do chat
  - Registro persistido em `automation_runs` e `audit_logs`
- **Sub-tarefas:**
  1. `Criar tool run-automation no Mastra vinculada ao runner multi-etapas`
  2. `Implementar componente de progresso CoAgents inline no chat`
  3. `Validar execucao de workflow pelo chat com AIMock (sucesso e Chaos 500)`

### Card `6.3` — Sugestões Contextuais Inteligentes e Navegação Guiada pelo Agente
- **Prioridade:** `high` | **Tags:** `copilotkit`, `ux`, `frontend`
- **Descrição:** Adicionar sugestões contextuais dinâmicas (`useCopilotChatSuggestions`) adaptadas à rota atual (`API Studio`, `DataSets`, `Dashboards`, `Auditoria`, `Automações`) e ação de navegação guiada (`navigateTo`) para levar o usuário automaticamente ao recurso criado.
- **Critérios de aceite:**
  - Chips de sugestão mudam automaticamente conforme a página aberta
  - Agente consegue navegar para `/api-studio`, `/datasets`, `/dashboards`, `/audit` e `/automations` com feedback claro
- **Sub-tarefas:**
  1. `Configurar useCopilotChatSuggestions contextual por modulo`
  2. `Implementar acao CopilotKit navigateTo integrada ao Next.js Router`
  3. `Adicionar CopilotSidebar persistente no shell autenticado global`

### Card `6.4` — Assistente de IA no API Studio e Auto-Semântica nos DataSets
- **Prioridade:** `normal` | **Tags:** `ai`, `api-studio`, `datasets`, `openapi`
- **Descrição:** Adicionar importador **OpenAPI / Swagger 3.0** (importando múltiplos endpoints `GET`/`POST` de uma vez) no API Studio e botão **"Preencher Camada Semântica com IA"** nos DataSets para gerar nomes amigáveis, tipos semânticos e descrições de negócio automaticamente.
- **Critérios de aceite:**
  - Importação de spec OpenAPI 3.0 (JSON) criando conexões em lote no workspace
  - Botão de auto-preenchimento semântico usando o provedor LLM ativo (ou fallback heurístico)
  - Testes unitários para o parser OpenAPI 3.0
- **Sub-tarefas:**
  1. `Implementar parser OpenAPI 3.0 e rota de importacao em lote`
  2. `Criar UI de importacao OpenAPI no /api-studio`
  3. `Implementar geracao automatica de camada semantica com IA no /datasets`

---

## Lista Nova: `Fase 7 — Multi-Provedor LLM, Memória Persistente & Experiência Pro`

### Card `7.1` — Seletor Multi-Provedor de LLM na UI (ChatGPT OAuth, Gemini, OpenAI, OpenRouter, AIMock)
- **Prioridade:** `urgent` | **Tags:** `llm`, `gemini`, `oauth`, `vault`, `settings`
- **Descrição:** Criar tela de **Configurações de IA do Workspace** (`/settings`) permitindo alternar em 1 clique entre **ChatGPT OAuth**, **Google Gemini (`@ai-sdk/google`)**, **OpenAI API Key**, **OpenRouter** e **AIMock Offline**, salvando chaves cifradas em **AES-256-GCM** no Cofre do workspace.
- **Critérios de aceite:**
  - `@ai-sdk/google` integrado em `src/mastra/model.ts`
  - Chaves de API cifradas em AES-256-GCM vinculadas ao workspace (nunca expostas no frontend)
  - Troca de provedor e modelo refletida imediatamente no `Tokibi Assistant`
- **Sub-tarefas:**
  1. `Instalar @ai-sdk/google e expandir model.ts para roteamento multi-provedor`
  2. `Criar API e persistencia cifrada de configuracao LLM por workspace`
  3. `Criar tela /settings com seletor de provedor, modelo e teste de conexao`

### Card `7.2` — Memória Persistente de Conversas do Mastra no PostgreSQL
- **Prioridade:** `high` | **Tags:** `mastra`, `database`, `postgres`, `memory`
- **Descrição:** Substituir o `InMemoryStore` padrão do Mastra por armazenamento persistente no PostgreSQL (`@mastra/pg`) com isolamento por `workspace_id` / `userId`, permitindo manter histórico de threads entre reloads e reinícios.
- **Critérios de aceite:**
  - Storage PostgreSQL configurado na instância `src/mastra/index.ts` (eliminando aviso de `InMemoryStore`)
  - Histórico de conversas preservado após recarregar a página ou reiniciar o servidor
  - Isolamento estrito de threads por workspace/usuário
- **Sub-tarefas:**
  1. `Configurar @mastra/pg conectado ao DATABASE_URL existente`
  2. `Vincular threadId e resourceId ao workspace e usuario autenticado`
  3. `Validar persistencia de historico entre reinicios do servidor`

### Card `7.3` — Dashboards Pro: Cross-Filtering, Drag-and-Drop e Exportação CSV
- **Prioridade:** `normal` | **Tags:** `dashboards`, `ux`, `widgets`
- **Descrição:** Evoluir o Canvas de Dashboards com **cross-filtering** (clicar em uma barra/fatia filtra automaticamente os demais widgets), reordenação **drag-and-drop** dos widgets persistida em `widgets.position`, e exportação de tabelas/DataSets para **CSV**.
- **Critérios de aceite:**
  - Clique em categoria de gráfico aplica filtro global reativo no canvas
  - Reordenação de widgets persistida no PostgreSQL
  - Download de CSV limpo (UTF-8 com BOM para Excel) nas tabelas
- **Sub-tarefas:**
  1. `Implementar cross-filtering interativo nos widgets BarChart e PieChart`
  2. `Adicionar reordenacao drag-and-drop de widgets com persistencia no banco`
  3. `Implementar exportacao CSV na DataTableWidget e no preview de DataSets`

### Card `7.4` — Dark Mode, Variáveis de Ambiente por Workspace e Polish Visual SaaS
- **Prioridade:** `low` | **Tags:** `ui`, `dark-mode`, `dx`, `api-studio`
- **Descrição:** Ativar alternador de tema **Light / Dark** (usando os tokens `.dark` já preparados em `globals.css`), adicionar variáveis de ambiente por workspace (`{{BASE_URL}}`, `{{ENV}}`) no API Studio e revisar responsividade mobile/desktop.
- **Critérios de aceite:**
  - Toggle Light/Dark persistido no navegador sem flicker
  - Interpolação de variáveis de workspace em URLs e headers no Proxy
  - Verificação completa de `typecheck`, `lint`, `build` e suíte Vitest
- **Sub-tarefas:**
  1. `Criar ThemeProvider e botao de alternancia Light/Dark no WorkspaceHeader`
  2. `Implementar variaveis de ambiente por workspace no API Studio e Proxy`
  3. `Revisar polish visual, acessibilidade e cobertura de testes E2E`

---

## Lista Nova: `Fase 8 & 9 — Produção V3, Command Center Visual & CI`

### Card `8.1` — Cron Scheduler Real & Retry Automático
- **Prioridade:** `high` | **Tags:** `cron`, `automations`, `backend`
- **Status técnico:** Concluído (`src/server/automations/cron-scheduler.ts` + `POST /api/automations/tick`)

### Card `8.2` — Etapa de Notificação (`notify`) para Discord, Slack e Webhooks
- **Prioridade:** `high` | **Tags:** `automations`, `webhooks`, `notify`
- **Status técnico:** Concluído (`src/mastra/workflows/runner.ts` + botão `+ Notificar` em `/automations`)

### Card `8.3` — Colunas Calculadas Seguras em DataSets
- **Prioridade:** `normal` | **Tags:** `datasets`, `analytics`, `security`
- **Status técnico:** Concluído (`src/lib/computed-columns.ts` sem `eval` + `dataset.service.ts`)

### Card `8.4` — RBAC Real & Compartilhamento Somente-Leitura de Dashboards
- **Prioridade:** `high` | **Tags:** `rbac`, `security`, `dashboards`
- **Status técnico:** Concluído (`src/lib/rbac.ts`, `src/server/auth/share-token.ts`, `POST /api/dashboards/[id]/share`, `/share/[token]`)

### Card `9.2` — Gráficos Interativos Inline no Chat (Generative UI 2.0)
- **Prioridade:** `high` | **Tags:** `copilotkit`, `generative-ui`, `charts`
- **Status técnico:** Concluído (`DatasetResultCard` com alternância Gráfico/Tabela + Fixar no Dashboard)

### Card `9.3` — Galeria de Templates em 1 Clique & Redesign Command Center
- **Prioridade:** `high` | **Tags:** `ux`, `templates`, `redesign`
- **Status técnico:** Concluído (`src/server/templates/blueprints.ts`, `POST /api/templates/install`, `CommandCenterClient` na Home)

### Card `9.4` — GitHub Actions CI & Suíte de Regressão V3
- **Prioridade:** `normal` | **Tags:** `ci`, `testing`, `vitest`
- **Status técnico:** Concluído (`.github/workflows/ci.yml` + `tests/unit/phase8-9-production-v3.test.ts` — 44/44 testes verdes)
