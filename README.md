<div align="center">

# Tokibi Studio

**Seu assistente pessoal, ligado às suas APIs, painéis e automações.**

[![CI](https://github.com/bcristovam-dev/tokibi-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/bcristovam-dev/tokibi-studio/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Status](https://img.shields.io/badge/status-em%20desenvolvimento-orange)

[O que é](#o-que-é) · [Começando](#começando) · [Comandos](#comandos) · [Documentação](#documentação)

</div>

---

## O que é

O Tokibi Studio é uma aplicação web em que você conversa com um assistente que consulta seus dados, monta painéis e executa automações.

| Área | O que faz |
| --- | --- |
| **Assistente** | Fica disponível em todas as telas e lembra do que você pede para guardar. |
| **Memória** | Mostra o que o assistente sabe sobre você e permite corrigir ou apagar. |
| **API Studio** | Cadastra e testa APIs, com credenciais cifradas. |
| **DataSets** | Transforma respostas de API em tabelas que o assistente entende. |
| **Dashboards** | Reúne indicadores, gráficos e tabelas, montados à mão ou pelo chat. |
| **Automações** | Encadeia etapas por agendamento, webhook ou clique. A escrita em APIs espera a sua aprovação. |
| **Auditoria** | Registra aprovações, rejeições e chamadas de escrita. |

O Studio faz parte da família Tokibi, junto com o Tokibi Desktop. A integração entre os dois ainda não existe. [Ecossistema Tokibi](docs/ecossistema-tokibi.md)

## Começando

Você precisa do Node.js 22 ou mais recente e do Docker Desktop.

1. Instale as dependências e crie o arquivo de configuração.

   ```bash
   npm ci
   cp .env.example .env
   ```

2. Gere uma chave e cole em `TOKIBI_VAULT_KEY`, no `.env`.

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Prepare o banco. O último comando cria uma conta de demonstração.

   ```bash
   npm run db:up
   npm run db:migrate
   npm run db:seed
   ```

4. Inicie o app e abra <http://127.0.0.1:3000>. Use esse endereço, e não `localhost`, para o login do ChatGPT funcionar.

   ```bash
   npm run dev
   ```

Escolha a IA em **Configurações**: Gemini, OpenAI, OpenRouter ou a sua assinatura do ChatGPT. As automações agendadas precisam de um provedor com chave, porque a assinatura depende do navegador conectado.

## Comandos

| Comando | Para quê |
| --- | --- |
| `npm run dev` | Rodar em desenvolvimento |
| `npm run build` e `npm start` | Gerar e rodar a versão de produção |
| `npm run typecheck` e `npm run lint` | Verificar o código |
| `npm test` | Rodar os testes, com o PostgreSQL ligado |
| `npm run aimock` | Simular a IA sem gastar créditos |
| `npm run version:bump` | Avançar a versão e o changelog |

## Documentação

- [Índice técnico](docs/README.md)
- [Mudanças por versão](CHANGELOG.md)
- [Como contribuir](CONTRIBUTING.md)
- [Segurança](SECURITY.md)

## Licença

[Proprietária](LICENSE). O código é público para consulta, e outros usos precisam de autorização.
