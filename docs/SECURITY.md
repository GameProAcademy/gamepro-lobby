# Segurança

| Risco                               | Proteção                                                                                                                           | Prova                        |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Login forjado ou reaproveitado      | PKCE S256, `state`, `nonce`, assinatura, issuer e audience; sessão nova a cada login                                               | `api.test.ts` › identidade   |
| CSRF                                | `SameSite=Lax`, `Origin` exata e JSON obrigatório em toda escrita                                                                  | idem                         |
| Redirecionamento aberto             | só caminhos internos (`safeReturn`)                                                                                                | idem                         |
| Acesso a comunidade alheia (IDOR)   | porta única em `access.ts`; privada responde 404                                                                                   | › comunidades e isolamento   |
| Escalada de cargo                   | hierarquia verificada no servidor; só o dono concede `administer`                                                                  | idem                         |
| Leitura de DMs                      | só participantes; nem a equipe lê. Moderação vê apenas a mensagem que um participante denunciou                                    | › chat e DMs                 |
| WebSocket de outro site             | `Origin` exata + cookie; reautorização a cada 30 min; saída, suspensão, banimento, expulsão e exclusão da conta derrubam a conexão | › chat e DMs, E2E            |
| XSS                                 | React escapa tudo; HTML do servidor escapado; CSP `script-src 'self'`                                                              | E2E                          |
| Flood                               | limite por pessoa no Worker, modo lento, antispam de tópico e resposta, teto de 50 pedidos de amizade sem resposta                 | › fórum, amigos              |
| Visitas em massa                    | teto por endereço para quem não tem sessão válida; corpo medido mesmo sem tamanho declarado                                        | › administração              |
| Sala privada descoberta ou invadida | 404 para quem não está nela nem tem o código; o código só aparece para quem entrou                                                 | › Assistir Juntos sem evento |
| Assédio por convite de equipe       | só amigos ou quem se pôs disponível; bloqueio, teto de pendentes e um dia de espera após recusa                                    | › Jogar Junto                |
| Disponibilidade exposta             | perfil privado e "só amigos" valem na lista, no Início e na busca pela IA; some ao vencer                                          | idem                         |
| SQL injection                       | somente consultas parametrizadas                                                                                                   | revisão                      |

Os limites por minuto usam o binding `ratelimits` da Cloudflare e **não são exercitados pelos testes automatizados**.
Não houve teste de intrusão externo. Revisão mais recente, com achados, gravidade e riscos que continuam: [reviews/2026-12-24-seguranca.md](reviews/2026-12-24-seguranca.md).

Privacidade: exportação (`GET /api/me/export`) e exclusão (`DELETE /api/me`) feitas pela própria pessoa. Na exclusão, os dados pessoais, as DMs, as versões antigas de textos editados e os convites enviados saem; vagas e eventos avulsos fecham; tópicos, respostas e mensagens de canal ficam anônimos. Um teste percorre toda coluna do banco que aponta para uma pessoa e falha se sobrar algo fora da lista permitida. Logs não registram corpo, cookie nem parâmetros (`redact_query_string`). Regras de convivência e resumo de privacidade para as pessoas: `/rules`. GIFs: só depois de a pessoa permitir, por aparelho, o navegador dela fala com o KLIPY, que recebe o endereço IP e o termo buscado, sem identificação da conta.

## Repositório

CI com auditoria de dependências, Dependabot e CodeQL (`codeql.yml`) em todo PR e toda semana. Desde 24/12/2026: alertas e correções automáticas do Dependabot, busca de segredos e bloqueio de push com segredo. A `main` só aceita PR com `verify` aprovado, sem exceções. O CodeQL roda, mas ainda não é obrigatório para mesclar: a mudança pede confirmação do dono no GitHub.

## Contas externas no perfil

A pessoa informa só o nome; o endereço sai de `linkUrl`, com domínio fixo por serviço. Links abrem com `noopener noreferrer nofollow ugc`.

## Imagens

