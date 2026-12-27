# Modelagem de Dados (DER) e Schema PostgreSQL — Tokibi Studio

Este documento especifica o **Diagrama Entidade-Relacionamento (DER)**, as tabelas, chaves primárias/estrangeiras, índices, contratos `jsonb` e diretrizes de segurança do banco PostgreSQL do **Tokibi Studio** utilizando **Drizzle ORM**.

---

## 1. Diagrama Entidade-Relacionamento (DER)

Além das **9 entidades principais** (`users`, `workspaces`, `api_connections`, `api_credentials`, `datasets`, `dashboards`, `widgets`, `automations`, `audit_logs`), a modelagem inclui duas tabelas de suporte estrutural:

- `workspace_members`: permite colaboração multi-usuário com papéis (`owner`, `admin`, `editor`, `viewer`), mantendo `workspaces.owner_id` como proprietário principal.
- `automation_runs`: registra cada execução de uma automação Mastra (status, duração, etapas CoAgents e erro), separando a definição da automação do seu histórico de execução.

```mermaid
erDiagram
    users ||--o{ workspaces : "owns (owner_id)"
    users ||--o{ workspace_members : "belongs_to"
    workspaces ||--o{ workspace_members : "has_members"

    workspaces ||--o{ api_credentials : "stores"
    workspaces ||--o{ api_connections : "defines"
    api_credentials ||--o{ api_connections : "authenticates"
    users ||--o{ api_connections : "created_by"

    workspaces ||--o{ datasets : "owns"
    api_connections ||--o{ datasets : "sources"
    users ||--o{ datasets : "created_by"

    workspaces ||--o{ dashboards : "owns"
    users ||--o{ dashboards : "created_by"
    dashboards ||--o{ widgets : "contains"
    datasets ||--o{ widgets : "feeds"

    workspaces ||--o{ automations : "owns"
    users ||--o{ automations : "created_by"
    automations ||--o{ automation_runs : "executes"

    workspaces ||--o{ audit_logs : "records"
    users ||--o{ audit_logs : "acted_or_approved_by"

    users {
        uuid id PK
        text email UK
        text name
        text avatar_url
        text password_hash
        timestamptz created_at
        timestamptz updated_at
    }

    workspaces {
        uuid id PK
        text name
        text slug UK
        uuid owner_id FK
        jsonb settings
        timestamptz created_at
        timestamptz updated_at
    }

    workspace_members {
        uuid id PK
        uuid workspace_id FK
        uuid user_id FK
        text role
        timestamptz created_at
    }

    api_credentials {
        uuid id PK
        uuid workspace_id FK
        text name
        text auth_type
        text encrypted_payload
        text iv
        text auth_tag
        int key_version
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    api_connections {
        uuid id PK
        uuid workspace_id FK
        uuid credential_id FK
        text name
        text description
        text method
        text access_mode
        text url
        jsonb default_headers
        jsonb default_query_params
        jsonb default_body
        jsonb input_schema
        jsonb response_schema
        int timeout_ms
        boolean requires_hitl
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    datasets {
        uuid id PK
        uuid workspace_id FK
        uuid api_connection_id FK
        text name
        text slug
        text description
        text root_path
        jsonb inferred_schema
        jsonb semantic_layer
        int cache_ttl_seconds
        jsonb cached_data
        timestamptz cached_at
        boolean is_tool_enabled
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    dashboards {
        uuid id PK
        uuid workspace_id FK
        text name
        text slug
        text description
        jsonb global_filters
        jsonb layout_config
        boolean is_published
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    widgets {
        uuid id PK
        uuid dashboard_id FK
        uuid dataset_id FK
        text title
        text widget_type
        jsonb position
        jsonb config
        jsonb actions_config
        timestamptz created_at
        timestamptz updated_at
    }

    automations {
        uuid id PK
        uuid workspace_id FK
        text name
        text description
        text trigger_type
        text cron_expression
        text webhook_secret_hash
        jsonb workflow_definition
        boolean is_active
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    automation_runs {
        uuid id PK
        uuid automation_id FK
        uuid workspace_id FK
        text status
        text triggered_by
        jsonb steps_state
        jsonb output_summary
        text error_message
        timestamptz started_at
        timestamptz finished_at
    }

    audit_logs {
        uuid id PK
        uuid workspace_id FK
        uuid actor_user_id FK
        text actor_type
        text action
        text resource_type
        uuid resource_id
        text hitl_status
        uuid approved_by_user_id FK
        jsonb request_snapshot
        int response_status
        int duration_ms
        text error_message
        timestamptz created_at
    }
```

