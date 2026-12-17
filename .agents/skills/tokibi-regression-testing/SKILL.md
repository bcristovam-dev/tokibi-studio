---
name: tokibi-regression-testing
description: Planeja, escreve e executa testes de regressão isolados no Tokibi para regras puras, UI e jornadas nativas Windows, com evidência reprodutível.
metadata:
  short-description: Testes de regressão isolados do Tokibi
---

# Testes de regressão do Tokibi

Use ao corrigir bugs recorrentes, alterar comportamento já validado, ou quando uma regressão precisar ficar protegida para os próximos blocos. Esta skill complementa validações de contrato; não substitui a cobertura E2E específica de outro produto.

## Fluxo

1. Leia `HANDOFF.md`, `AGENTS.md`, o índice `docs/README.md` e o teste/documento da superfície afetada. Diferencie o que o código executa do que os planos apenas propõem.
2. Descreva o comportamento observável que falha e transforme cada causa confirmada em um caso de regressão. Não codifique como fato uma hipótese sem reprodução ou evidência.
3. Prefira a menor camada que prova a regra: teste puro para política determinística; integração para fronteira real entre módulos; teste de UI nativo quando janela, ponteiro, DPI, foco, geometria ou animação forem parte do defeito.
4. Isole arquivos, configuração, identificador de app, dados locais, processos auxiliares e portas por execução dentro do próprio repositório. **Nunca crie scripts de teste, probes HTML/JS, perfis temporários de navegador ou capturas em diretórios externos de `scratch` (`AppData/.../brain/.../scratch`):** testes persistentes ficam em `apps/windows/tests/`, geradores em `tools/`, e capturas, logs, evidências `.json` e perfis temporários ficam em `target/<escopo>/` (ou `apps/windows/src-tauri/target/` para Tauri/Cargo). Não encerre nem altere uma instância normal do Tokibi ou processos de usuário. Limpe somente recursos criados pelo teste e preserve capturas/logs locais em `target/` quando servirem de diagnóstico.
5. Cubra sucesso, entradas inválidas, cancelamento/repetição e resultado observável conforme o risco. Em UI, observe os estados intermediários e a estabilidade final; resolução de Promise ou sucesso de build não prova o efeito visual.
6. Execute os testes adicionados, o build afetado e `git diff --check`. Relate o que foi executado, o resultado e qualquer limitação de ambiente; não marque como aprovado um cenário que não abriu ou não foi observado.
7. Comente funções, parâmetros, tipos e loops novos ou alterados em PT-BR segundo `code-comments/SKILL.md`. Atualize o índice de testes e os registros do projeto quando a cobertura se tornar uma proteção persistente.

## Harness do Notch Windows

O roteiro `apps/windows/tests/notch-transition-ui.smoke.ps1` inicia uma instância Tauri com identificador próprio (`com.tokibi.dock.ui-test`), controla o mouse real e confirma os limites nativos de compacto, hover e painel. O target do Cargo, a configuração de execução, stdout/stderr e as capturas ficam em `apps/windows/src-tauri/target/`. O log operacional isolado fica em `%LOCALAPPDATA%\com.tokibi.dock.ui-test\logs\tokibi-operational.jsonl`.

Execute em Windows interativo, sem outra instância com título `Tokibi` aberta:

```powershell
cd apps/windows
npm run test:unit
npm run test:notch:ui
```

O teste de UI interage com o desktop e exige uma sessão Windows interativa. Não o execute em sessão sem desktop, não minimize/oculte a janela de teste e não remova resultados de `target/` antes de revisar a falha. Ele escolhe a primeira porta livre entre 14323 e 14342 e nunca encerra quem já estiver usando uma porta.

## Manutenção

- Mantenha testes determinísticos sem rede, credenciais ou conteúdo real de provedores.
- Um teste isolado deve falhar quando a regra quebrar e explicar a expectativa no nome do caso.
- Preserve stdout/stderr e capturas sob `target/`. O identificador próprio separa os dados locais/logs da instância de teste do perfil normal do Tokibi; não reutilize o identificador de produção.
- Se um cenário visual for intermitente, capture a sequência e corrija sincronização/observabilidade; não aumente timeouts ou relaxe asserções sem explicar a evidência.
- Registre no `DEV_DIARY.md` a falha reproduzida, correção, testes executados e pendências; atualize `HANDOFF.md` por último.
