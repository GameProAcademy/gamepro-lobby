import { z } from 'zod';
import { emoteOf } from './emotes';
import { gif } from './gif';

export const LOCALES = ['pt-BR', 'pt-PT', 'en', 'es', 'fr'] as const;
export type Locale = (typeof LOCALES)[number];

/** Escolhe um dos 5 idiomas GamePro a partir de uma lista de preferências (Accept-Language/navigator). */
export function pickLocale(prefs: readonly string[]): Locale {
  for (const raw of prefs) {
    const tag = raw.trim().toLowerCase();
    const exact = LOCALES.find((l) => l.toLowerCase() === tag);
    if (exact) return exact;
    const base = tag.split('-')[0];
    if (base === 'pt') return 'pt-BR';
    const same = LOCALES.find((l) => l === base);
    if (same) return same;
  }
  return 'en';
}

// ───────────── Permissões de comunidade
export const PERMISSIONS = [
  'publish',
  'reply',
  'manage_channels',
  'manage_members',
  'moderate',
  'manage_invites',
  'manage_events',
  'edit_community',
  'administer',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

// ───────────── XP: única fonte das regras (o servidor concede; a tela só mostra)
export interface XpRule {
  xp: number;
  /** Máximo de concessões por dia (UTC). */
  daily: number;
  /** Intervalo mínimo entre concessões da mesma ação, em segundos. */
  cooldown: number;
}
export const XP_RULES = {
  profile_completed: { xp: 100, daily: 1, cooldown: 0 },
  community_joined: { xp: 15, daily: 3, cooldown: 0 },
  community_created: { xp: 50, daily: 1, cooldown: 0 },
  topic_created: { xp: 30, daily: 3, cooldown: 300 },
  reply_created: { xp: 10, daily: 15, cooldown: 30 },
  chat_active: { xp: 5, daily: 1, cooldown: 0 },
  reaction_received: { xp: 3, daily: 20, cooldown: 0 },
  solution_given: { xp: 50, daily: 5, cooldown: 0 },
  event_joined: { xp: 20, daily: 3, cooldown: 0 },
  lfg_completed: { xp: 40, daily: 3, cooldown: 0 },
} as const satisfies Record<string, XpRule>;
export type XpAction = keyof typeof XP_RULES;

/** XP total para chegar ao nível n: 0, 100, 300, 600, 1000… */
export const xpForLevel = (level: number): number => 50 * level * (level - 1);
export const levelForXp = (xp: number): number => Math.floor((1 + Math.sqrt(1 + xp / 12.5)) / 2);

export const TIERS = [
  { id: 'rookie', from: 1, color: '#9aa79a' },
  { id: 'scout', from: 5, color: '#7fc8a9' },
  { id: 'striker', from: 10, color: '#5cc8ee' },
  { id: 'vanguard', from: 16, color: '#6f9bff' },
  { id: 'elite', from: 23, color: '#a98bff' },
  { id: 'champion', from: 31, color: '#f28fd0' },
  { id: 'master', from: 40, color: '#ff9b61' },
  { id: 'titan', from: 50, color: '#ffd166' },
  { id: 'legend', from: 60, color: '#a4ee65' },
] as const;
export type TierId = (typeof TIERS)[number]['id'];
export const tierForLevel = (level: number) => TIERS.findLast((t) => level >= t.from) ?? TIERS[0];

// ───────────── Conquistas: critério = contador do servidor >= meta
export type Metric =
  | 'profile'
  | 'communities'
  | 'topics'
  | 'replies'
  | 'owned_members'
  | 'solutions'
  | 'lfg_completed'
  | 'events'
  | 'level'
  | 'games'
  | 'founder';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
export interface Achievement {
  id: string;
  icon: string;
  category: 'identity' | 'social' | 'forum' | 'play' | 'progress';
  rarity: Rarity;
  xp: number;
  metric: Metric;
  goal: number;
}
export const ACHIEVEMENTS = [
  {
    id: 'first_step',
    icon: 'footprints',
    category: 'identity',
    rarity: 'common',
    xp: 25,
    metric: 'profile',
    goal: 1,
  },
  {
    id: 'social_player',
    icon: 'users',
    category: 'social',
    rarity: 'common',
    xp: 25,
    metric: 'communities',
    goal: 1,
  },
  {
    id: 'first_topic',
    icon: 'message',
    category: 'forum',
    rarity: 'common',
    xp: 25,
    metric: 'topics',
    goal: 1,
  },
  { id: 'talker', icon: 'messages', category: 'forum', rarity: 'rare', xp: 50, metric: 'replies', goal: 25 },
  {
    id: 'community_builder',
    icon: 'castle',
    category: 'social',
    rarity: 'epic',
    xp: 150,
    metric: 'owned_members',
    goal: 25,
  },
  {
    id: 'helpful_player',
    icon: 'hand',
    category: 'forum',
    rarity: 'rare',
    xp: 75,
    metric: 'solutions',
    goal: 3,
  },
  {
    id: 'team_finder',
    icon: 'crosshair',
    category: 'play',
    rarity: 'rare',
    xp: 50,
    metric: 'lfg_completed',
    goal: 1,
  },
  {
    id: 'event_hunter',
    icon: 'calendar',
    category: 'play',
    rarity: 'rare',
    xp: 50,
    metric: 'events',
    goal: 5,
  },
  {
    id: 'game_explorer',
    icon: 'compass',
    category: 'social',
    rarity: 'rare',
    xp: 50,
    metric: 'games',
    goal: 3,
  },
  {
    id: 'veteran',
    icon: 'shield',
    category: 'progress',
    rarity: 'legendary',
    xp: 250,
    metric: 'level',
    goal: 20,
  },
  {
    id: 'founding_member',
    icon: 'crown',
    category: 'identity',
    rarity: 'mythic',
    xp: 100,
    metric: 'founder',
    goal: 1,
  },
] as const satisfies readonly Achievement[];
// ───────────── Medalhas: parte das conquistas já ganhas. Uma medalha ganha não se perde.
export const MEDALS = [
  { id: 'bronze', color: '#d08a4e', shade: '#7d4a22' },
  { id: 'silver', color: '#cfd8dc', shade: '#75828a' },
  { id: 'gold', color: '#ffd166', shade: '#a87413' },
  { id: 'diamond', color: '#7fe7ff', shade: '#2787a8' },
] as const;
/** Quantas medalhas valem estas conquistas (0 a 4): mais da metade, 70%, 85% e todas. */
export function medalsFor(won: number, total: number): number {
  const share = total > 0 ? won / total : 0;
  return share >= 1 ? 4 : share >= 0.85 ? 3 : share >= 0.7 ? 2 : share > 0.5 ? 1 : 0;
}
/** Membro Fundador só conta para quem o tem: ele tem prazo para acabar, e quem chega depois não pode sair perdendo. */
export const countsForMedal = (id: string, have: ReadonlySet<string>) =>
  id !== 'founding_member' || have.has(id);

/** Prêmio por metade das conquistas: 30 dias grátis no Buks Space. Conta como a medalha conta. */
export const BOOKS_URL = 'https://buks.space/ativar/';
export function booksPrize(list: readonly { id: string; active: boolean }[], have: ReadonlySet<string>) {
  const goals = list.filter((a) => a.active && countsForMedal(a.id, have));
  const won = goals.filter((a) => have.has(a.id)).length;
  const need = Math.max(1, Math.ceil(goals.length / 2));
  return { won, need, open: won >= need };
}

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];

