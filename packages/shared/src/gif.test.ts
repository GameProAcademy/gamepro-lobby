import { expect, it } from 'vitest';
import { gif } from './gif';

const ok = {
  slug: 'hello-hi-662',
  title: 'Hello',
  url: 'https://static.klipy.com/ii/935d/14/af/eUbp2uNc.webp',
  still: 'https://static2.klipy.com/ii/935d/14/af/LyWpim71.jpg',
  width: 498,
  height: 498,
};
it('GIF: aceita só arquivos do provedor', () => {
  expect(gif.safeParse(ok).success).toBe(true);
  for (const url of [
    'https://evil.example/a.webp',
    'https://static.klipy.com.evil.example/a.webp',
    'https://static.klipy.com@evil.example/a.webp',
    'http://static.klipy.com/a.webp',
    'https://api.klipy.com/a.webp',
    'https://static.klipy.com/a.webp?u=1',
    'https://static.klipy.com/a.webp#.webp',
    'https://static.klipy.com/a.svg',
    'https://static.klipy.com/../a.webp',
    'javascript:alert(1)//static.klipy.com/a.webp',
  ])
    expect(gif.safeParse({ ...ok, url }).success, url).toBe(false);
  expect(gif.safeParse({ ...ok, slug: '../x' }).success).toBe(false);
  expect(gif.safeParse({ ...ok, width: 0 }).success).toBe(false);
});
