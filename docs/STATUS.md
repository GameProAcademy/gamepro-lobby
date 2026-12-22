# Estado em 22/12/2026

No ar em https://lobby.gamepro.gg, só para contas de teste liberadas no GamePro ID e sem indexação.
"Pronto" = com persistência real e coberto por teste automatizado.

## Validado em produção, com duas contas reais

Login pelo GamePro ID, criar e entrar em comunidade, presença e chat ao vivo nos dois sentidos, tópico, resposta com aviso ao vivo, mensagem direta, XP, conquista e subida de nível.

Só testado fora de produção: logout global, LFG, eventos, moderação, banimento e exclusão de conta.

Latência (navegador no Brasil, 2ª menor de 4 chamadas) antes e depois de mover o Worker para perto do banco: `/api/me` 1630 → 355 ms, tópicos 1542 → 430 ms, comunidade 3164 → 592 ms.

## Pronto

- Login OIDC, logout e logout global
- Perfis, jogos favoritos, privacidade, exportação e exclusão de conta
- Amigos, bloqueios e presença
- Comunidades: públicas, com aprovação e por convite; cargos, permissões, convites, canais, auditoria
- Fórum: tópicos, respostas, tags, categorias, reações, menções, enquetes, favoritos, solução, fixar/fechar, edição com histórico, busca, rascunho, HTML para buscadores
- Chat e DMs ao vivo, com recuperação após queda
- LFG e eventos multi-game
- XP, níveis, 11 conquistas, popups e rankings (global, por jogo e por período)
- Notificações no app com preferências; denúncias e moderação
- 5 idiomas; sem rolagem lateral de 360 a 1920 px

## Parcial

- Grupos de mensagem, criação de cargos, sanções e cadastro de jogos pela equipe: existem na API, sem tela
- Ranking por comunidade: existe na API, sem tela
- Threads: há resposta a mensagem e a comentário, não uma visão separada
- Painel admin: métricas, denúncias e auditoria; sem gestão de usuários, conquistas ou XP
- Eventos: sem lembretes, recorrência ou calendário
- Watch Party: só como tipo de evento

## Não iniciado

- Upload de imagens (capas, anexos): depende do R2
- GamePro AI: nenhuma tela; o campo `ai_enabled` existe, desligado
- Sala de Watch Party com player, GIFs, Web Push, apelação, Turnstile
- Alertas de operação, teste de carga, auditoria de acessibilidade com leitor de tela
- Voz: fase 2 do produto

## Bloqueios

- A conta super admin (`hyMYI9`) está configurada como administradora, mas ainda não entra: o produto `lobby` está `reserved` no GamePro ID e o painel não permite criar exceção para a própria conta. Resolve com a abertura do produto ou com uma mudança pequena no Core.
