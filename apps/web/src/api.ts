import type {
  AchievementId,
  Gif,
  LinkKind,
  Media,
  NotificationCategory,
  Permission,
  PLAY_PARTIES,
  PLAY_STYLES,
  PlayMatch,
  Rarity,
} from '@lobby/shared';
import { keepPreviousData, QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export interface Card {
  id: string;
  handle: string;
  name: string;
  avatar: string | null;
  level: number;
  /** Quantas medalhas, de 0 a 4 (MEDALS). */
  medal: number;
  /** Assina o Passe GamePro: medalha e pacote próprios. */
  pass?: boolean;
}
/** Imagem publicada; o arquivo sai por /media/:id, que confere o acesso. */
export interface Picture {
  id: string;
  width: number;
  height: number;
}
export interface Me extends Card {
  bio: string;
  links: Partial<Record<LinkKind, string>>;
  locale: string;
  presence: string;
  gamepro_id: string | null;
  is_private: boolean;
  dm_policy: string;
  ai_enabled: boolean;
  /** Ver só publicações no próprio idioma. */
  own_language: boolean;
  /** Já usa tudo do Passe, assinando ou por liberação da GamePro: não vê indicação dele. */
  covered: boolean;
  /** Ligada pela pessoa e pela administração: só então os botões de IA aparecem. */
  ai: boolean;
  /** Chave dos GIFs; nula quando o recurso está desligado. */
  gifs: string | null;
  /** Há GIFs, mas a busca ainda não está liberada para esta conta. */
  gifsSoon: boolean;
  /** Endereço do GamePro ID, onde mora a foto. */
  identity: string;
  /** O GamePro ID aceita a foto enviada daqui. */
  photoUpload: boolean;
  /** Conversas diretas e grupos com algo por ler. */
  chats: number;
  staff_role: 'moderator' | 'admin' | 'super_admin' | null;
  xp: number;
  xpFloor: number;
  xpNext: number;
  unread: number;
  suspended_until: string | null;
  games: { gameId: string; rank: string | null; role: string | null }[];
}
export interface AiState {
  available: boolean;
  enabled: boolean;
  left: number;
  perDay: number;
}
export interface Game {
  id: string;
  name: string;
  accent: string;
  genre: string;
  /** Como as pessoas chamam o jogo; só para a busca. */
  aliases: string;
  /** Capa enviada pela administração; sem ela, vale o cenário do Lobby. */
  cover: string | null;
  modes: string[];
  ranks: string[];
  roles: string[];
  regions: string[];
  max_party: number;
  communities: number;
  players: number;
  lfg: number;
}
export interface CommunityCard {
  id: string;
  slug: string;
  name: string;
  description: string;
  game_id: string | null;
  visibility: 'public' | 'private' | 'invite';
  member_count: number;
  cover: string | null;
  status: string | null;
}
export interface CommunityPage {
  community: CommunityCard & { rules: string; permissions: Permission[]; limited: boolean; isOwner: boolean };
  channels: { id: string; name: string; slow_mode_seconds: number }[];
  roles: { id: string; name: string; permissions: string[]; position: number; is_default: boolean }[];
  members: { card: Card; role: string; roleId: string; status: string; timeout_until: string | null }[];
}
export interface TopicCard {
  id: number;
  title: string;
  excerpt: string;
  category: string;
  tags: string[];
  game_id: string | null;
  pinned: boolean;
  locked: boolean;
  solved: boolean;
  reply_count: number;
  reaction_count: number;
  last_activity_at: string;
  image: string | null;
  slug: string;
  community: string;
  author: Card;
}
export interface Reply {
  id: number;
  parent_id: number | null;
  body: string;
  deleted: boolean;
  images: Picture[];
  created_at: string;
  edited_at: string | null;
  author: Card;
}
export interface TopicPage {
  topic: {
    id: number;
    title: string;
    body: string;
    category: string;
    tags: string[];
    game_id: string | null;
    pinned: boolean;
    locked: boolean;
    solution_id: number | null;
    reply_count: number;
    created_at: string;
    edited_at: string | null;
    author: Card;
    images: Picture[];
    favorite: boolean;
  };
  replies: Reply[];
  more: boolean;
  reactions: { target_type: string; target_id: number; emoji: string; n: number; mine: boolean }[];
  poll: { options: string[]; votes: Record<string, number>; mine: number | null } | null;
  community: { slug: string; name: string; status: string | null };
  can: { reply: boolean; moderate: boolean; own: boolean };
}
export interface Message {
  id: number;
  conversation_id: string;
  client_id: string;
  body: string;
  deleted: boolean;
  reply_to: number | null;
  /** Primeira mensagem da conversa de que esta resposta faz parte. */
  thread_id: number | null;
  replies: number;
  pinned: boolean;
  created_at: string;
  edited_at: string | null;
  author: Card;
  images: Picture[];
  gif: Gif | null;
  reactions: { emoji: string; users: string[] }[];
  parent: { body: string; name: string; by?: string } | null;
  lang?: string | null;
}
export interface ChatPage {
  conversation: {
    id: string;
    kind: string;
    name: string | null;
    community: string | null;
    communityName: string | null;
    gameId: string | null;
    team: string | null;
    canSend: boolean;
    canModerate: boolean;
    others: Card[];
  };
  messages: Message[];
  more: boolean;
}
export interface PlayGame {
  gameId: string;
  rank: string | null;
  role: string | null;
  mode: string | null;
  region: string | null;
}
export interface Ready {
  style: (typeof PLAY_STYLES)[number];
  party: (typeof PLAY_PARTIES)[number];
  languages: string[];
  mic: boolean;
  note: string;
  starts_at: string;
  until: string;
  games: PlayGame[];
}
export interface MyReady extends Ready {
  visibility: 'everyone' | 'friends';
  /** Já começou, pelo relógio do servidor: o do aparelho pode estar atrasado. */
  now: boolean;
}
export interface PlayerCard extends Ready {
  card: Card;
  can_message: boolean;
  now: boolean;
  match: PlayMatch[];
}
export interface RoomCard {
  id: string;
  kind: 'room' | 'event';
  title: string;
  visibility: 'public' | 'private';
  game_id: string | null;
  provider: Media['provider'];
  synced: boolean;
  people: number;
  live: number;
  joined: boolean;
  host: Card;
}
export interface Lfg {
  id: string;
  team_id?: string | null;
  host: Card;
  game_id: string;
  mode: string | null;
  rank_min: string | null;
  region: string | null;
  language: string;
  roles_wanted: string[];
  slots: number;
  filled: number;
  starts_at: string;
  mic_required: boolean;
  title: string;
  description: string;
  status: 'open' | 'full' | 'closed' | 'completed';
  mine: string | null;
}
export interface EventCard {
  id: string;
  kind: string;
  title: string;
  description: string;
  game_id: string | null;
  community: string | null;
  community_slug: string | null;
  starts_at: string;
  ends_at: string;
  capacity: number | null;
  participant_count: number;
  canceled_at: string | null;
  cover: string | null;
  host: Card;
  joined: boolean;
}
export interface Notice {
  id: number;
  category: NotificationCategory;
  link: string;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
  actor: Card | null;
}
export interface AchievementRow {
  id: AchievementId;
  icon: string;
  rarity: Rarity;
  xp: number;
  goal: number;
  progress: number;
  unlockedAt: string | null;
}
export interface Celebration {
  id: number;
  kind: 'xp' | 'level' | 'achievement' | 'medal' | 'prize';
  payload: {
    action?: string;
    amount?: number;
    level?: number;
    /** Nível de antes da subida. */
    from?: number;
    tier?: string;
    id?: string;
    xp?: number;
    rarity?: Rarity;
    goal?: number;
    medal?: number;
    prize?: string;
  };
}

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
type Ask = () => Promise<boolean>;
let ask: Ask | undefined;
let asking: Promise<boolean> | undefined;
/** Quem mostra a verificação contra robôs se registra aqui (human.tsx). */
export const onHuman = (fn: Ask) => {
  ask = fn;
  return () => {
    ask = undefined;
  };
};
/** Várias ações ao mesmo tempo esperam a mesma verificação. */
const human = () => (asking ??= (ask?.() ?? Promise.resolve(false)).finally(() => (asking = undefined)));
let writing = 0;
/** Toda escrita em andamento acende a barra do topo (styles.css, [data-saving]); chat usa WebSocket e não passa aqui. */
function saving(step: 1 | -1) {
  writing += step;
  document.documentElement.toggleAttribute('data-saving', writing > 0);
}
export async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  if (method === 'GET') return request<T>(path, method, data);
  saving(1);
  try {
    try {
      return await request<T>(path, method, data);
    } catch (e) {
      if (!(e instanceof ApiFailure) || e.code !== 'human_required' || !(await human())) throw e;
      return await request<T>(path, method, data);
    }
  } finally {
    saving(-1);
  }
}
async function request<T>(path: string, method: string, data?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(
      path,
      method === 'GET'
        ? {}
        : data instanceof Blob
          ? { method, headers: { 'content-type': data.type }, body: data }
          : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data ?? {}) },
    );
  } catch {
    throw new ApiFailure(0, 'offline');
  }
  const json = (await res.json().catch(() => {
    // Resposta cortada no meio (rede caiu, página saindo) é falha de conexão, não uma resposta vazia.
    if (res.ok) throw new ApiFailure(0, 'offline');
    return {};
  })) as T & { error?: string };
  if (!res.ok) throw new ApiFailure(res.status, json.error ?? 'generic');
  return json;
}
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      refetchOnWindowFocus: false,
      retry: (n, e) => n < 2 && !(e instanceof ApiFailure && e.status >= 400 && e.status < 500),
    },
  },
});
/** Consulta por caminho; a chave é o próprio caminho dividido, para invalidar por prefixo. */
export const useApi = <T>(path: string | null, keep = false) =>
  useQuery({
    queryKey: path ? path.split(/[?]/) : ['off'],
    queryFn: () => api<T>(path ?? ''),
    enabled: path !== null,
    // Mantém o resultado anterior na tela enquanto o próximo chega.
    ...(keep ? { placeholderData: keepPreviousData } : {}),
  });
