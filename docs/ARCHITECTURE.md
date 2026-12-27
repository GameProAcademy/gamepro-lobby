# Arquitetura

```
Navegador ── HTTPS ──> Worker gamepro-lobby ── SQL ──> Neon (projeto exclusivo do Lobby)
    └────── WebSocket ──> Worker ──> Durable Object Room (um por conversa)
                                └──> Durable Object UserHub (um por pessoa)
Login: Worker <── OIDC, code + PKCE ──> id.gamepro.gg
```

## Decisões

1. **Um único Worker** serve a interface, a API e os WebSockets. Mesma origem: sem CORS e com cookie `HttpOnly`.
2. **O Postgres é a verdade; os Durable Objects só distribuem.** A mensagem é gravada, a transação é confirmada, e só então é distribuída e o remetente recebe sucesso. Reenvio com o mesmo `clientId` devolve a mensagem já gravada. Ao reconectar, o cliente pede o que veio depois do último id.
3. **Presença e "digitando" nunca tocam no banco.** O Neon Free dá 100 CU-h por projeto/mês (400 h a 0,25 CU) e dorme após 5 min sem uso. Um heartbeat no banco o manteria acordado o mês inteiro (cerca de 186 CU-h).
4. **BFF para o login.** Os tokens OAuth são usados uma vez, no servidor, e descartados. O banco guarda só `iss + sub`, o ID público e o hash da sessão; não guarda e-mail.
5. **Jogo é dado, não código.** Modos, ranks, funções e regiões ficam na tabela `games`; o LFG valida contra o cadastro do próprio jogo. Jogo novo entra por `PUT /api/admin/games/:id`.
6. **XP em ledger imutável**, concedido na mesma transação da ação. `unique (user_id, action, ref)` impede duplicação; limite diário e intervalo mínimo impedem farming; estorno grava linha negativa.
7. **Uma tabela de mensagens** para canais, DMs e grupos: as mesmas garantias em todos.

## Navegação

| Área        | Telas                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| Lobby       | Início `/`, Jogar Junto `/play`, Chat `/chat`, Comunidades `/communities`, Assistir Juntos `/watch`, Eventos `/events` |
| Minha área  | Meu perfil, Amigos, Meu progresso `/progress`, Notificações, Configurações                                             |
| Ferramentas | GamePro AI, também dentro de Jogar Junto, comunidades e progresso                                                      |

Discussões `/discussions` e Jogos `/games` ficam junto de Comunidades: um tópico é um registro só, mostrado na comunidade e na lista geral. Conquistas e ranking ficam em Meu progresso. O servidor responde 301 aos endereços antigos (`MOVED` em `apps/api/src/app.ts`), e `main.tsx` faz o mesmo para links internos já gravados em avisos.

## Jogar Junto

- **Disponibilidade** (`availability`): uma por pessoa, com fim obrigatório (até 12 h). Vencida, some das consultas sem tarefa agendada, que manteria o Neon acordado. Rank e função continuam em `user_games`, num lugar só.
- **O que há em comum** é calculado e mostrado pelo motivo (jogo, rank próximo, região, idioma, modo, estilo, funções diferentes), sem nota inventada.
- **Equipe** (`teams`) é uma conversa de grupo com jogo, tamanho e líder: o chat é o mesmo motor. Entra quem aceita convite ou é aceito numa vaga publicada por ela (`lfg_sessions.team_id`). O líder saiu: assume quem está há mais tempo.
- Convite só para amigos ou para quem está disponível, nunca atravessando bloqueio; até 20 pendentes, e quem recusou só pode ser chamado no dia seguinte.

## Salas sem evento

`watch_parties` tem `id` próprio: ou pertence a um evento, ou a um anfitrião. Os dois usam as mesmas rotas de reprodução e o mesmo chat. A privada só existe para quem tem o código (12 letras de um sorteio criptográfico). Encerra quando o anfitrião fecha, quando a equipe aceita uma denúncia ou após 12 h parada. "Aqui agora" vem das conexões abertas no Durable Object, não do banco.

## Imagens dos jogos

O cadastro tem 100 jogos (`0013_games_100.sql`), com apelidos para a busca. As capas são desenhos vetoriais próprios: `art.tsx` e `scenes.tsx` têm um cenário por tipo de jogo, e a cor e a composição mudam pelo código de cada um. Nenhum logotipo, personagem ou arte de editora é usado; jogo novo recebe uma cena gerada a partir do nome e da cor.

