/** Ferramentas de desenho dos cenários: cor, sorteio repetível e formas de relevo. */
export function seeded(text: string) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
export const mix = (hex: string, to: string, k: number) => {
  const at = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
  return `#${[1, 3, 5]
    .map((i) =>
      Math.round(at(hex, i) + (at(to, i) - at(hex, i)) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};
export const dark = (c: string, k: number) => mix(c, '#080b09', k);
export type Paint = (id: string) => string;
export interface Scene {
  c: string;
  url: Paint;
  rnd: () => number;
}

/** Linha de relevo: do horizonte até a base do quadro. */
export const ridge = (rnd: () => number, y: number, rough: number, step: number) => {
  let d = `M0 675V${y}`;
  for (let x = step; x <= 1200 + step; x += step) d += `L${x} ${(y + (rnd() - 0.5) * rough).toFixed(0)}`;
  return `${d}V675Z`;
};
export const pines = (rnd: () => number, y: number, size: number, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const x = (1200 / n) * (i + rnd() * 0.8);
    const h = size * (0.7 + rnd() * 0.7);
    const w = h * 0.3;
    const b = y + rnd() * 14;
    return `M${x} ${b - h}l${w * 0.6} ${h * 0.4}h${-w * 0.25}l${w * 0.7} ${h * 0.6}h${-w * 2.1}l${w * 0.7} ${-h * 0.6}h${-w * 0.25}Z`;
  }).join('');
