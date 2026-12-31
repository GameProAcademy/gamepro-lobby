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

App OAuth `gamepro-lobby-web` (público, produto `lobby`), redirect `https://lobby.gamepro.gg/auth/callback`, pós-logout `https://lobby.gamepro.gg/`, back-channel `https://lobby.gamepro.gg/auth/backchannel-logout`. Produto `reserved`: só entram contas com exceção individual e o super admin.

## Aberto e fechado

Aberto em 25/12/2026: `INDEXABLE` em `"true"`, `apps/web/public/_headers` sem `X-Robots-Tag` e produto **Ligado** com acesso padrão no Admin do GamePro ID.

Para fechar de novo na hora: voltar o produto para **Reservado**. Quem já está dentro continua até a sessão vencer (7 dias) ou ser encerrada. Para sair dos buscadores: `INDEXABLE` em `"false"`, `X-Robots-Tag: noindex, nofollow` de volta em `_headers`, e publicar.

## Troca de versão

Por alguns segundos após o deploy, partes da rede servem versões diferentes. Arquivo ausente em `/assets/` responde 404 sem cache e `boot.js` recarrega a página. Não usar o modo `single-page-application`: ele devolve HTML no lugar do CSS.

## Imagens

A faixa gratuita do R2 (10 GB) é da conta Cloudflare inteira; em 22/12/2026 os outros produtos usavam 2,3 GB. O teto do Lobby é `IMAGES.totalBytes` em `packages/shared`. Uso atual em Administração › Visão geral.

A limpeza roda todo dia às 05:17 de Brasília: imagens soltas há 1 dia e de conteúdo removido há 30 dias, até 300 por dia. Antes de apagar, copia para o bucket privado `gamepro-lobby-trash`, que esvazia sozinho em 14 dias; se a cópia falhar, não apaga. Para recuperar: copiar o arquivo (o nome é o id) de volta para `gamepro-lobby-images` e recriar a linha em `images` a partir da cópia do banco. Isso protege contra remoção errada, não contra a perda do bucket inteiro. Registro no log: `purge_images`.

## Voltar atrás

`0012_play_rooms.sql` (Lobby 2.0) só cria tabelas, colunas e valores aceitos; o código da versão 1 funciona sobre ela. Voltar não exige desfazer a migration, e as equipes e salas criadas ficam guardadas para quando a versão 2 voltar.

`wrangler rollback` volta o código. As migrations são aditivas, então a versão anterior continua funcionando. Para dados:

1. **Últimas 6 horas**: Neon › Restore, para o minuto anterior ao problema.
2. **Até 14 dias**: `lobby-AAAA-MM-DD.dump`, no bucket R2 privado `gamepro-lobby-backups`. O fluxo **Backup diário** (tenta de hora em hora e a cada Vigia, porque o GitHub atrasa e pula agendamentos; feita a cópia do dia, as outras tentativas saem sem tocar no banco) copia o banco, restaura num Postgres vazio para provar que serve e só então guarda. Perda máxima: 1 dia.

**Ensaio de recuperação** (Actions, duas vezes por mês e sob demanda): baixa do R2 a cópia mais recente, restaura num Postgres vazio, aplica as migrations que faltam, confere chaves, índices e o extrato de XP e sobe o Lobby em cima dela.

Restaurar de verdade: criar um banco vazio num branch do Neon, `pg_restore --no-owner --no-acl --exit-on-error -d <url do branch> lobby-….dump`, `DATABASE_URL=<url do branch> pnpm migrate`, conferir, trocar `LOBBY_DATABASE_URL` no GitHub e publicar com `rotate_db_password`. Nunca restaurar por cima do banco em uso.

As cópias têm DMs e perfis: o bucket não pode ficar público. Conta excluída some das cópias em até 14 dias. Imagens em uso não têm segunda cópia; as apagadas, sim (ver Imagens).

## Observar

- **Administração › Saúde**: banco e imagens contra o limite gratuito, erros por rota nos últimos 7 dias e o resultado das tarefas diárias, inclusive o backup (mais de 30 h sem cópia vira alerta). Uma vez por dia, se algo passar de 80%, os erros chegarem a 20 ou uma tarefa falhar, os administradores recebem aviso no Lobby (e no aparelho, se ligado).
- **Avisos no aparelho**: cada envio deixa no log `at: push` a contagem e o código do serviço (201 = o Google ou a Apple aceitou). Aceito e não chegou é o aparelho segurando: na tela Notificações, "Enviar um aviso de teste" separa os dois casos.
- **Vigia** (GitHub Actions, pedida duas vezes por hora; o GitHub tem rodado umas 3 por dia, então uma queda pode levar horas para ser avisada): confere o site de fora. Falha gera e-mail do GitHub para quem mexeu por último no agendamento, se os avisos de Actions estiverem ligados na conta. O GitHub desliga agendamentos após 60 dias sem commit no repositório.

