# Arquitetura do Sistema e Fluxos de Dados — Tokibi Studio

Este documento define a arquitetura macro, as responsabilidades de cada camada, os fluxos de dados críticos e as decisões arquiteturais (ADRs) do **Tokibi Studio**.

---

## 1. Visão Macro da Arquitetura

O Tokibi Studio adota uma arquitetura **Fullstack Modular em Monólito TypeScript** sobre Next.js (App Router), separando claramente:

1. **Camada de Apresentação & Generative UI (Client):** interface Next.js + shadcn/ui, canvas de dashboards responsivo, editor estilo Postman (API Studio), cards de aprovação HITL e integração com CopilotKit/AG-UI.
2. **Camada de Runtime de IA & Orquestração de Agentes (Server):** CopilotKit Runtime conectado ao motor **Mastra**, que hospeda agentes especializados, o registro dinâmico de tools (Zod) e workflows multi-etapas (CoAgents).
3. **Camada de Segurança & Integração Externa (Server-Only):** Proxy HTTP Anti-SSRF, Cofre de Credenciais (AES-256-GCM), motor de inferência de schema JSON e camada de DataSets com cache/TTL.
4. **Camada de Persistência & Auditoria:** PostgreSQL gerenciado via Drizzle ORM, armazenando configurações multi-tenant, schemas semânticos, layouts de dashboards, credenciais cifradas e logs imutáveis de auditoria.
5. **Camada de Qualidade & Simulação:** `@copilotkit/aimock` para desenvolvimento offline, testes E2E determinísticos e Chaos Testing de agentes/ferramentas.

```mermaid
flowchart TD
    subgraph Client["Frontend — Next.js App Router + Tailwind + shadcn/ui"]
        UI_API["API Studio (Postman-like)"]
        UI_DS["DataSets & Camada Semântica"]
        UI_DASH["Canvas de Dashboards (KPI, Charts, Tables)"]
        UI_HITL["Cards de Aprovação Humana (HITL)"]
        UI_AUTO["Painel de Automações (CoAgents)"]
        CK_CLIENT["CopilotKit Client + Shared State (AG-UI)"]
    end

    subgraph Runtime["Backend Next.js API Routes & Server Actions"]
        API_CK["/api/copilotkit (CopilotKit Runtime)"]
        API_PROXY["/api/proxy (Endpoint do API Studio)"]
        API_WH["/api/webhooks/[id] (Gatilhos Externos)"]
        SERVICES["Domain Services (Workspaces, Dashboards, DataSets)"]
    end

    subgraph Mastra["Motor de Agentes — Mastra"]
        AGENTS["Agentes Especializados (Dashboard, API Helper, Ops)"]
        REGISTRY["Dynamic Tool Registry (Zod: Read vs Write)"]
        WORKFLOWS["Mastra Workflows (Multi-etapas + Cron/Webhook)"]
    end

    subgraph Security["Core Server-Only — Segurança & Dados"]
        SSRF["Proxy Anti-SSRF (DNS/IP Guard, Timeout, Size Limit)"]
        VAULT["Credentials Vault (AES-256-GCM)"]
        DS_ENGINE["DataSet Engine (JSONPath, Schema Inference, Cache TTL)"]
        AUDIT["Audit Logger (Append-Only)"]
    end

    subgraph Infra["Persistência & Serviços Externos"]
        PG[("PostgreSQL + Drizzle ORM")]
        EXT_API["APIs REST Externas dos Usuários"]
        LLM["Provedor LLM (ou AIMock em Dev/Test)"]
    end

    UI_API --> API_PROXY
    UI_DS --> SERVICES
    UI_DASH <--> CK_CLIENT
    UI_HITL <--> CK_CLIENT
    UI_AUTO <--> CK_CLIENT

    CK_CLIENT <-->|"Protocolo AG-UI (SSE / Streaming)"| API_CK
    API_CK <--> AGENTS
    API_CK <--> WORKFLOWS

    AGENTS --> REGISTRY
    AGENTS <--> LLM
    WORKFLOWS --> REGISTRY
    API_WH --> WORKFLOWS

    REGISTRY -->|"Read Tools (GET)"| DS_ENGINE
    REGISTRY -->|"Write Tools (após HITL)"| SSRF
    API_PROXY --> SSRF
    DS_ENGINE --> SSRF

    SSRF --> VAULT
    SSRF --> EXT_API
    SSRF --> AUDIT

    SERVICES --> PG
    VAULT --> PG
    DS_ENGINE --> PG
    AUDIT --> PG
    WORKFLOWS --> PG
```

---

## 2. Fluxos de Dados Críticos

### 2.1 Fluxo 1 — API Studio, Proxy Anti-SSRF e Cofre de Credenciais

Nenhuma credencial sensível é exposta ao frontend após salva, e nenhuma requisição externa é disparada diretamente do navegador.

