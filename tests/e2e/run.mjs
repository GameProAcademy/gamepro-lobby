// Ponta a ponta: Worker real (workerd) + Durable Objects + Postgres + login OIDC, com pessoas diferentes.
import { spawn, execFileSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { startOidc } from '../mock-oidc.mjs';
import { engines } from './engines.mjs';
import { startModel } from './fake-model.mjs';

const DB = process.env.E2E_DATABASE_URL;
if (!DB || !/localhost|127\.0\.0\.1/.test(DB)) throw new Error('E2E_DATABASE_URL local é obrigatória');
const ORIGIN = 'http://localhost:8787';
const SHOTS = 'test-results';
mkdirSync(SHOTS, { recursive: true });
const sql = new pg.Client({ connectionString: DB });
await sql.connect();
await sql.query('drop schema public cascade; create schema public');
execFileSync('node', ['scripts/migrate.mjs'], {
  env: { ...process.env, DATABASE_URL: DB },
  stdio: 'inherit',
});
// O Worker roda com o papel restrito de produção, não com o dono do banco.
execFileSync('node', ['scripts/runtime-role.mjs', `${SHOTS}/.runtime.json`], {
  env: { ...process.env, DATABASE_URL: DB },
  stdio: 'inherit',
});
const runtimeUrl = JSON.parse(readFileSync(`${SHOTS}/.runtime.json`, 'utf8')).DATABASE_URL;
rmSync(`${SHOTS}/.runtime.json`);
const oidc = await startOidc({ port: 9911, redirectUri: `${ORIGIN}/auth/callback` });
const vars = {
  DATABASE_URL: runtimeUrl,
  APP_ORIGIN: ORIGIN,
  OIDC_ISSUER: oidc.issuer,
  SUPER_ADMIN_SUBS: 'sub-carla',
  TURNSTILE_SECRET: 'segredo',
  TURNSTILE_URL: `${oidc.issuer}/siteverify`,
  TURNSTILE_SITEKEY: '0x4AAAAAAAteste',
  KLIPY_KEY: 'chavedeteste',
  GIFS: 'all',
  PHOTO_UPLOAD: 'on',
  VAPID_KEY: execFileSync('node', ['scripts/vapid.mjs'], { encoding: 'utf8' }),
};
const worker = spawn(
  'node_modules/.bin/wrangler',
  [
    'dev',
    '--port',
    '8787',
    '--local',
    '--show-interactive-dev-session=false',
    ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`]),
  ],
  { cwd: 'apps/api', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } },
);
let log = '';
worker.stdout.on('data', (d) => (log += d));
worker.stderr.on('data', (d) => (log += d));
const browser = await chromium.launch(
  // Chromium completo: a versão reduzida (headless shell) nega notificações sem perguntar.
  process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : { channel: 'chromium' },
);
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
/** Regras WCAG 2.0 a 2.2, níveis A e AA. Devolve só o que está errado. */
const audit = async (page) => {
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    const { violations } = await window.axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
    });
    return violations.flatMap((v) =>
      v.nodes.map((n) => `${v.id} (${v.impact}): ${n.html.slice(0, 140)} | ${n.any[0]?.message ?? ''}`),
    );
  });
};
const problems = [];
let step = 'início';
const it = async (name, fn) => {
  step = name;
  await fn();
  console.log(`ok  ${name}`);
};

async function person(name, viewport, reducedMotion = 'no-preference') {
  const ctx = await browser.newContext({
    viewport,
    locale: 'pt-BR',
    reducedMotion,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  // A escolha de cookies já feita: o aviso tem um passo só dele.
  await ctx.addCookies([{ name: 'gp_consent', value: 'denied', url: ORIGIN }]);
  // O App GamePro vem do GamePro ID: fora deste teste, e o convite não pode cobrir botões no meio de um passo.
  await ctx.route('https://id.gamepro.gg/**', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on(
    'console',
    (m) =>
      m.type() === 'error' &&
      !/401|403|404|409|429|WebSocket/.test(m.text()) &&
      problems.push(`${name}: ${m.text()}`),
  );
  if (name !== 'visitante') {
    await page.goto(ORIGIN);
    await page.getByRole('button', { name: 'Entrar', exact: true }).first().click();
    await page.getByRole('link', { name }).click();
    await page.waitForURL(`${ORIGIN}/`);
    // Dora fica sem, para provar a verificação contra robôs pela tela.
    if (name !== 'dora')
      await sql.query(`update users set human_until = now() + interval '1 day' where handle = $1`, [name]);
  }
  return page;
}
const field = (page, label) => page.getByLabel(label, { exact: true });
/** Abre a janela de jogos, busca pelo apelido e escolhe. */
const pickGame = async (page, open, search, name) => {
  await open.click();
  const win = page.getByRole('dialog', { name: 'Escolher jogo' });
  await win.getByRole('searchbox', { name: 'Buscar jogo' }).fill(search);
  await win.getByRole('button', { name }).click();
  const done = win.getByRole('button', { name: 'Pronto' });
  if (await done.count()) await done.click();
  await win.waitFor({ state: 'detached' });
};
const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

try {
  for (let i = 0; ; i++) {
    if (
      await fetch(`${ORIGIN}/ready`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (i > 60) throw new Error('Worker não subiu');
    await new Promise((r) => setTimeout(r, 1000));
  }
  const alice = await person('alice', { width: 1440, height: 900 });
  const bruno = await person('bruno', { width: 390, height: 844 });
  const slug = 'arena-tatica';
  let topic = '';
  let roomPath = '';
  let teamPath = '';

  await it('perfil completo mostra o popup de conquista uma única vez', async () => {
    await alice.goto(`${ORIGIN}/settings`);
    await alice.getByLabel('Steam', { exact: true }).fill('@alice_cs');
    await alice.locator('textarea[name=bio]').fill('Suporte de coração, sempre com a smoke na mão.');
    await pickGame(alice, alice.getByRole('button', { name: 'Adicionar jogo' }), 'cs', 'Counter-Strike 2');
    await alice.getByRole('button', { name: 'Salvar alterações' }).click();
    const pop = alice.getByTestId('celebration');
    await pop.first().waitFor();
    await alice.waitForTimeout(900);
    await alice.screenshot({ path: `${SHOTS}/popup-1440.png` });
    const seen = await pop.innerText();
    await alice.reload();
    await pop.first().waitFor();
    assert.notEqual(await pop.innerText(), seen, 'recarregar repetiu o mesmo popup');
    for (let i = 0; i < 10 && (await pop.count()); i++) {
      await pop.getByRole('button', { name: 'Fechar' }).click();
      await alice.waitForTimeout(800);
    }
    await alice.waitForTimeout(800);
    await alice.reload();
    await alice.getByRole('heading', { name: 'Configurações' }).waitFor();
    await alice.waitForTimeout(800);
    assert.equal(await pop.count(), 0, 'popup repetido');
    await alice.goto(`${ORIGIN}/u/alice`);
    const steam = alice.getByRole('link', { name: 'Steam alice_cs' });
    assert.equal(await steam.getAttribute('href'), 'https://steamcommunity.com/id/alice_cs');
  });
  await it('cria comunidade e tópico; outra pessoa entra e responde pelo celular', async () => {
    await alice.goto(`${ORIGIN}/communities`);
    await alice.locator('main header').getByRole('button', { name: 'Criar comunidade' }).click();
    const dlg = alice.getByRole('dialog');
    await alice.keyboard.type('Arena Tática'); // digitar logo ao abrir precisa cair no primeiro campo
    assert.equal(await field(dlg, 'Nome').inputValue(), 'Arena Tática');
    await field(dlg, 'Descrição').fill('Treinos, estratégias e partidas toda noite.');
    await pickGame(alice, dlg.getByRole('button', { name: 'Jogo: Qualquer' }), 'counter', 'Counter-Strike 2');
    assert.equal(await dlg.locator('input[name=game]').inputValue(), 'cs2');
    await dlg.getByRole('button', { name: 'Criar comunidade' }).click();
    await alice.waitForURL(`**/c/${slug}`);
    await alice.getByRole('button', { name: 'Abrir discussão' }).click();
    await field(dlg, 'Título').fill('Qual a melhor rotina para treinar utilitárias?');
    await field(dlg, 'Texto').fill(
      'Tenho uma hora por dia. Prefiro mapas do Premier e quero parar de errar as smokes básicas.',
    );
    await dlg.getByRole('button', { name: 'Publicar' }).click();
    await alice.waitForURL('**/t/*');
    topic = new URL(alice.url()).pathname;
    // Cartão da discussão: contadores embaixo do texto no celular e ao lado no computador; resumo em duas linhas.
    for (const [page, below] of [
      [bruno, true],
      [alice, false],
    ]) {
      await page.goto(`${ORIGIN}/discussions`);
      const card = page.locator(`a.row-link[href="${topic}"]`);
      await card.waitFor();
      const at = await card.evaluate((el) => {
        const box = (e) => e.getBoundingClientRect();
        const excerpt = el.querySelector('.line-clamp-2');
        const counts = box(el.lastElementChild);
        const text = box(excerpt.parentElement);
        return {
          below: counts.top >= text.bottom,
          beside: counts.left >= text.right,
          lines: Math.round(box(excerpt).height / parseFloat(window.getComputedStyle(excerpt).lineHeight)),
        };
      });
      assert.equal(at.below, below);
      assert.equal(at.beside, !below);
      assert.ok(at.lines <= 2, `resumo com ${at.lines} linhas`);
    }
    await alice.goto(ORIGIN + topic);
    await bruno.goto(`${ORIGIN}/c/${slug}`);
    await bruno.getByRole('button', { name: 'Entrar', exact: true }).click();
    await bruno.getByRole('button', { name: 'Abrir discussão' }).waitFor();
    await bruno.goto(ORIGIN + topic);
    await field(bruno, 'Escreva sua resposta').fill(
      'Dez minutos por mapa, sempre as mesmas cinco smokes até sair no automático.',
    );
    await bruno.getByRole('button', { name: 'Responder' }).last().click();
    await bruno.getByText('Dez minutos por mapa').first().waitFor();
  });
  await it('aviso chega ao vivo e a solução é marcada', async () => {
    await alice.getByRole('link', { name: /Notificações: \d/ }).waitFor(); // sem recarregar: veio pelo WebSocket
    await alice.reload();
    await alice.getByRole('button', { name: 'Marcar como solução' }).click();
    await alice.locator('li').getByText('Solução').waitFor();
    await alice.screenshot({ path: `${SHOTS}/topico-1440.png`, fullPage: true });
  });
  await it('chat ao vivo nos dois sentidos, com presença, e recuperação após queda', async () => {
    for (const p of [alice, bruno]) {
      await p.goto(`${ORIGIN}/c/${slug}`);
      await p.getByRole('link', { name: 'general' }).click();
      await p.getByText('2 aqui agora').or(p.getByText('Conectado')).first().waitFor();
    }
    await alice.getByText('2 aqui agora').waitFor();
    const write = async (p, text) => {
      await field(p, 'Escreva uma mensagem').fill(text);
      await p.getByRole('button', { name: 'Enviar' }).click();
    };
    await write(alice, 'Bora treinar hoje às 21h?');
    await bruno.getByText('Bora treinar hoje às 21h?').waitFor();
    await write(bruno, 'Fechado, levo mais um!');
    await alice.getByText('Fechado, levo mais um!').waitFor();
    await bruno.screenshot({ path: `${SHOTS}/chat-390.png` });
    // Conversa a partir de uma mensagem: Bruno abre e responde; Alice vê a contagem subir sem recarregar.
    const line = bruno.getByRole('listitem').filter({ hasText: 'Bora treinar hoje às 21h?' }).first();
    await line.hover();
    await line.getByRole('button', { name: 'Abrir conversa' }).click();
    const talk = bruno.getByRole('dialog');
    await field(talk, 'Escreva sua resposta').fill('Chego às 21h05.');
    await talk.getByRole('button', { name: 'Enviar' }).click();
    await talk.getByText('Chego às 21h05.').waitFor();
    await bruno.waitForTimeout(400);
    await bruno.screenshot({ path: `${SHOTS}/conversa-390.png` });
    assert.ok((await overflow(bruno)) <= 0, 'rolagem lateral na conversa');
    await talk.getByRole('button', { name: 'Fechar' }).click();
    await alice.getByRole('button', { name: '1 resposta', exact: true }).click();
    await alice.getByRole('dialog').getByText('Chego às 21h05.').waitFor();
    await alice.waitForTimeout(600); // a janela ainda clareia ao abrir
    assert.deepEqual(await audit(alice), [], 'acessibilidade: conversa');
    await alice.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
    // Queda real: o canal cai e a mensagem é gravada com o Bruno fora do ar.
    await bruno.context().setOffline(true);
    await sql.query(
      `insert into messages (conversation_id, author_id, client_id, body) select c.id, u.id, gen_random_uuid(), 'Mensagem durante a queda' from conversations c, users u where c.name = 'general' and u.handle = 'alice'`,
    );
    await bruno.evaluate(() => window.dispatchEvent(new Event('offline')));
    await bruno.reload({ timeout: 3000 }).catch(() => {});
    await bruno.context().setOffline(false);
    await bruno.reload();
    await bruno.getByText('Mensagem durante a queda').waitFor();
    assert.equal(
      await bruno.getByText('Bora treinar hoje às 21h?', { exact: true }).count(),
      1,
      'mensagem duplicada',
    );
  });
  await it('banido perde o acesso ao chat aberto na hora e não reconecta', async () => {
    const boss = await sql.query('select id from users where handle = $1', ['bruno']);
    const status = await alice.evaluate(
      async ([s, id]) =>
        (
          await fetch(`/api/communities/${s}/members/${id}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'ban', reason: 'teste de banimento' }),
          })
        ).status,
      [slug, boss.rows[0].id],
    );
    assert.equal(status, 200);
    await bruno.getByText('Você não tem mais acesso a esta conversa.').waitFor();
    await alice.getByText('Fechado, levo mais um!').waitFor();
    await alice.evaluate(
      async ([s, id]) =>
        fetch(`/api/communities/${s}/members/${id}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'unban', reason: 'fim do teste' }),
        }),
      [slug, boss.rows[0].id],
    );
  });
  await it('time: abre vaga, candidato é aceito', async () => {
    await alice.goto(`${ORIGIN}/play/matches`);
    await alice.getByRole('button', { name: 'Abrir vaga' }).first().click();
    const dlg = alice.getByRole('dialog');
    await field(dlg, 'Título').fill('Premier 18k, falta um suporte');
    await dlg.getByRole('button', { name: 'Abrir vaga' }).click();
    await alice.waitForURL('**/lfg/*-*');
    await bruno.goto(alice.url());
    await bruno.getByRole('button', { name: 'Quero jogar' }).click();
    await bruno.getByText('Candidatura enviada').first().waitFor();
    // Sem recarregar: a página aberta mostra o candidato e, do outro lado, a resposta.
    await alice.getByRole('button', { name: 'Aceitar' }).click();
    await alice.getByText('Completa').waitFor();
    await bruno.getByText('Completa').waitFor();
  });
  await it('evento criado aparece para outra pessoa', async () => {
    await alice.goto(`${ORIGIN}/events`);
    await alice.locator('main header').getByRole('button', { name: 'Criar evento' }).click();
    const dlg = alice.getByRole('dialog');
    await field(dlg, 'Título').fill('Treino aberto de execuções');
    await dlg.getByRole('button', { name: 'Criar evento' }).click();
    await alice.waitForURL('**/events/*-*');
    await bruno.goto(alice.url());
    await bruno.getByRole('button', { name: 'Participar' }).click();
    await bruno.getByRole('button', { name: 'Cancelar presença' }).waitFor();
  });
  await it('tópico público sai no HTML para buscadores, com escape e cabeçalhos de segurança', async () => {
    await sql.query(`update topics set title = title || ' <script>x</script>' where id = $1`, [
      topic.split('/').pop(),
    ]);
    const res = await fetch(ORIGIN + topic);
    const html = await res.text();
    assert.match(html, /<title>Qual a melhor rotina/);
    assert.ok(!html.includes('<script>x</script>'), 'XSS no HTML do servidor');
    assert.match(res.headers.get('content-security-policy') ?? '', /script-src 'self'/);
    await sql.query(`update topics set title = replace(title, ' <script>x</script>', '') where id = $1`, [
      topic.split('/').pop(),
    ]);
  });
  await it('arquivo de outra versão dá 404 sem cache, e a página se recupera sozinha', async () => {
    const res = await fetch(`${ORIGIN}/assets/index-antigo.css`);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const guest = await person('visitante', { width: 1280, height: 800 }, 'reduce');
    let failures = 0;
    await guest.route('**/assets/*.css', (r) =>
      failures++ ? r.fallback() : r.fulfill({ status: 404, body: 'not found' }),
    );
    await guest.goto(`${ORIGIN}/communities`);
    // Só o CSS carregado escurece o fundo.
    await guest.waitForFunction(() => {
      if (!document.querySelector('h1')) return false; // recarregando
      const bg = window.getComputedStyle(document.body).backgroundColor;
      return bg !== 'rgba(0, 0, 0, 0)' && bg !== 'rgb(255, 255, 255)';
    });
    assert.equal(failures, 2, 'falhou uma vez e recarregou uma vez');
  });
  await it('imagem: capa, tópico e chat; a foto encolhe, perde o GPS e abre em tela cheia', async () => {
    const photo = `${SHOTS}/foto.jpg`;
    // Foto grande de verdade, com EXIF de localização, gerada no próprio navegador.
    const raw = await alice.evaluate(async () => {
      const c = Object.assign(document.createElement('canvas'), { width: 3000, height: 2000 });
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 3000, 2000);
      grad.addColorStop(0, '#0b3d2e');
      grad.addColorStop(1, '#a4ee65');
      g.fillStyle = grad;
      g.fillRect(0, 0, 3000, 2000);
      const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
      return [...new Uint8Array(await b.arrayBuffer())];
    });
    const note = Buffer.from('Exif\0\0GPS-SECRETO');
    writeFileSync(
      photo,
      Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, note.length + 2]),
        note,
        Buffer.from(raw).subarray(2),
      ]),
    );
    const loaded = async (page, img) => {
      await img.waitFor();
      await img.scrollIntoViewIfNeeded();
      for (let i = 0; i < 50; i++) {
        if (await img.evaluate((e) => e.complete && e.naturalWidth > 0)) return;
        await page.waitForTimeout(100);
      }
      throw new Error('imagem não carregou');
    };
    // Capa
    await alice.goto(`${ORIGIN}/c/${slug}`);
    await alice.getByRole('button', { name: 'Editar' }).click();
    const dlg = alice.getByRole('dialog');
    await dlg.getByTestId('pick').setInputFiles(photo);
    await dlg.getByRole('button', { name: 'Tirar imagem' }).waitFor();
    await dlg.getByRole('button', { name: 'Salvar alterações' }).click();
    await dlg.waitFor({ state: 'detached' });
    await loaded(alice, alice.locator('main section img').first());
    await alice.screenshot({ path: `${SHOTS}/capa.png` });
    // Resposta no tópico, vista por outra pessoa
    await alice.goto(ORIGIN + topic);
    await alice.getByTestId('pick').setInputFiles([photo, photo]);
    await alice.getByRole('button', { name: 'Tirar imagem' }).nth(1).waitFor();
    await alice.locator('#reply').fill('Segue o print da tática que usamos ontem.');
    await alice.locator('form').getByRole('button', { name: 'Responder' }).click();
    await bruno.goto(ORIGIN + topic);
    const img = bruno.getByRole('img', { name: /Imagem de Alice/ }).first();
    await loaded(bruno, img);
    const src = await img.getAttribute('src');
    const got = await bruno.evaluate(async (u) => {
      const r = await fetch(u);
      const b = new Uint8Array(await r.arrayBuffer());
      return {
        type: r.headers.get('content-type'),
        size: b.length,
        text: String.fromCharCode(...b.slice(0, 4000)),
      };
    }, src);
    assert.equal(got.type, 'image/webp');
    assert.ok(got.size < 500_000 && !got.text.includes('SECRETO'));
    assert.equal(await img.getAttribute('width'), '1920');
    await img.click();
    await bruno.getByRole('dialog', { name: /1\/2/ }).waitFor();
    await bruno.keyboard.press('ArrowRight');
    await bruno.getByRole('dialog', { name: /2\/2/ }).waitFor();
    await bruno.screenshot({ path: `${SHOTS}/tela-cheia.png` });
    await bruno.keyboard.press('Escape');
    assert.ok((await overflow(bruno)) <= 0, 'rolagem lateral no tópico com imagens');
    // Chat: só imagem, ao vivo
    await alice.goto(`${ORIGIN}/c/${slug}`);
    await bruno.goto(`${ORIGIN}/c/${slug}`);
    await bruno.getByRole('button', { name: 'Entrar', exact: true }).click(); // tinha sido banido e desbanido antes
    await bruno.getByRole('button', { name: 'Sair da comunidade' }).waitFor();
    const room = await alice.getByRole('link', { name: 'general' }).getAttribute('href');
    await Promise.all([alice.goto(ORIGIN + room), bruno.goto(ORIGIN + room)]);
    await bruno.getByText('2 aqui agora').waitFor();
    await alice.getByTestId('pick').setInputFiles(photo);
    await alice.getByRole('button', { name: 'Tirar imagem' }).waitFor();
    await alice.getByRole('button', { name: 'Enviar' }).click();
    await loaded(bruno, bruno.getByRole('img', { name: /Imagem de Alice/ }).last());
    await bruno.screenshot({ path: `${SHOTS}/chat-imagem.png` });
    // Arquivo que não é imagem de verdade
    const fake = `${SHOTS}/falsa.jpg`;
    writeFileSync(fake, 'isto não é uma foto');
    await alice.getByTestId('pick').setInputFiles(fake);
    await alice.getByText('Não consegui ler esta imagem').waitFor();
  });
  await it('evento: edição pela tela com capa nova, e quem confirmou é avisado da mudança de horário', async () => {
    await alice.goto(`${ORIGIN}/events`);
    await alice.getByRole('link', { name: 'Treino aberto de execuções' }).first().click();
    await alice.getByRole('button', { name: 'Editar' }).click();
    const dlg = alice.getByRole('dialog');
    await dlg.getByTestId('pick').setInputFiles(`${SHOTS}/foto.jpg`);
    await dlg.getByAltText('Prévia da imagem').waitFor();
    const later = (h) =>
      alice.evaluate((n) => {
        const d = new Date(Date.now() + n * 3_600_000);
        return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
      }, h);
    await field(dlg, 'Começa em').fill(await later(48));
    await field(dlg, 'Termina em').fill(await later(50));
    await dlg.getByRole('button', { name: 'Salvar' }).click();
    await dlg.waitFor({ state: 'detached' });
    await alice.locator('main section img[src^="/media/"]').first().waitFor();
    await alice.screenshot({ path: `${SHOTS}/evento-1440.png` });
    await bruno.goto(`${ORIGIN}/notifications`);
    await bruno.getByText('mudou o horário de um evento').first().waitFor();
    await bruno.goto(`${ORIGIN}/events`);
    await bruno.locator('main ul img[src^="/media/"]').first().waitFor();
    await bruno.screenshot({ path: `${SHOTS}/eventos-390.png` });
  });
  await it('foto do GamePro ID trocada no Lobby, medalha ao lado dela e ranking geral', async () => {
    await alice.goto(`${ORIGIN}/settings`);
    const box = alice.getByRole('region', { name: 'Foto do perfil' });
    await box.locator('img[src^="data:image/svg"]').waitFor();
    await box.locator('input[type=file]').setInputFiles('apps/api/test/fixtures/gps.webp');
    await alice.getByText('Foto trocada em todas as plataformas.').waitFor();
    await box.locator('img[src*="/avatars/Gpalic.webp?v="]').waitFor();
    await alice.waitForFunction(() =>
      [...document.querySelectorAll('header img[src*="/avatars/"]')].some(
        (i) => i.complete && i.naturalWidth,
      ),
    );
    await alice.screenshot({ path: `${SHOTS}/foto.png` });
    await box.getByRole('button', { name: 'Remover foto' }).click();
    await box.locator('img[src^="data:image/svg"]').waitFor();
    // A medalha aparece ao lado da foto em qualquer tela.
    await sql.query(
      `update user_progress set medal = 2, achievements = 8 where user_id = (select id from users where handle = 'alice')`,
    );
    await alice.goto(`${ORIGIN}/`);
    await alice.locator('aside').first().getByRole('link', { name: 'Ranking' }).click();
    const medal = alice.locator('header').getByRole('img', { name: 'Medalha: Prata' });
    const [m, p] = [await medal.boundingBox(), await alice.locator('header .hex').first().boundingBox()];
    // No canto de baixo da foto, à direita, e inteira dentro da tela.
    assert.ok(
      m.x > p.x + p.width / 3 && m.y > p.y + p.height / 3 && m.y < p.y + p.height,
      JSON.stringify([m, p]),
    );
    await alice.getByRole('button', { name: 'Medalhas' }).click();
    const first = alice.locator('#main table').last().locator('tbody tr').first();
    await first.getByText('@alice').waitFor();
    assert.equal(await first.getByRole('img', { name: /^Medalha: (Bronze|Prata)$/ }).count(), 3);
    await alice.screenshot({ path: `${SHOTS}/ranking.png`, fullPage: true });
    await alice.getByRole('button', { name: 'Por período e jogo' }).click();
    await alice.getByRole('button', { name: 'Semana' }).waitFor();
    // Endereço antigo do ranking.
    await alice.goto(`${ORIGIN}/progress/ranking`);
    await alice.waitForURL(`${ORIGIN}/ranking`);
    await alice.goto(`${ORIGIN}/progress`);
    await alice.screenshot({ path: `${SHOTS}/progresso-medalhas.png`, fullPage: true });
  });
  await it('grupo entre amigos, cargo com permissões e ranking da comunidade', async () => {
    // Pedido e aceite aparecem na outra tela sem recarregar.
    await bruno.goto(`${ORIGIN}/friends`);
    await bruno.getByText('Sua lista está vazia').waitFor();
    await alice.goto(`${ORIGIN}/u/bruno`);
    await alice.getByRole('main').getByRole('button', { name: 'Adicionar amigo' }).click();
    await bruno.getByRole('button', { name: 'Aceitar' }).click();
    // Desfazer também chega à outra tela aberta, e o pedido novo volta a avisar.
    await alice.getByRole('button', { name: 'Remover amigo' }).click();
    await bruno.getByText('Sua lista está vazia').waitFor();
    await alice.getByRole('main').getByRole('button', { name: 'Adicionar amigo' }).click();
    await bruno.getByRole('button', { name: 'Aceitar' }).click();
    await alice.getByRole('button', { name: 'Remover amigo' }).waitFor();
    await alice.goto(`${ORIGIN}/chat`);
    await alice.getByRole('button', { name: 'Nova conversa' }).click();
    const dlg = alice.getByRole('dialog');
    await dlg.getByRole('button', { name: 'Criar grupo' }).click();
    await field(dlg, 'Nome').fill('Quinteto de sexta');
    await dlg.getByRole('checkbox', { name: 'Bruno' }).check();
    await dlg.getByRole('button', { name: 'Criar grupo' }).click();
    await alice.getByRole('heading', { name: 'Quinteto de sexta' }).waitFor();
    await bruno.goto(`${ORIGIN}/messages`); // endereço antigo leva à central
    await bruno.waitForURL(`${ORIGIN}/chat`);
    await bruno.getByRole('button', { name: /^Grupos/ }).click();
    await bruno.getByText('Quinteto de sexta').click();
    await bruno.getByRole('button', { name: 'Pessoas do grupo' }).click();
    await bruno.getByRole('dialog').getByRole('button', { name: 'Sair do grupo' }).click();
    await bruno.getByText('Você deixa de ver as mensagens').waitFor();
    await bruno.getByRole('dialog').getByRole('button', { name: 'Sair do grupo' }).click();
    await bruno.waitForURL('**/chat?area=*');
    await bruno.getByText('Quinteto de sexta').first().waitFor({ state: 'detached' });

    await alice.goto(`${ORIGIN}/c/${slug}`);
    await alice.getByRole('tab', { name: 'Cargos' }).click();
    await alice.getByRole('button', { name: 'Criar cargo' }).click();
    await field(dlg, 'Nome').fill('Capitã');
    await dlg.getByRole('checkbox', { name: 'Criar eventos' }).check();
    await dlg.getByRole('button', { name: 'Salvar alterações' }).click();
    await alice.getByRole('listitem').filter({ hasText: 'Capitã' }).getByText('Criar eventos').waitFor();
    await alice.screenshot({ path: `${SHOTS}/cargos.png` });
    await alice.getByRole('tab', { name: 'Ranking' }).click();
    await alice.getByRole('tabpanel').or(alice.locator('main ol')).first().waitFor();
    for (const name of ['Cargos', 'Ranking']) {
      await alice.setViewportSize({ width: 360, height: 800 });
      await alice.getByRole('tab', { name }).click();
      await alice.waitForTimeout(250);
      assert.ok((await overflow(alice)) <= 0, `rolagem lateral em ${name}`);
    }
    await alice.getByRole('tab', { name: 'Cargos' }).click();
    await alice.screenshot({ path: `${SHOTS}/cargos-360.png` });
    await alice.setViewportSize({ width: 1440, height: 900 });
  });
  await it('jogar junto: fica disponível, é encontrado, monta equipe do zero, convida, conversa e publica vaga', async () => {
    await bruno.goto(`${ORIGIN}/play`);
    await bruno.getByRole('main').getByRole('button', { name: 'Ficar disponível' }).first().click();
    const form = bruno.getByRole('dialog', { name: 'Ficar disponível' });
    await pickGame(bruno, form.getByRole('button', { name: 'Adicionar jogo' }), 'csgo', 'Counter-Strike 2');
    await field(form, 'Recado (opcional)').fill('Só partida séria hoje');
    await form.getByText('Tenho microfone').click();
    assert.ok((await overflow(bruno)) <= 0, 'rolagem lateral na disponibilidade');
    await form.getByRole('button', { name: 'Aparecer para jogar' }).click();
    await form.waitFor({ state: 'detached' });
    await bruno.getByText('Você está disponível').waitFor();
    // Quem não tem equipe nenhuma encontra, escolhe e cria a equipe já com o convite.
    await alice.goto(`${ORIGIN}/play?game=cs2`);
    const card = alice.getByRole('main').getByRole('listitem').filter({ hasText: 'Só partida séria hoje' });
    await card.waitFor();
    await alice.waitForTimeout(600);
    await alice.screenshot({ path: `${SHOTS}/jogar-1440.png` });
    // Idioma com nome e bandeira em imagem (o Windows não desenha bandeira em emoji), no cartão, no filtro e no perfil.
    const tile = alice.locator('#main li').filter({ has: alice.getByText('Português (Brasil)') });
    await tile.first().locator('img[src="/flags/br.svg"]').first().waitFor();
    await alice.screenshot({ path: `${SHOTS}/jogar-junto-idioma.png` });
    await alice
      .locator('#main')
      .getByRole('button', { name: /^Idioma:/ })
      .click();
    await alice.screenshot({ path: `${SHOTS}/filtro-idioma.png` });
    const size = alice.viewportSize();
    await alice.keyboard.press('Escape');
    await alice.setViewportSize({ width: 320, height: 700 });
    await alice
      .locator('#main')
      .getByRole('button', { name: /^Idioma:/ })
      .click();
    const box = await alice.getByRole('menu', { name: 'Idioma' }).boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 320, `menu de idioma fora da tela: ${JSON.stringify(box)}`);
    await alice.setViewportSize(size);
    await alice.getByRole('menuitemradio', { name: 'Français' }).click();
    await alice.waitForURL(/language=fr/);
    await alice.goto(`${ORIGIN}/u/bruno`);
    await alice.locator('#main').getByText('Português (Brasil)').waitFor();
    // Sem foto: avatar desenhado, não a inicial do nome.
    await alice.locator('#main img[src^="data:image/svg"]').first().waitFor();
    await alice.screenshot({ path: `${SHOTS}/perfil-idioma.png` });
    await alice.goto(`${ORIGIN}/play?game=valorant`);
    await alice.getByText('Ninguém com esses filtros agora').waitFor();
    await alice.goto(`${ORIGIN}/play?game=cs2`);
    await card.getByRole('button', { name: 'Convidar' }).click();
    await alice
      .getByRole('link', { name: 'Montar equipe' })
      .or(alice.getByRole('button', { name: 'Montar equipe' }))
      .last()
      .click();
    await field(alice, 'Nome da equipe').fill('Lobos do Sul');
    await alice.getByRole('button', { name: 'Criar equipe' }).click();
    await alice.waitForURL(/\/play\/team\/[0-9a-f-]{36}$/);
    teamPath = new URL(alice.url()).pathname;
    await alice.getByText('Convite enviado').waitFor();
    // O convite chega ao vivo e o aceite aparece na página aberta de quem convidou.
    await bruno.goto(`${ORIGIN}/notifications`);
    await bruno.getByRole('link', { name: /convidou você para uma equipe/ }).click();
    await bruno.getByRole('button', { name: 'Entrar na equipe' }).click();
    await alice.getByText('Convite enviado').waitFor({ state: 'detached' });
    await alice.screenshot({ path: `${SHOTS}/equipe-1440.png` });
    for (const p of [alice, bruno]) {
      await p.getByRole('main').getByRole('link', { name: 'Chat da equipe' }).click();
      await p.waitForURL('**/chat/*');
    }
    await alice.locator('#msg').fill('Bem-vindo aos Lobos!');
    await alice.keyboard.press('Enter');
    await bruno.getByRole('log').getByText('Bem-vindo aos Lobos!').waitFor();
    // Vaga aberta pela equipe: quem é aceito entra nela, sem cadastro repetido.
    await alice.goto(ORIGIN + teamPath);
    await alice.getByRole('button', { name: 'Publicar vaga' }).click();
    const dlg = alice.getByRole('dialog');
    await field(dlg, 'Título').fill('Lobos procuram AWPer');
    await dlg.getByRole('button', { name: 'Abrir vaga' }).click();
    await alice.waitForURL('**/lfg/*-*');
    await alice.getByText('quem for aceito já entra nela').waitFor();
    const { rows } = await sql.query('select count(*)::int as n from teams');
    assert.equal(rows[0].n, 1, 'uma equipe só');
    await bruno.goto(`${ORIGIN}/play`);
    await bruno.getByRole('button', { name: 'Desligar' }).click();
    await bruno.getByText('Você está disponível').waitFor({ state: 'detached' });
  });
  await it('sala sem evento: pública na lista, privada só com convite, e encerrar tira de todos', async () => {
    await alice.goto(`${ORIGIN}/watch`);
    const open = async (name, visibility) => {
      await alice.goto(`${ORIGIN}/watch`);
      await alice.getByRole('button', { name: 'Criar sala agora' }).first().click();
      const dlg = alice.getByRole('dialog');
      await field(dlg, 'Link do vídeo ou canal').fill('https://youtu.be/dQw4w9WgXcQ');
      await field(dlg, 'Nome da sala').fill(name);
      await dlg.locator('select[name=visibility]').selectOption(visibility);
      await dlg.getByRole('button', { name: 'Criar sala agora' }).click();
      await alice.waitForURL('**/watch/room/*');
      await alice.getByRole('heading', { name }).waitFor();
      return new URL(alice.url()).pathname;
    };
    const pub = await open('Cinema aberto', 'public');
    const priv = await open('Só os íntimos', 'private');
    assert.equal(
      (await sql.query('select count(*)::int as n from watch_parties where event_id is null')).rows[0].n,
      2,
    );
    await bruno.goto(`${ORIGIN}/watch`);
    await bruno.getByText('Cinema aberto').waitFor();
    assert.equal(await bruno.getByText('Só os íntimos').count(), 0, 'sala privada na lista');
    await bruno.goto(ORIGIN + priv);
    await bruno.getByText('Isto não existe').waitFor();
    await alice.getByRole('button', { name: 'Copiar link' }).click();
    const link = await alice.evaluate(() => window.navigator.clipboard.readText());
    assert.match(link, /\?code=/);
    await bruno.goto(link);
    await bruno.getByRole('button', { name: 'Entrar na sala' }).click();
    await bruno.locator('#msg').fill('cheguei');
    await bruno.keyboard.press('Enter');
    await alice.getByRole('log').getByText('cheguei').waitFor();
    await alice.goto(ORIGIN + pub);
    await alice.getByRole('button', { name: 'Encerrar sala' }).click();
    await alice.getByRole('dialog').getByRole('button', { name: 'Encerrar sala' }).click();
    await bruno.goto(`${ORIGIN}/watch`);
    await bruno.getByRole('heading', { name: 'Assistir Juntos' }).waitFor();
    await bruno.waitForTimeout(500);
    assert.equal(await bruno.getByText('Cinema aberto').count(), 0, 'sala encerrada na lista');
  });
  await it('navegação: três áreas, central de Chat com três abas e endereços antigos preservados', async () => {
    await alice.goto(ORIGIN);
    const menu = alice.locator('aside').first();
    for (const name of [
      'Início',
      'Jogar Junto',
      'Chat',
      'Comunidades',
      'Assistir Juntos',
      'Eventos',
      'Ranking',
    ])
      await menu.getByRole('navigation', { name: 'Lobby' }).getByRole('link', { name }).waitFor();
    for (const name of ['Meu perfil', 'Amigos', 'Meu progresso', 'Notificações', 'Configurações'])
      await menu.getByRole('navigation', { name: 'Minha área' }).getByRole('link', { name }).waitFor();
    for (const [from, to] of [
      ['/forum?game=cs2', '/discussions?game=cs2'],
      ['/lfg', '/play/matches'],
      ['/messages', '/chat'],
      ['/achievements', '/progress/achievements'],
    ]) {
      const res = await fetch(ORIGIN + from, { redirect: 'manual' });
      assert.equal(res.status, 301, from);
      assert.equal(res.headers.get('location'), to);
    }
    await alice.goto(`${ORIGIN}/chat`);
    for (const name of [/^Diretas/, /^Grupos/, /^Canais/]) await alice.getByRole('button', { name }).click();
    await alice
      .getByRole('main')
      .getByRole('link', { name: /general/ })
      .first()
      .click();
    await alice.waitForURL('**/chat/*');
    await alice.locator('#msg').waitFor();
    await alice.screenshot({ path: `${SHOTS}/central-1440.png` });
    // Marcar um aviso como lido não mexe nos outros.
    const unread = async () =>
      (
        await sql.query(
          `select count(*)::int as n from notifications n join users u on u.id = n.user_id where u.handle = 'alice' and n.read_at is null`,
        )
      ).rows[0].n;
    const before = await unread();
    assert.ok(before > 1, 'sem avisos para testar');
    await alice.goto(`${ORIGIN}/notifications`);
    await alice.getByRole('button', { name: 'Marcar como lida' }).first().click();
    for (let i = 0; (await unread()) === before; i++) {
      assert.ok(i < 30, 'aviso não foi marcado');
      await alice.waitForTimeout(100);
    }
    assert.equal(await unread(), before - 1);
    await alice.getByRole('button', { name: 'Marcar todas como lidas' }).click();
    for (let i = 0; await unread(); i++) {
      assert.ok(i < 30, 'sobrou aviso');
      await alice.waitForTimeout(100);
    }
  });
  await it('assistir juntos: o anfitrião comanda, quem chega depois cai no ponto certo, e quem pausa sai do ritmo', async () => {
    // Dublê do player do YouTube, no endereço oficial: prova a nossa sincronia e a CSP, não o serviço deles.
    const fake = `
      window.YT = { Player: class {
        constructor(el, o) { this.o = o; this.t = 0; this.on = false; this.at = Date.now(); window.fake = this;
          el.textContent = 'video ' + o.videoId; setTimeout(() => o.events.onReady(), 1500); }
        getCurrentTime() { return this.t + (this.on ? (Date.now() - this.at) / 1000 : 0); }
        getPlayerState() { return this.on ? 1 : 2; }
        set(on, t = this.getCurrentTime()) { this.t = t; this.at = Date.now(); this.on = on; setTimeout(() => this.o.events.onStateChange({ data: on ? 1 : 2 })); }
        playVideo() { this.set(true); } pauseVideo() { this.set(false); }
        seekTo(t) { this.set(this.on, t); } destroy() {}
      } };
      setTimeout(() => window.onYouTubeIframeAPIReady());`;
    for (const page of [alice, bruno])
      await page.route('https://www.youtube.com/iframe_api', (r) =>
        r.fulfill({ contentType: 'text/javascript', body: fake }),
      );
    const time = (page) => page.evaluate(() => window.fake.getCurrentTime());
    const until = async (page, fn, what) => {
      for (let i = 0; i < 80; i++) {
        if (await page.evaluate(fn)) return;
        await page.waitForTimeout(100);
      }
      throw new Error(`não aconteceu: ${what}`);
    };
    await alice.setViewportSize({ width: 1440, height: 900 });
    await alice.goto(`${ORIGIN}/events`);
    // Fora da sala, a CSP continua barrando script de terceiros.
    const loose = await alice.evaluate(
      () =>
        new Promise((done) => {
          const s = Object.assign(document.createElement('script'), {
            src: 'https://www.youtube.com/iframe_api',
          });
          s.onload = () => done('carregou');
          s.onerror = () => done('barrado');
          document.head.append(s);
        }),
    );
    assert.equal(loose, 'barrado');
    await alice.goto(`${ORIGIN}/watch`);
    await alice.getByRole('button', { name: 'Criar sala agora' }).first().click();
    const dlg = alice.getByRole('dialog');
    await field(dlg, 'Link do vídeo ou canal').fill('https://golpe.example/x');
    await dlg.getByRole('button', { name: 'Criar sala agora' }).click();
    await alice.getByText('Use o link de um vídeo do YouTube').waitFor();
    // Sala de evento: o mesmo motor da sala independente, com data e lista de presença.
    const made = await alice.evaluate(async () => {
      const t = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
      const r = await fetch('/api/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          kind: 'watch_party',
          title: 'Revendo a final',
          media: 'https://youtu.be/dQw4w9WgXcQ',
          dates: [{ startsAt: t(0), endsAt: t(3) }],
        }),
      });
      return (await r.json()).id;
    });
    await alice.goto(`${ORIGIN}/watch/${made}`);
    const url = alice.url();
    await alice.getByRole('button', { name: 'Carregar o vídeo' }).click();
    await alice.getByText('Você controla').waitFor();
    await until(alice, () => Boolean(window.fake), 'player da anfitriã');
    await alice.evaluate(() => window.fake.set(true, 100));

    await bruno.goto(url);
    await bruno.getByRole('button', { name: 'Entrar na sala' }).click();
    await bruno.getByRole('button', { name: 'Carregar o vídeo' }).click();
    await until(
      bruno,
      () => window.fake?.on && window.fake.getCurrentTime() > 99,
      'Bruno chega no ponto certo',
    );
    assert.ok(Math.abs((await time(alice)) - (await time(bruno))) < 3, 'mesmo ponto');
    await alice.evaluate(() => window.fake.set(true, 900));
    await until(bruno, () => window.fake.getCurrentTime() > 899, 'avanço chega');
    await alice.evaluate(() => window.fake.set(false));
    await until(bruno, () => !window.fake.on, 'pausa chega');
    await alice.evaluate(() => window.fake.set(true));
    await until(bruno, () => window.fake.on, 'volta a tocar');
    // Bruno pausa por conta própria: a sala não o obriga a voltar; ele escolhe.
    await bruno.waitForTimeout(1600);
    await bruno.evaluate(() => window.fake.set(false));
    await bruno.getByRole('button', { name: 'Voltar a acompanhar' }).waitFor();
    await alice.evaluate(() => window.fake.set(true, 1500));
    await bruno.waitForTimeout(600);
    assert.equal(await bruno.evaluate(() => window.fake.on), false);
    await bruno.getByRole('button', { name: 'Voltar a acompanhar' }).click();
    await until(bruno, () => window.fake.on && window.fake.getCurrentTime() > 1499, 'volta ao ritmo');
    // Chat e reação ao vivo na mesma sala
    await bruno.locator('#msg').fill('que virada!');
    await bruno.keyboard.press('Enter');
    await alice.getByRole('log').getByText('que virada!').waitFor();
    await bruno.getByRole('button', { name: '🔥' }).first().click();
    await alice.locator('.cheer').first().waitFor({ state: 'attached' });
    // Passar o controle: Bruno dirige e Alice passa a acompanhar; ele devolve e tudo volta ao normal.
    await alice.getByRole('button', { name: 'Passar o controle' }).click();
    await alice.getByRole('dialog').getByRole('button', { name: 'Escolher' }).click();
    await bruno.getByText('Você controla').waitFor();
    await alice.getByText('Você acompanha quem controla a sala').waitFor();
    await bruno.evaluate(() => window.fake.set(true, 300));
    await until(
      alice,
      () => window.fake.on && window.fake.getCurrentTime() > 299 && window.fake.getCurrentTime() < 400,
      'Alice acompanha Bruno',
    );
    await alice.screenshot({ path: `${SHOTS}/controle-1440.png` });
    await bruno.getByRole('button', { name: 'Devolver o controle' }).click();
    await alice.getByText('Você controla').waitFor();
    await bruno.getByText('Você acompanha quem controla a sala').waitFor();
    await alice.evaluate(() => window.fake.set(true, 1700));
    await until(bruno, () => window.fake.getCurrentTime() > 1699, 'Alice voltou a dirigir');
    await alice.screenshot({ path: `${SHOTS}/sala-1440.png` });
    await bruno.evaluate(() => window.scrollTo(0, 0));
    await bruno.screenshot({ path: `${SHOTS}/sala-390.png` });
    assert.ok((await overflow(bruno)) <= 0 && (await overflow(alice)) <= 0, 'rolagem lateral na sala');
    // As duas recusas que este teste provoca de propósito, uma vez cada.
    for (const text of ['violates the following Content Security Policy', 'status of 422']) {
      const i = problems.findIndex((x) => x.startsWith('alice:') && x.includes(text));
      assert.ok(i >= 0, `faltou a recusa: ${text}`);
      problems.splice(i, 1);
    }
    // Twitch: o player pode pedir login antes de ficar pronto, avisa o avanço com o relógio atrasado e pode ter o
    // início barrado pelo navegador sem dizer nada. Nos três casos a sala não pode travar.
    const twitch = `
      window.Twitch = { Player: class {
        static READY = 'ready'; static PLAY = 'play'; static PAUSE = 'pause'; static SEEK = 'seek'; static PLAYBACK_BLOCKED = 'blocked';
        constructor(el) { this.f = {}; this.t = 0; this.on = false; this.at = Date.now(); window.tw = this; el.textContent = 'aviso da Twitch'; }
        addEventListener(n, f) { this.f[n] = f; } fire(n, e) { this.f[n]?.(e); }
        getCurrentTime() { return this.t + (this.on ? (Date.now() - this.at) / 1000 : 0); }
        isPaused() { return !this.on; }
        start() { this.t = this.getCurrentTime(); this.at = Date.now(); this.on = true; this.fire('play'); }
        jump(t) { this.fire('seek'); setTimeout(() => { this.t = t; this.at = Date.now(); }, 200); }
        play() { if (!window.barred) this.start(); } pause() { this.on = false; this.fire('pause'); }
        seek(t) { this.t = t; this.at = Date.now(); }
      } };`;
    for (const page of [alice, bruno])
      await page.route('https://player.twitch.tv/js/embed/v1.js', (r) =>
        r.fulfill({ contentType: 'text/javascript', body: twitch }),
      );
    await bruno.setViewportSize({ width: 900, height: 900 });
    await bruno.evaluate(() => (window.barred = true));
    await alice.getByRole('button', { name: 'Trocar vídeo' }).click();
    const other = alice.getByRole('dialog');
    await field(other, 'Link do vídeo ou canal').fill('https://www.twitch.tv/videos/2960555530');
    await other.getByRole('button', { name: 'Trocar vídeo' }).click();
    for (const page of [alice, bruno]) {
      await page.getByText('regras dele: Twitch').waitFor();
      await page.getByRole('button', { name: 'Carregar o vídeo' }).click();
      await page.getByText('regras dele: Twitch').waitFor({ state: 'hidden' });
      await page.getByText('aviso da Twitch').waitFor();
      await page.evaluate(() => window.tw.fire('ready'));
    }
    await alice.evaluate(() => window.tw.start());
    await bruno.getByText('Seu navegador segurou o início').waitFor();
    await alice.evaluate(() => window.tw.jump(2700));
    await until(bruno, () => window.tw.getCurrentTime() > 2699, 'avanço da Twitch chega');
    await bruno.evaluate(() => window.tw.start());
    await bruno.getByText('Você acompanha quem controla').waitFor();
    // Calendário e arquivo
    await alice.goto(`${ORIGIN}/events`);
    await alice.getByRole('button', { name: 'Calendário' }).click();
    await alice.getByRole('link', { name: /Revendo a final/ }).waitFor();
    await alice.screenshot({ path: `${SHOTS}/calendario-1440.png` });
    await alice.setViewportSize({ width: 360, height: 800 });
    assert.ok((await overflow(alice)) <= 0, 'rolagem lateral no calendário');
    await alice.screenshot({ path: `${SHOTS}/calendario-360.png` });
    await alice.setViewportSize({ width: 1440, height: 900 });
    await alice.getByRole('link', { name: /Revendo a final/ }).click();
    const file = alice.waitForEvent('download');
    await alice.getByRole('link', { name: 'Pôr no calendário' }).click();
    assert.match(readFileSync(await (await file).path(), 'utf8'), /SUMMARY:Revendo a final/);
    // Alarme de verdade no Durable Object: evento que começa em instantes avisa quem confirmou.
    await alice.evaluate(async () => {
      const t = (s) => new Date(Date.now() + s * 1000).toISOString();
      await fetch('/api/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          kind: 'training',
          title: 'Aquecimento relâmpago',
          dates: [{ startsAt: t(4), endsAt: t(600) }],
        }),
      });
    });
    for (let i = 0; ; i++) {
      const n = await sql.query(
        `select 1 from notifications where data ->> 'title' = 'Aquecimento relâmpago' and data ->> 'soon' = 'true'`,
      );
      if (n.rowCount) break;
      assert.ok(i < 40, 'lembrete não chegou');
      await alice.waitForTimeout(300);
    }
  });
  await it('administração: suspende e restaura pela tela; quem não é da equipe não vê', async () => {
    const carla = await person('carla', { width: 1440, height: 900 }, 'reduce');
    await carla.goto(`${ORIGIN}/admin`);
    await carla.getByText('Contas novas em 7 dias').waitFor();
    await carla.getByRole('tab', { name: 'Usuários' }).click();
    await carla.getByRole('main').getByRole('searchbox').fill('bruno');
    const row = carla.getByRole('listitem').filter({ hasText: '@bruno' });
    await row.getByRole('button', { name: 'Suspender' }).click();
    const dlg = carla.getByRole('dialog');
    await field(dlg, 'Motivo (a pessoa vê)').fill('teste do painel');
    await dlg.getByRole('button', { name: 'Suspender' }).click();
    await row.getByText('Suspenso até').waitFor();
    await bruno.goto(`${ORIGIN}/notifications`);
    await bruno.getByText('Sua conta foi suspensa').waitFor();
    // O suspenso recorre pela faixa do topo; a administração aceita e a conta volta.
    await bruno.getByRole('main').getByRole('link', { name: 'Recorrer' }).click();
    await bruno.getByText('teste do painel').waitFor();
    await bruno.getByRole('textbox').fill('Foi um engano, peço que revejam a decisão.');
    await bruno.screenshot({ path: `${SHOTS}/recurso-390.png` });
    assert.ok((await overflow(bruno)) <= 0, 'rolagem lateral no recurso');
    await bruno.getByRole('button', { name: 'Enviar recurso' }).click();
    await bruno.getByText('Em análise').waitFor();
    await carla.getByRole('tab', { name: 'Denúncias' }).click();
    await carla.getByText('peço que revejam').waitFor();
    await carla.screenshot({ path: `${SHOTS}/fila-recursos-1440.png` });
    await carla.getByRole('button', { name: 'Aceitar e desfazer' }).click();
    await field(dlg, 'Resposta (a pessoa vai ler)').fill('Revisamos e você tem razão.');
    await dlg.getByRole('button', { name: 'Confirmar' }).click();
    await carla.getByText('Nenhum recurso em aberto').waitFor();
    // A página aberta mostra a decisão sem recarregar.
    await bruno.getByText('Revisamos e você tem razão.').waitFor();
    // Regras: ligar outro valor na tela muda o que as pessoas leem.
    await carla.getByRole('tab', { name: 'XP e conquistas' }).click();
    await carla
      .getByRole('listitem')
      .filter({ hasText: 'Boa de Papo' })
      .getByRole('button', { name: 'Editar' })
      .click();
    await field(dlg, 'Meta').fill('30');
    await dlg.getByRole('button', { name: 'Salvar' }).click();
    await carla.getByText('Publique 30 respostas').waitFor();
    await bruno.goto(`${ORIGIN}/achievements`); // endereço antigo
    await bruno.getByText('Publique 30 respostas').waitFor();
    await carla.getByRole('tab', { name: 'Saúde' }).click();
    await carla.getByText('Limites gratuitos').waitFor();
    await carla.getByRole('tab', { name: 'Usuários' }).click();
    await carla.getByRole('main').getByRole('searchbox').fill('bruno');
    await row.getByRole('button', { name: 'Suspender' }).waitFor();
    await carla.getByRole('tab', { name: 'Comunidades' }).click();
    const com = carla.getByRole('listitem').filter({ hasText: 'Arena Tática' });
    await com.getByRole('button', { name: 'Destacar' }).click();
    await com.getByText('Em destaque').waitFor();
    await com.getByRole('button', { name: 'Remover' }).click();
    await field(dlg, 'Motivo (a pessoa vê)').fill('teste do painel');
    await dlg.getByRole('button', { name: 'Remover' }).click();
    await com.getByText('Removida pela equipe').waitFor();
    await com.getByRole('button', { name: 'Trazer de volta' }).click();
    await field(dlg, 'Motivo (a pessoa vê)').fill('fim do teste');
    await dlg.getByRole('button', { name: 'Trazer de volta' }).click();
    await com.getByRole('button', { name: 'Remover' }).waitFor();
    // Capa de jogo: a administração envia pela tela e o visitante já vê; tirar devolve o cenário do Lobby.
    await carla.getByRole('tab', { name: 'Jogos', exact: true }).click();
    await carla.getByRole('main').getByRole('searchbox', { name: 'Buscar jogo' }).fill('tibia');
    const tibia = carla.getByRole('listitem').filter({ hasText: 'Tibia' });
    await tibia.getByRole('button', { name: 'Editar' }).click();
    // Conexão lenta: salvar espera a imagem terminar de subir, em vez de salvar sem ela.
    await carla.route('**/api/images', async (r) => {
      await new Promise((go) => setTimeout(go, 1500));
      await r.continue();
    });
    await dlg.getByTestId('pick').setInputFiles(`${SHOTS}/foto.jpg`);
    await dlg.getByLabel('Enviando').waitFor();
    assert.ok(
      await dlg.getByRole('button', { name: 'Salvar' }).isDisabled(),
      'salva antes de a imagem subir',
    );
    await dlg.getByRole('button', { name: 'Salvar' }).click();
    await dlg.waitFor({ state: 'detached' });
    const guest = await person('visitante', { width: 1280, height: 800 }, 'reduce');
    await guest.goto(`${ORIGIN}/games`);
    await guest.getByRole('main').locator('a[href="/games/roblox"]').first().waitFor();
    assert.equal(
      await guest.getByRole('main').locator('a[href^="/games/"]').count(),
      102,
      '100 jogos e 2 destaques',
    );
    await guest.getByRole('main').getByRole('searchbox', { name: 'Buscar jogo' }).fill('tíbia');
    const cover = guest.getByRole('main').locator('a[href="/games/tibia"] img');
    await cover.waitFor();
    await guest.waitForFunction(() => document.querySelector('a[href="/games/tibia"] img')?.naturalWidth > 0);
    await tibia.getByRole('button', { name: 'Editar' }).click();
    await dlg.getByRole('button', { name: 'Tirar capa' }).click();
    await dlg.getByRole('button', { name: 'Salvar' }).click();
    await dlg.waitFor({ state: 'detached' });
    await guest.reload();
    await guest.getByRole('main').getByRole('searchbox', { name: 'Buscar jogo' }).fill('tíbia');
    await guest.getByRole('main').locator('a[href="/games/tibia"] svg').first().waitFor();
    assert.equal(await cover.count(), 0, 'capa retirada continuou na lista');
    await carla.getByRole('tab', { name: 'Auditoria' }).click();
    await carla.getByText('Suspendeu uma conta').first().waitFor();
    for (const width of [360, 768, 1440]) {
      await carla.setViewportSize({ width, height: 900 });
      for (const name of [
        'Visão geral',
        'Usuários',
        'Comunidades',
        'Denúncias',
        'Jogos',
        'XP e conquistas',
        'GamePro AI',
        'Saúde',
        'Auditoria',
      ]) {
        await carla.getByRole('tab', { name }).click();
        await carla.waitForTimeout(250);
        assert.ok((await overflow(carla)) <= 0, `rolagem lateral em ${name} a ${width}px`);
        if (width === 1440) assert.deepEqual(await audit(carla), [], `acessibilidade: ${name}`);
        if (width !== 768) await carla.screenshot({ path: `${SHOTS}/admin-${width}-${name}.png` });
      }
    }
    await alice.goto(`${ORIGIN}/admin`);
    await alice.getByText('Isto não existe').waitFor();
  });
  await it('GamePro AI: nada aparece até a pessoa ligar; resumo, pergunta, rascunho, denúncia e chave geral', async () => {
    // O modelo é da Cloudflare e não roda aqui: as respostas são de mentira, o resto (chave, tela, permissão) é real.
    const fake = (page, path, json) => page.route(`**/api/ai/${path}`, (r) => r.fulfill({ json }));
    await alice.setViewportSize({ width: 1440, height: 1000 });
    const { id: topic } = (await sql.query('select min(id) as id from topics where deleted_at is null'))
      .rows[0];
    const { id: writer } = (await sql.query(`select id from users where handle = 'bruno'`)).rows[0];
    for (let i = 0; i < 3; i++)
      await sql.query('insert into replies (topic_id, author_id, body) values ($1, $2, $3)', [
        topic,
        writer,
        `Resposta longa número ${i}`,
      ]);
    await sql.query('update topics set reply_count = reply_count + 3 where id = $1', [topic]);
    await alice.goto(`${ORIGIN}/t/${topic}`);
    await alice.getByText('Resposta longa número 2').waitFor();
    assert.equal(await alice.getByRole('button', { name: 'Resumir com IA' }).count(), 0);
    await alice.goto(`${ORIGIN}/assistant`);
    await alice.screenshot({ path: `${SHOTS}/ia-convite.png` });
    await alice.getByRole('button', { name: 'Ligar a GamePro AI' }).click();
    await fake(alice, 'ask', {
      answer: 'Segure o ângulo e <b>espere</b> o passo.',
      topics: [{ id: Number(topic), title: 'Tópico de origem', community: 'Comunidade' }],
      communities: [],
      course: 'aim',
    });
    await alice.getByLabel('O que você quer saber?').fill('Como seguro a ponte?');
    await alice.getByRole('button', { name: 'Perguntar' }).click();
    await alice.getByText('<b>espere</b>').waitFor();
    assert.match(
      await alice.locator('[data-pass=aim]').getByRole('link').getAttribute('href'),
      /treinamento-cs2.*ai_aim/,
    );
    await alice.screenshot({ path: `${SHOTS}/ia-pergunta.png` });
    await fake(alice, 'topics/*/summary', {
      summary: 'A discussão é sobre segurar a ponte.',
      points: ['Usar fumaça', 'Esperar o passo'],
      solution: 'Fumaça com pulo.',
      partial: true,
    });
    await alice.getByRole('link', { name: 'Tópico de origem' }).click();
    await alice.getByRole('button', { name: 'Resumir com IA' }).click();
    await alice.getByText('Fumaça com pulo.').waitFor();
    await alice.getByText('Escrito por IA. Pode errar').waitFor();
    await alice.screenshot({ path: `${SHOTS}/ia-resumo.png` });
    await fake(alice, 'draft', {
      title: 'Título sugerido',
      text: 'Texto sugerido pela IA.',
      tags: ['mirage'],
    });
    await alice.goto(`${ORIGIN}/discussions`);
    await alice.getByRole('button', { name: 'Abrir discussão' }).click();
    const box = alice.getByRole('dialog');
    await box.getByRole('button', { name: 'Escrever com ajuda da IA' }).click();
    await box.getByLabel('Conte em poucas palavras').fill('quero dica de mirage meio');
    await box.getByRole('button', { name: 'Sugerir texto' }).click();
    await box.getByText('Texto sugerido pela IA.').waitFor();
    await alice.screenshot({ path: `${SHOTS}/ia-rascunho.png` });
    await box.getByRole('button', { name: 'Usar este texto' }).click();
    assert.equal(await box.locator('[name=title]').inputValue(), 'Título sugerido');
    assert.equal(await box.locator('[name=body]').inputValue(), 'Texto sugerido pela IA.');
    assert.equal(await box.locator('[name=tags]').inputValue(), 'mirage');
    // Chave geral: a equipe desliga e os botões somem para todos.
    const carla = await person('carla', { width: 1440, height: 900 }, 'reduce');
    await sql.query(`update users set ai_enabled = true where handle = 'carla'`);
    await sql.query(
      `insert into reports (reporter_id, target_type, target_id, community_id, reason, details)
       select $1, 'topic', id::text, community_id, 'spam', '' from topics where id = $2`,
      [writer, topic],
    );
    await fake(carla, 'reports/*', {
      verdict: 'likely_ok',
      why: 'É só uma dúvida de jogo.',
      check: ['Histórico'],
    });
    await carla.goto(`${ORIGIN}/admin`);
    await carla.getByRole('tab', { name: 'Denúncias' }).click();
    await carla.getByRole('button', { name: 'Pedir opinião da IA' }).first().click();
    await carla.getByText('Parece dentro das regras').waitFor();
    await carla.getByText('quem decide é você').waitFor();
    await carla.screenshot({ path: `${SHOTS}/ia-denuncia.png` });
    await carla.getByRole('tab', { name: 'GamePro AI' }).click();
    await carla.getByRole('button', { name: 'Desligar para todos' }).click();
    await carla.getByText('está desligada para todos').waitFor();
    await carla.screenshot({ path: `${SHOTS}/ia-painel.png` });
    await alice.goto(`${ORIGIN}/t/${topic}`);
    await alice.getByText('Resposta longa número 2').waitFor();
    assert.equal(await alice.getByRole('button', { name: 'Resumir com IA' }).count(), 0);
    await carla.getByRole('button', { name: 'Ligar para todos' }).click();
    await carla.getByText('está ligada para quem').waitFor();
  });
  await it('indicação do Passe: robô entre os comentários de CS2, no canal, na equipe e na IA; some quando a pessoa pede', async () => {
    const one = async (q, v) => (await sql.query(q, v)).rows[0]?.id;
    const user = await one(`select id from users where handle = 'bruno'`);
    const community = async (name, game) =>
      one(
        `insert into communities (slug, name, description, game_id, owner_id) values ($1, $2, '', $3, $4) returning id`,
        [name.toLowerCase().replaceAll(' ', '-'), name, game, user],
      );
    const [cs, other] = [await community('Passe CS', 'cs2'), await community('Passe Outro', 'valorant')];
    const topic = async (where, game) => {
      const id = await one(
        `insert into topics (community_id, author_id, title, body, category, game_id) values ($1, $2, 'Smoke da janela na Mirage', 'Como faço?', 'questions', $3) returning id`,
        [where, user, game],
      );
      for (let i = 1; i <= 5; i++)
        await sql.query('insert into replies (topic_id, author_id, body) values ($1, $2, $3)', [
          id,
          user,
          `Comentário ${i}`,
        ]);
      return id;
    };
    const [inCs, inOther] = [await topic(cs, 'cs2'), await topic(other, 'valorant')];
    const channel = await one(
      `insert into conversations (kind, community_id, name) values ('channel', $1, 'demos') returning id`,
      [cs],
    );
    for (let i = 1; i <= 6; i++)
      await sql.query(
        'insert into messages (conversation_id, author_id, client_id, body) values ($1, $2, gen_random_uuid(), $3)',
        [channel, user, `mensagem ${i}`],
      );
    const page = await person('dora', { width: 1440, height: 1000 }, 'reduce');
    await page.route('https://id.gamepro.gg/offer.json', (r) => r.fulfill({ json: { trial_days: 7 } }));
    const robot = page.locator('[data-pass]');
    await page.goto(`${ORIGIN}/t/${inCs}`);
    await robot.waitFor();
    assert.equal(await robot.count(), 1);
    assert.equal(await robot.getAttribute('data-pass'), 'utility');
    await robot.getByText('Indicação da GamePro').waitFor();
    await robot.getByText('7 dias grátis').waitFor();
    // Logo depois do terceiro comentário, e fora da contagem.
    const order = await page.locator('ol > li').allInnerTexts();
    assert.match(order[2], /Comentário 3/);
    assert.match(order[3], /Robô da GamePro/);
    assert.match(order[4], /Comentário 4/);
    const link = new URL(await robot.getByRole('link').getAttribute('href'));
    assert.equal(link.origin + link.pathname, 'https://gamepro.gg/pt-br/treinamento-cs2/');
    assert.equal(link.searchParams.get('utm_source'), 'gamepro_lobby');
    assert.equal(link.searchParams.get('utm_content'), 'topic_utility_pt-br');
    assert.deepEqual(await audit(page), [], 'acessibilidade: indicação');
    await page.screenshot({ path: `${SHOTS}/passe-topico-1440.png`, fullPage: true });
    await page.setViewportSize({ width: 360, height: 800 });
    await robot.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    assert.ok((await overflow(page)) <= 0, 'rolagem lateral com o robô');
    await page.screenshot({ path: `${SHOTS}/passe-topico-360.png` });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await sql.query(
      `with r as (insert into community_roles (community_id, name, permissions, is_default) values ($1, 'Member', '{publish,reply}', true) returning id)
       insert into memberships (community_id, user_id, role_id) select $1, u.id, r.id from r, users u where u.handle = 'dora'`,
      [cs],
    );
    // Outro jogo, com o mesmo texto: nada de CS2.
    await page.goto(`${ORIGIN}/t/${inOther}`);
    await page.getByText('Comentário 5').waitFor();
    assert.equal(await robot.count(), 0);
    await page.goto(`${ORIGIN}/c/passe-cs/chat/${channel}`);
    await page.getByText('mensagem 6').waitFor();
    await robot.waitFor();
    assert.equal(await robot.getAttribute('data-pass'), 'demos');
    await page.screenshot({ path: `${SHOTS}/passe-chat-1440.png` });
    // Esconder vale só para aquele lugar; "Já tenho o Passe" vale para todos, e continua depois de recarregar.
    await robot.getByRole('button', { name: 'Esconder por 7 dias' }).click();
    await robot.waitFor({ state: 'detached' });
    await page.goto(`${ORIGIN}/games/cs2`);
    await robot.waitFor();
    await page.screenshot({ path: `${SHOTS}/passe-jogo-1440.png`, fullPage: true });
    await page.goto(`${ORIGIN}/c/passe-cs`);
    await robot.waitFor();
    await page.screenshot({ path: `${SHOTS}/passe-comunidade-1440.png`, fullPage: true });
    await page.goto(`${ORIGIN}/play/team`);
    await robot.waitFor();
    assert.match(await robot.getByRole('link').getAttribute('href'), /equipes-cs2.*passe_times/);
    await page.screenshot({ path: `${SHOTS}/passe-equipe-1440.png`, fullPage: true });
    await robot.getByRole('button', { name: 'Já tenho o Passe' }).click();
    await robot.waitFor({ state: 'detached' });
    await page.goto(`${ORIGIN}/t/${inCs}`);
    await page.getByText('Comentário 5').waitFor();
    assert.equal(await robot.count(), 0);
    await sql.query('delete from communities where id = any($1)', [[cs, other]]);
  });
  await it('avisos no aparelho: liga, chega com o Lobby fechado, abre no lugar certo e some ao sair da conta', async () => {
    const dora = await person('dora', { width: 390, height: 844 });
    const ctx = dora.context();
    await ctx.grantPermissions(['notifications'], { origin: ORIGIN });
    // O serviço de entrega é do Google e não roda aqui: a inscrição é de mentira, o resto (tela, banco, service worker) é real.
    await dora.addInitScript(() => {
      const b64 = (n) => btoa('a'.repeat(n)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
      const sub = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/aparelho-da-dora',
        toJSON: () => ({ endpoint: sub.endpoint, keys: { p256dh: b64(65), auth: b64(16) } }),
        unsubscribe: async () => (localStorage.removeItem('e2e.sub'), true),
      };
      PushManager.prototype.subscribe = async () => (localStorage.setItem('e2e.sub', '1'), sub);
      PushManager.prototype.getSubscription = async () => (localStorage.getItem('e2e.sub') ? sub : null);
    });
    const count = async () =>
      (await sql.query(`select 1 from push_devices where endpoint like '%aparelho-da-dora'`)).rowCount;
    await dora.goto(`${ORIGIN}/notifications`);
    const toggle = dora.getByRole('switch', { name: 'Avisar com o Lobby fechado' });
    await toggle.waitFor({ state: 'attached' });
    assert.equal(await toggle.isChecked(), false);
    await dora.getByText('Avisar com o Lobby fechado').click();
    for (let i = 0; !(await count()); i++) {
      assert.ok(i < 50, 'aparelho não foi gravado');
      await dora.waitForTimeout(100);
    }
    await dora.reload();
    await dora
      .getByRole('switch', { name: 'Avisar com o Lobby fechado', checked: true })
      .waitFor({ state: 'attached' });
    await dora.getByRole('button', { name: 'Enviar um aviso de teste' }).click();
    await dora.getByText('Feche o Lobby agora').waitFor();
    await dora.screenshot({ path: `${SHOTS}/avisos-390.png` });
    assert.ok((await overflow(dora)) <= 0, 'rolagem lateral nos avisos');
    // Verificação contra robôs: aparece na primeira publicação e a ação continua sozinha depois dela.
    const { rows } = await sql.query(
      `select slug from communities where visibility = 'public' and deleted_at is null limit 1`,
    );
    await dora.route('https://challenges.cloudflare.com/**', (r) =>
      r.fulfill({
        contentType: 'text/javascript',
        body: `globalThis.turnstile = { render: (el, o) => { el.textContent = 'verificando'; setTimeout(() => o.callback('ok|localhost|' + o.action), 400); } }; startCheck();`,
      }),
    );
    await dora.goto(`${ORIGIN}/c/${rows[0].slug}`);
    await dora.getByRole('button', { name: 'Entrar', exact: true }).click();
    await dora.getByRole('button', { name: 'Sair da comunidade' }).waitFor();
    await dora.goto(`${ORIGIN}/t/1`);
    await dora.getByRole('textbox', { name: 'Escreva sua resposta' }).fill('Primeira resposta da Dora');
    await dora.getByRole('button', { name: 'Responder', exact: true }).last().click();
    await dora.getByRole('heading', { name: 'Só para confirmar' }).waitFor();
    await dora.screenshot({ path: `${SHOTS}/humano-390.png` });
    await dora.getByRole('listitem').getByText('Primeira resposta da Dora').waitFor();
    const worker = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
    // Com a página fora da vista, o aviso aparece; um link de fora do Lobby nunca é aberto.
    await dora.goto('about:blank');
    const shown = await worker.evaluate(async () => {
      const wait = [];
      const event = new PushEvent('push', {
        data: JSON.stringify({
          title: 'Alice respondeu',
          body: 'Tópico',
          link: '/forum',
          tag: 'reply:/forum',
        }),
      });
      event.waitUntil = (p) => wait.push(p);
      self.dispatchEvent(event);
      await Promise.all(wait);
      return (await self.registration.getNotifications()).map((n) => [n.title, n.body, n.data.link, n.icon]);
    });
    assert.deepEqual(shown, [['Alice respondeu', 'Tópico', '/forum', `${ORIGIN}/icon-192.png`]]);
    const opened = await worker.evaluate(async () => {
      const urls = [];
      self.clients.openWindow = async (u) => void urls.push(u);
      for (const link of ['/forum', 'https://golpe.example/', '//golpe.example', '/\\\\golpe.example']) {
        const wait = [];
        const event = new ExtendableEvent('notificationclick');
        Object.assign(event, {
          notification: { close() {}, data: { link } },
          waitUntil: (p) => wait.push(p),
        });
        self.dispatchEvent(event);
        await Promise.all(wait);
      }
      return urls;
    });
    assert.deepEqual(opened, [`${ORIGIN}/forum`, `${ORIGIN}/`, `${ORIGIN}/`, `${ORIGIN}/`]);
    await dora.goto(ORIGIN);
    await dora.getByRole('button', { name: 'Mais' }).click();
    await dora.getByRole('button', { name: 'Sair', exact: true }).click();
    await dora.getByRole('button', { name: 'Entrar', exact: true }).first().waitFor();
    assert.equal(await count(), 0);
    await ctx.close();
  });
  await it('busca: pelo topo, por Ctrl+K e no celular; sem acento, por tipo, e o link abre igual', async () => {
    await alice.setViewportSize({ width: 1440, height: 900 });
    await alice.goto(ORIGIN);
    const box = (p) => p.getByRole('searchbox', { name: 'Buscar no Lobby' });
    await box(alice).fill('tatica');
    await box(alice).press('Enter');
    await alice.waitForURL('**/search?q=tatica');
    await alice.locator('main a').filter({ hasText: 'Arena Tática' }).first().waitFor();
    await alice.waitForTimeout(500);
    await alice.screenshot({ path: `${SHOTS}/busca-1440.png` });
    await alice.goto(`${ORIGIN}/events`);
    await alice.locator('main h1').first().waitFor();
    await alice.keyboard.press('Control+k');
    await alice.locator('#search:focus').waitFor();
    await alice.keyboard.type('utilitarias');
    await alice.keyboard.press('Enter');
    await alice.waitForURL('**/search?q=utilitarias');
    await alice.locator(`main a[href="${topic}"]`).waitFor();
    await alice.getByRole('tab', { name: 'Tópicos' }).click();
    await alice.waitForURL('**type=topics*');
    assert.equal(await alice.locator(`main a[href="${topic}"]`).count(), 1);
    await alice.reload();
    await alice.locator(`main a[href="${topic}"]`).waitFor();
    assert.equal(await box(alice).inputValue(), 'utilitarias');
    await alice.goBack();
    await alice.locator('[role=tab][aria-selected=true]', { hasText: 'Tudo' }).waitFor();
    // Resposta: a busca leva direto a ela, dentro do tópico.
    await box(alice).fill('automatico');
    await alice.locator('main a[href*="#r"]').filter({ hasText: 'Dez minutos por mapa' }).click();
    await alice.waitForURL('**/t/*#r*');
    await alice.locator(`li[id="${new URL(alice.url()).hash.slice(1)}"]`).waitFor();
    await bruno.setViewportSize({ width: 390, height: 844 });
    await bruno.goto(ORIGIN);
    await bruno.locator('header').getByRole('link', { name: 'Buscar no Lobby' }).click();
    await box(bruno).fill('alice');
    await bruno.locator('main a[href="/u/alice"]').first().waitFor();
    await bruno.waitForTimeout(500);
    await bruno.screenshot({ path: `${SHOTS}/busca-390.png` });
    await box(bruno).fill('zzzzqx');
    await bruno.getByText('Nada encontrado.').last().waitFor();
  });
  await it('resposta cortada no meio vira aviso de conexão, não tela quebrada', async () => {
    const page = await alice.context().newPage();
    const broken = [];
    page.on('pageerror', (e) => broken.push(e.message));
    await page.route('**/api/events*', (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: '{"events":[' }),
    );
    await page.goto(`${ORIGIN}/events`);
    await page.getByRole('button', { name: 'Tentar de novo' }).waitFor({ timeout: 20_000 });
    assert.deepEqual(broken, []);
    await page.close();
  });
  await it('tradutor do navegador: a interface não é tocada, a mensagem pode ser, e editar depois não quebra', async () => {
    const page = await alice.context().newPage();
    await page.route('**/api/me', async (r) => {
      await new Promise((ok) => setTimeout(ok, 1500));
      await r.continue();
    });
    const answered = page.waitForResponse('**/api/me');
    await page.goto(ORIGIN, { waitUntil: 'commit' });
    await page.locator('#root').waitFor({ state: 'attached' });
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'pt-BR');
    await answered;
    await page.unroute('**/api/me');
    await page.goto(`${ORIGIN}/c/${slug}`);
    await page.getByRole('link', { name: 'general' }).click();
    await field(page, 'Escreva uma mensagem').fill('Texto antes de traduzir');
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    const line = page.getByRole('listitem').filter({ hasText: 'Texto antes de traduzir' });
    await line.waitFor();
    await page
      .getByRole('status')
      .filter({ hasText: /Conectado|aqui agora/ })
      .first()
      .waitFor();
    // Faz o que o tradutor faz: troca cada nó de texto por outro, respeitando translate="no".
    const touched = await page.evaluate(() => {
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walk.nextNode()) nodes.push(walk.currentNode);
      return nodes
        .filter(
          (n) => n.data.trim() && n.parentElement.closest('[translate]')?.getAttribute('translate') !== 'no',
        )
        .map((n) => {
          const font = document.createElement('font');
          font.textContent = `[t] ${n.data}`;
          n.replaceWith(font);
          return n.data;
        });
    });
    assert.ok(touched.includes('Texto antes de traduzir'), 'a mensagem deveria poder ser traduzida');
    assert.ok(
      !touched.some((x) => ['Início', 'Conectado', 'general'].includes(x.trim())),
      'interface traduzida',
    );
    await line.last().hover();
    await line.last().getByRole('button', { name: 'Editar' }).click();
    await field(page, 'Escreva uma mensagem').fill('Texto https://example.com editado');
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await page.getByRole('listitem').filter({ hasText: 'Texto https://example.com editado' }).waitFor();
    assert.equal(await page.getByText('[t] Texto antes de traduzir').count(), 0);
    await page.close();
  });
  await it('GIF: pede permissão uma vez, busca, envia ao vivo, pausa, e some se o provedor recusar', async () => {
    // O provedor é de mentira; a CSP, o envio e o banco são reais.
    const dot = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const asked = [];
    let deny = false;
    let broken = '';
    for (const p of [alice, bruno]) {
      await p.route('https://static.klipy.com/**', (r) => {
        asked.push(r.request().url());
        return r.fulfill({ contentType: 'image/png', body: dot });
      });
      await p.route('https://api.klipy.com/**', (r) => {
        const url = new URL(r.request().url());
        asked.push(url.href);
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        if (deny) return r.fulfill({ status: 403, headers: cors, body: '{}' });
        if (broken === 'limite') return r.fulfill({ status: 429, headers: cors, body: '{}' });
        if (broken === 'fora do ar') return r.fulfill({ headers: cors, body: '<html>manutenção</html>' });
        const name = url.searchParams.get('q') ?? 'em alta';
        const file = (ext) => ({
          url: `https://static.klipy.com/ii/a1/${encodeURIComponent(name).replaceAll('%20', '-')}.${ext}`,
          width: 480,
          height: 270,
          size: 90_000,
        });
        const sm = { webp: file('webp'), jpg: file('jpg') };
        return r.fulfill({
          headers: cors,
          json: {
            result: true,
            data: {
              data: [1, 2, 3].map((n) => ({
                slug: `gif-${n}`,
                title: `${name} ${n}`,
                type: 'gif',
                file: { hd: sm, sm },
              })),
              current_page: 1,
              has_next: false,
            },
          },
        });
      });
    }
    await alice.setViewportSize({ width: 1440, height: 900 });
    await bruno.setViewportSize({ width: 390, height: 844 });
    for (const p of [alice, bruno]) {
      await p.goto(`${ORIGIN}/c/${slug}`);
      await p.getByRole('link', { name: 'general' }).click();
      await field(p, 'Escreva uma mensagem').waitFor();
    }
    await bruno.waitForTimeout(400);
    await bruno.screenshot({ path: `${SHOTS}/gif-caixa-390.png` });
    await alice.getByRole('button', { name: 'Escolher GIF' }).click();
    const dlg = alice.getByRole('dialog');
    await dlg.getByText('KLIPY recebe o seu endereço IP').waitFor();
    assert.equal(asked.length, 0, 'falou com o provedor antes da permissão');
    await dlg.getByRole('button', { name: 'Mostrar GIFs' }).click();
    await dlg.getByRole('button', { name: 'em alta 1' }).waitFor();
    assert.equal(await dlg.getByRole('searchbox').getAttribute('placeholder'), 'Search KLIPY');
    await dlg.getByRole('searchbox').fill('gol');
    await dlg.getByRole('button', { name: 'gol 2' }).waitFor();
    assert.ok(asked.some((u) => u.includes('q=gol') && u.includes('content_filter=high')));
    await alice.waitForTimeout(600);
    await alice.screenshot({ path: `${SHOTS}/gif-busca-1440.png` });
    assert.deepEqual(await audit(alice), [], 'acessibilidade: GIFs');
    // Conexão lenta: pausa enquanto a mensagem ainda está saindo, e a pausa continua depois da confirmação.
    const slow = async (r) => {
      if (r.request().method() === 'POST') await new Promise((go) => setTimeout(go, 1500));
      await r.continue();
    };
    await alice.route('**/api/conversations/*/messages', slow);
    await dlg.getByRole('button', { name: 'gol 2' }).click();
    await alice.getByText('Enviando…').waitFor();
    await alice.getByRole('button', { name: 'Pausar GIF. GIF: gol 2' }).click();
    await alice.getByText('Enviando…').waitFor({ state: 'detached' });
    await alice.unroute('**/api/conversations/*/messages', slow);
    await alice.getByRole('button', { name: 'Animar GIF. GIF: gol 2' }).waitFor();
    // Quem recebe também decide antes de o aparelho dele falar com o provedor.
    const card = bruno.getByRole('listitem').filter({ hasText: 'GIF: gol 2' }).last();
    await card.waitFor();
    await bruno.screenshot({ path: `${SHOTS}/gif-permissao-390.png` });
    await card.getByRole('button', { name: 'Mostrar GIFs' }).click();
    await bruno.getByRole('button', { name: 'Pausar GIF. GIF: gol 2' }).waitFor();
    assert.ok((await overflow(bruno)) <= 0, 'rolagem lateral com GIF');
    await bruno.waitForTimeout(400);
    await bruno.screenshot({ path: `${SHOTS}/gif-390.png` });
    // Limite de uso e serviço fora do ar: aviso com nova tentativa, e a busca volta sozinha quando ele volta.
    await alice.getByRole('button', { name: 'Escolher GIF' }).click();
    for (broken of ['limite', 'fora do ar']) {
      const was = broken;
      await dlg.getByRole('searchbox').fill(`falha ${was}`);
      const again = dlg.getByRole('button', { name: 'Tentar de novo' });
      await again.waitFor();
      broken = '';
      await again.click();
      await dlg.getByRole('button', { name: `falha ${was} 1` }).waitFor();
    }
    await dlg.getByRole('button', { name: 'Fechar' }).click();
    deny = true;
    await alice.getByRole('button', { name: 'Escolher GIF' }).click();
    await dlg.getByRole('searchbox').fill('outro');
    await dlg.getByText('Escolher GIFs ainda não está disponível').waitFor();
    await dlg.getByRole('button', { name: 'Fechar' }).click();
    await alice.getByRole('button', { name: 'Escolher GIF' }).waitFor({ state: 'detached' });
    await field(alice, 'Escreva uma mensagem').fill('Sem GIF, o chat segue.');
    await alice.getByRole('button', { name: 'Enviar', exact: true }).click();
    await bruno.getByText('Sem GIF, o chat segue.').waitFor();
  });
  await it('emojis por nível: pacote fechado não sai, aberto vai no chat, na reação, no fórum e no Assistir Juntos', async () => {
    const level = (name, n) =>
      sql.query(
        'update user_progress p set level = $2, xp = 50 * $2 * ($2 - 1) from users u where u.id = p.user_id and u.handle = $1',
        [name, n],
      );
    const was = (
      await sql.query(
        'select u.handle, p.level, p.xp from user_progress p join users u on u.id = p.user_id where u.handle = any($1)',
        [['alice', 'bruno']],
      )
    ).rows;
    assert.equal(was.length, 2);
    await level('alice', 10);
    await level('bruno', 2);
    const open = (p) => p.getByRole('button', { name: 'Emojis do Lobby' });
    await alice.setViewportSize({ width: 1440, height: 900 });
    await bruno.setViewportSize({ width: 390, height: 844 });
    for (const p of [alice, bruno]) {
      await p.goto(`${ORIGIN}/c/${slug}`);
      await p.getByRole('link', { name: 'general' }).click();
      await field(p, 'Escreva uma mensagem').waitFor();
    }
    // Nível 2: tudo fechado, com o nível que abre.
    await open(bruno).last().click();
    const closed = bruno.getByRole('dialog');
    await closed.getByText('Abre no nível 3', { exact: true }).waitFor();
    assert.equal(await closed.locator('button:enabled img').count(), 0);
    await bruno.screenshot({ path: `${SHOTS}/emojis-fechados-390.png` });
    await bruno.keyboard.press('Escape');
    // Nível 10: raposa aberta, ninja fechado. O emoji entra no texto, com prévia; a figurinha sai na hora.
    await field(alice, 'Escreva uma mensagem').fill('chegamos');
    await open(alice).last().click();
    const dlg = alice.getByRole('dialog');
    assert.equal(await dlg.locator('[data-open=true]').count(), 3);
    assert.ok(await dlg.getByRole('button', { name: 'Ninja: rindo' }).isDisabled());
    await alice.waitForTimeout(400);
    await alice.screenshot({ path: `${SHOTS}/emojis-1440.png` });
    await dlg.getByRole('button', { name: 'Raposa: estiloso' }).click();
    assert.equal(await field(alice, 'Escreva uma mensagem').inputValue(), 'chegamos :fox-cool: ');
    await alice.locator('#msg:focus').waitFor();
    await alice.keyboard.press('Enter');
    await bruno.getByRole('log').getByRole('img', { name: 'Raposa: estiloso' }).waitFor();
    await open(alice).last().click();
    await dlg.getByRole('button', { name: 'Robô: GG' }).click();
    const sticker = bruno.getByRole('log').getByRole('img', { name: 'Robô: GG' });
    await sticker.waitFor();
    assert.ok(await sticker.evaluate((i) => i.decode().then(() => i.naturalWidth > 0)), 'desenho carrega');
    // Reação de pacote
    const line = alice.getByRole('log').locator('li').filter({ hasText: 'chegamos' }).last();
    await line.hover();
    await line.getByRole('button', { name: 'Emoji', exact: true }).click();
    await open(line).click();
    assert.equal(await dlg.getByRole('button', { name: 'Robô: GG' }).count(), 0);
    await dlg.getByRole('button', { name: 'Slime: apaixonado' }).click();
    await bruno.getByRole('log').getByRole('img', { name: 'Slime: apaixonado' }).waitFor();
    await alice.screenshot({ path: `${SHOTS}/emojis-chat-1440.png` });
    await bruno.screenshot({ path: `${SHOTS}/emojis-chat-390.png` });
    // Código escrito à mão, sem o nível: o servidor recusa.
    const denied = await bruno.evaluate(
      async (id) =>
        (
          await fetch(`/api/conversations/${id}/messages`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ clientId: crypto.randomUUID(), body: ':lion-goat:' }),
          })
        ).json(),
      new URL(bruno.url()).pathname.split('/').at(-1),
    );
    assert.equal(denied.error, 'emote_locked');
    // Fórum da comunidade
    await alice.goto(ORIGIN + topic);
    await open(alice).last().click();
    await dlg.getByRole('button', { name: 'Raposa: NICE!' }).click();
    await alice.locator('#reply').press('End');
    await alice.getByRole('button', { name: 'Responder', exact: true }).last().click();
    await bruno.goto(ORIGIN + topic);
    await bruno.locator('article, li').getByRole('img', { name: 'Raposa: NICE!' }).first().waitFor();
    await bruno.screenshot({ path: `${SHOTS}/emojis-topico-390.png`, fullPage: true });
    // Assistir juntos: reação ao vivo; quem não tem o nível não passa nem falando direto com a sala.
    const party = (
      await sql.query(
        'select event_id as id from watch_parties where event_id is not null and synced limit 1',
      )
    ).rows[0].id;
    await alice.goto(`${ORIGIN}/watch/${party}`);
    await bruno.goto(`${ORIGIN}/watch/${party}`);
    await open(alice).first().click();
    await dlg.getByRole('button', { name: 'Robô: com raiva' }).click();
    await bruno.locator('.cheer img').first().waitFor({ state: 'attached' });
    await bruno.screenshot({ path: `${SHOTS}/emojis-assistir-390.png` });
    // Galeria
    await alice.goto(`${ORIGIN}/progress/emotes`);
    await alice.getByText('Abre no nível 60').waitFor();
    // Prêmio de livros: fechado diz como ganhar e não tem link; com a primeira conquista, o link aparece.
    const books = (p) => p.locator('[data-prize=books]');
    const go = (p) => books(p).getByRole('link', { name: 'Ativar meus 30 dias' });
    const ids = `select x from unnest(array['social_player']) x`;
    const own = (
      await sql.query(
        `select achievement_id as id from achievement_unlocks where user_id = (select id from users where handle = 'alice')`,
      )
    ).rows.map((r) => r.id);
    await sql.query(
      `delete from achievement_unlocks where user_id = (select id from users where handle = 'alice') `,
    );
    await alice.reload();
    await books(alice).getByText('Desbloqueie sua primeira conquista para ganhar').waitFor();
    assert.equal(await go(alice).count(), 0);
    await alice.screenshot({ path: `${SHOTS}/premio-fechado-1440.png` });
    await sql.query(
      `insert into achievement_unlocks select (select id from users where handle = 'alice'), x from (${ids}) q on conflict do nothing`,
    );
    await alice.reload();
    await go(alice).waitFor();
    assert.equal(await go(alice).getAttribute('href'), 'https://buks.space/ativar/');
    await alice.waitForTimeout(900);
    await alice.screenshot({ path: `${SHOTS}/premio-aberto-1440.png` });
    await alice.setViewportSize({ width: 390, height: 844 });
    await sql.query(
      `insert into celebrations (user_id, kind, payload) select id, 'prize', '{"prize":"books"}' from users where handle = 'alice'`,
    );
    await alice.reload();
    await alice.getByTestId('celebration').getByRole('link', { name: 'Ver meu prêmio' }).waitFor();
    await alice.waitForTimeout(900);
    await alice.screenshot({ path: `${SHOTS}/premio-popup-390.png` });
    await alice.getByTestId('celebration').getByRole('link', { name: 'Ver meu prêmio' }).click();
    await books(alice).scrollIntoViewIfNeeded();
    await alice.waitForTimeout(900);
    await alice.screenshot({ path: `${SHOTS}/premio-aberto-390.png` });
    await alice.setViewportSize({ width: 1440, height: 900 });
    await sql.query(
      `delete from achievement_unlocks where user_id = (select id from users where handle = 'alice')`,
    );
    await sql.query(
      `insert into achievement_unlocks select (select id from users where handle = 'alice'), unnest($1::text[])`,
      [own],
    );
    assert.equal(await alice.locator('[data-pack]').count(), 10);
    // Pacote do Passe: fechado com o convite; com a assinatura, abre, a medalha aparece e o convite some.
    const wolf = alice.locator('[data-pack=wolf]');
    assert.equal(await wolf.getAttribute('data-open'), 'false');
    assert.match(
      await wolf.getByRole('link', { name: 'Ver o Passe' }).getAttribute('href'),
      /^https:\/\/id\.gamepro\.gg\/subscribe\?lang=pt-BR&utm_source=gamepro_lobby/,
    );
    await alice.screenshot({ path: `${SHOTS}/passe-pacote-fechado-1440.png` });
    await sql.query(`update users set pass = 'subscriber' where handle = 'alice'`);
    await sql.query(
      `insert into celebrations (user_id, kind, payload) select id, 'prize', '{"prize":"pass"}' from users where handle = 'alice'`,
    );
    await alice.reload();
    await alice.getByTestId('celebration').getByText('Pacote Lobo Neon').waitFor();
    assert.equal(await wolf.getAttribute('data-open'), 'true');
    assert.equal(await wolf.getByRole('link').count(), 0);
    await alice.getByRole('img', { name: 'Assinante do Passe GamePro' }).first().waitFor();
    await alice.waitForTimeout(900);
    await alice.screenshot({ path: `${SHOTS}/passe-pacote-aberto-1440.png` });
    await alice.goto(`${ORIGIN}/games/cs2`);
    await alice.getByRole('heading', { name: 'Partidas abertas' }).waitFor();
    assert.equal(await alice.locator('[data-pass]').count(), 0);
    await bruno.goto(`${ORIGIN}/u/alice`);
    await bruno.getByRole('img', { name: 'Assinante do Passe GamePro' }).first().waitFor();
    await bruno.screenshot({ path: `${SHOTS}/passe-perfil-390.png` });
    await sql.query(`update users set pass = null where handle = 'alice'`);
    await alice.goto(`${ORIGIN}/progress/emotes`);
    await wolf.waitFor();
    await alice.screenshot({ path: `${SHOTS}/emojis-galeria-1440.png`, fullPage: true });
    for (const r of was)
      await sql.query(
        'update user_progress p set level = $2, xp = $3 from users u where u.id = p.user_id and u.handle = $1',
        [r.handle, r.level, r.xp],
      );
  });
  await it('só no meu idioma: a chave do perfil esconde outros idiomas, ao vivo também, e acompanha a troca', async () => {
    const field = (p) => p.getByRole('textbox', { name: 'Escreva uma mensagem' });
    const title = 'Raids en español esta noche';
    await sql.query(
      `update users set locale = case handle when 'alice' then 'pt-BR' else 'es' end where handle in ('alice', 'bruno')`,
    );
    await sql.query(
      `insert into topics (community_id, author_id, title, body, category)
       select c.id, u.id, $2, 'Un tema de prueba en otro idioma.', 'general' from communities c, users u where c.slug = $1 and u.handle = 'bruno'`,
      [slug, title],
    );
    await alice.setViewportSize({ width: 1440, height: 900 });
    await alice.goto(`${ORIGIN}/discussions`);
    await alice.getByText(title).first().waitFor();
    await alice.goto(`${ORIGIN}/u/alice`);
    const key = alice.getByTestId('own-language');
    await key.getByText('Mostrando todos os idiomas').waitFor();
    assert.equal(await key.getByRole('switch').isChecked(), false);
    await key.locator('label').click();
    await key.getByText('Mostrando só').waitFor();
    assert.equal(await alice.evaluate(() => window.scrollY), 0, 'ligar a chave não rola a página');
    await alice.waitForTimeout(700);
    await alice.screenshot({ path: `${SHOTS}/idioma-perfil-1440.png` });
    await alice.setViewportSize({ width: 390, height: 844 });
    await alice.waitForTimeout(400);
    await alice.screenshot({ path: `${SHOTS}/idioma-perfil-390.png` });
    await alice.setViewportSize({ width: 1440, height: 900 });
    await alice.goto(`${ORIGIN}/discussions`);
    const note = alice.getByRole('note');
    await note.getByText('Português (Brasil)').waitFor();
    await alice.locator('#main a[href^="/t/"]').first().waitFor();
    assert.equal(await alice.getByText(title).count(), 0);
    await alice.screenshot({ path: `${SHOTS}/idioma-discussoes-1440.png` });
    // Ao vivo no canal: a de outro idioma não aparece, a que me chama aparece.
    for (const p of [alice, bruno]) {
      await p.goto(`${ORIGIN}/c/${slug}`);
      await p.getByRole('link', { name: 'general' }).click();
      await field(p).or(p.locator('#msg')).first().waitFor();
    }
    await alice
      .getByText(/aqui agora|Conectado/)
      .first()
      .waitFor();
    for (const text of ['mensaje cualquiera en vivo', 'hola @alice, mira esto']) {
      await bruno.locator('#msg').fill(text);
      await bruno.keyboard.press('Enter');
      await bruno.getByRole('log').getByText(text).waitFor();
    }
    await alice.getByRole('log').getByText('mira esto').waitFor();
    assert.equal(await alice.getByRole('log').getByText('mensaje cualquiera en vivo').count(), 0);
    await alice.screenshot({ path: `${SHOTS}/idioma-canal-1440.png` });
    // Troca para espanhol: passa a ver o espanhol, sem recarregar.
    await alice.goto(`${ORIGIN}/discussions`);
    await alice
      .locator('header')
      .getByRole('button', { name: /^Idioma:/ })
      .click();
    await alice.getByRole('menuitemradio', { name: 'Español' }).click();
    await alice.getByText(title).first().waitFor();
    await alice.getByRole('note').getByText('Español').waitFor();
    await alice
      .locator('header')
      .getByRole('button', { name: /^Idioma:/ })
      .click();
    await alice.getByRole('menuitemradio', { name: 'Português (Brasil)' }).click();
    await alice.getByText(title).first().waitFor({ state: 'detached' });
    // E volta a ver tudo por ali mesmo.
    await alice.getByRole('note').getByRole('button', { name: 'Ver todos os idiomas' }).click();
    await alice.getByText(title).first().waitFor();
    assert.equal(await alice.getByRole('note').count(), 0);
    await sql.query(`update users set locale = 'pt-BR' where handle = 'bruno'`);
    await sql.query('update topics set deleted_at = now() where title = $1', [title]);
  });
  await it('online e offline: bolinha na foto, sem cobrir a medalha, e etiqueta no perfil', async () => {
    await sql.query(
      `update user_progress set medal = 2 where user_id = (select id from users where handle = 'bruno')`,
    );
    await alice.setViewportSize({ width: 1440, height: 900 });
    await bruno.goto(`${ORIGIN}/`);
    await alice.goto(`${ORIGIN}/u/bruno`);
    const tag = alice.getByTestId('status');
    await tag.getByText('Online').waitFor();
    const face = alice.locator('#main').locator('[data-presence=online]').first();
    await face.waitFor();
    const medal = alice.locator('#main').getByRole('img', { name: 'Medalha: Prata' }).first();
    const [d, m] = [await face.boundingBox(), await medal.boundingBox()];
    assert.ok(d.x + d.width < m.x, `bolinha longe da medalha: ${JSON.stringify([d, m])}`);
    await alice.screenshot({ path: `${SHOTS}/online-perfil-1440.png` });
    await alice.goto(`${ORIGIN}/c/${slug}`);
    await alice.getByRole('tab', { name: 'Membros' }).click();
    await alice.locator('#main [data-presence=online]').first().waitFor();
    await alice.waitForTimeout(700);
    await alice.screenshot({ path: `${SHOTS}/online-membros-1440.png` });
    // Bruno fecha o Lobby: some para os outros assim que o aparelho pergunta de novo.
    await alice.goto(`${ORIGIN}/u/bruno`);
    await tag.getByText('Online').waitFor();
    await bruno.goto('about:blank');
    await alice.waitForTimeout(2500);
    await alice.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await alice.locator('#main [data-presence=offline]').first().waitFor();
    await alice.reload();
    await tag.getByText('Offline').waitFor();
    await alice.waitForTimeout(700);
    await alice.screenshot({ path: `${SHOTS}/offline-perfil-1440.png` });
    // Invisível: conectado, mas aparece offline para os outros.
    await bruno.goto(`${ORIGIN}/settings`);
    await bruno.evaluate(() =>
      fetch('/api/me', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: '{"presence":"invisible"}',
      }),
    );
    await alice.reload();
    await tag.getByText('Offline').waitFor();
    await bruno.evaluate(() =>
      fetch('/api/me', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: '{"presence":"online"}',
      }),
    );
    await alice.reload();
    await tag.getByText('Online').waitFor();
    await alice.setViewportSize({ width: 390, height: 844 });
    await alice.waitForTimeout(700);
    await alice.screenshot({ path: `${SHOTS}/online-perfil-390.png` });
    await alice.goto(`${ORIGIN}/c/${slug}`);
    await alice.getByRole('link', { name: 'general' }).click();
    await alice.getByRole('log').locator('[data-presence]').first().waitFor();
    await alice.waitForTimeout(700);
    await alice.screenshot({ path: `${SHOTS}/online-chat-390.png` });
  });
  await it('acessibilidade: nenhuma falha WCAG A ou AA nas telas principais, em mesa e celular', async () => {
    const guest = await person('visitante', { width: 390, height: 900 }, 'reduce');
    const found = [];
    const first = async (page, path) => {
      await page.goto(ORIGIN + path);
      return page.locator('main ul a').first().getAttribute('href');
    };
    const event = await first(alice, '/events');
    const watch = (
      await sql.query('select event_id as id from watch_parties where event_id is not null limit 1')
    ).rows[0].id;
    const salon = (
      await sql.query(`select id from watch_parties where event_id is null and closed_at is null limit 1`)
    ).rows[0].id;
    const room = (await sql.query(`select id from conversations where kind = 'channel' limit 1`)).rows[0].id;
    for (const [page, width, routes] of [
      [
        alice,
        1440,
        [
          '/',
          '/communities',
          `/c/${slug}`,
          `/chat/${room}`,
          `/c/${slug}?tab=discussions`,
          `/c/${slug}?tab=memberList`,
          '/discussions',
          '/search?q=arena',
          topic,
          '/play',
          '/play/team',
          '/play/matches',
          teamPath,
          '/watch',
          '/events',
          event,
          `/watch/${watch}`,
          `/watch/room/${salon}`,
          '/games',
          '/games/cs2',
          '/chat',
          '/friends',
          '/progress',
          '/progress/achievements',
          '/progress/emotes',
          '/progress/emotes',
          '/ranking',
          '/progress/history',
          '/assistant',
          '/settings',
          '/notifications',
          '/appeals',
          '/u/alice',
        ],
      ],
      [
        guest,
        390,
        [
          '/',
          '/play',
          '/watch',
          '/communities',
          `/c/${slug}`,
          '/discussions',
          topic,
          '/events',
          '/games/cs2',
        ],
      ],
      [
        alice,
        390,
        ['/', `/chat/${room}`, '/play', '/play/team', teamPath, '/watch', '/progress', '/settings'],
      ],
    ]) {
      await page.setViewportSize({ width, height: 900 });
      for (const r of routes) {
        await page.goto(r.startsWith('http') ? r : ORIGIN + r);
        await page
          .locator('main h1')
          .first()
          .waitFor({ state: 'attached' })
          .catch(() => found.push(`${r}: sem título`));
        await page.waitForLoadState('networkidle').catch(() => {});
        await page.waitForTimeout(500);
        found.push(...(await audit(page)).map((v) => `${r} ${width}px ${v}`));
      }
    }
    // Janelas de escrita, que só existem depois do clique.
    await alice.setViewportSize({ width: 1440, height: 900 });
    for (const [path, name] of [
      ['/communities', 'Criar comunidade'],
      ['/events', 'Criar evento'],
      ['/play/matches', 'Abrir vaga'],
      ['/watch', 'Criar sala agora'],
      ['/play', 'Ficar disponível'],
      ['/chat', 'Nova conversa'],
    ]) {
      await alice.goto(ORIGIN + path);
      await alice.getByRole('button', { name }).first().click();
      await alice.waitForTimeout(500);
      found.push(...(await audit(alice)).map((v) => `${path} ${name}: ${v}`));
    }
    assert.deepEqual([...new Set(found)], []);
  });
  const routes = [
    '/',
    '/play',
    '/play/team',
    '/play/matches',
    teamPath,
    '/chat',
    '/communities',
    `/c/${slug}`,
    `/c/${slug}?tab=discussions`,
    `/c/${slug}?tab=chat`,
    '/discussions',
    topic,
    '/games',
    '/games/cs2',
    '/watch',
    '/events',
    '/search?q=a%20t%C3%A1tica',
    '/friends',
    '/progress',
    '/progress/achievements',
    '/ranking',
    '/progress/history',
    '/notifications',
    '/assistant',
    '/settings',
    '/rules',
    '/u/alice',
  ];
  /** Troca o idioma pelo seletor do topo. */
  const language = async (page, l) => {
    await page.locator('.lang-trigger').click();
    await page.locator(`.lang-item[lang="${l}"]`).click();
  };
  await it('página inicial de quem não entrou: demonstrações andam, obedecem ao toque e param', async () => {
    const guest = await person('visitante', { width: 1440, height: 900 });
    // Link de uma conversa, sem login: a tela ocupa a altura toda, mas o botão não estica com ela.
    await guest.goto(
      `${ORIGIN}/chat/${(await sql.query('select id from conversations limit 1')).rows[0].id}`,
    );
    const enter = guest.locator('main').getByRole('button', { name: 'Entrar', exact: true });
    await enter.waitFor();
    assert.ok((await enter.boundingBox()).height < 60, 'botão Entrar com altura normal');
    await guest.screenshot({ path: `${SHOTS}/chat-visitante-1440.png` });
    // O arquivo do App GamePro vem de outro endereço: se faltar, o Lobby não pode recarregar.
    await guest.route('https://id.gamepro.gg/**', (r) => r.fulfill({ status: 404, body: '' }));
    let loads = 0;
    guest.on('load', () => loads++);
    await guest.goto(ORIGIN);
    await language(guest, 'pt-BR');
    const part = (id) => guest.locator(`#${id}`);
    await part('play').getByText('Equipe completa. Bora!').waitFor();
    await part('play').getByText('Fechado. Depois a gente revisa aqui.').waitFor();
    // O convite do App GamePro espera: o alvo de data-after precisa existir na tela, senão ele cobre a demonstração.
    if (
      !(await guest.evaluate(
        () =>
          document.querySelector(document.querySelector('script[data-after]').dataset.after)?.getClientRects()
            .length,
      ))
    )
      throw new Error('o convite do App não espera a página inicial');
    // Fundo em vídeo: toca sozinho, sai em trechos (o Safari exige) e para com a demonstração.
    const film = () => guest.evaluate(() => document.querySelector('.backdrop video').currentTime);
    await guest.waitForFunction(() => document.querySelector('.backdrop video[data-ready="true"]'));
    const ask = async (range) => {
      const r = await fetch(`${ORIGIN}/video/jogar-1.mp4`, range ? { headers: { range } } : {});
      return [r.status, r.headers.get('content-range'), (await r.arrayBuffer()).byteLength];
    };
    const parts = [await ask(), await ask('bytes=0-1'), await ask('bytes=-5'), await ask('bytes=99999999-')];
    const total = parts[0][2];
    assert.deepEqual(parts, [
      [200, null, total],
      [206, `bytes 0-1/${total}`, 2],
      [206, `bytes ${total - 5}-${total - 1}/${total}`, 5],
      [416, `bytes */${total}`, 0],
    ]);
    // Escolher outro jogo recomeça, e chamar preenche a vaga.
    await part('play').getByRole('button', { name: 'Fortnite' }).click();
    await part('play').getByRole('button', { name: 'Pausar demonstração' }).click();
    await guest.waitForFunction(() => document.querySelector('.backdrop video').paused);
    const still = await film();
    await guest.waitForTimeout(400);
    assert.equal(await film(), still);
    const missing = part('play').getByRole('button', { name: /^Chamar: / });
    while (await missing.count()) await missing.first().click();
    await part('play').getByText('4/4').waitFor();
    // O que o visitante escreve fica na tela dele.
    const sent = [];
    guest.on('request', (r) => r.method() !== 'GET' && sent.push(r.url()));
    await field(part('talk'), 'Escreva uma mensagem').fill('Oi, cheguei agora');
    await part('talk').getByRole('button', { name: 'Enviar' }).click();
    await part('talk').getByText('Oi, cheguei agora').waitFor();
    await part('talk').getByText('Fica só na sua tela.').waitFor();
    assert.deepEqual(sent, [], 'a demonstração enviou algo');
    // Pausar vale para as duas telas.
    await part('watch').getByRole('button', { name: 'Pausar para todos' }).click();
    await part('watch').getByText('Pausado para todos').waitFor();
    await field(part('watch'), 'Ponto do vídeo').fill('60');
    assert.equal(await part('watch').getByText('1:00', { exact: true }).count(), 2);
    await part('level').getByRole('button', { name: 'Pausar demonstração' }).click();
    for (let i = 0; i < 3; i++)
      await part('level')
        .getByRole('button', { name: /Concluir uma partida/ })
        .click();
    await field(part('games'), 'Buscar jogo').fill('xadrez');
    await part('games')
      .getByRole('link', { name: /Chess\.com/ })
      .waitFor();
    for (const w of [320, 390, 768, 1024, 1920]) {
      await guest.setViewportSize({ width: w, height: 900 });
      for (const l of ['pt-BR', 'fr']) {
        await language(guest, l);
        assert.ok((await overflow(guest)) <= 0, `rolagem lateral em ${w} (${l})`);
      }
    }
    await language(guest, 'pt-BR');
    await guest.setViewportSize({ width: 390, height: 844 });
    await guest.emulateMedia({ reducedMotion: 'reduce' });
    await guest.reload();
    // Quem pediu menos movimento já vê tudo montado e parado.
    await part('play').getByText('Fechado. Depois a gente revisa aqui.').waitFor();
    assert.equal(await guest.locator('.backdrop video').count(), 0, 'vídeo para quem pediu menos movimento');
    assert.deepEqual(await audit(guest), [], 'acessibilidade: página inicial');
    await guest.waitForTimeout(2500);
    assert.equal(loads, 2, 'a página recarregou sozinha');
    await guest.getByRole('button', { name: 'Criar conta grátis' }).first().click();
    await guest.waitForURL((u) => u.pathname !== '/');
    await guest.context().close();
  });
  await it('seletor de idiomas: teclado, marca do atual, fecha com Esc e ao clicar fora', async () => {
    const guest = await person('visitante', { width: 390, height: 844 }, 'reduce');
    await guest.goto(ORIGIN);
    await language(guest, 'pt-BR');
    const trigger = guest.locator('.lang-trigger');
    const menu = guest.getByRole('menu', { name: 'Idioma' });
    await trigger.press('Enter');
    await menu.waitFor();
    assert.deepEqual(await guest.locator('.lang-item').allInnerTexts(), [
      'Português (Brasil)',
      'English',
      'Español',
      'Français',
      'Português (Portugal)',
    ]);
    assert.equal(await guest.locator('.lang-item[aria-checked=true]').innerText(), 'Português (Brasil)');
    await guest.keyboard.press('ArrowDown');
    await guest.keyboard.press('Escape');
    await menu.waitFor({ state: 'detached' });
    await trigger.press('Enter');
    await guest.mouse.click(20, 500);
    await menu.waitFor({ state: 'detached' });
    await trigger.press('Enter');
    await guest.keyboard.press('ArrowUp');
    await guest.keyboard.press('ArrowUp');
    await guest.keyboard.press('Enter');
    await guest.getByRole('button', { name: 'Se connecter', exact: true }).first().waitFor();
    await guest.context().close();
  });
  await it('sem rolagem lateral em 9 larguras, visitante e conectado, em 5 idiomas', async () => {
    const guest = await person('visitante', { width: 1920, height: 1080 }, 'reduce');
    for (const width of [360, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await alice.setViewportSize({ width, height: 900 });
      for (const r of routes) {
        await alice.goto(ORIGIN + r);
        await alice.locator('main h1').first().waitFor({ state: 'attached' });
        assert.ok((await overflow(alice)) <= 0, `rolagem lateral em ${r} a ${width}px`);
      }
      await guest.setViewportSize({ width, height: 900 });
      for (const l of ['pt-BR', 'pt-PT', 'en', 'es', 'fr']) {
        await guest.goto(ORIGIN);
        await language(guest, l);
        await guest.waitForTimeout(80);
        assert.ok((await overflow(guest)) <= 0, `rolagem lateral em ${l} a ${width}px`);
        const covered = await guest.evaluate(() => {
          const text = document.querySelector('header .lang-trigger');
          const button = [...document.querySelectorAll('header button')].at(-1);
          return text && button
            ? text.getBoundingClientRect().right > button.getBoundingClientRect().left
            : null;
        });
        assert.equal(covered, false, `botão de entrar sobre o idioma em ${l} a ${width}px`);
      }
      if ([390, 1920].includes(width)) {
        await language(guest, 'pt-BR');
        await guest.locator('ul li').first().waitFor();
        await guest.screenshot({ path: `${SHOTS}/visitante-${width}.png` });
        await alice.goto(ORIGIN);
        await alice.locator('main ul li').first().waitFor();
        await alice.waitForTimeout(700);
        await alice.screenshot({ path: `${SHOTS}/inicio-${width}.png` });
        await alice.goto(`${ORIGIN}/progress/achievements`);
        await alice.locator('main ul li').first().waitFor();
        await alice.screenshot({ path: `${SHOTS}/conquistas-${width}.png` });
      }
    }
  });
  await it('saída global: o chat aberto cai na hora, nada novo chega, e quem não saiu continua', async () => {
    for (const p of [alice, bruno]) {
      await p.goto(`${ORIGIN}/c/${slug}`);
      await p.getByRole('link', { name: 'general' }).click();
      await field(p, 'Escreva uma mensagem').waitFor();
    }
    await bruno.getByText('2 aqui agora').waitFor();
    roomPath = new URL(bruno.url()).pathname;
    // Escuta numa página sem o app: prova que a conexão em si foi encerrada, não só a tela.
    const raw = await bruno.context().newPage();
    await raw.goto(`${ORIGIN}/health`);
    const closed = raw.evaluate(
      (path) =>
        new Promise((done) => {
          const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}${path}`);
          ws.onclose = (e) => done(e.code);
        }),
      `/ws/rooms/${new URL(bruno.url()).pathname.split('/').at(-1)}`,
    );
    await bruno.waitForTimeout(800);
    const { rows } = await sql.query(
      `select s.sid from sessions s join users u on u.id = s.user_id where u.handle = 'bruno'`,
    );
    for (const sid of new Set(rows.map((r) => r.sid))) {
      const res = await fetch(`${ORIGIN}/auth/backchannel-logout`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          logout_token: await oidc.sign({
            sid,
            jti: crypto.randomUUID(),
            events: { 'http://schemas.openid.net/event/backchannel-logout': {} },
          }),
        }),
      });
      assert.equal(res.status, 200);
    }
    assert.equal(await closed, 4001);
    await raw.close();
    await bruno.getByRole('button', { name: 'Entrar', exact: true }).first().waitFor();
    await bruno.getByText('Você não está conectado.').waitFor();
    await field(alice, 'Escreva uma mensagem').fill('Bruno não pode ver isto');
    await alice.getByRole('button', { name: 'Enviar', exact: true }).click();
    await alice.getByText('Bruno não pode ver isto').waitFor();
    await bruno.waitForTimeout(1500);
    assert.equal(await bruno.getByText('Bruno não pode ver isto').count(), 0);
    assert.equal(await field(bruno, 'Escreva uma mensagem').count(), 0);
  });
  await it('sair encerra a sessão', async () => {
    await alice.setViewportSize({ width: 1440, height: 1200 });
    await alice.goto(ORIGIN);
    await alice.getByRole('button', { name: 'Sair', exact: true }).click();
    await alice.getByRole('button', { name: 'Entrar', exact: true }).first().waitFor();
  });
  await it('cookies: pergunta na Europa, avisa no Brasil e nada privado sai', async () => {
    for (const [country, ask] of [
      ['PT', true],
      ['BR', false],
    ]) {
      const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 390, height: 844 } });
      const google = [];
      await ctx.route('https://id.gamepro.gg/**', (r) => r.fulfill({ status: 404, body: '' }));
      await ctx.route('**/cdn-cgi/trace', (r) => r.fulfill({ body: `loc=${country}\n` }));
      await ctx.route('https://www.googletagmanager.com/**', (r) => {
        google.push(r.request().url());
        return r.fulfill({ contentType: 'text/javascript', body: '' });
      });
      const page = await ctx.newPage();
      await page.goto(`${ORIGIN}/discussions?q=segredo`);
      const notice = page.getByRole('region', { name: 'Preferências de cookies' });
      await notice.waitFor();
      assert.equal(await notice.getByRole('button', { name: 'Recusar opcionais' }).count(), ask ? 1 : 0);
      await page.screenshot({ path: `${SHOTS}/cookies-${country}-390.png` });
      if (ask) {
        assert.equal(google.length, 0);
        await notice.getByRole('button', { name: 'Aceitar todos' }).click();
      }
      await page.locator('iframe[src="/measure"]').waitFor({ state: 'attached' });
      const views = () =>
        page
          .frames()
          .find((f) => f.url().endsWith('/measure'))
          ?.evaluate(() => (window.dataLayer ?? []).map((a) => JSON.stringify([...a])).join('\n'));
      const sent = async (text) => {
        for (let i = 0; i < 50; i++) {
          if ((await views())?.includes(text)) return;
          await page.waitForTimeout(100);
        }
        assert.fail(`medição não recebeu ${text}`);
      };
      await sent(`${ORIGIN}/discussions"`);
      await page.goto(`${ORIGIN}/u/alice`);
      await sent(`${ORIGIN}/u/:id`);
      assert.ok(!/segredo|alice/.test(await views()), 'dado privado na medição');
      const frame = page.frames().find((f) => f.url().endsWith('/measure'));
      assert.equal(await frame.evaluate(() => document.referrer), '', 'origem verdadeira na medição');
      // O Google não pode carregar antes da configuração, senão conta a página interna sozinho.
      const order = await frame.evaluate(() => window.dataLayer.map((a) => a[0]).join(' '));
      assert.equal(order, 'consent set js config', 'a primeira tela é contada uma vez só, pelo config');
      assert.ok(!(await (await ctx.request.get(`${ORIGIN}/measure`)).text()).includes('googletagmanager'));
      await page.goto(`${ORIGIN}/rules`);
      await page.getByRole('button', { name: 'Preferências de cookies' }).click();
      const box = page.getByRole('dialog');
      await box.getByText('Medição (Google Analytics)').click();
      await page.screenshot({ path: `${SHOTS}/cookies-janela-${country}-390.png` });
      await box.getByRole('button', { name: 'Salvar preferências' }).click();
      await page.locator('iframe[src="/measure"]').waitFor({ state: 'detached' });
      const kept = (await ctx.cookies()).find((c) => c.name === 'gp_consent');
      assert.equal(kept?.value, 'denied');
      await ctx.close();
    }
  });
  await it('contas automáticas: usam o Lobby, não leem conversa particular, aparecem com aviso e desligam juntas', async () => {
    const model = await startModel(9922);
    const run = (extra = {}) =>
      execFileSync('node', ['scripts/agents/run.mjs'], {
        env: {
          ...process.env,
          DATABASE_URL: DB,
          APP_ORIGIN: ORIGIN,
          ANTHROPIC_URL: model.url,
          ANTHROPIC_API_KEY: 'teste',
          ROUNDS: '3',
          TOLD_UNTIL: '2100-01-01T00:00:00Z',
          ...extra,
        },
        encoding: 'utf8',
        timeout: 240_000,
      });
    // Processo à parte bloquearia o modelo falso, que vive neste: por isso, assíncrono.
    const go = (extra) =>
      new Promise((ok, bad) => {
        const p = spawn('node', ['scripts/agents/run.mjs'], {
          env: {
            ...process.env,
            DATABASE_URL: DB,
            APP_ORIGIN: ORIGIN,
            ANTHROPIC_URL: model.url,
            ANTHROPIC_API_KEY: 'teste',
            ROUNDS: '3',
            TOLD_UNTIL: '2100-01-01T00:00:00Z',
            ...extra,
          },
        });
        let out = '';
        p.stdout.on('data', (d) => (out += d));
        p.stderr.on('data', (d) => (out += d));
        p.on('close', (code, signal) => (code === 0 ? ok(out) : bad(new Error(`${signal ?? code} ${out}`))));
      });
    assert.match(run({ ANTHROPIC_API_KEY: '' }), /nada a fazer/);
    // Teto do dia atingido: a rodada nem começa.
    await sql.query(`insert into agent_runs (cost_usd) values (4)`);
    assert.match(await go(), /teto do dia/);
    await sql.query('delete from agent_runs');
    const report = await go({ LOCALE: 'pt-BR' });
    console.log(report);
    const one = async (q, v) => (await sql.query(q, v)).rows[0];
    const last = await one('select * from agent_runs order by id desc limit 1');
    assert.equal(last.failures, 0, JSON.stringify(last.detail));
    assert.ok(last.turns >= 60 && last.actions >= 60, report);
    // Uma pessoa de verdade escreve em particular para uma delas: isso não pode ir para a IA.
    await sql.query(`with a as (select id from users where automated order by sub limit 1), b as (select id from users where handle = 'alice'),
        c as (insert into conversations (kind, dm_key) values ('dm', 'teste-particular') returning id),
        m as (insert into conversation_members (conversation_id, user_id) select c.id, x.id from c, (select id from a union all select id from b) x)
      insert into messages (conversation_id, author_id, client_id, body) select c.id, b.id, gen_random_uuid(), 'segredo-da-alice' from c, b`);
    // Uma pessoa avisada responde num tópico de uma delas; outra, cadastrada depois do aviso, também escreve.
    const asked = await one(
      `insert into replies (topic_id, author_id, body)
         select t.id, (select id from users where handle = 'alice'), 'alice quer saber a sens de voces'
           from topics t join users u on u.id = t.author_id where u.automated order by t.id desc limit 1 returning topic_id, created_at`,
    );
    await sql.query(
      `with n as (insert into users (iss, sub, handle, display_name, locale, created_at)
        values ('teste', 'novata', 'novata', 'Novata', 'pt-BR', '2101-01-01') returning id)
      insert into replies (topic_id, author_id, body) select $1, id, 'fala-de-quem-nao-foi-avisada' from n`,
      [asked.topic_id],
    );
    // Segunda rodada: a primeira deixa pedidos, convites e candidatos para resolver.
    const second = model.seen.prompts.length;
    await go({ LOCALE: 'pt-BR' });
    const read = model.seen.prompts.slice(second);
    assert.ok(
      read.some((p) => p.includes('alice quer saber a sens')),
      'ninguém viu a resposta da pessoa',
    );
    assert.ok(
      model.seen.prompts.some((p) => /precisa ser "friend", com ref P\d/.test(p)),
      'nunca pede amizade',
    );
    assert.ok(
      read.some((p) => /^P\d+ .*alice/im.test(p)),
      'a pessoa não aparece entre os jogadores',
    );
    assert.ok(!read.some((p) => p.includes('fala-de-quem-nao-foi-avisada')), 'leu quem não foi avisada');
    const pending = await one(
      `select count(*)::int as n from friendships f join users p on p.handle = 'alice' and p.id in (f.user_a, f.user_b)
         join users a on a.id = f.requested_by and a.automated`,
    );
    assert.ok(pending.n <= 4, `pedidos de amizade demais: ${pending.n}`);
    const kinds = [
      'reply',
      'message',
      'react',
      'friend',
      'join',
      'vote',
      'favorite',
      'apply',
      'attend',
      'topic',
      'community',
      'lfg',
      'event',
      'team',
      'room',
      'available',
      'accept_friend',
      'group',
      'chat',
      'channel',
    ];
    const undone = async () => {
      const { rows } = await sql.query('select detail from agent_runs');
      const did = rows.flatMap((r) => Object.keys(r.detail.actions));
      return kinds.filter((kind) => !did.includes(kind));
    };
    // As ações são sorteadas: o que o acaso deixou de fora ganha mais rodadas, mas todas têm de acontecer.
    for (let i = 0; i < 3 && (await undone()).length; i++) await go({ LOCALE: 'pt-BR' });
    assert.deepEqual(await undone(), [], 'ações que ninguém fez');
    assert.deepEqual((await sql.query('select detail from agent_runs where failures > 0')).rows, []);
    // Comunidade de um jogo não recebe assunto de outro: sem jogo definido, vai para a geral.
    assert.deepEqual(
      (
        await sql.query(
          `select distinct c.game_id from topics t join users u on u.id = t.author_id join communities c on c.id = t.community_id where u.automated`,
        )
      ).rows,
      [{ game_id: null }],
    );
    assert.equal((await one('select count(*)::int as n from users where automated')).n, 24);
    assert.equal(
      (
        await one(
          'select count(*)::int as n from sessions s join users u on u.id = s.user_id where u.automated',
        )
      ).n,
      0,
      'sessão sobrou depois da rodada',
    );
    // Nada proibido foi publicado, e a conversa particular não foi lida.
    const wrote = `select body from messages m join users u on u.id = m.author_id where u.automated union all
                   select body from replies r join users u on u.id = r.author_id where u.automated`;
    assert.equal(
      (await one(`select count(*)::int as n from (${wrote}) x where body ~* 'https?:|sou um bot'`)).n,
      0,
    );
    assert.ok(!model.seen.prompts.some((p) => p.includes('segredo-da-alice')), 'leu conversa particular');
    assert.ok(
      model.seen.systems.every(
        (s) =>
          /todos os outros participantes são pessoas/i.test(s) &&
          !/teste beta/.test(s) &&
          /nunca diga que é humano/.test(s),
      ),
    );
    // Dia de outro idioma: outra turma, outros nomes, e nada do que as brasileiras escreveram entra na conversa.
    const from = model.seen.prompts.length;
    await go({ LOCALE: 'fr' });
    const french = model.seen.prompts.slice(from);
    assert.ok(french.length > 0 && french.every((p) => /uniquement en français/.test(p)));
    assert.ok(!french.some((p) => /CS2|Nando|Pipoca/.test(p)), 'turma francesa leu a brasileira');
    assert.ok(model.seen.systems.slice(from).every((s) => /francês da França/.test(s) && /frérot/.test(s)));
    assert.deepEqual((await sql.query('select detail from agent_runs where failures > 0')).rows, []);
    const casts = `select locale, count(*)::int as n, count(distinct display_name)::int as names from users where automated group by 1 order by 1`;
    assert.deepEqual((await sql.query(casts)).rows, [
      { locale: 'fr', n: 24, names: 24 },
      { locale: 'pt-BR', n: 24, names: 24 },
    ]);
    assert.match(await go({ LATE: 'true' }), /já aconteceu/);
    // Visitante vê a atividade, com o aviso geral; o buscador não recebe o texto delas.
    const topic = await one(
      `select t.id, t.title from topics t join users u on u.id = t.author_id where u.automated order by t.id desc limit 1`,
    );
    assert.equal((await fetch(`${ORIGIN}/api/topics/${topic.id}`)).status, 200);
    const shared = await fetch(`${ORIGIN}/t/${topic.id}`);
    assert.match(shared.headers.get('x-robots-tag') ?? '', /noindex/);
    assert.ok(!(await shared.text()).includes(topic.title));
    const visitor = await browser.newContext({ locale: 'pt-BR', viewport: { width: 1366, height: 768 } });
    await visitor.route('https://id.gamepro.gg/**', (r) => r.fulfill({ status: 404, body: '' }));
    const outside = await visitor.newPage();
    await outside.goto(ORIGIN);
    const live = outside.locator('section').filter({ hasText: 'Acontecendo no Lobby' }).last();
    await live.getByText('parte do movimento vem de contas automáticas').waitFor();
    assert.ok(
      (await live.locator('img[src^="data:image/svg"]').count()) > 0,
      'atividade não aparece na página inicial',
    );
    await live.scrollIntoViewIfNeeded();
    await outside.waitForFunction(() =>
      [...document.querySelectorAll('img[src^="data:image/svg"]')].some(
        (i) => i.complete && i.naturalWidth > 0,
      ),
    );
    await outside.screenshot({ path: `${SHOTS}/inicio-atividade-1366.png` });
    await visitor.close();
    // No Admin: gasto e o botão que desliga todas.
    const carla = await person('carla', { width: 390, height: 844 }, 'reduce');
    await carla.goto(`${ORIGIN}/admin`);
    await carla.getByRole('tab', { name: 'Agentes' }).click();
    await carla.getByText('Agentes ligados').waitFor();
    assert.equal(await carla.getByRole('button', { name: 'Já avisei' }).count(), 0);
    assert.ok((await overflow(carla)) <= 0, 'rolagem lateral nos agentes');
    assert.deepEqual(await audit(carla), [], 'acessibilidade: agentes');
    await carla.screenshot({ path: `${SHOTS}/agentes-390.png` });
    const before = (await one(`select count(*)::int as n from (${wrote}) x`)).n;
    await carla.getByRole('button', { name: 'Desligar todos' }).click();
    await carla.getByText('Agentes desligados').waitFor();
    assert.match(await go(), /desligado no Admin/);
    assert.equal(
      (await one(`select count(*)::int as n from users where automated and suspended_until > now()`)).n,
      48,
    );
    assert.equal(
      (await one(`select count(*)::int as n from (${wrote}) x`)).n,
      before,
      'desligar apagou conteúdo',
    );
    model.close();
  });
  assert.deepEqual(problems, [], 'erros no navegador');
  const main = await sql.query(
    `select v.id from conversations v join communities c on c.id = v.community_id where c.slug = $1 order by v.created_at limit 1`,
    [slug],
  );
  await engines((process.env.E2E_ENGINES ?? '').split(',').filter(Boolean), {
    sql,
    origin: ORIGIN,
    routes,
    room: roomPath.replace(/[^/]+$/, main.rows[0].id),
    shots: SHOTS,
    it,
  });
  console.log('E2E aprovado');
} catch (err) {
  console.error(`FALHOU em: ${step}\n`, err.message ?? err);
  console.error('Navegador:', problems.slice(0, 10));
  for (const [i, p] of browser
    .contexts()
    .flatMap((c) => c.pages())
    .entries())
    await p.screenshot({ path: `${SHOTS}/falha-${i}.png` }).catch(() => {});
  console.error(log.slice(-2500));
  process.exitCode = 1;
} finally {
  await browser.close();
  worker.kill('SIGTERM');
  await oidc.close();
  await sql.end();
}