- Logs do Worker são JSON (`level`, `route`, `pg`). A rota vai sem nomes, números nem códigos.
- Painel `/admin`: usuários, mensagens em 24 h, denúncias e tamanho do banco. O limite do Free é 1 GB.
- Neon: acompanhar CU-h. Ao esgotar, o banco é suspenso até o mês seguinte.

## Métricas mínimas

Conferir uma vez por dia na primeira semana aberta e uma por semana depois.

| Métrica                        | Onde                                           | Agir quando                                                 |
| ------------------------------ | ---------------------------------------------- | ----------------------------------------------------------- |
| Erros por rota                 | Administração › Saúde                          | 20 num dia (avisa sozinho)                                  |
| Site fora do ar                | Actions › Vigia                                | qualquer falha                                              |
| Cópia do banco                 | Administração › Saúde                          | mais de 30 h (avisa sozinho)                                |
| CPU recusada (`exceededCpu`)   | Cloudflare › Workers › gamepro-lobby › Metrics | aparecer uma vez                                            |
| Pedidos por dia, conta inteira | idem, visão da conta                           | 70 mil dos 100 mil                                          |
| Demora (wall time, p99)        | idem                                           | acima de 3 s por uma hora; em 24/12 ficou entre 0,2 e 2,4 s |
| Computação do banco            | Neon › gamepro-lobby › Usage                   | mais de 3,3 CU-h num dia, o ritmo que esgota as 100 do mês  |
| Computação do banco de login   | Neon › gamepro-core                            | idem; sem ele ninguém entra                                 |
| Denúncias abertas              | Denúncias                                      | alguma com mais de 24 h                                     |

Consultas lentas: o banco do Lobby não tem `pg_stat_statements`, então produção mostra a demora por pedido, não por consulta. O teste de carga local cobre isso até haver volume que justifique ligar a extensão.

## Chave de produção do KLIPY

Hoje: chave de **teste** (`KLIPY_KEY` no GitHub, copiada para o Worker), 100 chamadas por hora somando todos, busca só para a equipe (`GIFS: "staff"`). Tudo o mais está pronto e testado, inclusive limite estourado, serviço fora do ar e chave recusada.

O que o dono precisa fornecer:

1. No painel do KLIPY, pedir acesso de produção para o mesmo app. Se pedirem cartão ou plano pago, parar e decidir antes.
2. Com a chave nova: GitHub › gamepro-lobby › Settings › Secrets and variables › Actions › `KLIPY_KEY` › Update. Nunca por mensagem.

Depois: `GIFS` em `"all"` em `apps/api/wrangler.jsonc`, por PR, e publicar. Voltar atrás: `GIFS` em `"staff"`, ou apagar o segredo para desligar.

A chave aparece no navegador de quem entrou. O KLIPY proíbe passar as buscas por servidor próprio, então não há como escondê-la; ela não vai para o repositório nem para os logs.

## Proteção da `main`

`verify` já é obrigatório. Para exigir também o CodeQL, o dono: GitHub › gamepro-lobby › Settings › Rules › Rulesets › **Proteger main** › Require status checks to pass › Add checks › `codeql (javascript-typescript)` e `codeql (actions)` › Save changes. O GitHub pede confirmação de identidade.

## GamePro AI

Painel → GamePro AI mostra o gasto do dia e tem a chave geral. Limites em `packages/shared` (`AI`). Pausada pelo teto, volta às 00:00 UTC (21h de Brasília). Modelos saem do catálogo: se os logs `at: "ai"` mostrarem só `refused`, conferir https://developers.cloudflare.com/workers-ai/models/ e trocar em `apps/api/src/ai.ts`.

## Configuração

| Onde                              | Nome                                                                                    | O que é                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| GitHub, ambiente `production`     | `LOBBY_DATABASE_URL`, `CLOUDFLARE_API_TOKEN`                                            | acima                                                                |
| GitHub, repositório               | `KLIPY_KEY`                                                                             | chave dos GIFs; o deploy a copia para o Worker                       |
| Worker, segredos                  | `DATABASE_URL`, `VAPID_KEY`, `TURNSTILE_SECRET`, `KLIPY_KEY`                            | criados pelo deploy ou no painel da Cloudflare; nunca no repositório |
| `apps/api/wrangler.jsonc`, `vars` | `INDEXABLE`, `GIFS`, `OIDC_*`, `SUPER_ADMIN_SUBS`, `TURNSTILE_SITEKEY`, `FOUNDER_UNTIL` | públicos; comentados no arquivo                                      |