A administração pode enviar a capa de um jogo em Administração › Jogos (`images.game_id`). Ela substitui o cenário em todo o Lobby e é pública, como a página do jogo. Quem envia responde pelo direito de publicar a arte.

Todo campo de jogo usa a janela com busca de `game-picker.tsx`. Patentes, funções e modos só existem onde foram cadastrados; sem eles, o campo não aparece. A GamePro AI recebe só os jogos citados e os da própria pessoa, não os 100.

## Limites conhecidos do desenho

- Uma conexão Postgres por requisição. O Worker usa a URL com pooler (`scripts/runtime-role.mjs` troca o host para `-pooler`) e o papel `lobby_app`; só migrations e backup usam a URL direta do dono (`LOBBY_DATABASE_URL`, no GitHub). Se a latência incomodar, avaliar Hyperdrive.
- Sessão de 7 dias. O logout global do GamePro ID encerra na hora (back-channel), inclusive chats abertos e avisos no aparelho: o `UserHub` guarda em que salas a pessoa está e fecha as conexões; quem ainda tem sessão reconecta sozinho, mas retirar só o acesso ao Lobby no Admin do Core vale a partir do próximo login.
- Uma sala por conversa: comunidades com milhares de pessoas no mesmo canal exigirão dividir a distribuição.

## Fase 2: voz

Plano, custos e etapas em [VOICE.md](VOICE.md).

## Lembretes de evento

Um Durable Object `Clock` por evento marca um alarme para 15 min antes (ou para o início, se faltar menos). Uma varredura periódica por cron manteria o Neon acordado o mês inteiro e passaria das 100 CU-h gratuitas. Repetir o alarme não duplica avisos: a chave é `remind:<evento>`.

## Sincronia da sala

O anfitrião pode passar o controle a um confirmado (`watch_parties.controller_id`); se a pessoa sai do evento, ele volta ao anfitrião. O estado (tocando, segundo, quando mudou) fica no Postgres e é distribuído pela sala do chat. Cada tela calcula o ponto atual com a idade medida no servidor, corrige diferenças acima de 3 s e não mexe no player durante anúncio ou carregamento.

## Tradutor do navegador

A interface leva `translate="no"` (já existe em 5 idiomas): o tradutor do Chrome troca os nós de texto e o React passa a atualizar nós que saíram da tela, como um "Reconectando…" que não some. Só o texto das pessoas (`Prose`) pode ser traduzido. `boot.js` declara o idioma antes de o app abrir.

## Busca

`GET /api/search` (`routes/search.ts`) responde todos os tipos (comunidades, tópicos, respostas, jogadores, times, eventos e jogos) numa ida ao banco, cada consulta com a mesma regra de acesso da tela correspondente: o que a pessoa não poderia abrir não aparece, nem o título. Jogadores exigem login; perfis privados e bloqueios somem.

`fold()` tira acento e caixa no texto e no termo. Tópicos e respostas usam `tsvector` com começo de palavra (`find_words()`); jogadores, trigramas; o resto é pequeno e varrido direto. Com 50 mil tópicos e 20 mil pessoas, local: até 30 ms por tipo; termo de 2 letras que casa com tudo, 0,4 s. Limite de 60 buscas por minuto por pessoa ou IP.

## GamePro ID (Core)

O Lobby não tem login próprio. A conta nasce do `sub` do GamePro ID; senha, e-mail, verificação em duas etapas e permissão por produto são só do Core. O Lobby não guarda token: depois de validar o ID token, abre uma sessão própria, opaca, de 7 dias.

| Situação                                     | O que acontece                                                                                                                            |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Pessoa sem acesso ao produto                 | o Core não emite o código; o Lobby mostra "acesso negado"                                                                                 |
| Core fora do ar, pessoa já dentro            | nada muda: mensagens, amizades e permissões usam só o banco do Lobby                                                                      |
| Core fora do ar, pessoa entrando             | volta ao início com aviso, em até 10 s por chamada                                                                                        |
| Core fora do ar, pessoa saindo               | a sessão do Lobby acaba na hora; a do GamePro ID continua até a pessoa sair por lá                                                        |
| Saída global ou sessões encerradas pelo Core | aviso assinado (back-channel) apaga a sessão e derruba chat e telas. Se o Lobby estiver fora do ar nessa hora, a sessão pode durar 7 dias |
| Acesso ao produto retirado no Core           | só vale na próxima entrada, a menos que o Core encerre as sessões da pessoa                                                               |
| Sessão vencida                               | pede entrada de novo; não há renovação silenciosa                                                                                         |
| Chaves do Core trocadas                      | o JWKS é buscado de novo quando aparece uma chave desconhecida                                                                            |

