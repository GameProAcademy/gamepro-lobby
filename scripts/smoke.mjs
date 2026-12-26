// Verificação pós-publicação, sem escrever nada em produção.
import assert from 'node:assert/strict';

const origin = process.argv[2] ?? 'https://lobby.gamepro.gg';
const get = (path, init) => fetch(origin + path, { redirect: 'manual', ...init });
const version = process.argv[3];
// Durante a propagação, parte da rede ainda responde a versão anterior: espera 10 respostas seguidas do commit publicado.
for (let i = 0, streak = 0; streak < 10; i++) {
  if (i >= 200)
    throw new Error(`versão ${version ?? 'atual'} não estabilizou: Worker, certificado ou propagação`);
  const now = await get('/health').then(
    (r) => r.json().catch(() => ({})),
    () => ({}),
  );
  streak = now.ok && (!version || now.version === version) ? streak + 1 : 0;
  await new Promise((r) => setTimeout(r, streak ? 500 : 3000));
}
assert.deepEqual(await (await get('/ready')).json(), { ready: true });
const home = await get('/');
assert.equal(home.status, 200);
const html = await home.text();
assert.match(html, /id="root"/);
// Só os arquivos do Lobby: o script do App GamePro também fica em /assets/, mas no GamePro ID.
const files = [...html.matchAll(/["'](\/assets\/[\w.-]+)/g)].map((m) => m[1]);
assert.ok(files.length >= 2, 'JS e CSS no HTML');
for (const file of files) {
  // O /health já responde a versão nova antes de os arquivos chegarem a toda a rede: até 1 min de tolerância.
  let r = await get(file);
  for (let i = 0; r.status === 404 && i < 20; i++) {
    await new Promise((ok) => setTimeout(ok, 3000));
    r = await get(`${file}?t=${i}`);
  }
  assert.equal(r.status, 200, file);
  assert.match(r.headers.get('content-type') ?? '', file.endsWith('.css') ? /css/ : /javascript/, file);
}
// Arquivo de outra versão nunca pode voltar como HTML nem ficar em cache.
const missing = await get('/assets/nao-existe.css');
assert.equal(missing.status, 404);
assert.equal(missing.headers.get('cache-control'), 'no-store');
assert.match(await (await get('/c/qualquer')).text(), /id="root"/);
assert.deepEqual(
  JSON.parse(await (await get('/.well-known/web-app-origin-association')).text()),
  { 'https://id.gamepro.gg/app': { scope: '/' } },
  'associação com o App GamePro',
);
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
// Conexões mantidas abertas pelo fetch seguravam o processo por 7 minutos.
process.exit(0);
