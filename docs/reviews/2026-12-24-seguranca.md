# Revisão de segurança, 24/12/2026

Feita por IA (Claude), com leitura do código, testes automáticos com banco e Worker reais e consultas de leitura em produção. **Não é teste de intrusão independente**, e nenhum ataque foi feito contra a produção.

## O que foi revisto

As 137 rotas do Worker e a proteção de cada uma; WebSocket e Durable Objects; login, saída e indisponibilidade do GamePro ID; exclusão de conta, coluna por coluna; GIFs, imagens e salas de vídeo; logs; dependências; permissões dos fluxos do GitHub.

## Encontrado e corrigido

| #   | Problema                                                                                                                                                                                 | Gravidade | Prova                                                       |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------- |
| 1   | Exclusão de conta deixava as versões antigas de mensagens, tópicos e respostas editados, inclusive de conversa privada. Nenhuma tela as mostrava, mas ficavam no banco                   | média     | `api.test.ts` › conta descartável; falha no código anterior |
| 2   | Exclusão de conta deixava avisos com o antigo nome de usuário no link, convites de equipe enviados, convites de comunidade válidos, e vagas e eventos avulsos abertos em nome de ninguém | baixa     | idem                                                        |
| 3   | GamePro ID fora do ar: a entrada mostrava um erro cru, sem prazo para desistir, e a saída devolvia erro depois de já ter encerrado a sessão                                              | baixa     | › com o GamePro ID fora do ar                               |
| 4   | Pedidos de amizade sem teto: uma conta verificada podia mandar 40 por minuto, sem fim. Agora, 50 sem resposta                                                                            | baixa     | › pedidos de amizade sem resposta têm teto                  |
| 5   | O log de erro guardava o caminho completo, com nome de usuário ou código de convite. Agora guarda só a rota                                                                              | baixa     | `routeOf`                                                   |
| 6   | Desfazer amizade não atualizava a tela da outra pessoa, que continuava vendo a relação antiga até recarregar (o servidor já negava)                                                      | funcional | › amizade: cada passo avisa as telas dos dois; E2E          |

Nenhuma conta real tinha sido excluída até aqui: os problemas 1 e 2 não chegaram a afetar ninguém. O banco de produção tinha 0 contas excluídas e 3 versões antigas de mensagem na data da consulta.

## Conferido, sem achado

- **IDOR**: conteúdo passa por `communityAccess`, `mustRead` ou `conversationAccess`; o que a pessoa não pode ver responde 404.
- **CSRF**: `Origin` exata, JSON obrigatório e cookie `SameSite=Lax` com prefixo `__Host-`.
- **XSS**: o React escapa; o HTML para buscadores é escapado; CSP sem script de fora, salvo em `/watch/*` e `/human`.
- **SQL**: só consultas com parâmetros. Os trechos montados em código não recebem texto de fora.
- **Amizade concorrente**: chave única por par; pedidos cruzados ao mesmo tempo viram uma amizade só.
- **Escritas repetidas**: mensagem com `client_id`, aviso com `dedupe_key`, saída global com `jti` de uso único.
- **Dependências**: `pnpm audit` sem alerta; 0 alertas abertos no Dependabot.
- **GitHub**: fluxos só com leitura, exceto o CodeQL (`security-events: write`, para enviar o resultado). Segredos de produção ficam no ambiente `production`.

## Riscos que continuam

| Risco                                                                                                        | Gravidade | Situação                                                              |
| ------------------------------------------------------------------------------------------------------------ | --------- | --------------------------------------------------------------------- |
| Pedidos usam de 9 a 62 ms de CPU, e o plano gratuito da Cloudflare prevê 10 ms. Nenhum foi recusado até hoje | média     | vigiar; ver Métricas em OPERATIONS                                    |
| A moderação depende de denúncia; não há filtro automático de imagem nem de texto impróprios                  | média     | decisão antes de abrir                                                |
| Menores de 13 a 18 anos podem receber mensagem direta de qualquer pessoa, se não mudarem a opção             | média     | decisão antes de abrir; a idade é só declarada e o Lobby não a recebe |
| Os limites por minuto são da Cloudflare, contados por região, e não são exercitados em teste automático      | baixa     | aceito                                                                |
| Quem entrou pode percorrer a busca de jogadores (30 por consulta) e listar perfis que não são privados       | baixa     | aceito: são dados que a própria pessoa deixou públicos                |
| A chave do KLIPY fica visível no navegador de quem entrou                                                    | baixa     | exigência do provedor; identifica o app e não dá acesso a dados       |
| Imagem já vista fica até 1 h no navegador de quem perdeu o acesso                                            | baixa     | aceito                                                                |
| Denúncias, punições e auditoria não expiram                                                                  | baixa     | prazo a definir com os termos                                         |
| O CodeQL roda, mas não é obrigatório para mesclar                                                            | baixa     | ação do dono (OPERATIONS, Proteção da `main`)                         |

## Para uma auditoria externa

Teste de intrusão do conjunto Lobby e GamePro ID; troca de conta entre abas e aparelhos; abuso dos limites por minuto em volume real; negação de serviço no chat; engenharia social contra moderadores; revisão jurídica de privacidade e de proteção de menores.
