# Operação

## Primeira publicação (ordem)

1. **Neon:** criar o projeto `gamepro-lobby` (Free, `aws-us-east-1`, PG 17). Nunca usar o banco do Core.
2. **Papéis do banco:** aplicar as migrations com o dono e criar um papel `lobby_app` só com leitura e escrita para o Worker.
3. **Migrations:** `DATABASE_URL=<url direta, do dono> pnpm migrate`.
4. **GamePro ID:** Admin › Apps OAuth, criar
   - ID `gamepro-lobby-web`, app `lobby`, tipo público
   - redirect `https://lobby.gamepro.gg/auth/callback`
   - pós-logout `https://lobby.gamepro.gg/`
   - back-channel `https://lobby.gamepro.gg/auth/backchannel-logout`
5. **Acesso:** o produto `lobby` está `reserved` no Core. Liberar primeiro só contas de teste (exceção individual) e abrir para todos no lançamento.
6. **Worker:** `wrangler secret put DATABASE_URL` (URL com pooler, papel `lobby_app`), preencher `SUPER_ADMIN_SUBS` e `pnpm build && pnpm --filter @lobby/api run deploy`.
7. **Domínio:** ligar `lobby.gamepro.gg` ao Worker depois de registrar o estado do DNS.
8. **Validar:** `/health`, `/ready`, login real com duas contas, chat entre elas e logout global.

## Voltar atrás

`wrangler rollback` volta o código. As migrations são aditivas, então a versão anterior continua funcionando. Para dados, o Neon Free restaura as últimas 6 horas.

## Observar

- Logs do Worker são JSON (`level`, `path`, `pg`).
- Painel `/admin`: usuários, mensagens em 24 h, denúncias e tamanho do banco. O limite do Free é 1 GB.
- Neon: acompanhar CU-h. Ao esgotar, o banco é suspenso até o mês seguinte.