---

## 2. Convenções Gerais do Banco

- **Identificadores (`id`):** `uuid` com `defaultRandom()` (UUIDv4 nativo do Postgres `gen_random_uuid()`), evitando enumeração previsível de IDs.
- **Datas:** sempre `timestamptz` (UTC), com `created_at DEFAULT now()` e `updated_at DEFAULT now()`.
- **Multi-tenancy:** todas as entidades de domínio possuem `workspace_id` (`NOT NULL`, FK para `workspaces.id` com `ON DELETE CASCADE`) e índices iniciando por `workspace_id`.
- **Enums PostgreSQL:** definidos explicitamente com `pgEnum` no Drizzle para integridade de domínio.

---

## 3. Especificação Detalhada das Tabelas

### 3.1 `users`

Armazena as contas de usuários da plataforma.

| Coluna          | Tipo PG       | Restrições                      | Descrição                                            |
| :-------------- | :------------ | :------------------------------ | :--------------------------------------------------- |
| `id`            | `uuid`        | PK, `DEFAULT gen_random_uuid()` | Identificador único do usuário                       |
| `email`         | `text`        | `NOT NULL`, `UNIQUE`            | E-mail normalizado em lowercase                      |
| `name`          | `text`        | `NOT NULL`                      | Nome de exibição                                     |
| `avatar_url`    | `text`        | `NULL`                          | URL do avatar                                        |
| `password_hash` | `text`        | `NULL`                          | Hash seguro (Argon2id/scrypt) quando usar auth local |
| `created_at`    | `timestamptz` | `NOT NULL`, `DEFAULT now()`     | Data de criação                                      |
| `updated_at`    | `timestamptz` | `NOT NULL`, `DEFAULT now()`     | Última atualização                                   |

---

### 3.2 `workspaces` e `workspace_members`

Unidade de isolamento multi-tenant para APIs, credenciais, DataSets, dashboards, automações e logs.

**`workspaces`**

| Coluna       | Tipo PG       | Restrições                                         | Descrição                                           |
| :----------- | :------------ | :------------------------------------------------- | :-------------------------------------------------- |
| `id`         | `uuid`        | PK, `DEFAULT gen_random_uuid()`                    | ID do workspace                                     |
| `name`       | `text`        | `NOT NULL`                                         | Nome do workspace                                   |
| `slug`       | `text`        | `NOT NULL`, `UNIQUE`                               | Slug amigável para URLs                             |
| `owner_id`   | `uuid`        | `NOT NULL`, FK → `users.id` (`ON DELETE RESTRICT`) | Dono principal                                      |
| `settings`   | `jsonb`       | `NOT NULL`, `DEFAULT '{}'`                         | Preferências (modelo LLM padrão, timezone, limites) |
| `created_at` | `timestamptz` | `NOT NULL`, `DEFAULT now()`                        | Data de criação                                     |
| `updated_at` | `timestamptz` | `NOT NULL`, `DEFAULT now()`                        | Última atualização                                  |

**`workspace_members`**

| Coluna         | Tipo PG               | Restrições                                             | Descrição                                  |
| :------------- | :-------------------- | :----------------------------------------------------- | :----------------------------------------- |
| `id`           | `uuid`                | PK, `DEFAULT gen_random_uuid()`                        | ID do vínculo                              |
| `workspace_id` | `uuid`                | `NOT NULL`, FK → `workspaces.id` (`ON DELETE CASCADE`) | Workspace                                  |
| `user_id`      | `uuid`                | `NOT NULL`, FK → `users.id` (`ON DELETE CASCADE`)      | Usuário membro                             |
| `role`         | `workspace_role` enum | `NOT NULL`, `DEFAULT 'editor'`                         | `owner` \| `admin` \| `editor` \| `viewer` |
| `created_at`   | `timestamptz`         | `NOT NULL`, `DEFAULT now()`                            | Data de ingresso                           |

