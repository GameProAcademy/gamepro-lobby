# Estado em 22/12/2026

Nada está publicado. "Pronto" = com persistência real e coberto por teste automatizado, em ambiente local.

## Pronto

- Login OIDC (contra provedor de teste), logout e logout global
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

- Cloudflare: inventário e publicação aguardam liberação do dono
- GamePro ID: cadastro do app e liberação do produto `lobby`
