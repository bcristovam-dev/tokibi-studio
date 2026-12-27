# Documentação Técnica — Tokibi Studio

Bem-vindo à documentação oficial de arquitetura e engenharia do **Tokibi Studio**, uma plataforma self-service nativa de agentes de IA que integra **API Studio**, **Camada Semântica de DataSets & Tools Dinâmicas**, **Dashboards com Generative UI (CopilotKit + AG-UI)**, **Human-in-the-Loop (HITL)** e **Automações Multi-Etapas (Mastra)**.

## Índice da Documentação

| Documento                                      | Objetivo                                                                                                                                | Card / Sub-tarefa   |
| :--------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------ |
| [architecture.md](./architecture.md)           | Arquitetura do sistema, camadas, diagramas de componentes, fluxos de dados (API Proxy, DataSets/Tools, AG-UI, HITL e Automações) e ADRs | `0.1` / `86akw2ceb` |
| [database-schema.md](./database-schema.md)     | Modelagem DER do PostgreSQL, especificação completa das tabelas, chaves, índices, segurança do cofre e escolha do Drizzle ORM           | `0.1` / `86akw2cec` |
| [project-structure.md](./project-structure.md) | Estrutura completa de pastas por domínio/responsabilidade, fronteiras de importação e convenções de código                              | `0.1` / `86akw2ced` |
| [roadmap-v2-clickup.md](./roadmap-v2-clickup.md) | Mapeamento completo da V2 (Fases 6 e 7: CopilotKit Generative UI avançada, Multi-Provider LLM, Memória Postgres, Dashboard Pro e Dark Mode) pronto para criação no ClickUp | `Fase 6` & `Fase 7` (standby) |
| [versionamento.md](./versionamento.md) | Como avançar a versão, o changelog e as releases | — |
| [ecossistema-tokibi.md](./ecossistema-tokibi.md) | Relação com o Tokibi Desktop e proposta de integração | — |

## Stack Tecnológica Oficial

- **Aplicação Fullstack:** Next.js (App Router) + TypeScript (`strict: true`) + Tailwind CSS + shadcn/ui
- **IA na Interface & Generative UI:** CopilotKit (`@copilotkit/react-core`, `@copilotkit/react-ui`, `@copilotkit/runtime`) + protocolo **AG-UI**
- **Backend de Agentes & Workflows:** Mastra (agentes, registro dinâmico de tools com Zod, workflows multi-etapas e CoAgents)
- **Banco de Dados & ORM:** PostgreSQL (Docker Compose local) + **Drizzle ORM** + `drizzle-zod`
- **Segurança:** Proxy anti-SSRF server-side + Cofre de credenciais criptografado com **AES-256-GCM** + Log de auditoria imutável
- **Testes & Dev Offline:** `@copilotkit/aimock` (testes determinísticos, E2E e Chaos Testing)

## Pilares Arquiteturais

1. **Segurança por Padrão (Zero-Trust para APIs Externas):** nenhuma requisição a APIs cadastradas parte do navegador; todas passam pelo Proxy Anti-SSRF no backend com injeção de credenciais descriptografadas apenas em memória.
2. **Separação Estrita de Leitura vs. Escrita:** Tools dinâmicas geradas para agentes são classificadas em `read` (`GET`/`HEAD`) e `write` (`POST`/`PUT`/`PATCH`/`DELETE`). Toda operação de escrita exige aprovação humana (HITL) por padrão e gera trilha em `audit_logs`.
3. **Isolamento Multi-Tenant:** todos os recursos de negócio (`api_connections`, `api_credentials`, `datasets`, `dashboards`, `widgets`, `automations`, `audit_logs`) pertencem a um `workspace_id` explícito.
4. **Estado Compartilhado Tipado (AG-UI):** o canvas de dashboards, filtros ativos e estado de workflows são sincronizados em tempo real entre o frontend React e os agentes Mastra via CopilotKit/AG-UI.
