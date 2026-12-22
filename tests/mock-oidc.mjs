// Provedor OIDC de teste (nunca publicado): mesmo contrato do GamePro ID, com PKCE S256 e tokens RS256.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export async function startOidc({ port = 0, clientId = 'gamepro-lobby-web', redirectUri }) {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256', use: 'sig' };
  const codes = new Map();
  let issuer = '';
  const sign = (claims, { exp = '1h', aud = clientId, iss = issuer } = {}) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuer(iss)
      .setAudience(aud)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(privateKey);
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, issuer);
    const json = (code, data) =>
      res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    if (url.pathname === '/.well-known/openid-configuration')
      return json(200, {
        issuer,
        authorization_endpoint: `${issuer}/oauth/authorize`,
        token_endpoint: `${issuer}/oauth/token`,
        jwks_uri: `${issuer}/oauth/jwks`,
        end_session_endpoint: `${issuer}/oauth/logout`,
      });
    // Dublê do siteverify do Turnstile.
    if (url.pathname === '/siteverify') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const b = new URLSearchParams(raw);
      const [ok, hostname, action] = (b.get('response') ?? '').split('|');
      return json(200, { success: ok === 'ok' && b.get('secret') === 'segredo', hostname, action });
    }
    if (url.pathname === '/oauth/jwks') return json(200, { keys: [jwk] });
    if (url.pathname === '/oauth/logout')
      return res.writeHead(303, { location: url.searchParams.get('post_logout_redirect_uri') }).end();
    if (url.pathname === '/oauth/authorize') {
      const p = Object.fromEntries(url.searchParams);
      if (p.client_id !== clientId || p.redirect_uri !== redirectUri || p.code_challenge_method !== 'S256')
        return json(400, { error: 'invalid_request' });
      if (!p.as) {
        const links = ['alice', 'bruno', 'carla', 'dora'].map(
          (u) =>
            `<p><a href="${url.pathname}${url.search.replaceAll('&', '&amp;')}&amp;as=${u}">${u}</a></p>`,
        );
        return res
          .writeHead(200, { 'content-type': 'text/html' })
          .end(`<h1>OIDC de teste</h1>${links.join('')}`);
      }
      const code = randomUUID();
      codes.set(code, p);
      return res.writeHead(303, { location: `${p.redirect_uri}?code=${code}&state=${p.state}` }).end();
    }
    if (url.pathname === '/oauth/token' && req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const b = new URLSearchParams(raw);
      const p = codes.get(b.get('code'));
      codes.delete(b.get('code'));
      const challenge = createHash('sha256')
        .update(b.get('code_verifier') ?? '')
        .digest('base64url');
      if (!p || challenge !== p.code_challenge) return json(400, { error: 'invalid_grant' });
      const name = p.as[0].toUpperCase() + p.as.slice(1);
      return json(200, {
        token_type: 'Bearer',
        id_token: await sign({
          sub: `sub-${p.as}`,
          sid: `sid-${p.as}`,
          nonce: p.nonce,
          name,
          nickname: name,
          locale: 'pt-BR',
          country: 'BR',
          gamepro_id: `Gp${p.as.slice(0, 4)}`,
        }),
      });
    }
    return json(404, {});
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  issuer = `http://localhost:${server.address().port}`;
  return { issuer, sign, close: () => new Promise((r) => server.close(r)) };
}
