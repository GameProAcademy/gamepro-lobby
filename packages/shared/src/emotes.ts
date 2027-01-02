/**
 * Pacotes de emojis e figurinhas, liberados pelo nível. Os desenhos saem de scripts/emotes/draw.mjs.
 * No texto e nas reações, cada um é um código como `:fox-laugh:` (no máximo 16 letras, o limite da tabela de reações).
 */
export const FACES = ['laugh', 'rage', 'cry', 'love', 'wow', 'cool'] as const;
export type Face = (typeof FACES)[number];
const PLAIN: Record<Face, string> = {
  laugh: '😂',
  rage: '😡',
  cry: '😭',
  love: '😍',
  wow: '😮',
  cool: '😎',
};
/** Pacote de quem assina o Passe GamePro: não depende de nível. */
const PASS_PACK = {
  id: 'wolf',
  level: 0,
  color: '#a4ee65',
  stickers: { vip: 'VIP', hype: 'HYPE!', carry: 'CARRY', legend: 'LEGEND' },
} as const;
/** Um pacote por patente. O primeiro vem cedo, para dar vontade; os outros acompanham cada subida. */
export const PACKS = [
  { id: 'slime', level: 3, color: '#8fdc6a', stickers: { glhf: 'GLHF', hello: 'HEY!' } },
  { id: 'fox', level: 5, color: '#ff9149', stickers: { nice: 'NICE!', team: 'TEAM!' } },
  { id: 'robot', level: 10, color: '#6fb7d6', stickers: { gg: 'GG', afk: 'AFK' } },
  { id: 'ninja', level: 16, color: '#8b95ff', stickers: { clutch: 'CLUTCH', shh: 'SHHH' } },
  { id: 'panda', level: 23, color: '#c8b4ff', stickers: { ggwp: 'GGWP', chill: 'CHILL' } },
  { id: 'shark', level: 31, color: '#f08fd0', stickers: { rush: 'RUSH!', boom: 'BOOM' } },
  { id: 'dragon', level: 40, color: '#ff7a45', stickers: { fire: 'ON FIRE', ace: 'ACE' } },
  { id: 'skull', level: 50, color: '#ffe9a8', stickers: { rip: 'RIP', '1hp': '1 HP' } },
  { id: 'lion', level: 60, color: '#ffd166', stickers: { mvp: 'MVP', goat: 'GOAT' } },
  PASS_PACK,
] as const satisfies { id: string; level: number; color: string; stickers: Record<string, string> }[];
export type PackId = (typeof PACKS)[number]['id'];

export interface Emote {
  /** Nome do arquivo e miolo do código: `fox-laugh`. */
  id: string;
  pack: PackId;
  level: number;
  /** Só para quem assina o Passe. */
  pass: boolean;
  /** Expressão, nos emojis. Figurinha não tem. */
  face: Face | null;
  /** O que aparece onde não cabe desenho: avisos do aparelho, busca, leitor de tela. */
  plain: string;
}
export const EMOTES: ReadonlyMap<string, Emote> = new Map(
  PACKS.flatMap((p) =>
    [
      ...FACES.map((f) => ({ name: f, face: f, plain: PLAIN[f] })),
      ...Object.entries(p.stickers).map(([name, plain]) => ({ name, face: null, plain })),
    ].map(({ name, face, plain }) => {
      const id = `${p.id}-${name}`;
      return [id, { id, pack: p.id, level: p.level, pass: p.id === PASS_PACK.id, face, plain }] as const;
    }),
  ),
);
const CODE = new RegExp(`:((?:${PACKS.map((p) => p.id).join('|')})-[a-z0-9]{2,6}):`, 'g');

/** O que decide os pacotes de uma pessoa. */
export interface Owner {
  level: number;
  pass: boolean;
}
export const ownsPack = (p: { id: PackId; level: number }, who: Owner) =>
  p.id === PASS_PACK.id ? who.pass : who.level >= p.level;
export const ownsEmote = (e: Emote, who: Owner) => (e.pass ? who.pass : who.level >= e.level);

export const codeOf = (id: string) => `:${id}:`;
/** O emoji de um código inteiro; nada se for outro texto. */
export const emoteOf = (code: string): Emote | undefined =>
  code.startsWith(':') && code.endsWith(':') ? EMOTES.get(code.slice(1, -1)) : undefined;
/** Texto e emojis, na ordem. Código desconhecido continua sendo texto. */
export function splitEmotes(text: string): (string | Emote)[] {
  const out: (string | Emote)[] = [];
  let from = 0;
  for (const m of text.matchAll(CODE)) {
    const e = EMOTES.get(m[1] ?? '');
    if (!e) continue;
    if (m.index > from) out.push(text.slice(from, m.index));
    out.push(e);
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
export const emotesIn = (text: string) => splitEmotes(text).filter((p) => typeof p !== 'string');
/** O mesmo texto sem desenho. Um código cortado no fim de uma prévia some. */
export const plainEmotes = (text: string) =>
  splitEmotes(text)
    .map((p) => (typeof p === 'string' ? p : p.plain))
    .join('')
    .replace(new RegExp(`:(?:${PACKS.map((p) => p.id).join('|')})(?:-[a-z0-9]{0,6})?$`), '');
/** Pacotes abertos ao passar de um nível para outro. */
export const packsBetween = (from: number, to: number) =>
  PACKS.filter((p) => p.level > from && p.level <= to);
