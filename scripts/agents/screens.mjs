// Passa pelas telas principais com a sessão de uma das contas. Devolve tempo e problemas, sem conteúdo.
import { chromium } from 'playwright';

const SCREENS = [
  '/',
  '/play',
  '/chat',
  '/communities',
  '/watch',
  '/events',
  '/discussions',
  '/friends',
  '/progress',
  '/notifications',
  '/settings',
];

export async function look(origin, account, fail) {
  const phone = Math.random() < 0.5;
  const browser = await chromium
    .launch(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : { channel: 'chrome' })
    .catch(() => null);
  if (!browser) return (fail('navegador', 'não abriu'), null);
  const out = [];
  try {
    const ctx = await browser.newContext({
      viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 768 },
      locale: account.locale,
    });
    const [name, value] = account.cookie.split('=');
    await ctx.addCookies([
      {
        name,
        value, // Em https mesmo no teste local: cookie seguro exige.
        url: origin.replace(/^http:/, 'https:'),
        secure: true,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    const page = await ctx.newPage();
    let at = '';
    page.on('pageerror', (e) => fail(`tela ${at}`, e.name));
    page.on('response', (r) => {
      if (r.url().startsWith(origin) && r.status() >= 500)
        fail(`tela ${at}`, `${r.status()} ${new URL(r.url()).pathname.split('/').slice(0, 3).join('/')}`);
    });
    for (at of SCREENS) {
      const t = Date.now();
      await page
        .goto(origin + at, { waitUntil: 'load', timeout: 25_000 })
        .catch(() => fail(`tela ${at}`, 'não carregou'));
      await page
        .locator('#main h1')
        .first()
        .waitFor({ timeout: 10_000 })
        .catch(() => fail(`tela ${at}`, 'sem título em 10 s'));
      const wide = await page
        .evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        .catch(() => 0);
      if (wide > 1) fail(`tela ${at}`, 'rolagem lateral');
      out.push({ at, ms: Date.now() - t });
    }
  } finally {
    await browser.close();
  }
  return { size: phone ? 390 : 1366, pages: out };
}