export function useSend<V = void, R = unknown>(fn: (v: V) => Promise<R>, refresh: string[] = []) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all(
        refresh.map((p) => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(p) })),
      ),
  });
}
export const useMe = () => useApi<{ user: Me | null }>('/api/me').data?.user ?? null;
export const useFriends = () =>
  useApi<{ friends: { card: Card; status: string; presence: string }[] }>(
    '/api/friends',
  ).data?.friends.filter((f) => f.status === 'accepted') ?? [];
export const useGames = () => useApi<{ games: Game[] }>('/api/games').data?.games ?? [];
export const signIn = (locale: string) => {
  location.href = `/auth/login?lang=${locale}&to=${encodeURIComponent(location.pathname + location.search)}`;
};

/** A conta saiu em outro lugar: recarrega para tirar da tela o que era dela. */
async function leaveIfSignedOut() {
  const { user } = await api<{ user: Me | null }>('/api/me');
  if (!user) location.reload();
}
/** WebSocket com reconexão progressiva. 4003 = perdeu o acesso: não insiste. */
export function openSocket(
  path: string,
  on: {
    event: (e: Record<string, unknown>) => void;
    /** `lost`: perdeu o acesso, não adianta insistir. */ state?: (open: boolean, lost?: boolean) => void;
  },
) {
  let ws: WebSocket | undefined,
    tries = 0,
    dead = false,
    timer = 0,
    beat = 0;
  const connect = () => {
    ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}${path}`);
    ws.onopen = () => {
      tries = 0;
      on.state?.(true);
      beat = window.setInterval(() => ws?.readyState === 1 && ws.send('ping'), 25_000);
    };
    ws.onmessage = (m) => {
      if (m.data !== 'pong') on.event(JSON.parse(m.data as string) as Record<string, unknown>);
    };
    ws.onclose = (e) => {
      clearInterval(beat);
      if (dead) return;
      const lost = e.code === 4003;
      // 4001: o servidor pediu para conferir a sessão. 3ª falha seguida: pode ter acabado com o aparelho fora do ar.
      if (e.code === 4001 || tries === 3) void leaveIfSignedOut().catch(() => {});
      on.state?.(false, lost);
      if (!lost)
        timer = window.setTimeout(
          connect,
          Math.min(30_000, 800 * 2 ** tries++) * (0.7 + Math.random() * 0.6),
        );
    };
  };
  connect();
  return {
    send: (s: string) => ws?.readyState === 1 && ws.send(s),
    close: () => {
      dead = true;
      clearTimeout(timer);
      clearInterval(beat);
      ws?.close();
    },
  };
}