Queda do Core não perde mensagem, não altera amizade nem mostra dado a quem não podia ver: nenhuma dessas operações o consulta.

## GIFs

KLIPY (`apps/web/src/gif.tsx`), decisão do dono em 23/12/2026. As regras deles proíbem passar buscas ou arquivos por servidor próprio sem aprovação, guardar arquivos e reordenar resultados: por isso o navegador fala direto com `api.klipy.com` e `static*.klipy.com`, liberados na CSP, e a chave (`KLIPY_KEY`) chega ao navegador de quem entrou. Ela identifica o app, não dá acesso a dados do Lobby.

A mensagem guarda só a referência (`messages.gif`), e o servidor recusa qualquer endereço fora dos domínios de mídia do KLIPY. Ele não tem como conferir se o GIF passou pelo filtro: isso fica para denúncia e moderação. "Search KLIPY" no campo é exigência de marca. Chave recusada (401, 403 ou 404): o botão some e o chat segue.

Chave de teste: 100 chamadas por hora no total, para todos. Por isso `GIFS` está em `"staff"`: só a equipe busca, os demais veem que ainda não está disponível, e os GIFs já enviados aparecem para todos. Com a chave de produção: trocar o segredo `KLIPY_KEY` no GitHub, pôr `GIFS` em `"all"` em `apps/api/wrangler.jsonc` e publicar.

## GamePro AI

`apps/api/src/ai.ts` é a única porta para o modelo; as rotas ficam em `routes/ai.ts`. Outro provedor (Claude, OpenRouter) = outro item na lista `providers`.

- Escolha: Workers AI, `gemma-4-26b-a4b-it`, com `glm-4.7-flash` de reserva. Sem custo na cota gratuita, sem chave e sem treino com o conteúdo. Claude era o principal sugerido, mas exige chave e crédito; Gemini gratuito usa o conteúdo para melhorar produtos. Decisão do dono em 22/12/2026.
- Gasto: antes de chamar, reserva o pior caso em `ai_days`; depois troca pelo gasto real. O teto (`AI.dailyNeurons`, 8.000) fica abaixo dos 10.000 gratuitos, que são da conta inteira. Outro produto que passe a usar Workers AI na mesma conta divide essa cota: rever o teto.
- Cache: só resumos, com chave = hash do texto lido. Edição, remoção, idioma ou bloqueio mudam a chave.
- Perguntas: busca textual do Postgres em comunidades públicas; sem resultado, nem chama o modelo.

## Avisos no aparelho

`apps/api/src/push.ts` cifra (RFC 8291) e entrega; `apps/web/public/sw.js` mostra. O service worker não guarda páginas.

- Cada aparelho fica preso à sessão (`push_devices.session`): sair, sair de tudo, sessão vencida ou conta apagada param os avisos sem código extra.
- `notify()` grava o aviso e, depois do commit, entrega aos aparelhos. Reações e status "Ocupado" não tocam.
- Teto de 45 entregas por execução (o plano gratuito permite 50 chamadas externas). Um lembrete de evento com mais aparelhos que isso avisa os 45 mais recentes; os demais veem no app. Para passar disso, dividir em vários alarmes ou usar Queues.
- A frase de cada aviso mora em `packages/shared/src/notices.ts`, a mesma para a tela e para o aparelho.

## Regras de XP e conquistas

O padrão mora em `packages/shared` (`XP_RULES`, `ACHIEVEMENTS`); `xp_rules` e `achievement_rules` guardam só o que a administração mudou. Vale daí em diante: nada já ganho é recalculado. Ajuste manual entra no extrato como `adjustment`, com motivo na auditoria, e nunca deixa saldo negativo.

## Recursos

A punição é o próprio registro em `audit_events` (`user.suspend`, `member.ban`), e cada uma aceita um recurso. Quem puniu não decide, salvo o dono da comunidade e o super admin, que não têm ninguém acima. Aceitar desfaz só a punição de que a pessoa recorreu.
