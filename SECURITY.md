# Política de segurança do Tokibi Studio

## Versões atendidas

| Referência | Atendimento |
| --- | --- |
| Branch `main` | Recebe as correções de segurança. |
| Versões anteriores | Correções avaliadas conforme o impacto e a viabilidade. |

## Como reportar uma vulnerabilidade

Não abra uma issue pública. Envie pelo [relato privado do GitHub](https://github.com/bcristovam-dev/tokibi-studio/security/advisories/new). Se ele não estiver disponível, peça um contato privado pelo [perfil do mantenedor](https://github.com/bcristovam-dev), sem os detalhes técnicos.

Inclua a versão ou o commit, como reproduzir, o impacto e uma evidência mínima com dados fictícios. Remova senhas, tokens, chaves e dados pessoais.

## Limites de segurança

- **Cofre e sessões.** `TOKIBI_VAULT_KEY` cifra credenciais e assina os logins. Cada instalação precisa de uma chave própria. A chave de exemplo dos testes é pública e o app a recusa em produção.
- **APIs externas.** As chamadas passam pelo proxy, que bloqueia endereços locais, privados e de metadados de nuvem.
- **Aprovação humana.** Nas automações, a escrita por conexões que exigem aprovação para até uma pessoa decidir. A etapa `notify` envia para o webhook configurado sem pedir aprovação.
- **Memória do assistente.** Cada pessoa vê só os próprios fatos, por workspace. O filtro de senhas e chaves reduz erros, mas não reconhece todos os formatos.
- **Conta de demonstração.** `npm run db:seed` cria um usuário com senha conhecida. Não rode o seed em uma instalação acessível pela rede.
