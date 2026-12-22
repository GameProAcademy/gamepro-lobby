import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { cleanImage } from '../src/image';

const file = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const text = (b: Uint8Array) => Buffer.from(b).toString('latin1');

it.each([
  ['gps.jpg', 'image/jpeg'],
  ['gps.webp', 'image/webp'],
  ['alpha.webp', 'image/webp'],
  ['lossless.webp', 'image/webp'],
])('%s: mede, mantém a imagem e tira GPS, aparelho, comentário e sobras', (name, mime) => {
  const img = cleanImage(file(name));
  expect(img).toMatchObject({ mime, width: 24, height: 16 });
  expect(text(img?.data ?? new Uint8Array())).not.toMatch(/SECRET|Exif|EXIF|XMP/);
  // Limpar o que já está limpo não muda nada.
  expect(cleanImage(img?.data ?? new Uint8Array())?.data).toEqual(img?.data);
});
it('recusa animação, arquivo truncado, vazio e o que só finge ser imagem', () => {
  expect(cleanImage(file('anim.webp'))).toBeNull();
  for (const name of ['gps.jpg', 'gps.webp']) {
    const b = file(name);
    expect(cleanImage(b.subarray(0, 60)), name).toBeNull();
  }
  for (const s of ['', 'GIF89a', '<svg onload=alert(1)>', '\xff\xd8<script>', 'RIFF....WEBP<script>....'])
    expect(cleanImage(new Uint8Array(Buffer.from(s, 'latin1'))), s).toBeNull();
});
