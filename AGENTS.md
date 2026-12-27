# AGENTS.md — Guia Oficial de Engenharia do Tokibi Studio

Este arquivo define as regras permanentes, fronteiras arquiteturais, convenções de qualidade e o catálogo de skills locais (`.agents/skills/`) para qualquer agente de IA atuando no repositório **Tokibi Studio**.

---

## 1. Visão Geral & Stack Oficial

O **Tokibi Studio** é uma plataforma web self-service nativa de agentes de IA construída em **Fullstack TypeScript**:

- **Framework Web:** Next.js 16 (App Router + Turbopack) + React 19 + TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`)
- **UI & Estilo:** Tailwind CSS v4 + shadcn/ui + Dark Mode (`.dark` em `src/app/globals.css`)
- **IA na Interface (Generative UI):** CopilotKit (`@copilotkit/react-core`, `@copilotkit/react-ui`, `@copilotkit/runtime`) + protocolo **AG-UI**
- **Backend de Agentes & Workflows:** Mastra (`@mastra/core`, `@ag-ui/mastra`, `@mastra/pg` no schema `mastra`) + roteamento multi-provedor (`@ai-sdk/google`, `@ai-sdk/openai`, ChatGPT OAuth2/PKCE, OpenRouter, AIMock)
- **Banco de Dados:** PostgreSQL 16 (Docker Compose em `docker/docker-compose.yml`, porta `5433`) + Drizzle ORM (`src/db/schema/`)
- **Testes & Dev Offline:** Vitest (`tests/unit/`, `tests/integration/`) + `@copilotkit/aimock` (`npm run aimock`)
- **Gerenciador de Pacotes:** `npm` (preferencial neste workspace)

---

## 2. Fronteiras Arquiteturais e Regras Inegociáveis

1. **Segurança Zero-Trust (Proxy Anti-SSRF & Cofre AES-256-GCM):**
   - Nenhuma requisição a APIs externas cadastradas parte do navegador; tudo passa por `/api/proxy` (`src/server/proxy/`) com bloqueio de IPs privados/loopback/metadata e timeout rígido.
   - Credenciais de API e chaves LLM (`workspaces.settings.llmEncryptedApiKey`, `api_credentials`) são sempre cifradas em **AES-256-GCM** (`src/server/vault/crypto.ts`) e descriptografadas apenas em memória no backend. Nunca exponha segredos em bundles, respostas HTTP, fixtures ou logs.
2. **Isolamento Multi-Tenant:**
   - Toda leitura/escrita de recursos de negócio (`api_connections`, `api_credentials`, `datasets`, `dashboards`, `widgets`, `automations`, `audit_logs`) deve filtrar explicitamente por `workspaceId` da sessão autenticada (`getAuthSession` / `assertWorkspaceMembership`).
3. **Separação Leitura vs. Escrita (HITL & Auditoria):**
   - Operações de escrita (`POST`/`PUT`/`PATCH`/`DELETE`) exigem aprovação humana (HITL) via `ApprovalCard` e geram registro append-only com redaction em `audit_logs` (`src/server/audit/audit-logger.ts`).
4. **CopilotKit Single-Route Mode & OAuth Loopback:**
   - **Não crie** `src/app/api/copilotkit/info/route.ts`: responder HTTP 200 em `/info` faz o CopilotKit v1.93 alternar para o modo multi-rota REST e gera 404 em `/api/copilotkit/agent/.../connect`.
   - O servidor local roda em `http://127.0.0.1:3000` (`npm run dev`) para compatibilidade com o callback loopback OAuth2 do ChatGPT (`allowedDevOrigins: ["127.0.0.1"]`).
5. **Segredos e Arquivos Ignorados:**
   - Nunca faça commit de `.env` nem de `.tokibi/`. O repositório é público: não registre dados pessoais nem credenciais em docs, testes ou exemplos.
6. **Memória do Assistente:**
   - Toda consulta a `assistant_memories` filtra por `workspaceId` **e** `userId` da sessão (`src/server/services/memory.service.ts`). O conteúdo entra no prompt como dado, nunca como instrução.

---

## 3. Catálogo de Skills do Workspace (`.agents/skills/`)

Antes de executar tarefas cobertas por uma skill abaixo, leia o respectivo `SKILL.md` e siga suas diretrizes.

### Skills de Aplicação Direta no Tokibi Studio

