// Firefox e WebKit (o motor do Safari): as mesmas telas e o chat ao vivo, sobre os dados que a rodada no Chromium deixou.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:https';
import assert from 'node:assert/strict';
import * as playwright from 'playwright';

const HOST = 'https://localhost:8443';

/** O WebKit recusa cookie `Secure` em http, mesmo em localhost. Este proxy só acrescenta o https na frente do Worker. */
function secure(origin, dir) {
  const [key, cert] = [`${dir}/.tls.key`, `${dir}/.tls.crt`];
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'ignore' },
  );
  const forward = (req) =>
    request({
      host: 'localhost',
      port: new URL(origin).port,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: new URL(origin).host, ...(req.headers.origin ? { origin } : {}) },
    });
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    const out = forward(req);
    out.on('response', (r) => {
      // A CSP cita o endereço http do Worker; o resto dela continua valendo.
      const csp = r.headers['content-security-policy']?.replaceAll(
        origin.replace('http', 'ws'),
        'wss://localhost:8443',
      );
      res.writeHead(r.statusCode, { ...r.headers, ...(csp ? { 'content-security-policy': csp } : {}) });
      r.pipe(res);
    });
    out.on('error', () => res.destroy());
    req.pipe(out);
  });
  server.on('upgrade', (req, socket) => {
    const out = forward(req);
    out.on('upgrade', (r, up) => {
      const lines = Object.entries(r.headers).map(([k, v]) => `${k}: ${v}`);
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${lines.join('\r\n')}\r\n\r\n`);
      up.pipe(socket).pipe(up);
      for (const s of [up, socket]) s.on('error', () => (up.destroy(), socket.destroy()));
    });
    out.on('response', () => socket.destroy());
    out.on('error', () => socket.destroy());
    out.end();
  });
  return new Promise((ok) => server.listen(8443, () => ok(server)));
}

export async function engines(names, { sql, origin, routes, room, shots, it }) {
  if (!names.length) return;
  const server = await secure(origin, shots);
  let browser;
  try {
    const cookie = async (handle) => {
      const value = randomBytes(32).toString('base64url');
      await sql.query(
        `insert into sessions (token_hash, user_id, expires_at) select $1, id, now() + interval '1 hour' from users where handle = $2`,
        [createHash('sha256').update(value).digest('base64url'), handle],
      );
      return {
        name: '__Host-lobby_session',
        value,
        url: HOST,
        secure: true,
        httpOnly: true,
        sameSite: 'Lax',
      };
    };
    for (const name of names) {
      browser = await playwright[name].launch(
        name === 'chromium'
          ? { executablePath: process.env.E2E_CHROME }
          : // Trocar de página com o WebSocket ainda abrindo conta como falha no Firefox, que passa a atrasar cada nova
            // conexão ao mesmo endereço em até 60 s. O teste troca dezenas de páginas em segundos; uma pessoa, não.
            name === 'firefox'
            ? { firefoxUserPrefs: { 'network.websocket.delay-failed-reconnects': false } }
            : {},
      );
      const problems = [];
      const open = async (handle, viewport) => {
        const ctx = await browser.newContext({ viewport, locale: 'pt-BR', ignoreHTTPSErrors: true });
        await ctx.addCookies([await cookie(handle)]);
        await ctx.route('https://id.gamepro.gg/**', (r) =>
          r.fulfill({ contentType: 'text/javascript', body: '' }),
        );
        const page = await ctx.newPage();
        page.setDefaultTimeout(20_000);
        page.on('pageerror', (e) => problems.push(`${handle}: ${e.message}`));
        return page;
      };
      const alice = await open('alice', { width: 1440, height: 900 });
      const bruno = await open('bruno', { width: 390, height: 844 });
      await it(`${name}: todas as telas abrem, sem rolagem lateral, no computador e no celular`, async () => {
        for (const page of [alice, bruno])
          for (const r of routes) {
            await page.goto(HOST + r);
            await page.locator('main h1').first().waitFor({ state: 'attached' });
            const extra = await page.evaluate(
              () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            assert.ok(extra <= 0, `rolagem lateral em ${r}: ${extra}px`);
          }
        await alice.goto(HOST);
        await alice.locator('main ul li').first().waitFor();
        await alice.waitForTimeout(700);
        await alice.screenshot({ path: `${shots}/${name}-1440.png` });
      });
      await it(`${name}: janela prende o foco e fecha com Esc`, async () => {
        await alice.goto(`${HOST}/communities`);
        await alice.locator('main header').getByRole('button', { name: 'Criar comunidade' }).click();
        const dialog = alice.getByRole('dialog');
        await dialog.waitFor();
        for (let i = 0; i < 12; i++) await alice.keyboard.press('Tab');
        assert.ok(
          await alice.evaluate(
            () =>
              Boolean(document.activeElement?.closest('dialog,[role=dialog]')) ||
              document.activeElement === document.body,
          ),
        );
        await alice.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
      });
      await it(`${name}: chat ao vivo entre computador e celular`, async () => {
        for (const p of [alice, bruno]) {
          await p.goto(HOST + room);
          await p.getByText('Conectado').or(p.getByText('2 aqui agora')).first().waitFor();
        }
        const text = `Mensagem pelo ${name}`;
        await bruno.locator('#msg').fill(text);
        await bruno.getByRole('button', { name: 'Enviar' }).click();
        await alice.getByText(text).first().waitFor();
        await bruno.screenshot({ path: `${shots}/${name}-390.png` });
      });
      assert.deepEqual(problems, [], `erros no ${name}`);
      await browser.close();
    }
  } finally {
    // Numa falha o navegador ainda está aberto; ele também segura o processo.
    await browser?.close().catch(() => {});
    // Porta aberta segura o processo: sem isto, uma falha virava CI travado em vez de CI vermelho.
    server.close();
    server.closeAllConnections();
  }
}
