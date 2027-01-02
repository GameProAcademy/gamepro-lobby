import { MEDALS, tierForLevel, type Rarity } from '@lobby/shared';
import {
  CalendarCheck,
  Castle,
  Compass,
  Crosshair,
  Crown,
  Footprints,
  HandHeart,
  MessageCircle,
  MessagesSquare,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { use, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, useApi, type Celebration } from './api';
import { NewPacks } from './emotes';
import { Planet } from './prize';
import { Medal, PassMedal } from './ui';
import { catalog, hasKey, LocaleContext, translate, useT } from './i18n';

const ICONS = {
  footprints: Footprints,
  users: Users,
  message: MessageCircle,
  messages: MessagesSquare,
  castle: Castle,
  hand: HandHeart,
  crosshair: Crosshair,
  calendar: CalendarCheck,
  compass: Compass,
  shield: Shield,
  crown: Crown,
};
export const RARITY: Record<Rarity, string> = {
  common: '#a3b0a3',
  rare: '#5cc8ee',
  epic: '#b78bff',
  legendary: '#ffd166',
  mythic: '#a4ee65',
};
const BY_ID: Record<string, keyof typeof ICONS> = {
  first_step: 'footprints',
  social_player: 'users',
  first_topic: 'message',
  talker: 'messages',
  community_builder: 'castle',
  helpful_player: 'hand',
  team_finder: 'crosshair',
  event_hunter: 'calendar',
  game_explorer: 'compass',
  veteran: 'shield',
  founding_member: 'crown',
};

export function Badge({
  id,
  rarity,
  size = 56,
  locked,
  color: tint,
}: {
  id: string;
  rarity: Rarity;
  size?: number;
  locked?: boolean;
  color?: string;
}) {
  const Icon = ICONS[BY_ID[id] ?? 'shield'];
  const color = locked ? 'var(--color-line)' : (tint ?? RARITY[rarity]);
  return (
    <span
      className="hex relative grid shrink-0 place-items-center overflow-hidden"
      style={{ width: size, height: size * 1.08, background: color }}
    >
      <span
        className="hex grid place-items-center"
        style={{
          width: size - 5,
          height: (size - 5) * 1.08,
          color: locked ? 'var(--color-dim)' : color,
          background: 'linear-gradient(160deg, var(--color-raise), var(--color-ink))',
        }}
      >
        <Icon size={size * 0.44} strokeWidth={1.7} />
      </span>
    </span>
  );
}
export function useAchievementText() {
  const { locale } = use(LocaleContext);
  // A meta pode ter sido mudada pela administração: o número do texto acompanha.
  return (id: string, goal?: number | null) => {
    const [name = id, about = ''] = (hasKey(id) ? translate(locale, id) : (catalog[id]?.[2] ?? id)).split(
      '|',
    );
    return [name, goal ? about.replace(/\d+/, String(goal)) : about] as const;
  };
}

/** Fila de popups: um por vez, no centro do cabeçalho (nunca sobre botões da página), sem roubar o foco, fechável, e cada evento aparece uma única vez. */
export function Celebrations() {
  const t = useT();
  const words = useAchievementText();
  const { data } = useApi<{ items: Celebration[] }>('/api/celebrations');
  const [done, setDone] = useState<number[]>([]);
  const [paused, setPaused] = useState(false);
  // Conquista e nível primeiro; o XP avulso só aparece se não veio nada maior junto.
  const [known, setKnown] = useState<Celebration[]>([]);
  const items = data?.items;
  useEffect(() => {
    if (items?.length) setKnown((k) => [...k, ...items.filter((c) => !k.some((x) => x.id === c.id))]);
  }, [items]);
  const queue = known.filter((c) => !done.includes(c.id));
  const big = queue.filter((c) => c.kind !== 'xp');
  const now = big[0] ?? queue[0];
  const id = now?.id;
  const kind = now?.kind;

  const dismiss = (c: number) => setDone((d) => [...d, c]);
  // Marca como visto assim que aparece: recarregar a página não repete a comemoração.
  useEffect(() => {
    if (id === undefined) return;
    const timer = setTimeout(() => void api(`/api/celebrations/${id}/seen`, 'POST').catch(() => {}), 600);
    return () => clearTimeout(timer);
  }, [id]);
  useEffect(() => {
    if (id === undefined || paused) return;
    const timer = setTimeout(() => dismiss(id), kind === 'xp' ? 3500 : 8000);
    return () => clearTimeout(timer);
  }, [id, kind, paused]);
  if (!now) return null;

  const p = now.payload;
  const tier = tierForLevel(p.level ?? 1);
  const medal = now.kind === 'medal' ? MEDALS[(p.medal ?? 1) - 1] : undefined;
  const [name, about] =
    now.kind === 'achievement'
      ? words(p.id ?? '', p.goal)
      : now.kind === 'level'
        ? [`${t('level')} ${p.level}`, t(`t_${tier.id}`)]
        : medal
          ? [t(`m_${medal.id}`), t(`m_${medal.id}_how`)]
          : now.kind === 'prize'
            ? p.prize === 'pass'
              ? [t('passPrize'), t('passPrizeBody')]
              : [t('booksTitle'), t('booksBody')]
            : ['', ''];
  const color =
    now.kind === 'achievement' && p.rarity !== 'common'
      ? RARITY[p.rarity ?? 'common']
      : now.kind === 'level' && tier.id !== 'rookie'
        ? tier.color
        : (medal?.color ?? (now.kind === 'prize' && p.prize !== 'pass' ? '#a78bfa' : '#a4ee65'));
  const heading = t(
    now.kind === 'achievement'
      ? 'popAchievement'
      : now.kind === 'level'
        ? 'popLevel'
        : medal
          ? 'popMedal'
          : now.kind === 'prize'
            ? 'popPrize'
            : 'popXp',
  ).replace('{n}', String(p.amount ?? 0));
  const reason = `x_${p.action}`;
  return (
    <section
      key={now.id}
      role="status"
      aria-live="polite"
      data-testid="celebration"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="rise sheen fixed inset-x-0 top-2 z-40 mx-auto flex w-[min(27rem,calc(100vw-1.5rem))] rounded-xl border bg-panel items-center gap-4 overflow-hidden p-4 pr-12"
      style={{ borderColor: color, boxShadow: `0 18px 60px -18px ${color}` }}
    >
      {now.kind === 'achievement' && <Badge id={p.id ?? ''} rarity={p.rarity ?? 'common'} color={color} />}
      {medal && <Medal n={p.medal ?? 1} size={52} />}
      {now.kind === 'prize' && (p.prize === 'pass' ? <PassMedal size={56} /> : <Planet size={60} />)}
      {now.kind === 'level' && (
        <span
          className="hex grid h-[60px] w-14 shrink-0 place-items-center font-display text-xl font-bold text-ink"
          style={{ background: color }}
        >
          {p.level}
        </span>
      )}
      <div className="min-w-0">
        <p className="font-display font-semibold text-lime">{heading}</p>
        {name && <p className="mt-0.5 font-medium">{name}</p>}
        <p className="text-sm text-dim">
          {about || (hasKey(reason) ? t(reason) : '')}
          {now.kind === 'achievement' && !!p.xp && (
            <span className="ml-2 font-medium whitespace-nowrap text-lime">+{p.xp} XP</span>
          )}
        </p>
        {now.kind === 'prize' && (
          <Link
            to="/progress/emotes"
            className="mt-1.5 inline-block font-medium text-lime hover:underline"
            onClick={() => dismiss(now.id)}
          >
            {t('booksSee')}
          </Link>
        )}
        {now.kind === 'level' && <NewPacks from={p.from ?? (p.level ?? 1) - 1} to={p.level ?? 1} />}
      </div>
      <button
        className="icon-btn absolute top-1 right-1"
        aria-label={t('close')}
        onClick={() => dismiss(now.id)}
      >
        <X size={18} />
      </button>
    </section>
  );
}
