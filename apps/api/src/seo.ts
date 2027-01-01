import { plainEmotes } from '@lobby/shared';
import type { Ctx } from './http';

/** Tópico público recebe título, descrição e texto no HTML para indexação e prévia de link. */
export async function publicPage(c: Ctx): Promise<Response> {
  if (!c.env.ASSETS) return c.notFound();
  const page = await c.env.ASSETS.fetch(new Request(new URL('/', c.req.url)));
  const id = Number(c.req.param('id'));
  const t = Number.isSafeInteger(id)
    ? await c.get('db').one<{ title: string; body: string }>(
        `select t.title, t.body from topics t join communities c on c.id = t.community_id
          where t.id = $1 and t.deleted_at is null and c.deleted_at is null and c.visibility = 'public'
            and not exists (select 1 from users u where u.id in (t.author_id, c.owner_id) and u.automated)`,
        [id],
      )
    : undefined;
  if (!t) {
    // Apagado, privado ou de conta automática: abre para as pessoas, mas não entra em buscador.
    const res = new Response(page.body, page);
    res.headers.set('x-robots-tag', 'noindex');
    return res;
  }
  const text = plainEmotes(t.body);
  const description = text.replace(/\s+/g, ' ').slice(0, 180);
  const meta = (name: string, value: string) => (el: Element) => {
    const prop = name.startsWith('og:') ? 'property' : 'name';
    el.append(`<meta ${prop}="${name}" content="${escape(value)}">`, { html: true });
  };
  return new HTMLRewriter()
    .on('title', { element: (el) => void el.setInnerContent(`${t.title} · GamePro Lobby`) })
    .on('meta[name="description"]', { element: (el) => void el.setAttribute('content', description) })
    .on('head', {
      element: (el) => {
        meta('og:title', t.title)(el);
        meta('og:description', description)(el);
        el.append(`<link rel="canonical" href="${c.env.APP_ORIGIN}/t/${id}">`, { html: true });
      },
    })
    .on('#root', {
      element: (el) =>
        void el.setInnerContent(
          `<article><h1>${escape(t.title)}</h1><p>${escape(text.slice(0, 5000))}</p></article>`,
          { html: true },
        ),
    })
    .transform(page);
}
const escape = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
