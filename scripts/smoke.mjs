// Verificação pós-publicação, sem escrever nada em produção.
import assert from 'node:assert/strict';

const origin = process.argv[2] ?? 'https://lobby.gamepro.gg';
const get = (path, init) => fetch(origin + path, { redirect: 'manual', ...init });
for (let i = 0; ; i++) {
  // Cinco respostas JSON seguidas: durante a propagação, parte da borda ainda responde a versão anterior.
  let good = 0;
  while (good < 5) {
    const ok = await get('/ready')
      .then((r) => r.json())
      .then(
        (j) => j.ready === true,
        () => false,
      );
    if (!ok) break;
    good++;
  }
  if (good === 5) break;
  if (i >= 30) throw new Error('/ready não respondeu: Worker, certificado ou banco');
  await new Promise((r) => setTimeout(r, 10_000));
}
const home = await get('/');
assert.equal(home.status, 200);
const html = await home.text();
assert.match(html, /id="root"/);
const files = html.match(/\/assets\/[\w.-]+/g) ?? [];
assert.ok(files.length >= 2, 'JS e CSS no HTML');
for (const file of files) {
  const r = await get(file);
  assert.equal(r.status, 200, file);
  assert.match(r.headers.get('content-type') ?? '', file.endsWith('.css') ? /css/ : /javascript/, file);
}
// Arquivo de outra versão nunca pode voltar como HTML nem ficar em cache.
const missing = await get('/assets/nao-existe.css');
assert.equal(missing.status, 404);
assert.equal(missing.headers.get('cache-control'), 'no-store');
assert.match(await (await get('/c/qualquer')).text(), /id="root"/);
assert.match(home.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
assert.deepEqual(await (await get('/api/me')).json(), { user: null });
assert.ok((await (await get('/api/games')).json()).games.length >= 4, 'jogos');
assert.equal((await get('/api/admin/overview')).status, 401);
assert.equal(
  (
    await get('/api/communities', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: '{}',
    })
  ).status,
  403,
);
const login = new URL((await get('/auth/login')).headers.get('location') ?? '');
assert.equal(login.origin, 'https://id.gamepro.gg');
assert.equal(login.searchParams.get('client_id'), 'gamepro-lobby-web');
assert.equal(login.searchParams.get('redirect_uri'), `${origin}/auth/callback`);
assert.equal(login.searchParams.get('code_challenge_method'), 'S256');
const id = await fetch(login, { redirect: 'manual' });
assert.ok(id.status < 400, `GamePro ID recusou o app (HTTP ${id.status}): conferir o cadastro do client`);
console.log('smoke aprovado');
