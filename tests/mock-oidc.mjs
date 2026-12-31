// Provedor OIDC de teste (nunca publicado): mesmo contrato do GamePro ID, com PKCE S256 e tokens RS256.
import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export async function startOidc({ port = 0, clientId = 'gamepro-lobby-web', redirectUri }) {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256', use: 'sig' };
  const codes = new Map();
  const photos = new Map();
  const photo = (data, type) => ({
    data,
    type,
    etag: createHash('sha256').update(data).digest('hex').slice(0, 16),
  });
  let issuer = '';
  const sign = (claims, { exp = '1h', aud = clientId, iss = issuer, typ } = {}) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'test', ...(typ ? { typ } : {}) })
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
    // Foto global: mesmo contrato do GamePro ID (endereço público com versão, envio só da origem do produto e da própria pessoa).
    const shot = /^\/avatars\/([A-Za-z0-9]{6})\.webp$/.exec(url.pathname);
    if (shot) {
      const p = photos.get(shot[1]);
      if (!p) return res.writeHead(404).end();
      return res
        .writeHead(200, {
          'content-type': p.type,
          etag: `"${p.etag}"`,
          'cross-origin-resource-policy': 'cross-origin',
        })
        .end(p.data);
    }
    if (url.pathname.startsWith('/account/avatar')) {
      const origin = new URL(redirectUri).origin;
      const cors = {
        'access-control-allow-origin': origin,
        'access-control-allow-credentials': 'true',
        'access-control-allow-headers': 'content-type, x-gamepro-id',
      };
      if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
      const who = req.headers['x-gamepro-id'];
      if (req.headers.origin !== origin || !who) return res.writeHead(403, cors).end();
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (url.pathname.endsWith('/delete')) photos.delete(who);
      else photos.set(who, photo(Buffer.concat(chunks), req.headers['content-type']));
      return res.writeHead(200, { ...cors, 'content-type': 'application/json' }).end('{"ok":true}');
    }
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
      return res.writeHead(303, { location: new URL('/', redirectUri).href }).end();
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
  return {
    issuer,
    sign,
    setPhoto: (id, data) =>
      data ? photos.set(id, photo(Buffer.from(data), 'image/webp')) : photos.delete(id),
    close: () => new Promise((r) => server.close(r)),
  };
}
