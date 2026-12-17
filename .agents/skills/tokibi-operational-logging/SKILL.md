---
name: operational-logging
description: Define logging operacional e diagnósticos locais com redaction, falhas e política de retenção.
---

# Logging operacional

Use quando uma mudança criar ou alterar logs, sinks, diagnósticos, níveis ou retenção.

- Confirme onde a mensagem nasce, quem pode ler e se persiste.
- Registre o mínimo: evento, severidade, código estável e correlação permitida.
- Redija antes da gravação; não registre segredo, cookie, conversa integral, prompt privado, payload sensível ou caminho do usuário.
- Prefira erro estável a texto bruto de provedor ou biblioteca.
- Logging opcional não deve derrubar a operação principal; confirmação de ledger segue seu contrato próprio.
- Antes de criar arquivo, defina dono, diretório, permissões, volume, retenção, rotação e exclusão.
- Não alegue retenção ou monitoramento sem implementação observável.
- Atualize docs/seguranca/, revisão, qualidade e handoff.