# Ecossistema Tokibi

A direção do projeto é que os produtos Tokibi conversem entre si, com o Studio como uma futura extensão do Tokibi Desktop. **Hoje não há integração entre os dois.** Este documento registra a direção e o que falta decidir.

| Produto | Papel |
| --- | --- |
| Tokibi Desktop | Aplicativo Windows com ambientes, widgets, companheiro e painel de agentes |
| Tokibi Studio | Assistente pessoal, dados, dashboards e automações, na web |

## O que já é igual

- Versão no manifesto, sincronizada por `version:bump` e `version:check`.
- Changelog com os mesmos estados.
- Dependabot, `npm audit` e Gitleaks nos pull requests.
- Documentação em português e skills locais para agentes.

## Proposta de integração

A ordem sugerida vai do menor risco para o maior.

1. **Abrir o Studio pelo Desktop.** Um atalho usa o `GET /api/health` para saber se ele está no ar.
2. **Mostrar pendências.** O Painel do Desktop avisa quando uma automação espera aprovação.
3. **Conversar com o assistente.** O Desktop envia mensagens ao `tokibiAssistant`.

Os passos 2 e 3 precisam de uma credencial própria por dispositivo, com permissões limitadas e revogação. A sessão do Studio usa cookie de navegador e não deve ser copiada para o Desktop. O proxy do Studio bloqueia endereços locais por segurança, então a conexão deve partir do Desktop.

## Decisões em aberto

- Onde o Studio roda quando for extensão: no próprio PC ou em um servidor.
- Se a conta será a mesma nos dois produtos.
- Se a memória do assistente será compartilhada com o Desktop.