- **Constraints:** `UNIQUE (workspace_id, user_id)`.

---

### 3.3 `api_credentials` (Cofre AES-256-GCM)

Armazena credenciais de autenticação de APIs externas **sempre criptografadas**.

| Coluna              | Tipo PG          | Restrições                                             | Descrição                                                                                                     |
| :------------------ | :--------------- | :----------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `id`                | `uuid`           | PK, `DEFAULT gen_random_uuid()`                        | ID da credencial                                                                                              |
| `workspace_id`      | `uuid`           | `NOT NULL`, FK → `workspaces.id` (`ON DELETE CASCADE`) | Workspace dono                                                                                                |
| `name`              | `text`           | `NOT NULL`                                             | Nome legível (ex.: "Stripe Prod Key")                                                                         |
| `auth_type`         | `auth_type` enum | `NOT NULL`                                             | `bearer` \| `api_key_header` \| `api_key_query` \| `basic` \| `oauth2_client_credentials` \| `custom_headers` |
| `encrypted_payload` | `text`           | `NOT NULL`                                             | Ciphertext Base64 do JSON com os segredos                                                                     |
| `iv`                | `text`           | `NOT NULL`                                             | Vetor de inicialização único (12 bytes em Base64)                                                             |
| `auth_tag`          | `text`           | `NOT NULL`                                             | Tag de autenticação GCM (16 bytes em Base64)                                                                  |
| `key_version`       | `integer`        | `NOT NULL`, `DEFAULT 1`                                | Versão da chave mestra para rotação futura                                                                    |
| `created_by`        | `uuid`           | `NULL`, FK → `users.id` (`ON DELETE SET NULL`)         | Criador                                                                                                       |
| `created_at`        | `timestamptz`    | `NOT NULL`, `DEFAULT now()`                            | Data de criação                                                                                               |
| `updated_at`        | `timestamptz`    | `NOT NULL`, `DEFAULT now()`                            | Última atualização                                                                                            |

- **Índices:** `UNIQUE (workspace_id, name)`.
- **Regra de segurança:** nunca retornar `encrypted_payload`, `iv` ou `auth_tag` em DTOs de API para o frontend.

---

### 3.4 `api_connections` (API Studio)

Representa requisições REST cadastradas no API Studio, prontas para virar DataSets (leitura) ou Write Tools (escrita com HITL).

| Coluna                 | Tipo PG            | Restrições                                               | Descrição                                                                          |
| :--------------------- | :----------------- | :------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| `id`                   | `uuid`             | PK, `DEFAULT gen_random_uuid()`                          | ID da conexão                                                                      |
| `workspace_id`         | `uuid`             | `NOT NULL`, FK → `workspaces.id` (`ON DELETE CASCADE`)   | Workspace dono                                                                     |
| `credential_id`        | `uuid`             | `NULL`, FK → `api_credentials.id` (`ON DELETE SET NULL`) | Credencial vinculada                                                               |
| `name`                 | `text`             | `NOT NULL`                                               | Nome da requisição                                                                 |
| `description`          | `text`             | `NULL`                                                   | Descrição usada também na geração de Tools                                         |
| `method`               | `http_method` enum | `NOT NULL`                                               | `GET` \| `POST` \| `PUT` \| `PATCH` \| `DELETE`                                    |
| `access_mode`          | `access_mode` enum | `NOT NULL`                                               | `read` (para `GET`) \| `write` (para mutações)                                     |
| `url`                  | `text`             | `NOT NULL`                                               | URL com suporte a placeholders (ex.: `https://api.exemplo.com/orders/{{orderId}}`) |
| `default_headers`      | `jsonb`            | `NOT NULL`, `DEFAULT '[]'`                               | Lista `{ key, value, enabled }` (sem segredos)                                     |
| `default_query_params` | `jsonb`            | `NOT NULL`, `DEFAULT '[]'`                               | Lista `{ key, value, enabled }`                                                    |
| `default_body`         | `jsonb`            | `NULL`                                                   | Template de payload JSON                                                           |
| `input_schema`         | `jsonb`            | `NULL`                                                   | JSON Schema dos parâmetros/body aceitos pela Tool                                  |
| `response_schema`      | `jsonb`            | `NULL`                                                   | JSON Schema inferido automaticamente no último teste                               |
| `timeout_ms`           | `integer`          | `NOT NULL`, `DEFAULT 15000`                              | Timeout do proxy (teto 30000 ms via `CHECK`)                                       |
| `requires_hitl`        | `boolean`          | `NOT NULL`, `DEFAULT true`                               | Obrigatório `true` por padrão para `access_mode = 'write'`                         |
| `created_by`           | `uuid`             | `NULL`, FK → `users.id` (`ON DELETE SET NULL`)           | Criador                                                                            |
| `created_at`           | `timestamptz`      | `NOT NULL`, `DEFAULT now()`                              | Data de criação                                                                    |
| `updated_at`           | `timestamptz`      | `NOT NULL`, `DEFAULT now()`                              | Última atualização                                                                 |