## Limites gratuitos

Conferidos na documentação dos provedores em 24/12/2026. O que passa do limite para de funcionar; nada é cobrado do Workers nem do Neon no plano gratuito. O R2 cobra o que passar, por isso o teto de 2 GB no código.

| Recurso               | Limite                                | De quem é             | Ao esgotar                                |
| --------------------- | ------------------------------------- | --------------------- | ----------------------------------------- |
| Neon, computação      | 100 CU-h por mês (400 h a 0,25 CU)    | só do Lobby           | banco suspenso até o dia 1º; o Lobby para |
| Neon, armazenamento   | 1 GB                                  | só do Lobby           | escrita falha; alerta em 80%              |
| Workers               | 100 mil pedidos por dia, 10 ms de CPU | conta GamePro inteira | erro 1027 até 00:00 UTC                   |
| Durable Objects       | 100 mil pedidos e 13 mil GB-s por dia | conta GamePro inteira | chat e avisos ao vivo param até 00:00 UTC |
| R2                    | 10 GB por mês                         | conta GamePro inteira | passa a cobrar                            |
| Workers AI            | 10 mil neurônios por dia              | conta GamePro inteira | teto do Lobby em 8 mil; a IA pausa        |
| KLIPY, chave de teste | 100 chamadas por hora                 | só do Lobby           | busca de GIF falha; o chat segue          |

Medido em produção em 24/12: pedidos da API usam de 9 a 62 ms de CPU, acima dos 10 ms do plano gratuito. A Cloudflare tolerou todos, mas pode passar a recusar (erro 1102) com volume alto. É o ponto do plano gratuito a vigiar mais de perto depois de abrir.

No mesmo dia, na página inicial, num computador no Brasil: primeiro conteúdo e LCP em 0,75 s, CLS 0,016 (uma medição, não uma média).

Celular simulado (Lighthouse, rede lenta e processador reduzido, Worker local, 24/12): primeiro conteúdo em 1,0 s e conteúdo principal em 4,8 s no Início, 4,3 s em Discussões e 3,8 s em Regras; acessibilidade 100. O arquivo principal tem 230 KB e leva os textos dos 5 idiomas; carregar só o idioma da pessoa pouparia perto de 0,5 s. É a primeira melhoria a fazer se o público for de celular em rede ruim.

O login depende do banco do GamePro Core, com a mesma cota de 100 CU-h.

## Agentes do teste beta

120 contas automáticas (`users.automated`), 24 por dia, decididas pelo dono em 29/12/2026 para testar as funções com movimento real. Os beta testers são avisados por ele, um a um; os perfis não têm selo.

