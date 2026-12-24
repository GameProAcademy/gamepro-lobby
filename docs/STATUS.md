# Estado em 23/12/2026

No ar em https://lobby.gamepro.gg, só para contas de teste liberadas no GamePro ID e sem indexação.
"Pronto" = com persistência real e coberto por teste automatizado.

## Validado em produção, com duas contas reais

Login pelo GamePro ID, criar e entrar em comunidade, presença e chat ao vivo nos dois sentidos, tópico, resposta com aviso ao vivo, mensagem direta, XP, conquista, subida de nível e entrada do super admin (`hyMYI9`) na Administração, com o produto ainda `reserved` (gamepro-core #101).

GamePro AI com o modelo real: resumo, pergunta com fonte, rascunho e opinião sobre denúncia; ignorou instrução plantada numa resposta.

Também: vaga de time do anúncio à partida concluída; denúncia, remoção, fechar tópico, silêncio, banimento com o chat aberto e expulsão; Kick e Twitch ao vivo no player oficial.

Em 23/12: verificação contra robôs concluída por uma pessoa (e recusada à automação); suspensão, recurso e volta da conta; controle da sala passado e retomado com o player do YouTube em sincronia; mudança de horário de evento com aviso ao vivo.

Aviso num Android com o Chrome fechado: no primeiro teste só apareceu ao abrir o navegador; com a urgência alta, chegou sozinho (15:50).

Saída pelo GamePro ID confirmada em produção em 24/12: o aviso assinado chega, a sessão daquele aparelho some e o chat aberto cai na hora.

Encerrar todas as sessões de um membro pelo Admin do Core, confirmado em produção em 24/12 com a conta de teste: 2 sessões do GamePro ID viraram 0 e a do Lobby caiu junto.

Só testado fora de produção: exclusão de conta.

Latência (navegador no Brasil, 2ª menor de 4 chamadas) antes e depois de mover o Worker para perto do banco: `/api/me` 1630 → 355 ms, tópicos 1542 → 430 ms, comunidade 3164 → 592 ms.

## Pronto

- Login OIDC, logout e logout global
- Perfis, jogos favoritos, privacidade, exportação e exclusão de conta
- Amigos, bloqueios e presença
- Comunidades: públicas, com aprovação e por convite; cargos, permissões, convites, canais, auditoria
- Fórum: tópicos, respostas, tags, categorias, reações, menções, enquetes, favoritos, solução, fixar/fechar, edição com histórico, busca, rascunho, HTML para buscadores
- Chat e DMs ao vivo, com recuperação após queda
- LFG e eventos multi-game: repetição semanal, lembrete 15 min antes, calendário mensal, arquivo .ics, convite a amigos
- Assistir juntos: YouTube e vídeos gravados da Twitch sincronizados pelo anfitrião; o controle pode ser passado a outra pessoa; Twitch ao vivo e Kick sem sincronia; chat e reações na sala
- XP, níveis, 11 conquistas, popups e rankings (global, por jogo e por período)
- Avisos no aparelho com o Lobby fechado (Web Push), por aparelho, e instalação na tela de início
- Notificações no app com preferências; denúncias e moderação
- Imagens: capa de comunidade, tópico, resposta e chat (até 4 por publicação); editar comunidade
- Grupos de mensagem, cargos com permissões e ranking por comunidade
- Painel da equipe: métricas, usuários (busca, suspensão, funções, ajuste de XP), denúncias, jogos, regras de XP e conquistas, saúde e auditoria
- Recurso contra suspensão e banimento, com fila para a equipe e para a moderação da comunidade
- Editar evento, com capa e aviso de mudança de horário
- Acessibilidade: nenhuma falha WCAG A/AA na verificação automática (axe) de 20 telas, 3 formulários e do painel. Automação não substitui leitor de tela
- Alertas de limite, erro e tarefa; vigia externo; backup diário com restauração provada; teste de carga local
- GamePro AI (opcional, desligada por padrão): resumo de tópico, perguntas sobre conteúdo público com fontes, ajuda para escrever, opinião sobre denúncia; limite por pessoa, teto diário e chave geral. No E2E as respostas do modelo são simuladas
- Verificação contra robôs (Turnstile) na primeira publicação, válida por 90 dias
- 5 idiomas; sem rolagem lateral de 360 a 1920 px

- Busca geral (campo no topo, Ctrl+K, lupa no celular): comunidades, tópicos, jogadores, times, eventos e jogos; ignora acento e aceita o começo da palavra. Mensagens de chat e DMs ficam de fora; cada canal tem a própria busca
- GIFs no chat pelo KLIPY: permissão por aparelho antes de falar com o provedor, filtro no nível mais alto, pausa, denúncia com o GIF. Só no chat; a conversa em janela mostra, mas não envia. No E2E o provedor é simulado; busca, envio e animação confirmados em produção num Android em 23/12
- Conversa a partir de uma mensagem do chat (threads), com contagem ao vivo e aviso a quem foi respondido
- Perfil com contas externas e atividade recente; início com jogadores dos mesmos jogos
- Painel: comunidades (destacar, remover com motivo, trazer de volta)

## Parcial

- Fórum: há resposta a comentário, não uma visão de conversa separada como no chat
- Conquistas: o painel ajusta XP, meta e disponibilidade das 11 existentes; criar uma nova ainda exige código

## Não iniciado

- Teste com leitor de tela, por uma pessoa
- Voz: fase 2, com plano em [VOICE.md](VOICE.md)
