# Segurança

| Risco                             | Proteção                                                                                        | Prova                      |
| --------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------- |
| Login forjado ou reaproveitado    | PKCE S256, `state`, `nonce`, assinatura, issuer e audience; sessão nova a cada login            | `api.test.ts` › identidade |
| CSRF                              | `SameSite=Lax`, `Origin` exata e JSON obrigatório em toda escrita                               | idem                       |
| Redirecionamento aberto           | só caminhos internos (`safeReturn`)                                                             | idem                       |
| Acesso a comunidade alheia (IDOR) | porta única em `access.ts`; privada responde 404                                                | › comunidades e isolamento |
| Escalada de cargo                 | hierarquia verificada no servidor; só o dono concede `administer`                               | idem                       |
| Leitura de DMs                    | só participantes; nem a equipe lê. Moderação vê apenas a mensagem que um participante denunciou | › chat e DMs               |
| WebSocket de outro site           | `Origin` exata + cookie; reautorização a cada 30 min; expulsão derruba a conexão                | › chat e DMs, E2E          |
| XSS                               | React escapa tudo; HTML do servidor escapado; CSP `script-src 'self'`                           | E2E                        |
| Flood                             | limite por pessoa no Worker, modo lento, antispam de tópico e resposta                          | › fórum                    |
| SQL injection                     | somente consultas parametrizadas                                                                | revisão                    |

Os limites por minuto usam o binding `ratelimits` da Cloudflare e **não são exercitados pelos testes automatizados**.
Não houve teste de intrusão externo nem teste de carga.

Privacidade: exportação (`GET /api/me/export`) e exclusão (`DELETE /api/me`) feitas pela própria pessoa. Na exclusão, os dados pessoais e as DMs saem; tópicos e respostas públicos ficam anônimos. Logs não registram corpo, cookie nem parâmetros.