```mermaid
sequenceDiagram
    actor User as Usuário
    participant UI as API Studio (Client)
    participant ProxyAPI as /api/proxy
    participant SSRF as Anti-SSRF Guard
    participant Vault as Vault (AES-256-GCM)
    participant Ext as API Externa
    participant Infer as Schema Inference
    participant DB as PostgreSQL

    User->>UI: Configura URL, método, headers, params, body e seleciona credencial
    UI->>ProxyAPI: POST /api/proxy (connectionId / payload de teste)
    ProxyAPI->>SSRF: Validar URL (protocolo http/https, resolver DNS)
    alt IP privado, loopback, link-local ou metadata (169.254.169.254)
        SSRF-->>ProxyAPI: Bloqueia (403 SSRF_BLOCKED)
        ProxyAPI-->>UI: Erro amigável de segurança
    else Host permitido
        SSRF->>Vault: Buscar e descriptografar credencial (workspace_id + credential_id)
        Vault->>DB: SELECT encrypted_payload, iv, auth_tag
        DB-->>Vault: Registro cifrado
        Vault-->>SSRF: Headers/Query auth em memória (nunca logados)
        SSRF->>Ext: Fetch com timeout rígido, redirect guard e limite de payload
        Ext-->>SSRF: Status, headers e JSON body
        SSRF->>Infer: Inferir JSON Schema + sugestões de JSONPath tabular
        Infer-->>ProxyAPI: Resposta sanitizada + Schema inferido
        ProxyAPI-->>UI: Exibe resposta, latência, tamanho e schema
    end
```

**Regras de proteção do Proxy Anti-SSRF:**

- Permitir apenas esquemas `http:` e `https:`.
- Resolver DNS antes da conexão e bloquear ranges privados/reservados: `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16` (cloud metadata), `::1`, `fc00::/7`, `fe80::/10`.
- Revalidar redirecionamentos (`redirect: "manual"` com máximo de 3 saltos validados).
- Aplicar timeout padrão configurável (ex.: `15s`, teto `30s`) e limite máximo de tamanho de resposta (ex.: `5 MB`).

---

### 2.2 Fluxo 2 — DataSets, Camada Semântica e Registro Dinâmico de Tools

O usuário promove uma requisição `GET` do API Studio para um **DataSet**, define o caminho raiz do array (`root_path`) e enriquece as colunas com nomes amigáveis e descrições de negócio. O **Dynamic Tool Registry** compila isso em Tools Mastra tipadas com Zod.

```mermaid
flowchart LR
    CONN["ApiConnection (GET ou POST/PUT/PATCH/DELETE)"]
    DS["DataSet + Camada Semântica + Cache TTL"]
    ZOD["Gerador de Schema Zod Dinâmico"]
    READ_TOOL["Read Tool (Consulta DataSet / Filtros / Agregações)"]
    WRITE_TOOL["Write Tool (Ação de Mutação — Flag requires_hitl=true)"]
    AGENT["Agente Mastra"]

    CONN -->|"GET promovido"| DS
    DS --> ZOD
    CONN -->|"Endpoints de escrita"| ZOD
    ZOD -->|"access_mode = read"| READ_TOOL
    ZOD -->|"access_mode = write"| WRITE_TOOL
    READ_TOOL --> AGENT
    WRITE_TOOL --> AGENT
```

- **Cache com TTL:** ao executar uma Read Tool, o `DataSet Engine` verifica se há snapshot válido em cache (`cached_at + cache_ttl_seconds > now()`). Em caso de _cache miss_ ou _force refresh_, executa o Proxy Anti-SSRF, extrai os registros tabulares via `root_path` e atualiza o cache.
- **Camada Semântica:** as descrições de negócio das colunas e do DataSet são injetadas diretamente na `description` das Tools e campos Zod, aumentando drasticamente a precisão do LLM ao escolher métricas, filtros e gráficos.

---

### 2.3 Fluxo 3 — Generative UI, Dashboards e Shared State (AG-UI)

O estado do dashboard (widgets, posições no grid, filtros globais e período) é sincronizado bidirecionalmente entre o cliente React e o agente Mastra via protocolo **AG-UI**.

```mermaid
sequenceDiagram
    actor User as Usuário
    participant Canvas as Dashboard Canvas (React)
    participant AGUI as CopilotKit Shared State (AG-UI)
    participant Agent as Dashboard Agent (Mastra)
    participant Tool as Read Tool (DataSet)
    participant DB as PostgreSQL

    User->>Canvas: "Crie um gráfico de receita por mês e um KPI de ticket médio"
    Canvas->>AGUI: Envia prompt + estado atual do canvas (widgets e filtros)
    AGUI->>Agent: Invoca agente com contexto compartilhado
    Agent->>Tool: Executa tool de leitura do DataSet "Vendas"
    Tool-->>Agent: Dados agregados + metadados semânticos
    Agent-->>AGUI: Stream de atualização de estado (novos widgets + layout sugerido)
    AGUI-->>Canvas: Renderiza KPI Card e Line Chart em tempo real
    User->>Canvas: Salva alterações (ou auto-save debounced)
    Canvas->>DB: Persiste widgets e layout em dashboards/widgets
```