export const REACTIONS = ['🔥', '👏', '😂', '❤️', '🎯', '👀'] as const;
export const NOTIFICATION_CATEGORIES = [
  'mention',
  'reply',
  'reaction',
  'friend',
  'invite',
  'event',
  'lfg',
  'message',
  'moderation',
  'watch',
  'achievement',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
// ───────────── Busca geral
export const SEARCH_TYPES = [
  'communities',
  'topics',
  'replies',
  'players',
  'lfg',
  'events',
  'games',
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];
export const SEARCH = { min: 2, max: 60, preview: 4, page: 20 } as const;

// ───────────── Jogar Junto
export const PLAY_STYLES = ['any', 'casual', 'competitive'] as const;
export const PLAY_PARTIES = ['any', 'duo', 'team'] as const;
/** Motivos de compatibilidade, na ordem em que aparecem no cartão. */
export const PLAY_MATCHES = ['game', 'rank', 'region', 'language', 'style', 'mode', 'role'] as const;
export type PlayMatch = (typeof PLAY_MATCHES)[number];
/** Disponibilidade nunca fica ligada sozinha: no máximo 12 h por vez, marcada com até 7 dias. */
export const AVAILABILITY = { maxHours: 12, aheadDays: 7 } as const;
export const TEAM = { max: 10, open: 5, invites: 20 } as const;
/** Sala sem ninguém mexendo por esse tempo some da lista e fecha. */
export const ROOM = { idleHours: 12, open: 3, people: 100 } as const;

export const TOPIC_CATEGORIES = ['general', 'guides', 'questions', 'news', 'showcase'] as const;
export const EVENT_KINDS = [
  'community',
  'tournament',
  'training',
  'meetup',
  'session',
  'watch_party',
] as const;
export const REPORT_REASONS = [
  'spam',
  'harassment',
  'hate',
  'cheating',
  'sexual',
  'illegal',
  'other',
] as const;

/** Teto total bem abaixo dos 10 GB gratuitos do R2, que são da conta inteira e divididos com outros produtos. */
export const IMAGES = {
  maxBytes: 1_500_000,
  maxSide: 4096,
  perPost: 4,
  perDay: 40,
  perUserBytes: 100_000_000,
  totalBytes: 2_000_000_000,
} as const;

/**
 * GamePro AI. A Cloudflare dá 10.000 neurons por dia à conta inteira; acima disso, falha no plano gratuito e cobra no
 * pago. O teto fica abaixo para nunca gerar cobrança, com sobra para os outros produtos.
 */
export const AI = { dailyNeurons: 8000, perUserDay: 20 } as const;
export const AI_VERDICTS = ['likely_violation', 'unclear', 'likely_ok'] as const;

export { noticeKey, NOTICES, noticeText, type NoticeKey } from './notices';
export { mediaPage, parseMedia, type Media } from './media';

// ───────────── Entradas validadas
const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const images = z.array(z.uuid()).max(IMAGES.perPost).default([]);
/** Contas em outros serviços: só o nome é da pessoa; o endereço é sempre nosso. Discord não tem página pública. */
export const LINK_KINDS = [
  'discord',
  'steam',
  'faceit',
  'twitch',
  'youtube',
  'kick',
  'x',
  'instagram',
] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export function linkUrl(kind: LinkKind, name: string): string | null {
  const n = encodeURIComponent(name);
  switch (kind) {
    case 'discord':
      return null;
    case 'steam':
      return `https://steamcommunity.com/${/^\d{17}$/.test(name) ? 'profiles' : 'id'}/${n}`;
    case 'faceit':
      return `https://www.faceit.com/en/players/${n}`;
    case 'twitch':
      return `https://www.twitch.tv/${n}`;
    case 'youtube':
      return `https://www.youtube.com/@${n}`;
    case 'kick':
      return `https://kick.com/${n}`;
    case 'x':
      return `https://x.com/${n}`;
    case 'instagram':
      return `https://www.instagram.com/${n}`;
  }
}

export const input = {
  profile: z
    .object({
      displayName: text(1, 60),
      handle: z.string().regex(/^[a-z0-9_]{3,24}$/),
      bio: z.string().trim().max(500),
      locale: z.enum(LOCALES),
      presence: z.enum(['online', 'away', 'busy', 'invisible']),
      isPrivate: z.boolean(),
      dmPolicy: z.enum(['everyone', 'friends', 'nobody']),
      aiEnabled: z.boolean(),
      ownLanguage: z.boolean(),
      links: z.partialRecord(z.enum(LINK_KINDS), z.string().regex(/^[\w.#-]{2,40}$/)),
      games: z
        .array(
          z.object({
            gameId: z.string().max(40),
            rank: z.string().max(40).nullish(),
            role: z.string().max(40).nullish(),
          }),
        )
        .max(20),
    })
    .partial(),
  community: z.object({
    name: text(3, 60),
    description: z.string().trim().max(1000).default(''),
    rules: z.string().trim().max(4000).default(''),
    gameId: z.string().max(40).nullish(),
    visibility: z.enum(['public', 'private', 'invite']).default('public'),
    cover: z.uuid().nullish(),
  }),
  // Sem .partial() do schema acima: os valores padrão entrariam no lugar do que não foi enviado.
  communityEdit: z
    .object({
      name: text(3, 60),
      description: z.string().trim().max(1000),
      rules: z.string().trim().max(4000),
      visibility: z.enum(['public', 'private', 'invite']),
      cover: z.uuid().nullable(),
    })
    .partial(),
  role: z.object({ name: text(1, 40), permissions: z.array(z.enum(PERMISSIONS)) }),
  channel: z.object({ name: text(1, 60), slowModeSeconds: z.number().int().min(0).max(21600).default(0) }),
  topic: z.object({
    communityId: z.uuid(),
    title: text(5, 140),
    body: text(1, 20000),
    category: z.enum(TOPIC_CATEGORIES).default('general'),
    tags: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[\p{L}\p{N}-]{2,24}$/u),
      )
      .max(5)
      .default([]),
    poll: z.array(text(1, 80)).min(2).max(8).optional(),
    images,
  }),
  reply: z.object({ body: text(1, 10000), parentId: z.number().int().positive().nullish(), images }),
  message: z
    .object({
      clientId: z.uuid(),
      body: z.string().trim().max(4000),
      replyTo: z.number().int().positive().nullish(),
      images,
      gif: gif.nullish(),
    })
    .refine((m) => m.body || m.images.length || m.gif),
  /** Emoji comum ou de pacote. Figurinha é grande demais para reação. */
  react: z.object({
    emoji: z.union([z.enum(REACTIONS), z.string().refine((e) => Boolean(emoteOf(e)?.face))]),
  }),
  lfg: z.object({
    gameId: z.string().max(40),
    title: text(3, 100),
    description: z.string().trim().max(1000).default(''),
    mode: z.string().max(40).nullish(),
    rankMin: z.string().max(40).nullish(),
    rankMax: z.string().max(40).nullish(),
    region: z.string().max(20).nullish(),
    language: z.enum(LOCALES),
    roles: z.array(z.string().max(40)).max(10).default([]),
    slots: z.number().int().min(1).max(99),
    startsAt: z.iso.datetime(),
    durationMinutes: z.number().int().min(15).max(720).default(60),
    micRequired: z.boolean().default(false),
    /** Vaga de uma equipe: quem for aceito entra nela. */
    teamId: z.uuid().nullish(),
  }),
  availability: z.object({
    games: z
      .array(
        z.object({
          gameId: z.string().max(40),
          rank: z.string().max(40).nullish(),
          role: z.string().max(40).nullish(),
          mode: z.string().max(40).nullish(),
          region: z.string().max(20).nullish(),
        }),
      )
      .min(1)
      .max(10),
    style: z.enum(PLAY_STYLES).default('any'),
    party: z.enum(PLAY_PARTIES).default('any'),
    languages: z.array(z.enum(LOCALES)).max(5).default([]),
    mic: z.boolean().default(false),
    note: z.string().trim().max(200).default(''),
    visibility: z.enum(['everyone', 'friends']).default('everyone'),
    /** Vazio = agora. */
    startsAt: z.iso.datetime().nullish(),
    hours: z.number().int().min(1).max(AVAILABILITY.maxHours),
  }),
  team: z.object({
    name: text(3, 60),
    gameId: z.string().max(40),
    size: z.number().int().min(2).max(TEAM.max),
    roles: z.array(z.string().max(40)).max(10).default([]),
    note: z.string().trim().max(300).default(''),
    invite: z.array(z.uuid()).max(TEAM.max).default([]),
  }),
  teamEdit: z
    .object({
      name: text(3, 60),
      size: z.number().int().min(2).max(TEAM.max),
      roles: z.array(z.string().max(40)).max(10),
      note: z.string().trim().max(300),
    })
    .partial(),
  room: z.object({
    name: text(1, 60),
    media: z.string().max(300),
    visibility: z.enum(['public', 'private']).default('public'),
    gameId: z.string().max(40).nullish(),
  }),
  event: z.object({
    communityId: z.uuid().nullish(),
    gameId: z.string().max(40).nullish(),
    kind: z.enum(EVENT_KINDS),
    title: text(3, 100),
    description: z.string().trim().max(4000).default(''),
    /** Uma por data. Quem repete toda semana manda as datas prontas, no fuso da pessoa (horário de verão incluso). */
    dates: z
      .array(z.object({ startsAt: z.iso.datetime(), endsAt: z.iso.datetime() }))
      .min(1)
      .max(8),
    /** Endereço do vídeo ou canal; obrigatório em "assistir juntos". */
    media: z.string().max(300).nullish(),
    capacity: z.number().int().min(2).max(10000).nullish(),
    cover: z.uuid().nullish(),
  }),
  eventEdit: z
    .object({
      title: text(3, 100),
      description: z.string().trim().max(4000),
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
      capacity: z.number().int().min(2).max(10000).nullable(),
      cover: z.uuid().nullable(),
    })
    .partial(),
  aiDraft: z.object({ kind: z.enum(['topic', 'event', 'lfg']), notes: text(10, 3000) }),
  /** `community`: só o que há nela. */
  aiAsk: z.object({ question: text(5, 300), community: z.string().max(40).nullish() }),
  aiPlayers: z.object({ want: text(5, 300) }),
  pushDevice: z.object({
    endpoint: z.url().max(1000),
    keys: z.object({
      p256dh: z.string().regex(/^[\w-]{87}$/),
      auth: z.string().regex(/^[\w-]{22}$/),
    }),
  }),
  report: z.object({
    targetType: z.enum(['user', 'topic', 'reply', 'message', 'community', 'lfg', 'event', 'room']),
    targetId: z.string().min(1).max(64),
    reason: z.enum(REPORT_REASONS),
    details: z.string().trim().max(1000).default(''),
  }),
};

export * from './avatar';
export * from './emotes';
export * from './pass';
export * from './gif';