- **Índices:** `(workspace_id, access_mode)`, `(workspace_id, name)`.
- **Constraints:** `CHECK (timeout_ms BETWEEN 1000 AND 30000)`.

---

### 3.5 `datasets` (Camada Semântica & Cache TTL)

Transforma o retorno de uma `api_connection` de leitura em uma fonte tabular reutilizável por Dashboards e Read Tools do Mastra.

| Coluna              | Tipo PG       | Restrições                                                   | Descrição                                                          |
| :------------------ | :------------ | :----------------------------------------------------------- | :----------------------------------------------------------------- |
| `id`                | `uuid`        | PK, `DEFAULT gen_random_uuid()`                              | ID do DataSet                                                      |
| `workspace_id`      | `uuid`        | `NOT NULL`, FK → `workspaces.id` (`ON DELETE CASCADE`)       | Workspace dono                                                     |
| `api_connection_id` | `uuid`        | `NOT NULL`, FK → `api_connections.id` (`ON DELETE RESTRICT`) | Conexão fonte (`GET`)                                              |
| `name`              | `text`        | `NOT NULL`                                                   | Nome amigável (ex.: "Vendas Mensais")                              |
| `slug`              | `text`        | `NOT NULL`                                                   | Identificador da Tool gerada (ex.: `vendas_mensais`)               |
| `description`       | `text`        | `NULL`                                                       | Contexto de negócio para o LLM                                     |
| `root_path`         | `text`        | `NOT NULL`, `DEFAULT '$'`                                    | Expressão JSONPath do array tabular (ex.: `$.data.items`)          |
| `inferred_schema`   | `jsonb`       | `NOT NULL`, `DEFAULT '{}'`                                   | Schema técnico inferido das colunas                                |
| `semantic_layer`    | `jsonb`       | `NOT NULL`, `DEFAULT '{}'`                                   | Metadados semânticos das colunas (alias, tipo, unidade, descrição) |
| `cache_ttl_seconds` | `integer`     | `NOT NULL`, `DEFAULT 300`                                    | Tempo de vida do cache (0 = sem cache)                             |
| `cached_data`       | `jsonb`       | `NULL`                                                       | Último snapshot tabular normalizado                                |
| `cached_at`         | `timestamptz` | `NULL`                                                       | Timestamp do último refresh de cache                               |
| `is_tool_enabled`   | `boolean`     | `NOT NULL`, `DEFAULT true`                                   | Se exposto no Dynamic Tool Registry para os agentes                |
| `created_by`        | `uuid`        | `NULL`, FK → `users.id` (`ON DELETE SET NULL`)               | Criador                                                            |
| `created_at`        | `timestamptz` | `NOT NULL`, `DEFAULT now()`                                  | Data de criação                                                    |
| `updated_at`        | `timestamptz` | `NOT NULL`, `DEFAULT now()`                                  | Última atualização                                                 |

- **Índices:** `UNIQUE (workspace_id, slug)`, `(workspace_id, is_tool_enabled)`.