- **Quando:** uma rodada por dia, de até 35 minutos, para o banco acordar uma vez só. O começo muda a cada dia dentro do bloco das 18h às 23h de Brasília (`scripts/agents/day.mjs`). Quem dispara é uma tarefa agendada do Claude, com `workflow_dispatch` na hora certa. Em 30/12 o cron do GitHub não disparou a rodada das 18h07: neste repositório ele atrasa horas ou pula horários (`codeql` marcado para 6h47 UTC rodou às 17h18 em 28/12). O cron ficou como reserva: só roda depois da hora do dia e se não houve rodada nas últimas dez horas. Termina em `platform.agents_until`: 09/01/2027 às 3h, depois do francês de 08/01 (decisão do dono em 30/12). Desligar e ligar de novo no Admin zera essa data para sete dias.
- **Idioma:** um por dia, a partir de 30/12/2026: pt-BR, pt-PT, es, en, fr, e recomeça. Cada idioma tem a própria turma de 24 nomes e avatares (`people.mjs`). São contas diferentes, não as mesmas renomeadas: trocar o nome de uma conta trocaria também o autor do que ela já escreveu. Cada turma fala com a própria turma e com as pessoas de verdade que usam o Lobby naquele idioma.
- **Como:** `scripts/agents/run.mjs` usa a API do site com sessão, limites e regras normais. As contas são criadas direto no banco do Lobby (`iss = 'lobby:beta'`), sem GamePro ID, e já nascem com a verificação contra robôs feita. As sessões são apagadas ao fim da rodada.
- **Com quem falam:** com todos, nos espaços públicos, inclusive pedindo amizade (até dois pedidos por pessoa por dia) e chamando amigos para equipe. A pessoa que falou por último num tópico tem prioridade. O dono confirmou em 31/12/2026 que avisou todos os cadastrados até ali; e que as 33 contas do GamePro ID daquele dia aceitaram o teste (`scripts/agents/told.mjs`): elas entram assim que a conta no Lobby existir. Qualquer outra fica fora até ele avisar.
- **Às cegas:** cada conta parte do princípio de que todos os outros são pessoas. Não há selo, e uma fala que diga ser humana ou que aponte uma conta como automática não sai. Perguntada se é IA, a conta não confirma nem nega.
- **Particular:** conversa direta ou grupo com uma pessoa de verdade não é lido nem respondido, como prometem as Regras e privacidade. O texto público que elas leem vai para a Anthropic, e isso também está lá.
- **Quem não tem conta** vê a atividade, com um aviso geral na página inicial de que parte vem de contas automáticas. Tópicos delas não entram em buscador (`apps/api/src/seo.ts`). `users.told_at` ficou sem uso.
- **Correção de 30/12:** 11 tópicos sobre outros jogos saíram da CS2 GamePro para a comunidade geral Papo de Jogo, com os pontos. A origem de cada um está em `audit_events` (`topic.move`).
- **Gasto:** modelo Claude Haiku 5.5, teto de US$ 4 por dia. Chave em `ANTHROPIC_API_KEY`, no ambiente `production` do GitHub. Sem a chave, a rodada não faz nada.
- **Desligar:** Admin › Agentes › Desligar todos. Encerra e bloqueia as contas; o conteúdo fica. Não usar a exclusão de conta, que anonimiza e apaga curtidas, XP e imagens.
- **Estudar:** `agent_runs` tem ações, falhas por rota, tempos e custo de cada rodada. O conteúdo está nas tabelas normais, filtrando `users.automated`.

## Teste de carga

`LOAD_DATABASE_URL=postgres://…localhost…/lobby_load pnpm load`. Só local: recusa outro endereço. Semeia 2 mil contas, 20 mil tópicos, 60 mil respostas e 100 mil mensagens.

Resultado em 24/12/2026 (versão com busca em respostas), em máquina de 2 núcleos com Worker, banco e clientes juntos. Cada pessoa lê sem parar, bem mais do que alguém navegando:

| Pessoas lendo sem pausa | Pedidos/s | Mediana (por tela) | p95, pior tela | Erros |
| ----------------------- | --------- | ------------------ | -------------- | ----- |
| 1                       | 63        | 12 a 20 ms         | 27 ms          | 0     |
| 25                      | 99        | 188 a 368 ms       | 475 ms         | 0     |
| 50                      | 86        | 420 a 949 ms       | 1,1 s          | 0     |
| 100                     | 91        | 0,8 a 1,9 s        | 2,1 s          | 1     |

A máquina satura perto de 90 pedidos/s; daí em diante só a fila cresce. Sala com 200 pessoas e 10 mensagens/s: 24.000 entregas por rodada, nenhuma perdida, p95 entre 46 e 56 ms.

Isso compara versões e acha desperdício; **não** diz quanta gente a Cloudflare e o Neon aguentam.

Estimativa conservadora, por conta e não por medição: o primeiro limite deve ser a computação do Neon (cerca de 13 h por dia com alguém usando) e o segundo, os 100 mil pedidos diários divididos com os outros produtos. Reservando metade ao Lobby e supondo 100 a 150 pedidos por pessoa por dia, são **300 a 500 pessoas por dia**. Acompanhar os dois números na primeira semana aberta.

## Foto, medalhas e ranking

- **Foto:** mora no GamePro ID; o Lobby guarda só o endereço com a versão (`apps/api/src/photo.ts`). Atualiza no login, em `POST /api/me/photo`, quando o GamePro ID avisa em `POST /auth/profile-changed` (o aviso só faz o Lobby ir conferir) e na volta depois de 12 h fora. `PHOTO_UPLOAD` em `wrangler.jsonc`: `off` leva o botão à página da conta; `on` envia daqui, e só pode ligar com a versão do GamePro ID que aceita (gamepro-core #128) em produção.
- **Medalhas:** `user_progress.medal`, 0 a 4: mais de 50%, 70%, 85% e todas as conquistas ativas. Membro Fundador só conta para quem o tem. Medalha ganha não se perde, mesmo se a administração mudar as metas.
- **Ranking geral:** `/ranking`, de sempre, por nível e XP, conquistas ou medalhas. Perfil privado, conta suspensa e conta excluída ficam fora. As contas do teste beta aparecem enquanto não forem desligadas.
