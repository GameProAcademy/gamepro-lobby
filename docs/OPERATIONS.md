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

`wrangler rollback` volta o código. As migrations são aditivas, então a versão anterior continua funcionando. Para dados, o Neon Free restaura as últimas 6 horas.

## Observar

- Logs do Worker são JSON (`level`, `path`, `pg`).
- Painel `/admin`: usuários, mensagens em 24 h, denúncias e tamanho do banco. O limite do Free é 1 GB.
- Neon: acompanhar CU-h. Ao esgotar, o banco é suspenso até o mês seguinte.

## GamePro AI

Painel → GamePro AI mostra o gasto do dia e tem a chave geral. Limites em `packages/shared` (`AI`). Pausada pelo teto, volta às 00:00 UTC (21h de Brasília). Modelos saem do catálogo: se os logs `at: "ai"` mostrarem só `refused`, conferir https://developers.cloudflare.com/workers-ai/models/ e trocar em `apps/api/src/ai.ts`.