**Contrato `semantic_layer` (`jsonb`):**

```ts
export interface DatasetSemanticLayer {
  businessSummary: string;
  columns: Array<{
    sourceKey: string; // ex: "total_cents"
    displayName: string; // ex: "Receita Bruta"
    description: string; // ex: "Valor total do pedido em centavos de BRL"
    semanticType: "metric" | "dimension" | "date" | "id" | "status" | "currency";
    unit?: string; // ex: "BRL", "%"
    isHidden?: boolean;
  }>;
}
```

---

### 3.6 `dashboards` e `widgets`

Persistência do canvas responsivo e dos widgets manipulados pelo usuário e pela Generative UI (AG-UI).

**`dashboards`**

| Coluna           | Tipo PG       | Restrições                                             | Descrição                                      |
| :--------------- | :------------ | :----------------------------------------------------- | :--------------------------------------------- |
| `id`             | `uuid`        | PK, `DEFAULT gen_random_uuid()`                        | ID do dashboard                                |
| `workspace_id`   | `uuid`        | `NOT NULL`, FK → `workspaces.id` (`ON DELETE CASCADE`) | Workspace dono                                 |
| `name`           | `text`        | `NOT NULL`                                             | Título do dashboard                            |
| `slug`           | `text`        | `NOT NULL`                                             | Slug único no workspace                        |
| `description`    | `text`        | `NULL`                                                 | Descrição                                      |
| `global_filters` | `jsonb`       | `NOT NULL`, `DEFAULT '[]'`                             | Definição e valores padrão dos filtros globais |
| `layout_config`  | `jsonb`       | `NOT NULL`, `DEFAULT '{}'`                             | Breakpoints/colunas do grid responsivo         |
| `is_published`   | `boolean`     | `NOT NULL`, `DEFAULT false`                            | Estado de publicação                           |
| `created_by`     | `uuid`        | `NULL`, FK → `users.id` (`ON DELETE SET NULL`)         | Criador                                        |
| `created_at`     | `timestamptz` | `NOT NULL`, `DEFAULT now()`                            | Data de criação                                |
| `updated_at`     | `timestamptz` | `NOT NULL`, `DEFAULT now()`                            | Última atualização                             |

- **Índices:** `UNIQUE (workspace_id, slug)`.

**`widgets`**

| Coluna           | Tipo PG            | Restrições                                             | Descrição                                                                        |
| :--------------- | :----------------- | :----------------------------------------------------- | :------------------------------------------------------------------------------- |
| `id`             | `uuid`             | PK, `DEFAULT gen_random_uuid()`                        | ID do widget                                                                     |
| `dashboard_id`   | `uuid`             | `NOT NULL`, FK → `dashboards.id` (`ON DELETE CASCADE`) | Dashboard pai                                                                    |
| `dataset_id`     | `uuid`             | `NULL`, FK → `datasets.id` (`ON DELETE SET NULL`)      | DataSet que alimenta o widget                                                    |
| `title`          | `text`             | `NOT NULL`                                             | Título exibido no card                                                           |
| `widget_type`    | `widget_type` enum | `NOT NULL`                                             | `kpi` \| `line_chart` \| `bar_chart` \| `pie_chart` \| `data_table`              |
| `position`       | `jsonb`            | `NOT NULL`                                             | `{ x, y, w, h, minW?, minH? }` no grid                                           |
| `config`         | `jsonb`            | `NOT NULL`, `DEFAULT '{}'`                             | Mapeamento de eixos, métricas, agregações, cores e formatação                    |
| `actions_config` | `jsonb`            | `NOT NULL`, `DEFAULT '[]'`                             | Botões de ação em linhas de tabela vinculados a Write `api_connection_id` (HITL) |
| `created_at`     | `timestamptz`      | `NOT NULL`, `DEFAULT now()`                            | Data de criação                                                                  |
| `updated_at`     | `timestamptz`      | `NOT NULL`, `DEFAULT now()`                            | Última atualização                                                               |

- **Índices:** `(dashboard_id)`, `(dataset_id)`.

---

### 3.7 `automations` e `automation_runs`

Definição e histórico de execução de workflows multi-etapas no Mastra.