---

### 2.4 Fluxo 4 — Human-in-the-Loop (HITL) e Log de Auditoria

Toda execução de endpoint de escrita (`POST`, `PUT`, `PATCH`, `DELETE`) — seja acionada por chat ou por botão de ação em uma linha de tabela — passa por aprovação humana explícita.

```mermaid
sequenceDiagram
    actor User as Usuário
    participant UI as Frontend (Chat / DataTable)
    participant HITL as HITL Approval Card
    participant Agent as Ops Agent (Mastra)
    participant Proxy as Proxy Anti-SSRF
    participant Audit as Audit Logger
    participant DB as PostgreSQL

    User->>UI: Solicita ação (ex: "Aprovar reembolso do pedido #1042")
    UI->>Agent: Dispara intenção de escrita
    Agent->>Agent: Seleciona Write Tool e monta payload proposto (validado via Zod)
    Agent-->>HITL: Suspende execução e renderiza Card de Aprovação editável
    alt Usuário rejeita
        User->>HITL: Clica em "Rejeitar"
        HITL-->>Agent: Retorna decisão = rejected
        Agent->>Audit: Registra tentativa rejeitada em audit_logs
        Audit->>DB: INSERT audit_logs (hitl_status='rejected')
    else Usuário aprova (ou edita e aprova)
        User->>HITL: Revisa/edita campos e clica em "Confirmar Execução"
        HITL-->>Agent: Retorna decisão = approved + payload final
        Agent->>Proxy: Executa chamada HTTP com credencial do Vault
        Proxy-->>Agent: Resposta da API externa (status + body)
        Agent->>Audit: Registra execução completa (sem segredos)
        Audit->>DB: INSERT audit_logs (hitl_status='approved'/'edited_and_approved')
        Agent-->>UI: Exibe resultado confirmado ao usuário
    end
```

---

### 2.5 Fluxo 5 — Automações Multi-Etapas (Mastra Workflows & CoAgents)

Automações encadeiam múltiplas chamadas de API/DataSets, transformações ou etapas de IA, disparadas por **Cron**, **Webhook** ou execução manual, exibindo progresso passo a passo em tempo real via **CoAgents**.

```mermaid
flowchart LR
    TRIG["Trigger (Cron / Webhook / Manual)"]
    WF["Mastra Workflow Engine"]
    S1["Step 1: Ler DataSet / API"]
    S2["Step 2: Análise / Transformação IA"]
    S3["Step 3: Ação Externa (com HITL se interativo)"]
    COAGENT["Stream de Progresso (CoAgents / AG-UI)"]
    RUNS[("automation_runs & audit_logs")]

    TRIG --> WF
    WF --> S1 --> S2 --> S3
    WF -.->|"Estado por etapa"| COAGENT
    WF --> RUNS
```

---

## 3. Decisões Arquiteturais (ADRs)

### ADR-001: Drizzle ORM sobre PostgreSQL

- **Decisão:** Adotar **Drizzle ORM** com `drizzle-kit` e `drizzle-zod` em vez de Prisma.
- **Motivos:**
  - Schema 100% em TypeScript sem etapa pesada de geração de binários nativos.
  - Controle SQL explícito para queries analíticas, índices parciais e colunas `jsonb` tipadas (`$type<T>()`).
  - Integração direta com Zod (`drizzle-zod`), reaproveitando os mesmos contratos entre banco, Server Actions, CopilotKit e Tools do Mastra.
  - Menor overhead de cold start e bundle no Next.js App Router.

### ADR-002: Criptografia de Credenciais com AES-256-GCM

- **Decisão:** Armazenar segredos em `api_credentials` cifrados via **AES-256-GCM** usando chave mestra de ambiente (`TOKIBI_VAULT_KEY`, 32 bytes) com IV aleatório único de 12 bytes por registro e `auth_tag` de 16 bytes para integridade autenticada.
- **Motivos:** Garante confidencialidade e detecção de adulteração (_authenticated encryption_), suportando rotação futura via coluna `key_version`.

### ADR-003: Isolamento Multi-Tenant via `workspace_id`

- **Decisão:** Toda entidade de negócio carrega `workspace_id` obrigatório (FK para `workspaces`), e toda camada de serviço exige `workspaceId` resolvido a partir da sessão autenticada.
- **Motivos:** Evita vazamento entre ambientes/times e simplifica futura adoção de Row-Level Security (RLS) no PostgreSQL.

### ADR-004: `@copilotkit/aimock` para Testes Determinísticos e Chaos Testing

- **Decisão:** Isolar a configuração do provedor LLM por variável de ambiente para apontar facilmente para o servidor **AIMock** em testes automatizados e desenvolvimento offline.
- **Motivos:** Permite validar renderização de Generative UI, fluxos HITL, falhas de ferramentas (_chaos testing_) e latências sem custo de tokens nem não-determinismo de LLMs reais.
