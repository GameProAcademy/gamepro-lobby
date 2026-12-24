# GamePro Lobby

Rede social gamer multi-game do ecossistema GamePro: encontrar jogadores e montar equipe, chat ao vivo, comunidades com discussões, salas para assistir junto, eventos e progresso, com login pelo GamePro ID e 5 idiomas.

**Estado:** no ar em https://lobby.gamepro.gg. O que foi validado, como, e o que falta: [docs/STATUS.md](docs/STATUS.md).

## Rodar os testes localmente

Requer Node 22, pnpm 10 e um Postgres local com dois bancos vazios (os testes apagam tudo neles e recusam endereço que não seja local).

```bash
pnpm install
export TEST_DATABASE_URL=postgres://usuario:senha@localhost:5432/lobby_test
export E2E_DATABASE_URL=postgres://usuario:senha@localhost:5432/lobby_e2e
pnpm verify   # formatação, lint, tipos, testes e build
pnpm e2e      # Worker real + navegador, com login OIDC de teste
```

## Onde fica cada coisa

| Pasta                 | Conteúdo                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/api`            | Worker (Hono), Durable Objects e rotas                                                                                                           |
| `apps/web`            | Interface React                                                                                                                                  |
| `packages/shared`     | Regras de XP, conquistas, permissões e validação usadas pelos dois lados                                                                         |
| `database/migrations` | SQL versionado; arquivo aplicado não muda                                                                                                        |
| `docs`                | [Arquitetura](docs/ARCHITECTURE.md), [API](docs/API.md), [Operação](docs/OPERATIONS.md), [Segurança](docs/SECURITY.md), [Estado](docs/STATUS.md) |
