/**
 * Indicações do Passe GamePro dentro do Lobby: qual assunto combina com a conversa e para onde o link leva.
 * As promessas são só as que estão nas páginas de venda de gamepro.gg.
 */
import type { LOCALES } from './index';

type Locale = (typeof LOCALES)[number];
export type PassProduct = 'insights' | 'academy' | 'times';

/** Páginas de venda em cada idioma (gamepro.gg/llms.txt, 02/01/2027). */
const PAGES: Record<PassProduct, Record<Locale, string>> = {
  insights: {
    'pt-BR': 'pt-br/analise-cs2',
    'pt-PT': 'pt-pt/analise-cs2',
    en: 'en/cs2-analytics',
    es: 'es/analisis-cs2',
    fr: 'fr/analyse-cs2',
  },
  academy: {
    'pt-BR': 'pt-br/treinamento-cs2',
    'pt-PT': 'pt-pt/treino-cs2',
    en: 'en/cs2-training',
    es: 'es/entrenamiento-cs2',
    fr: 'fr/entrainement-cs2',
  },
  times: {
    'pt-BR': 'pt-br/equipes-cs2',
    'pt-PT': 'pt-pt/equipas-cs2',
    en: 'en/cs2-teams',
    es: 'es/equipos-cs2',
    fr: 'fr/equipes-cs2',
  },
};

interface Subject {
  product: PassProduct;
  /** Serve para quem joga qualquer jogo. Os outros só aparecem em CS2. */
  any?: true;
  /** Começo das palavras, sem acento, nos cinco idiomas. */
  words: string;
}
/** A ordem desempata: o primeiro assunto que casar com a conversa vence. */
export const PASS_SUBJECTS = {
  team: {
    product: 'times',
    words:
      'igl|scrim|lineup de time|campeonato|torneio|tournament|torneo|tournoi|championship|meu time|nosso time|montar time|time fixo|minha equipa|equipa fixa|my team|our team|mi equipo|nuestro equipo|mon equipe|notre equipe|recrut|reclut|recruit|tatica|tactic|estrategia|strateg',
  },
  demos: {
    product: 'insights',
    words:
      'demo|replay|estatistic|statist|stats|kast|adr|k/d|kd|analis|analys|analyz|meus erros|my mistakes|mis errores|mes erreurs|clutch',
  },
  utility: {
    product: 'academy',
    words:
      'smoke|flash|molotov|granada|grenade|utilit|lineup|fumaca|bang|incendiaria|humo|fumigene|pixel|one.?way',
  },
  aim: {
    product: 'academy',
    words:
      'mira|aim|spray|recoil|recuo|recul|crosshair placement|punteria|visee|headshot|hs|tracking|flick|aquec|warm.?up|calent|echauff|deathmatch|dm',
  },
  setup: {
    product: 'academy',
    words: 'sensi|dpi|crosshair|config|resoluc|resolut|viewmodel|mouse|rato|raton|souris|fps|hz',
  },
  maps: {
    product: 'academy',
    words:
      'mirage|inferno|dust|nuke|ancient|anubis|overpass|vertigo|cache|cobblestone|mapa|map|carte|posicion|position|callout|bombsite|retake|bomb',
  },
  economy: { product: 'academy', words: 'econom|eco|force.?buy|forca|full.?buy|compra|awp|achat' },
  rank: {
    product: 'academy',
    words:
      'rank|elo|premier|faceit|gamers? club|patente|subir|level|nivel|niveau|rating|upar|climb|monter|solo.?q|matchmaking',
  },
  mindset: {
    product: 'academy',
    any: true,
    words:
      'tilt|mental|foco|focus|disciplin|motiva|concentr|toxic|rotina|routine|rutina|pressao|pressure|presion|pression',
  },
  creator: {
    product: 'academy',
    any: true,
    words:
      'stream|youtube|tiktok|twitch|capcut|edicao de video|edit(ar|ing) (de )?video|criador de conteudo|content creator|creador de contenido|createur de contenu',
  },
} as const satisfies Record<string, Subject>;
export type PassSubject = keyof typeof PASS_SUBJECTS;
export const PASS_KEYS = Object.keys(PASS_SUBJECTS) as [PassSubject, ...PassSubject[]];
/** Em CS2 sem assunto claro, estas se revezam. */
const ROTATION: readonly PassSubject[] = ['demos', 'rank', 'team', 'utility', 'aim'];

/** Siglas e palavras curtas casam inteiras: "mira" não pode sair de "miragem", nem "map" de "maple". */
const MATCH = Object.fromEntries(
  PASS_KEYS.map((k) => [
    k,
    new RegExp(
      `(?<![\\p{L}\\p{N}])(?:${PASS_SUBJECTS[k].words
        .split(/\|(?![^(]*\))/)
        .map((w) => (w.length < 6 ? `(?:${w})s?(?![\\p{L}\\p{N}])` : w))
        .join('|')})`,
      'u',
    ),
  ]),
) as Record<PassSubject, RegExp>;

/** Conversa de sofrimento não é lugar de oferta: aí o robô fica quieto. */
const QUIET =
  /(?<![\p{L}\p{N}])(suicid|depress|deprim|ansied|anxi|angoiss|luto(?![\p{L}])|falec|deces|deuil|grief|funeral|velorio|cancer|hospital|abus|self.?harm|me cortar)/u;

/**
 * O que indicar nesta conversa, ou nada. Com vários textos, o primeiro que tiver assunto manda. `seed` muda a indicação de um lugar para outro quando o assunto é aberto.
 */
export function passFor(game: string | null, text: string | readonly string[], seed = 0): PassSubject | null {
  const texts = (typeof text === 'string' ? [text] : text).map((x) =>
    x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(),
  );
  if (texts.some((x) => QUIET.test(x))) return null;
  const cs2 = game === 'cs2';
  const fits = (k: PassSubject) => cs2 || 'any' in PASS_SUBJECTS[k];
  for (const x of texts) {
    const found = PASS_KEYS.find((k) => fits(k) && MATCH[k].test(x));
    if (found) return found;
  }
  return cs2 ? (ROTATION[Math.abs(Math.trunc(seed)) % ROTATION.length] ?? null) : null;
}

/** A pessoa falou de CS2 sem estar numa área de CS2 (pergunta para a IA). */
export const saysCs2 = (text: string) =>
  /(?<![\p{L}\p{N}])(cs ?2|cs|csgo|counter.?strike)(?![\p{L}\p{N}])/iu.test(text);

/** Página de venda no idioma da pessoa, marcada com o lugar do Lobby e o assunto. */
export function passUrl(subject: PassSubject, locale: Locale, place: string): string {
  const { product } = PASS_SUBJECTS[subject];
  const q = new URLSearchParams({
    utm_source: 'gamepro_lobby',
    utm_medium: 'app',
    utm_campaign: `passe_${product}`,
    utm_content: `${place}_${subject}_${locale.toLowerCase()}`,
  });
  return `https://gamepro.gg/${PAGES[product][locale]}/?${q}`;
}

/** Tela de planos, para o que é do Passe inteiro e não de um produto. */
export const passPlans = (locale: Locale, place: string) =>
  `https://id.gamepro.gg/subscribe?${new URLSearchParams({
    lang: locale,
    utm_source: 'gamepro_lobby',
    utm_medium: 'app',
    utm_campaign: 'passe',
    utm_content: `${place}_${locale.toLowerCase()}`,
  })}`;
