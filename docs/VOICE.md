# Voz: plano da fase 2

Nada disto está no ar. Preços e limites conferidos em 22/12/2026 nas páginas oficiais; confira de novo antes de começar.

## Recomendação

**Cloudflare Realtime SFU**, com o Worker e o `Room` que já existem no comando. LiveKit Cloud é o plano B, se a prioridade virar "menos código nosso".

| Opção                      | Gratuito por mês                                                         | Depois                                                                  | Avaliação                                                                     |
| -------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Cloudflare Realtime SFU    | 1.000 GB de saída, somados ao TURN                                       | US$ 0,05/GB, **cobrado**                                                | mesma conta e mesmo Worker; exige mais código no navegador                    |
| Cloudflare RealtimeKit     | não informado na página                                                  | US$ 0,0005 por pessoa/min só de áudio                                   | pronto como o LiveKit, sem franquia declarada                                 |
| LiveKit Cloud (Build)      | 5.000 min de participante, 50 GB, 100 pessoas ao mesmo tempo, sem cartão | **para de funcionar** até o dia 1º; Ship custa US$ 50/mês (150 mil min) | SDK mais completo; a franquia acaba rápido                                    |
| LiveKit próprio no Railway | –                                                                        | –                                                                       | **descartado**: o Railway não recebe UDP. A mídia iria por TCP, ruim para voz |

Fontes: [SFU](https://developers.cloudflare.com/realtime/sfu/pricing/), [RealtimeKit](https://developers.cloudflare.com/realtime/realtimekit/pricing/), [LiveKit](https://livekit.com/pricing.md), [limites do LiveKit](https://docs.livekit.io/deploy/admin/quotas-and-limits/), [Railway e UDP](https://station.railway.com/feedback/allow-outbound-udp-traffic-0f74101c).

### Quanto dura a franquia

Estimativa nossa, não medição: Opus a 32 kbps, com os cabeçalhos, dá uns 50 kbps, ou 22,5 MB por hora para cada voz ouvida.

- **LiveKit**: 5.000 min = 83 horas de uma pessoa. Um time de 5 gasta em cerca de 17 horas de jogo no mês.
- **SFU**: time de 5 com todos falando sem parar (cada um ouve 4) = 0,45 GB/h, ou cerca de 2.200 horas de sala. Como silêncio quase não gasta (DTX), a conta real deve ser menor.
- Sala grande é o que pesa: 50 ouvindo 3 vozes = 3,4 GB/h.

O SFU cobra o excedente sozinho. Por isso, **teto próprio obrigatório** antes de abrir, no molde de `ai_days`: contar GB estimados por dia, parar em 80% da franquia e mostrar no painel. Criar o app no Realtime e conferir se ele pede forma de pagamento depende de autorização do dono.

## Desenho

1. **Canal de voz é uma conversa.** `conversations.kind = 'voice'` herda comunidade, cargos, auditoria e `conversationAccess`. Sala temporária = o mesmo tipo com `expires_at`, criada a partir de um time ou evento e apagada quando esvazia.
2. **O `Room` continua dono da presença.** Quem está na voz, mudo e surdo é estado efêmero no Durable Object, nunca no Postgres.
3. **O navegador nunca recebe a chave do provedor.** Pede ao Worker "entrar" e "ouvir fulano"; o Worker confere o acesso e fala com o SFU. Sem token de longa duração para vazar.
4. **Expulsar corta a voz.** `kick` já derruba o WebSocket; passa a fechar também a sessão de mídia no SFU. Banimento, suspensão, silêncio e saída usam o mesmo caminho.
5. **Interface `VoiceProvider`** (`join`, `publish`, `subscribe`, `leave`, `remove`), como `providers` em `ai.ts`: trocar para LiveKit não mexe no resto.

| Recurso pedido                         | Como                                                                                                                          |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Canais permanentes e salas temporárias | `kind = 'voice'`, com ou sem `expires_at`                                                                                     |
| Entrar, sair, reconectar               | sessão por aparelho; ao cair, ICE restart e, em 10 s, nova sessão                                                             |
| Mudo                                   | desliga a faixa local; o servidor também silencia, para a moderação                                                           |
| Surdo                                  | fecha as assinaturas (e para de gastar franquia)                                                                              |
| Volume individual                      | `GainNode` por pessoa, guardado no aparelho                                                                                   |
| Quem está falando                      | `AnalyserNode` local, enviado ao `Room` só quando muda, no máximo 4 vezes por segundo                                         |
| Apertar para falar                     | tecla escolhida, com a aba em foco. **Navegador não escuta tecla com o jogo em primeiro plano**: isso exige app de computador |
| Convites e permissões                  | os convites atuais; permissões novas `speak` e `move_voice` nos cargos                                                        |
| Controle de participantes              | silenciar, mover e remover, com hierarquia e motivo na auditoria                                                              |

## O que muda na segurança

- `Permissions-Policy: microphone=()` passa a `microphone=(self)` **só** nas telas com voz, como já é feito em `/watch`.
- Nada é gravado nem transcrito. Se um dia houver, precisa de aviso visível e consentimento de todos.
- Voz não deixa prova para denúncia: registrar só quem estava na sala e quando, por 7 dias, e avisar isso na tela.
- O áudio passa pelo SFU: usar o modo que esconde o IP dos participantes uns dos outros (nunca conexão direta entre pessoas).

## Etapas e critério de pronto

1. Prova isolada: 2 pessoas em redes diferentes (uma no 4G) conversam por 30 min; medir GB por hora e comparar com a estimativa.
2. Teto diário, painel e chave geral, antes de qualquer tela.
3. Canal permanente: entrar, sair, mudo, surdo, volume, quem fala, reconexão.
4. Moderação e expulsão cortando o áudio em até 1 s.
5. Salas temporárias em times e eventos; apertar para falar.
6. Teste com 10 pessoas em celular e computador, incluindo iPhone (o Safari corta o áudio com a tela apagada: documentar o que acontece).

Decisões do dono antes da etapa 1: autorizar a criação do app no Cloudflare Realtime e definir o tamanho máximo da sala (sugestão: 10).
