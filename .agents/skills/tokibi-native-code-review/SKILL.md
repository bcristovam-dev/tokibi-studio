---
name: native-code-review
description: Revisa mudanças Rust, Tauri, TypeScript e configuração nativa com foco em contratos, confiabilidade e segurança.
---

# Revisão da shell nativa

## Fontes

Leia HANDOFF.md, AGENTS.md, CODE_REVIEW.md, QUALITY.md, SECURITY_REVIEW.md quando aplicável, contratos e documentação da área.

## Processo

1. Mapeie arquivos e fronteiras incluídas na mudança.
2. Siga cada chamada da interface até validação, autoridade, efeito, falha e retorno.
3. Verifique ownership e limites de módulos, async, cancelamento, recursos e locks quando aplicável.
4. Examine configuração Tauri, capabilities, CSP, comandos expostos e superfícies remotas.
5. Confirme compatibilidade e estado de migração de dados.
6. Execute apenas validações proporcionais e autorizadas; relate exatamente o que executou.
7. Aponte achados com severidade, caminho/linha, evidência, impacto e sugestão.

## Focos

- Frontend sem acesso privilegiado arbitrário.
- Comandos estreitos e contratos versionados.
- Core sem dependência da UI ou de Tauri.
- Nenhum segredo em bundle, log ou fixture.
- Estados de janela e UI previsíveis ao falhar.
- Nenhuma alegação de paridade sem cenário observável e retorno.