**`automations`**

| Coluna                | Tipo PG             | Restrições                                             | Descrição                                                            |
| :-------------------- | :------------------ | :----------------------------------------------------- | :------------------------------------------------------------------- |
| `id`                  | `uuid`              | PK, `DEFAULT gen_random_uuid()`                        | ID da automação                                                      |
| `workspace_id`        | `uuid`              | `NOT NULL`, FK → `workspaces.id` (`ON DELETE CASCADE`) | Workspace dono                                                       |
| `name`                | `text`              | `NOT NULL`                                             | Nome da automação                                                    |
| `description`         | `text`              | `NULL`                                                 | Objetivo da automação                                                |
| `trigger_type`        | `trigger_type` enum | `NOT NULL`                                             | `manual` \| `cron` \| `webhook`                                      |
| `cron_expression`     | `text`              | `NULL`                                                 | Expressão cron (quando `trigger_type = 'cron'`)                      |
| `webhook_secret_hash` | `text`              | `NULL`                                                 | Hash SHA-256 do token do webhook (nunca em texto plano)              |
| `workflow_definition` | `jsonb`             | `NOT NULL`                                             | DAG/lista ordenada de etapas (APIs, DataSets, prompts IA, condições) |
| `is_active`           | `boolean`           | `NOT NULL`, `DEFAULT false`                            | Habilitada ou pausada                                                |
| `created_by`          | `uuid`              | `NULL`, FK → `users.id` (`ON DELETE SET NULL`)         | Criador                                                              |
| `created_at`          | `timestamptz`       | `NOT NULL`, `DEFAULT now()`                            | Data de criação                                                      |
| `updated_at`          | `timestamptz`       | `NOT NULL`, `DEFAULT now()`                            | Última atualização                                                   |

**`automation_runs`**

| Coluna           | Tipo PG           | Restrições                                              | Descrição                                                                          |
| :--------------- | :---------------- | :------------------------------------------------------ | :--------------------------------------------------------------------------------- |
| `id`             | `uuid`            | PK, `DEFAULT gen_random_uuid()`                         | ID da execução                                                                     |
| `automation_id`  | `uuid`            | `NOT NULL`, FK → `automations.id` (`ON DELETE CASCADE`) | Automação executada                                                                |
| `workspace_id`   | `uuid`            | `NOT NULL`, FK → `workspaces.id` (`ON DELETE CASCADE`)  | Workspace dono                                                                     |
| `status`         | `run_status` enum | `NOT NULL`                                              | `pending` \| `running` \| `waiting_hitl` \| `succeeded` \| `failed` \| `cancelled` |
| `triggered_by`   | `text`            | `NOT NULL`                                              | `manual:<userId>` \| `cron` \| `webhook`                                           |
| `steps_state`    | `jsonb`           | `NOT NULL`, `DEFAULT '[]'`                              | Progresso de cada etapa (consumido pelo painel CoAgents)                           |
| `output_summary` | `jsonb`           | `NULL`                                                  | Resumo final estruturado                                                           |
| `error_message`  | `text`            | `NULL`                                                  | Mensagem de erro sanitizada                                                        |
| `started_at`     | `timestamptz`     | `NOT NULL`, `DEFAULT now()`                             | Início da execução                                                                 |
| `finished_at`    | `timestamptz`     | `NULL`                                                  | Fim da execução                                                                    |

- **Índices:** `(automation_id, started_at DESC)`, `(workspace_id, status)`.

---

### 3.8 `audit_logs` (Trilha Imutável — Append-Only)

Registra toda ação crítica, especialmente execuções de endpoints de escrita, decisões HITL e alterações de credenciais.

