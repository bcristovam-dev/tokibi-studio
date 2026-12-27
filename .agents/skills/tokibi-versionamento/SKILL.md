---
name: tokibi-versionamento
description: Avança a versão do Tokibi Studio e registra a entrega no CHANGELOG.md. Use ao concluir mudanças de código, dependências ou banco, e ao preparar uma release.
---

# Versionamento do Tokibi Studio

1. Leia o topo do `CHANGELOG.md` e o `git status`. Mudanças da mesma entrega usam uma versão só.
2. Siga [docs/versionamento.md](../../../docs/versionamento.md) para escolher o nível e rode `npm run version:bump -- <patch|minor|major> "Resumo em uma linha"`.
3. Complete a seção nova em linguagem de usuário. Cite migrations e passos manuais.
4. Rode `npm run version:check` e registre em `DEV_DIARY.md` só as verificações que foram executadas.

Push, tags e releases dependem de pedido do usuário.
