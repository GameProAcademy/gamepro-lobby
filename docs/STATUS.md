# Estado em 22/12/2026

No ar em https://lobby.gamepro.gg, só para contas de teste liberadas no GamePro ID e sem indexação.
"Pronto" = com persistência real e coberto por teste automatizado.

## Validado em produção, com duas contas reais

Login pelo GamePro ID, criar e entrar em comunidade, presença e chat ao vivo nos dois sentidos, tópico, resposta com aviso ao vivo, mensagem direta, XP, conquista, subida de nível e entrada do super admin (`hyMYI9`) na Administração, com o produto ainda `reserved` (gamepro-core #101).

GamePro AI com o modelo real: resumo, pergunta com fonte, rascunho e opinião sobre denúncia; ignorou instrução plantada numa resposta.

Também: vaga de time do anúncio à partida concluída; denúncia, remoção, fechar tópico, silêncio, banimento com o chat aberto e expulsão; Kick e Twitch ao vivo no player oficial.

Só testado fora de produção: logout global, exclusão de conta, a entrega de aviso num aparelho de verdade e a verificação contra robôs concluída por uma pessoa (a tela abre e recusa automação).

Latência (navegador no Brasil, 2ª menor de 4 chamadas) antes e depois de mover o Worker para perto do banco: `/api/me` 1630 → 355 ms, tópicos 1542 → 430 ms, comunidade 3164 → 592 ms.

## Pronto

- Login OIDC, logout e logout global
- Perfis, jogos favoritos, privacidade, exportação e exclusão de conta
- Amigos, bloqueios e presença
- Comunidades: públicas, com aprovação e por convite; cargos, permissões, convites, canais, auditoria
- Fórum: tópicos, respostas, tags, categorias, reações, menções, enquetes, favoritos, solução, fixar/fechar, edição com histórico, busca, rascunho, HTML para buscadores
- Chat e DMs ao vivo, com recuperação após queda
- LFG e eventos multi-game: repetição semanal, lembrete 15 min antes, calendário mensal, arquivo .ics, convite a amigos
- Assistir juntos: YouTube e vídeos gravados da Twitch sincronizados pelo anfitrião; Twitch ao vivo e Kick sem sincronia; chat e reações na sala
- XP, níveis, 11 conquistas, popups e rankings (global, por jogo e por período)
- Avisos no aparelho com o Lobby fechado (Web Push), por aparelho, e instalação na tela de início
- Notificações no app com preferências; denúncias e moderação
- Imagens: capa de comunidade, tópico, resposta e chat (até 4 por publicação); editar comunidade
- Grupos de mensagem, cargos com permissões e ranking por comunidade
- Painel da equipe: métricas, usuários (busca, suspensão, funções), denúncias, jogos e auditoria
- GamePro AI (opcional, desligada por padrão): resumo de tópico, perguntas sobre conteúdo público com fontes, ajuda para escrever, opinião sobre denúncia; limite por pessoa, teto diário e chave geral. No E2E as respostas do modelo são simuladas
- Verificação contra robôs (Turnstile) na primeira publicação, válida por 90 dias
- 5 idiomas; sem rolagem lateral de 360 a 1920 px

## Parcial

- Threads: há resposta a mensagem e a comentário, não uma visão separada
- Painel admin: sem gestão de conquistas ou de XP
- Assistir juntos: sem passar o controle a outra pessoa; o anfitrião é sempre quem criou

## Não iniciado

- GIFs e imagens animadas; capa de evento e de vaga de time
- Apelação
- Alertas de operação, teste de carga, auditoria de acessibilidade com leitor de tela
- Voz: fase 2 do produto