| Coluna                | Tipo PG            | Restrições                                             | Descrição                                                                                       |
| :-------------------- | :----------------- | :----------------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| `id`                  | `uuid`             | PK, `DEFAULT gen_random_uuid()`                        | ID do evento                                                                                    |
| `workspace_id`        | `uuid`             | `NOT NULL`, FK → `workspaces.id` (`ON DELETE CASCADE`) | Workspace dono                                                                                  |
| `actor_user_id`       | `uuid`             | `NULL`, FK → `users.id` (`ON DELETE SET NULL`)         | Usuário que iniciou a ação                                                                      |
| `actor_type`          | `actor_type` enum  | `NOT NULL`                                             | `user` \| `agent` \| `automation`                                                               |
| `action`              | `text`             | `NOT NULL`                                             | Ex.: `api.write.executed`, `credential.created`, `automation.triggered`                         |
| `resource_type`       | `text`             | `NOT NULL`                                             | Ex.: `api_connection`, `api_credential`, `dashboard`, `automation`                              |
| `resource_id`         | `uuid`             | `NULL`                                                 | ID do recurso afetado                                                                           |
| `hitl_status`         | `hitl_status` enum | `NOT NULL`, `DEFAULT 'not_required'`                   | `not_required` \| `approved` \| `edited_and_approved` \| `rejected`                             |
| `approved_by_user_id` | `uuid`             | `NULL`, FK → `users.id` (`ON DELETE SET NULL`)         | Usuário que aprovou/rejeitou no Card HITL                                                       |
| `request_snapshot`    | `jsonb`            | `NULL`                                                 | URL, método e payload **redigidos** (headers `Authorization`, `Cookie`, `X-Api-Key` mascarados) |
| `response_status`     | `integer`          | `NULL`                                                 | HTTP status retornado pela API externa                                                          |
| `duration_ms`         | `integer`          | `NULL`                                                 | Latência total em milissegundos                                                                 |
| `error_message`       | `text`             | `NULL`                                                 | Erro sanitizado, se houver                                                                      |
| `created_at`          | `timestamptz`      | `NOT NULL`, `DEFAULT now()`                            | Timestamp imutável do evento                                                                    |

- **Índices:** `(workspace_id, created_at DESC)`, `(workspace_id, resource_type, resource_id)`, `(workspace_id, hitl_status)`.
- **Política de imutabilidade:** a camada `src/server/audit/audit-logger.ts` expõe apenas `INSERT` e consultas `SELECT` (nenhum `UPDATE` ou `DELETE` de aplicação).

---

### 3.9 `assistant_memories` (Memória do Assistente)

Fatos que o assistente guarda sobre uma pessoa. Pertencem a um usuário dentro de um workspace, e toda consulta filtra pelos dois.

| Coluna | Tipo | Observação |
| :--- | :--- | :--- |
| `id` | `uuid` | Chave primária |
| `workspace_id`, `user_id` | `uuid` | Donos do fato, com exclusão em cascata |
| `category` | `text` | `profile`, `preference`, `project` ou `other` |
| `content` | `text` | Até 500 caracteres, validados no serviço |
| `source` | `text` | `assistant` (chat) ou `user` (tela Memória) |
| `created_at`, `updated_at` | `timestamptz` | |

Índice em `(workspace_id, user_id, updated_at)`. O limite é de 100 fatos por pessoa em cada workspace.

---

## 4. Validação da Escolha do ORM: Drizzle ORM vs. Prisma

| Critério                                   | Drizzle ORM (Escolhido)                             | Prisma                                               |
| :----------------------------------------- | :-------------------------------------------------- | :--------------------------------------------------- |
| **Schema & Tipagem**                       | 100% TypeScript nativo, zero DSL proprietária       | Arquivo `.prisma` separado + etapa `prisma generate` |
| **Integração com Zod (Mastra/CopilotKit)** | Nativa via `drizzle-zod`                            | Requer geradores de terceiros                        |
| **Colunas `jsonb` tipadas**                | `jsonb().$type<MeuTipo>()` nativo e ergonômico      | `JsonValue` genérico exige casts manuais             |
| **Migrations SQL**                         | SQL puro auditável gerado por `drizzle-kit`         | SQL gerado pelo Prisma Migrate                       |
| **Performance & Cold Start (Next.js)**     | Driver JS leve (`postgres` / `pg`), sem engine Rust | Engine pesada (ou driver adapter adicional)          |

**Conclusão:** **Drizzle ORM** com `postgres` (`postgres.js`) e `drizzle-kit` é a escolha oficial para o setup do card `0.2`.
