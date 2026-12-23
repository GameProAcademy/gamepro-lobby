# Operação

## Publicar

Actions › **Publicar em produção** › Run workflow, na `main`. O fluxo exige CI aprovado, aplica as migrations, publica o Worker em `lobby.gamepro.gg` e roda `scripts/smoke.mjs`, que espera o commit publicado (`/health` › `version`) estabilizar na rede. Na primeira vez, marcar `rotate_db_password`.

Segredos do ambiente `production` do GitHub:

| Nome                   | O que é                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `LOBBY_DATABASE_URL`   | URL direta (sem pooler) do papel `lobby_owner`, projeto Neon `gamepro-lobby`              |
| `CLOUDFLARE_API_TOKEN` | token do modelo "Edit Cloudflare Workers", restrito à conta GamePro e à zona `gamepro.gg` |

O Worker não usa o dono do banco: `scripts/runtime-role.mjs` cria o papel `lobby_app`, sem poder alterar o ledger de XP nem a auditoria.

## GamePro ID

App OAuth `gamepro-lobby-web` (público, produto `lobby`), redirect `https://lobby.gamepro.gg/auth/callback`, pós-logout `https://lobby.gamepro.gg/`, back-channel `https://lobby.gamepro.gg/auth/backchannel-logout`. Na fase de teste o produto continua `reserved` e só entram contas com exceção individual.

No lançamento: abrir o produto no Admin do GamePro ID e trocar `INDEXABLE` para `"true"` (e tirar `X-Robots-Tag` de `apps/web/public/_headers`).

## Troca de versão

Por alguns segundos após o deploy, partes da rede servem versões diferentes. Arquivo ausente em `/assets/` responde 404 sem cache e `boot.js` recarrega a página. Não usar o modo `single-page-application`: ele devolve HTML no lugar do CSS.

## Imagens

A faixa gratuita do R2 (10 GB) é da conta Cloudflare inteira; em 22/12/2026 os outros produtos usavam 2,3 GB. O teto do Lobby é `IMAGES.totalBytes` em `packages/shared`. Uso atual em Administração › Visão geral.

A limpeza roda todo dia às 05:17 de Brasília: imagens soltas há 1 dia e de conteúdo removido há 30 dias. Registro no log: `purge_images`.

## Voltar atrás

`wrangler rollback` volta o código. As migrations são aditivas, então a versão anterior continua funcionando. Para dados:

1. **Últimas 6 horas**: Neon › Restore, para o minuto anterior ao problema.
2. **Até 14 dias**: `lobby-AAAA-MM-DD.dump`, no bucket R2 privado `gamepro-lobby-backups`. O fluxo **Backup diário** (tenta 5 vezes ao dia, porque o GitHub atrasa e pula agendamentos; feita a cópia do dia, as outras tentativas saem sem tocar no banco) copia o banco, restaura num Postgres vazio para provar que serve e só então guarda. Perda máxima: 1 dia.

Restaurar uma cópia: criar um branch vazio no Neon, `pg_restore --no-owner --no-acl --exit-on-error -d <url do branch> lobby-….dump`, conferir, trocar `LOBBY_DATABASE_URL` no GitHub e publicar com `rotate_db_password`. Nunca restaurar por cima do banco em uso.

As cópias têm DMs e perfis: o bucket não pode ficar público. Conta excluída some das cópias em até 14 dias. As imagens do R2 não têm cópia.

## Observar

- **Administração › Saúde**: banco e imagens contra o limite gratuito, erros por rota nos últimos 7 dias e o resultado das tarefas diárias, inclusive o backup (mais de 48 h sem cópia vira alerta). Uma vez por dia, se algo passar de 80%, os erros chegarem a 20 ou uma tarefa falhar, os administradores recebem aviso no Lobby (e no aparelho, se ligado).
- **Avisos no aparelho**: cada envio deixa no log `at: push` a contagem e o código do serviço (201 = o Google ou a Apple aceitou). Aceito e não chegou é o aparelho segurando: na tela Notificações, "Enviar um aviso de teste" separa os dois casos.
- **Vigia** (GitHub Actions, duas vezes por hora quando o GitHub não pula): confere o site de fora. Falha gera e-mail do GitHub para quem mexeu por último no agendamento, se os avisos de Actions estiverem ligados na conta. O GitHub desliga agendamentos após 60 dias sem commit no repositório.

- Logs do Worker são JSON (`level`, `path`, `pg`).
- Painel `/admin`: usuários, mensagens em 24 h, denúncias e tamanho do banco. O limite do Free é 1 GB.
- Neon: acompanhar CU-h. Ao esgotar, o banco é suspenso até o mês seguinte.

## GamePro AI

Painel → GamePro AI mostra o gasto do dia e tem a chave geral. Limites em `packages/shared` (`AI`). Pausada pelo teto, volta às 00:00 UTC (21h de Brasília). Modelos saem do catálogo: se os logs `at: "ai"` mostrarem só `refused`, conferir https://developers.cloudflare.com/workers-ai/models/ e trocar em `apps/api/src/ai.ts`.

## Teste de carga

`LOAD_DATABASE_URL=postgres://…localhost…/lobby_load pnpm load`. Só local: recusa outro endereço. Semeia 2 mil contas, 20 mil tópicos, 60 mil respostas e 100 mil mensagens.

Resultado em 22/12/2026, em máquina de 2 núcleos com Worker, banco e clientes juntos: uma pessoa por vez, toda leitura responde em até 29 ms (mediana); 25 pessoas sem pausa, 71 pedidos/s, p95 até 734 ms, com a máquina no limite; sala com 200 pessoas e 10 mensagens/s, 29.800 entregas, nenhuma perdida, p95 67 ms. Serve para comparar versões e achar desperdício (foi assim que a presença caiu de 172 MB para 4 MB por sala cheia); não prevê a capacidade da Cloudflare nem do Neon.
