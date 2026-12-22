// O navegador já reduz e reconverte a imagem, mas nada garante que quem envia usou o nosso site.
// Aqui o arquivo é lido por dentro: formato pelo conteúdo, dimensões, e só os blocos necessários para desenhar
// são mantidos. EXIF (GPS, aparelho), XMP, comentários e o que vier depois do fim da imagem são descartados.
export interface CleanImage {
  mime: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  data: Uint8Array;
}
const join = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const ascii = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4));

function jpeg(b: Uint8Array, v: DataView): CleanImage | null {
  const parts = [b.subarray(0, 2)];
  let at = 2,
    width = 0,
    height = 0,
    scans = 0;
  for (;;) {
    if (v.getUint8(at) !== 0xff) return null;
    const marker = v.getUint8(at + 1);
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker === 0xd9) {
      parts.push(b.subarray(at, at + 2));
      break;
    }
    const size = v.getUint16(at + 2);
    const end = at + 2 + size;
    if (size < 2 || end > b.length) return null;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (width) return null;
      height = v.getUint16(at + 5);
      width = v.getUint16(at + 7);
    }
    // APP0 (JFIF) e APP14 (Adobe) mudam a leitura das cores; os outros APP e os comentários são metadados.
    const keep = !(marker >= 0xe1 && marker <= 0xef && marker !== 0xee) && marker !== 0xfe;
    if (keep) parts.push(b.subarray(at, end));
    at = end;
    if (marker === 0xda) {
      scans++;
      while (
        v.getUint8(at) !== 0xff ||
        v.getUint8(at + 1) === 0 ||
        (v.getUint8(at + 1) >= 0xd0 && v.getUint8(at + 1) <= 0xd7)
      )
        at++;
      parts.push(b.subarray(end, at));
    }
  }
  return scans && width && height ? { mime: 'image/jpeg', width, height, data: join(parts) } : null;
}

function webp(b: Uint8Array, v: DataView): CleanImage | null {
  const end = Math.min(b.length, v.getUint32(4, true) + 8);
  const parts: Uint8Array[] = [];
  let width = 0,
    height = 0,
    bitstreams = 0;
  const canvas = (w: number, h: number) => {
    width = Math.max(width, w);
    height = Math.max(height, h);
  };
  for (let at = 12; at + 8 <= end;) {
    const kind = ascii(b, at);
    const size = v.getUint32(at + 4, true);
    const next = at + 8 + size + (size % 2);
    if (at + 8 + size > b.length) return null;
    const chunk = b.slice(at, Math.min(next, b.length));
    const d = at + 8;
    if (kind === 'ANIM' || kind === 'ANMF') return null;
    if (kind === 'VP8X') {
      canvas(
        1 + v.getUint16(d + 4, true) + (v.getUint8(d + 6) << 16),
        1 + v.getUint16(d + 7, true) + (v.getUint8(d + 9) << 16),
      );
      // Desliga os avisos de ICC, EXIF, XMP e animação, já que esses blocos saem.
      chunk[8] = v.getUint8(d) & 0x10;
      parts.push(chunk);
    } else if (kind === 'VP8 ') {
      if (v.getUint8(d + 3) !== 0x9d || v.getUint16(d + 4) !== 0x012a) return null;
      canvas(v.getUint16(d + 6, true) & 0x3fff, v.getUint16(d + 8, true) & 0x3fff);
      bitstreams++;
      parts.push(chunk);
    } else if (kind === 'VP8L') {
      if (v.getUint8(d) !== 0x2f) return null;
      const bits = v.getUint32(d + 1, true);
      canvas((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
      bitstreams++;
      parts.push(chunk);
    } else if (kind === 'ALPH') parts.push(chunk);
    at = next;
  }
  if (bitstreams !== 1) return null;
  const head = b.slice(0, 12);
  new DataView(head.buffer).setUint32(4, 4 + parts.reduce((n, p) => n + p.length, 0), true);
  return { mime: 'image/webp', width, height, data: join([head, ...parts]) };
}

/** Devolve a imagem limpa, ou null se não for um JPEG/WebP estático íntegro. */
export function cleanImage(b: Uint8Array): CleanImage | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    if (v.getUint16(0) === 0xffd8) return jpeg(b, v);
    if (ascii(b, 0) === 'RIFF' && ascii(b, 8) === 'WEBP') return webp(b, v);
  } catch {
    // Leitura além do fim: arquivo truncado.
  }
  return null;
}
