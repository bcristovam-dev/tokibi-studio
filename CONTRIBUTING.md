# Como contribuir com o Tokibi Studio

As contribuições seguem o [código de conduta](CODE_OF_CONDUCT.md). O código tem [licença proprietária](LICENSE): converse com a manutenção em uma issue antes de preparar uma mudança grande. Vulnerabilidades seguem a [política de segurança](SECURITY.md).

## Preparar o ambiente

Siga [Começando no README](README.md#começando).

## Enviar um pull request

1. Parta da `main` atualizada e mantenha a mudança focada em um assunto.
2. Leia as [regras do repositório](AGENTS.md).
3. Escreva os commits no formato [Conventional Commits](https://www.conventionalcommits.org/pt-br/), por exemplo `fix(automations): evita execução duplicada`.
4. Rode `npm run typecheck`, `npm run lint` e `npm test`. Os testes de integração precisam do PostgreSQL ligado e com as migrations aplicadas.
5. Se a mudança altera o produto, siga o [versionamento](docs/versionamento.md).
6. Conte no PR o que mudou, por quê e o que ficou sem testar.

Use dados fictícios em exemplos e capturas.
