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

## Limites conhecidos do desenho

- Uma conexão Postgres por requisição: usar a URL com pooler do Neon. Se a latência incomodar, avaliar Hyperdrive.
- Sessão de 7 dias. O logout global do GamePro ID encerra na hora (back-channel), mas retirar só o acesso ao Lobby no Admin do Core vale a partir do próximo login.
- Uma sala por conversa: comunidades com milhares de pessoas no mesmo canal exigirão dividir a distribuição.

## Fase 2: voz

`Room` já concentra presença e autorização por conversa. A voz entra como um tipo de canal, com token de curta duração emitido pelo Worker depois da mesma checagem `conversationAccess`, e `kick` derrubando também a sala de voz. Provedor candidato: LiveKit Cloud. Preços e franquia **não foram conferidos** e precisam ser antes de decidir.

## Lembretes de evento

Um Durable Object `Clock` por evento marca um alarme para 15 min antes (ou para o início, se faltar menos). Uma varredura periódica por cron manteria o Neon acordado o mês inteiro e passaria das 100 CU-h gratuitas. Repetir o alarme não duplica avisos: a chave é `remind:<evento>`.

## Sincronia da sala

O estado (tocando, segundo, quando mudou) fica no Postgres e é distribuído pela sala do chat. Cada tela calcula o ponto atual com a idade medida no servidor, corrige diferenças acima de 3 s e não mexe no player durante anúncio ou carregamento.
