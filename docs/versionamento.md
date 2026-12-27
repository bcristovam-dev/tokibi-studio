# Versionamento

O Tokibi Studio segue o mesmo modelo do Tokibi Desktop. A versão fica no `package.json`, e um comando mantém o `package-lock.json` e o `CHANGELOG.md` iguais a ela.

## Em cada entrega

1. Escolha o nível pela mudança de maior impacto.

   | Nível | Quando usar, enquanto a versão for `0.x` |
   | --- | --- |
   | `patch` | Correção, segurança ou ajuste compatível |
   | `minor` | Funcionalidade nova ou mudança relevante de contrato |
   | `major` | Só na decisão de estabilizar o produto em `1.0.0` |

2. Rode o comando com um resumo para quem usa o produto.

   ```bash
   npm run version:bump -- minor "O assistente agora cria lembretes."
   ```

3. Complete a seção nova do `CHANGELOG.md`. Várias mudanças da mesma entrega usam uma versão só.
4. Rode `npm run version:check`. O CI faz a mesma conferência.

Mudança só de documentação não avança a versão.

## Estados no changelog

- `Em desenvolvimento`: versão atual, ainda sem release.
- `AAAA-MM-DD`: data da release confirmada no GitHub.
- `Não publicada`: versão superada sem release própria. O comando aplica esse estado sozinho.

## Publicar uma release

Com a `main` verde, troque `Em desenvolvimento` pela data, crie a tag `v<versão>` no commit correspondente e publique a release com o texto do changelog.