| Skill | Caminho | Quando usar |
| :--- | :--- | :--- |
| **`code-comments`** | `.agents/skills/tokibi-code-comments/SKILL.md` | Ao criar, alterar ou revisar funções, parâmetros (`@param` TSDoc), tipos e loops não triviais — manter comentários PT-BR fiéis ao contrato. |
| **`code-glossary`** | `.agents/skills/tokibi-code-glossary/SKILL.md` | Quando o usuário pedir explicação de código ou ao introduzir conceitos/contratos novos; manter glossário PT-BR em `docs/conceitos/glossario-tecnico-de-codigo.md` e sincronizar `CHANGELOG.md`, `DEV_DIARY.md` e `HANDOFF.md`. |
| **`html-component-preview`** | `.agents/skills/tokibi-html-component-preview/SKILL.md` | Quando o usuário pedir um preview HTML navegável, demonstração visual ou bancada interativa isolada (`previews/<escopo>/<nome>-preview.html`). |
| **`operational-logging`** | `.agents/skills/tokibi-operational-logging/SKILL.md` | Ao criar ou alterar logs operacionais, auditoria (`src/server/audit/audit-logger.ts`), diagnósticos ou políticas de redaction e retenção. |
| **`tokibi-regression-testing`** | `.agents/skills/tokibi-regression-testing/SKILL.md` | Ao corrigir bugs recorrentes ou proteger fluxos críticos com testes isolados em `tests/unit/` e `tests/integration/` (Vitest + AIMock). |
| **`tokibi-versionamento`** | `.agents/skills/tokibi-versionamento/SKILL.md` | Ao concluir uma entrega que muda código, dependências ou banco, ou ao preparar uma release. |

### Skills Adaptadas do Ecossistema Tokibi (Princípios Aplicados à Stack Web/Fullstack)

As três skills abaixo foram trazidas da linha Tokibi Desktop (Windows/Rust/Tauri). Neste repositório (**Tokibi Studio**), **aplique integralmente os princípios de segurança, revisão de contratos e performance** mapeados para a nossa stack web, ignorando instruções exclusivas de Rust/Tauri/Win32/WebView2:

| Skill | Caminho | Adaptação para o Tokibi Studio |
| :--- | :--- | :--- |
| **`desktop-security`** | `.agents/skills/tokibi-desktop-security/SKILL.md` | Aplicar revisão de origem não confiável, menor privilégio, cofre cifrado, validação no servidor e redaction de logs às **Route Handlers Next.js, Proxy Anti-SSRF, Cofre AES-256-GCM, Tools Mastra e HITL**. |
| **`native-code-review`** | `.agents/skills/tokibi-native-code-review/SKILL.md` | Aplicar revisão de fronteiras, contratos tipados, ownership de estado, tratamento de falhas e segurança em mudanças de **TypeScript, Next.js App Router, Drizzle ORM, CopilotKit e Mastra**. |
| **`tokibi-performance-observability`** | `.agents/skills/tokibi-performance-observability/SKILL.md` | Aplicar redução de polling ocioso, pausa quando aba estiver oculta (`document.visibilityState`), higiene de re-renders/DOM, cache TTL e observabilidade leve em **React 19, SSE (CoAgents), DataSets e workers assíncronos**. |

---

## 4. Fluxo de Trabalho, Documentação & Qualidade

- **Idioma:** respostas ao usuário, documentação (`docs/`, `HANDOFF.md`, `CHANGELOG.md`, `DEV_DIARY.md`) e comentários de código em **Português do Brasil (PT-BR)**.
- **Git:** seguir **Conventional Commits** (`feat(...)`, `fix(...)`, `docs(...)`, `refactor(...)`, `test(...)`). Desenvolver na branch `bcristovam-dev` e consolidar na `main` via Pull Request.
- **Gestão no ClickUp:** manter sincronizados os cards e sub-tarefas no espaço `Tokibi Studio` (`901314692547`) conforme `docs/roadmap-v2-clickup.md` e `HANDOFF.md`.
- **Checklist antes de concluir entregas:**
  1. `npm run typecheck` (0 erros)
  2. `npm run lint` (0 erros)
  3. `npm test` (suíte Vitest + AIMock 100% verde)
  4. `npm run build` em mudanças estruturais ou de rotas
  5. `npm run version:bump` em toda entrega que muda o produto (`docs/versionamento.md`)
  6. Atualizar `HANDOFF.md` e `CHANGELOG.md` (e `DEV_DIARY.md` quando relevante)

---

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
