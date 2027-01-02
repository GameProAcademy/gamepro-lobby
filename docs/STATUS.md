# Estado em 24/12/2026

No ar em https://lobby.gamepro.gg, **aberto em 25/12/2026** por decisão do dono. O commit publicado aparece em `/health` › `version`.

**Quem entra:** toda conta GamePro ID ativa; não é preciso ter o Passe. Quem chega pelo Lobby cria a conta de graça desde 26/12, mesmo com o Pagamento Global ligado: a opção grátis ou paga de cada produto fica em Admin › Produtos, no GamePro ID. Um cadastro novo de verdade em produção ainda não foi conferido.

**Buscadores:** só as telas públicas (`PUBLIC_PAGE` em `apps/api/src/app.ts`). Perfis, conversas, painel e API, nunca.

A versão 2 (navegação em três áreas, Jogar Junto, central de Chat, Assistir Juntos sem evento, Jogos e Meu progresso) foi publicada em 24/12.

O que ficou para decidir depois da abertura está em [Em aberto](#em-aberto).

## Como cada parte foi provada

**Auto**: coberta por teste automatizado, com banco e Worker reais. **Produção**: feita no site publicado. **Pessoa**: alguém conferiu com as próprias mãos.

| Parte                                                     | Auto                   | Produção                                     | Pessoa                    |
| --------------------------------------------------------- | ---------------------- | -------------------------------------------- | ------------------------- |
| Login, saída e saída global com chat aberto               | sim                    | sim                                          | sim                       |
| Perfis, amigos, bloqueios, presença, privacidade          | sim                    | amizade inteira, presença, bloqueio          | não                       |
| Comunidades, cargos, convites, moderação, recurso         | sim                    | sim                                          | em parte                  |
| Disponibilidade, equipe do zero, convite e chat da equipe | sim                    | sim, duas contas                             | não                       |
| Vaga publicada por equipe                                 | sim                    | sim                                          | não                       |
| Sala sem evento: privada, vídeo em sincronia, encerrar    | sim                    | sim, duas contas, YouTube                    | não                       |
| Denúncia de sala                                          | sim                    | não                                          | não                       |
| Central de Chat, Jogos, Meu progresso, avisos um a um     | sim                    | telas                                        | não                       |
| Discussões, enquetes, respostas, reações                  | sim                    | tópico, resposta                             | tópico                    |
| Chat e mensagens diretas ao vivo                          | sim                    | sim, duas contas                             | chat, em Android          |
| Conversa a partir de uma mensagem                         | sim                    | sim, duas contas                             | não                       |
| Times, eventos, lembretes                                 | sim                    | vaga, troca de horário                       | não                       |
| XP, níveis, conquistas, rankings, antifarming             | sim                    | XP e conquista                               | não                       |
| Busca geral, com respostas                                | sim                    | parte dos tipos                              | não                       |
| Assistir juntos (YouTube, Twitch, Kick)                   | sim                    | sim                                          | não                       |
| Imagens, metadados e permissões                           | sim                    | imagem em mensagem direta e quem pode vê-la  | não                       |
| GIFs                                                      | sim, provedor simulado | sim                                          | sim, em Android           |
| GamePro AI                                                | sim, modelo simulado   | sim                                          | não                       |
| Avisos com o Lobby fechado                                | sim                    | sim                                          | sim, em Android           |
| Verificação contra robôs                                  | sim, simulada          | sim                                          | sim                       |
| Exclusão de conta                                         | sim                    | não (contas não podem ser apagadas em teste) | não                       |
| Backup, restauração e Lobby em cima da cópia              | sim                    | sim, cópia real num banco isolado            | não                       |
| Alerta aos administradores                                | sim                    | a rotina roda; nenhum alerta foi disparado   | não                       |
| Firefox e WebKit (motor do Safari): telas, janela e chat  | sim                    | não                                          | não                       |
| Acessibilidade WCAG A/AA e teclado                        | sim                    | não                                          | não, falta leitor de tela |

Dependem de serviço externo: GamePro ID (login), Neon, Cloudflare (Worker, Durable Objects, R2, Workers AI, Turnstile), KLIPY, YouTube, Twitch, Kick e os serviços de aviso do Google, Apple e Mozilla.

Não houve teste de intrusão independente.

## Em aberto

O dono abriu sabendo destes pontos e decide conforme as medições.

1. **Plano dos bancos no Neon.** O do GamePro ID serve a todos os produtos e dorme sem uso desde 24/12; robôs ainda o acordam (gamepro-core, auditoria de 24/12, seções 16 a 20). O do Lobby tem cota própria e agora recebe visitas de buscadores. Medições em 25/12 e 27/12. Cota esgotada suspende o banco até o dia 1º: no do GamePro ID, ninguém entra em produto nenhum.
2. **Termos de uso do Lobby.** [Minuta pronta](legal/TERMOS_LOBBY_MINUTA.md), com a lista do que exige advogado ou decisão do dono. Não publicada.
3. **Menores de idade e moderação.** Mensagem direta aberta a qualquer pessoa por padrão e moderação só por denúncia: o dono decide se muda antes de abrir.

Não impedem a abertura: chave de produção do KLIPY (até lá, só a equipe busca GIFs; [o que falta](OPERATIONS.md#chave-de-produção-do-klipy)), CodeQL obrigatório ([caminho](OPERATIONS.md#proteção-da-main)). Recomendados antes: [roteiro manual](reviews/ROTEIRO_MANUAL.md) com leitor de tela e iPhone, e auditoria externa.

## Validado em produção, com duas contas reais

Amizade ao vivo, em 24/12, 22:35 de Brasília, versão `ef35b25`, com `thiago` e `testeci` no perfil um do outro, em navegadores diferentes e sem recarregar: remover, pedir e aceitar mudaram os botões das duas telas, a da outra pessoa entre 1,2 e 2,1 s depois do clique; a nova amizade gerou um aviso para cada lado, sem repetição. Terminou como começou: amigos. No período, 35 pedidos ao Worker e nenhum erro.

Versão 2, em 24/12, com `thiago` e `testeci` em navegadores diferentes: `testeci` ficou disponível e apareceu para `thiago`, que montou uma equipe sem ter nenhuma e o chamou; o convite e o aceite apareceram nas telas abertas, sem recarregar; os dois conversaram no chat da equipe. A frase "alguém de CS2, competitivo, com microfone, para jogar agora" virou os filtros certos com o modelo real. Sala privada: 404 e fora da lista para quem não tem o código, 403 para quem tentou trocar o vídeo; com o código, os dois viram o mesmo quadro do vídeo do YouTube; encerrar fechou para ambos. Endereço antigo `/messages/…` levou à conversa certa. 24 telas sem rolagem lateral a 390 e 1024 px.

Essa passagem achou, e a correção seguinte resolveu: relógio do aparelho atrasado mostrava "Disponível a partir de" em vez de "Disponível até"; o Início contava a própria pessoa entre os disponíveis; ler a conversa não apagava o aviso dela.

Login pelo GamePro ID, criar e entrar em comunidade, presença e chat ao vivo nos dois sentidos, tópico, resposta com aviso ao vivo, mensagem direta, XP, conquista, subida de nível e entrada do super admin (`hyMYI9`) na Administração, com o produto ainda `reserved` (gamepro-core #101).

GamePro AI com o modelo real: resumo, pergunta com fonte, rascunho e opinião sobre denúncia; ignorou instrução plantada numa resposta.

Em 24/12, com a versão `86f09c3`, `thiago` e `testeci` em navegadores diferentes: mensagem direta nos dois sentidos em menos de 1 s, "digitando", presença, conversa a partir de uma mensagem, edição, reação, imagem, grupo, não lidas e lista de conversas ao vivo; queda de conexão com a mensagem recuperada e sem repetição; reenvio sem duplicar; bloqueio (quem foi bloqueado não envia nem abre o perfil); mensagem direta fora da busca geral; imagem negada a quem não está na conversa; edição de mensagem alheia negada.

Também: vaga de time do anúncio à partida concluída; denúncia, remoção, fechar tópico, silêncio, banimento com o chat aberto e expulsão; Kick e Twitch ao vivo no player oficial.

Em 23/12: verificação contra robôs concluída por uma pessoa (e recusada à automação); suspensão, recurso e volta da conta; controle da sala passado e retomado com o player do YouTube em sincronia; mudança de horário de evento com aviso ao vivo.

Aviso num Android com o Chrome fechado: no primeiro teste só apareceu ao abrir o navegador; com a urgência alta, chegou sozinho (15:50).

Saída pelo GamePro ID confirmada em produção em 24/12: o aviso assinado chega, a sessão daquele aparelho some e o chat aberto cai na hora.

Encerrar todas as sessões de um membro pelo Admin do Core, confirmado em produção em 24/12 com a conta de teste: 2 sessões do GamePro ID viraram 0 e a do Lobby caiu junto.

Latência (navegador no Brasil, 2ª menor de 4 chamadas) antes e depois de mover o Worker para perto do banco: `/api/me` 1630 → 355 ms, tópicos 1542 → 430 ms, comunidade 3164 → 592 ms.

## Pronto

- Login OIDC, logout e logout global
- Perfis, jogos favoritos, privacidade, exportação e exclusão de conta
- Amigos, bloqueios e presença
- Comunidades: públicas, com aprovação e por convite; cargos, permissões, convites, canais, auditoria
- Jogar Junto: disponibilidade com validade e privacidade, busca por filtros com o que há em comum, equipes com convite, líder, chat e vagas publicadas
- Salas para assistir junto sem evento, públicas ou por convite
- Central de Chat (diretas, grupos, canais); páginas de jogo; Meu progresso com conquistas, ranking de pessoas e de comunidades e extrato
- Discussões: tópicos, respostas, tags, categorias, reações, menções, enquetes, favoritos, solução, fixar/fechar, edição com histórico, busca, rascunho, HTML para buscadores
- Chat e DMs ao vivo, com recuperação após queda
- LFG e eventos multi-game: repetição semanal, lembrete 15 min antes, calendário mensal, arquivo .ics, convite a amigos
- Assistir juntos: YouTube e vídeos gravados da Twitch sincronizados pelo anfitrião; o controle pode ser passado a outra pessoa; Twitch ao vivo e Kick sem sincronia; chat e reações na sala
- XP, níveis, 11 conquistas, popups e rankings (global, por jogo e por período)
- App GamePro (um só app do ecossistema, em id.gamepro.gg/app): convite a cada 2 dias por 30 dias e "Instalar App" no menu. No iPhone o Lobby continua com manifesto próprio, porque só ele instalado na tela de início recebe avisos
- Avisos no aparelho com o Lobby fechado (Web Push), por aparelho, e instalação na tela de início
- Notificações no app com preferências; denúncias e moderação
- Imagens: capa de comunidade, tópico, resposta e chat (até 4 por publicação); editar comunidade
- Grupos de mensagem, cargos com permissões e ranking por comunidade
- Painel da equipe: métricas, usuários (busca, suspensão, funções, ajuste de XP), denúncias, jogos, regras de XP e conquistas, saúde e auditoria
- Recurso contra suspensão e banimento, com fila para a equipe e para a moderação da comunidade
- Editar evento, com capa e aviso de mudança de horário
- Acessibilidade: nenhuma falha WCAG A/AA na verificação automática (axe) de 20 telas, 3 formulários e do painel. Automação não substitui leitor de tela
- Alertas de limite, erro e tarefa; vigia externo; backup diário com restauração provada; ensaio de recuperação; teste de carga local
- Imagens apagadas recuperáveis por 14 dias
- GamePro AI (opcional, desligada por padrão): resumo de tópico, perguntas sobre conteúdo público com fontes, ajuda para escrever, opinião sobre denúncia; limite por pessoa, teto diário e chave geral. No E2E as respostas do modelo são simuladas
- Verificação contra robôs (Turnstile) na primeira publicação, válida por 90 dias
- 5 idiomas; sem rolagem lateral em 9 larguras, de 360 a 1920 px
- Regras e privacidade em `/rules`
- Página inicial de quem não entrou (`pages/landing.tsx`): demonstrações interativas de equipe, chat, assistir junto, XP e busca de jogos, identificadas como demonstração, sem número de uso inventado e sem enviar nada
- Fundo da página inicial: vídeo do Pexels 7914780 (RDNE Stock project, licença Pexels), em `apps/web/public/video` (AV1 300 kB, H.264 450 kB), servido em trechos por `apps/api/src/video.ts`; imagem parada para quem pede menos movimento ou economiza dados
- Agentes do teste beta: uma turma de 24 contas automáticas por dia, cada dia em um idioma, em uma rodada só entre 18h e meia-noite, com painel no Admin (`docs/OPERATIONS.md`)
- Jogos: 100 no cadastro, com capa vertical própria, busca por nome, apelido ou gênero, e capa trocável no painel
- Busca geral (campo no topo, Ctrl+K, lupa no celular): comunidades, tópicos, respostas, jogadores, times, eventos e jogos; ignora acento e aceita o começo da palavra. Mensagens de chat e DMs ficam de fora; cada canal tem a própria busca
- GIFs no chat pelo KLIPY (busca só para a equipe enquanto a chave for de teste): permissão por aparelho antes de falar com o provedor, filtro no nível mais alto, pausa, denúncia com o GIF. Só no chat; a conversa em janela mostra, mas não envia. No E2E o provedor é simulado; busca, envio e animação confirmados em produção num Android em 23/12
- Emojis e figurinhas por nível: 9 pacotes próprios e animados (6 emojis e 2 figurinhas cada), abertos nos níveis 3, 5, 10, 16, 23, 31, 40, 50 e 60. Valem no chat, nas discussões, nas reações e no Assistir Juntos; o servidor recusa quem não tem o nível. Galeria em `/progress/emotes`. Catálogo em `packages/shared/src/emotes.ts`, desenhos gerados por `node scripts/emotes/draw.mjs`
- Online e offline: bolinha na foto em todo o Lobby e etiqueta no perfil. Quadro único no Durable Object `Board`, sem banco: cada aparelho dá sinal a cada 2 minutos pela conexão `/ws/me`, e publicar também conta; vale 5 minutos. Invisível aparece offline; perfil privado, só para amigos
- Indicação do Passe GamePro: um robô, sempre identificado como "Indicação da GamePro", aparece entre os comentários e no canal de comunidades de CS2, na página do jogo, na visão geral da comunidade, no Início de quem joga CS2, em Montar equipe e na resposta da GamePro AI (`packages/shared/src/pass.ts`, `apps/web/src/pass.tsx`). O assunto sai da conversa (dez assuntos, cinco idiomas) e leva à página de venda do Insights, da Academy ou do Times, com UTM (`utm_source=gamepro_lobby`, produto em `utm_campaign`, lugar e assunto em `utm_content`). Os dias grátis vêm de `id.gamepro.gg/offer.json`. Não grava nada no banco, não entra em conversa privada e some em conversa de sofrimento. Esconder (7 dias) e "Já tenho o Passe" valem no aparelho; quem já tem o Passe nunca vê
- Passe GamePro: o GamePro ID avisa a situação de cada pessoa (`entitlements.update` em `/auth/gamepro-events`, guardada em `users.pass`; vale o aviso de `pass_version` maior). `subscriber` (assina ou é a administração) ganha a medalha do Passe, ao lado do nome e no canto de cima da foto, e o pacote Lobo Neon (6 emojis e 4 figurinhas), com popup e aviso uma vez; acabou o Passe, os dois somem e o que já foi publicado continua aparecendo. `access` (liberado sem assinar) só deixa de ver a indicação do robô
- "Ver só no meu idioma": chave no perfil e em Configurações, desligada por padrão. Cada publicação guarda o idioma de quem publicou (coluna `lang`, preenchida por gatilho); o servidor filtra discussões, respostas, canais, comunidades, eventos, vagas, salas, jogadores, busca e IA (`IN_MY_LANGUAGE` em `apps/api/src/http.ts`). Ficam de fora: diretas, grupos, equipes, rankings, o que é da própria pessoa e o que é dirigido a ela. O idioma é o da conta de quem escreveu, não uma leitura do texto
- Prêmio da primeira conquista (qualquer uma): 30 dias grátis no Buks Space (`BOOKS_URL` em `packages/shared`). Fica em Meu progresso › Prêmios, com popup e aviso uma vez; o servidor só entrega o endereço a quem ganhou. A página do Buks é aberta, então o endereço em si não é segredo
- Conversa a partir de uma mensagem do chat (threads), com contagem ao vivo e aviso a quem foi respondido
- Perfil com contas externas e atividade recente; início com jogadores dos mesmos jogos
- Painel: comunidades (destacar, remover com motivo, trazer de volta)

## Parcial

- Discussões: há resposta a comentário, não uma visão de conversa separada como no chat
- Conquistas: o painel ajusta XP, meta e disponibilidade das 11 existentes; criar uma nova ainda exige código

## Não iniciado

- [Roteiro manual](reviews/ROTEIRO_MANUAL.md): leitor de tela, teclado, iPhone e outros navegadores, por uma pessoa
- Voz: fase 2, com plano em [VOICE.md](VOICE.md)
