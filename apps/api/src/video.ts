import type { Context } from 'hono';
import type { App } from './http';

/**
 * Vídeo de fundo. Arquivo estático de Worker não responde a pedido de trecho (sempre 200 inteiro), e o Safari só toca
 * vídeo com 206. O nome leva a versão (jogar-1): trocar o vídeo é trocar o nome, e o cache pode ser longo.
 */
export async function video(c: Context<App>) {
  const name = c.req.param('file') ?? '';
  const type = /^[a-z0-9-]+\.(mp4|webm)$/.exec(name)?.[1];
  const file = type && c.env.ASSETS ? await c.env.ASSETS.fetch(new URL(`/video/${name}`, c.req.url)) : null;
  if (!file?.ok) return c.text('not found', 404, { 'cache-control': 'no-store' });
  const body = await file.arrayBuffer();
  const total = body.byteLength;
  const headers: Record<string, string> = {
    'content-type': `video/${type}`,
    'cache-control': 'public, max-age=31536000, immutable',
    'accept-ranges': 'bytes',
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('range') ?? '');
  if (!range || (!range[1] && !range[2])) return c.body(body, 200, headers);
  const start = range[1] ? Number(range[1]) : Math.max(0, total - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), total - 1) : total - 1;
  if (start > end) return c.body(null, 416, { 'content-range': `bytes */${total}` });
  return c.body(body.slice(start, end + 1), 206, {
    ...headers,
    'content-range': `bytes ${start}-${end}/${total}`,
  });
}