- Bucket R2 `gamepro-lobby-images`, privado. Toda leitura passa por `/media/:id`, que aplica a permissão do conteúdo: imagem de DM só para participantes; a equipe só vê com denúncia aberta daquela mensagem.
- `apps/api/src/image.ts` identifica o formato pelo conteúdo (JPEG ou WebP estático), mede e regrava só os blocos de desenho. EXIF (GPS), XMP, comentários e dados após o fim são descartados.
- Limites no servidor, com reserva exclusiva: 1,5 MB e 4096 px por imagem, 40 por dia e 100 MB por pessoa, 2 GB no total.
- Cópia no navegador por até 1 h: quem perde o acesso pode rever a imagem nesse intervalo.
- O que a limpeza apaga fica 14 dias em `gamepro-lobby-trash`, também privado. Nenhuma rota lê esse bucket.
- Não há detecção automática de conteúdo impróprio; depende de denúncia.

## Sala de vídeo

- Só players oficiais incorporados (YouTube, Twitch, Kick). Nada é retransmitido e nenhum anúncio, bloqueio ou restrição regional é contornado. O player só carrega quando a pessoa aperta o botão.
- O link é lido por `packages/shared/src/media.ts`, que guarda provedor e identificador; endereço livre nunca chega ao player.
- Os scripts do YouTube e da Twitch só são permitidos pela CSP no documento de `/watch/*`; no resto do site continuam barrados (há teste). Quem sai da sala navegando pelo app mantém a CSP dela até recarregar.
- Só quem tem o controle muda a reprodução; só o anfitrião troca o vídeo.
- Sala pode ser denunciada por quem a vê; a equipe encerra ao aceitar a denúncia.
- O chat exige presença confirmada, e a moderação da comunidade vale nele.

## GamePro AI

- Desligada até a pessoa ligar; a equipe desliga para todos no painel (fica na auditoria).
- Nunca lê DM, grupo ou sala de evento, nem quando denunciados. Resumo exige o mesmo acesso da tela e respeita bloqueios.
- Texto de usuário vai num bloco que ele não consegue fechar, marcado como dado. O modelo não tem ferramentas: só devolve JSON validado, mostrado como texto puro. Links saem do banco, nunca do modelo.
- Não publica, não avisa ninguém, não muda denúncia nem pune.
- Não guarda perguntas nem textos enviados. Resumos somem em 7 dias; a contagem por pessoa, em 30. Logs têm só tipo, modelo, tempo e gasto.

- Busca de jogadores: a IA só traduz a frase em filtros, conferidos contra o cadastro dos jogos; a consulta é a mesma da tela. Progresso: recebe só os números da própria pessoa. Pergunta numa comunidade: só tópicos que a pessoa pode ler.

## Avisos no aparelho

- O endereço vem do cliente: só são aceitos os serviços oficiais (Google, Mozilla, Apple, Microsoft), por HTTPS e sem porta. O Worker não vira ponte para outros hosts.
- O conteúdo vai cifrado para o aparelho. Mensagem direta avisa só quem mandou, nunca o texto.
- `VAPID_KEY` é segredo do Worker, criado pelo deploy na primeira vez, sem passar pelo log. Trocar a chave desliga os avisos de todos.
- O toque no aviso só abre caminhos do próprio Lobby.

## Verificação contra robôs

- `publisher()` (`apps/api/src/human.ts`) exige Turnstile de quem publica ou aborda alguém: tópico, resposta, mensagem, grupo, comunidade, vaga, candidatura, evento, convite, amizade e imagem. Uma vez a cada 90 dias. Ler e ajustar a conta seguem livres.
- O servidor confere o token com a Cloudflare e também o domínio e a ação. Token de outro site não vale.
- O script de fora só existe em `/human`, num iframe que só o Lobby pode embutir. O CSP do resto do site não mudou.
- Para desligar numa emergência: `wrangler secret delete TURNSTILE_SECRET`.

## Cookies e medição

- Um cookie próprio de sessão e a escolha de cookies (`gp_consent`, em `.gamepro.gg`, a mesma do site).
- UE, EEE, Reino Unido, Suíça e país desconhecido: o Google Analytics só carrega com o aceite. Demais países: ligado por padrão, com botão de desligar (decisão do dono, 02/01/2027). Regra em `apps/web/src/cookies.ts`.
- O script do Google roda só em `/measure`, num iframe. A propriedade do GA capta cliques, formulários e e-mails na página em que está; isolado, ele recebe apenas o nome genérico da tela (`screenOf`). Não mover para o documento do app.
