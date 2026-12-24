import { TIERS, tierForLevel, levelForXp } from '@lobby/shared';
import { Navigate, useParams } from 'react-router';
import { ProgressHelp } from '../ai';
import { signIn, useApi, useMe, type AchievementRow } from '../api';
import { Badge, RARITY, useAchievementText } from '../celebrate';
import { LocaleContext, useDates, useT, type Key } from '../i18n';
import { CommunityRank, RankList } from '../rank';
import { Areas, Avatar, Empty, Head, Load, PageHead, XpBar } from '../ui';
import { use, useState } from 'react';

interface ProgressData {
  stats: {
    rank: number;
    people: number;
    communities: number;
    topics: number;
    replies: number;
    solutions: number;
    matches: number;
    events: number;
  };
  rules: Record<string, { xp: number; daily: number }>;
  achievements: AchievementRow[];
  history: { id: number; action: string; amount: number; created_at: string }[];
}
const STATS = ['communities', 'topics', 'replies', 'solutions', 'matches', 'events'] as const;

/** Meu Progresso: nível, conquistas, ranking e extrato no mesmo lugar. */
export function Progress() {
  const { area = '' } = useParams();
  const t = useT();
  const me = useMe();
  const { locale } = use(LocaleContext);
  const { num } = useDates();
  const [board, setBoard] = useState<'rankPlayers' | 'rankCommunities'>('rankPlayers');
  const q = useApi<ProgressData>(me ? '/api/progress' : null);
  if (!me)
    return (
      <>
        <PageHead title={t('myProgress')} />
        <Empty text={t('needSignIn')}>
          <button className="btn-main" onClick={() => signIn(locale)}>
            {t('signIn')}
          </button>
        </Empty>
      </>
    );
  if (area && !['achievements', 'ranking', 'history'].includes(area))
    return <Navigate to="/progress" replace />;
  const level = levelForXp(me.xp);
  const tier = tierForLevel(level);
  return (
    <>
      <PageHead title={t('myProgress')} />
      <section
        className="panel relative mb-6 overflow-hidden p-5 sm:p-8"
        style={{ backgroundImage: `linear-gradient(105deg, ${tier.color}2e, transparent 58%)` }}
      >
        <div className="flex flex-wrap items-center gap-x-7 gap-y-5">
          <Avatar user={me} size={104} />
          <div className="min-w-60 flex-1">
            <p className="font-display text-2xl font-semibold" style={{ color: tier.color }}>
              {t(`t_${tier.id}`)}
            </p>
            <div className="mt-2 max-w-2xl">
              <XpBar xp={me.xp} />
            </div>
            <p className="mt-2 text-dim">
              {num(me.xpNext - me.xp)} {t('xpToNext')}
            </p>
          </div>
          {q.data && (
            <p className="text-right max-sm:text-left">
              <span className="block font-display text-4xl font-bold tabular-nums">
                #{num(q.data.stats.rank)}
              </span>
              <span className="text-dim">
                {t('rankOf')} {num(q.data.stats.people)}
              </span>
            </p>
          )}
        </div>
      </section>
      <Areas
        label={t('myProgress')}
        list={[
          { to: '/progress', key: 'overview' },
          { to: '/progress/achievements', key: 'achievements' },
          { to: '/progress/ranking', key: 'ranking' },
          { to: '/progress/history', key: 'history' },
        ]}
      />
      {area === 'ranking' ? (
        <div className="max-w-5xl">
          <div role="group" aria-label={t('ranking')} className="mb-5 flex flex-wrap gap-2">
            {(['rankPlayers', 'rankCommunities'] as const).map((k) => (
              <button
                key={k}
                aria-pressed={board === k}
                className={`btn-soft ${board === k ? 'border-lime/60 text-lime' : ''}`}
                onClick={() => setBoard(k)}
              >
                {t(k)}
              </button>
            ))}
          </div>
          {board === 'rankPlayers' ? <RankList /> : <CommunityRank />}
        </div>
      ) : (
        <Load q={q}>
          {(d) =>
            area === 'achievements' ? (
              <Achievements list={d.achievements} />
            ) : area === 'history' ? (
              <History d={d} />
            ) : (
              <Overview d={d} level={level} />
            )
          }
        </Load>
      )}
    </>
  );
}

function Overview({ d, level }: { d: ProgressData; level: number }) {
  const t = useT();
  const me = useMe();
  const { num } = useDates();
  const near = d.achievements
    .filter((a) => !a.unlockedAt)
    .sort((a, b) => b.progress / b.goal - a.progress / a.goal)
    .slice(0, 3);
  const won = d.achievements
    .filter((a) => a.unlockedAt)
    .sort((a, b) => Date.parse(b.unlockedAt ?? '') - Date.parse(a.unlockedAt ?? ''));
  return (
    <div className="grid gap-10 *:min-w-0">
      <section>
        <Head title={t('myNumbers')} />
        <dl className="stagger grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
          {STATS.map((k) => (
            <div key={k} className="panel flex flex-col-reverse justify-end p-4">
              <dt className="text-dim">{t(`st_my_${k}`)}</dt>
              <dd className="font-display text-3xl font-semibold tabular-nums">{num(d.stats[k])}</dd>
            </div>
          ))}
        </dl>
      </section>
      {me?.ai && <ProgressHelp />}
      <section>
        <Head title={t('tiers')} />
        <ol className="flex gap-3 overflow-x-auto pb-2" tabIndex={0} aria-label={t('tiers')}>
          {TIERS.map((x) => {
            const on = level >= x.from;
            return (
              <li key={x.id} className="grid w-24 shrink-0 justify-items-center gap-2 text-center text-sm">
                <span
                  className="hex grid h-[60px] w-14 place-items-center font-display text-lg font-bold"
                  style={{
                    background: on ? x.color : 'var(--color-line)',
                    color: on ? 'var(--color-ink)' : 'var(--color-dim)',
                  }}
                >
                  {x.from}
                </span>
                <span className={on ? 'font-medium' : 'text-dim'}>{t(`t_${x.id}`)}</span>
              </li>
            );
          })}
        </ol>
      </section>
      {won.length > 0 && (
        <section>
          <Head title={t('myBadges')} to="/progress/achievements" />
          <Badges list={won.slice(0, 8)} />
        </section>
      )}
      {near.length > 0 && (
        <section>
          <Head title={t('nearlyThere')} to="/progress/achievements" />
          <Achievements list={near} />
        </section>
      )}
    </div>
  );
}
function Badges({ list }: { list: AchievementRow[] }) {
  const words = useAchievementText();
  return (
    <ul className="stagger flex flex-wrap gap-5">
      {list.map((a) => (
        <li key={a.id} className="grid w-24 justify-items-center gap-2 text-center text-sm">
          <Badge id={a.id} rarity={a.rarity} size={68} />
          {words(a.id, a.goal)[0]}
        </li>
      ))}
    </ul>
  );
}
function Achievements({ list }: { list: AchievementRow[] }) {
  const t = useT();
  const words = useAchievementText();
  const { ago } = useDates();
  return (
    <ul className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {list.map((a) => {
        const [name, about] = words(a.id, a.goal);
        return (
          <li
            key={a.id}
            className="panel relative flex gap-4 overflow-hidden p-4"
            style={
              a.unlockedAt
                ? {
                    borderColor: `${RARITY[a.rarity]}66`,
                    backgroundImage: `linear-gradient(120deg, ${RARITY[a.rarity]}24, transparent 55%)`,
                  }
                : {}
            }
          >
            <Badge id={a.id} rarity={a.rarity} size={64} locked={!a.unlockedAt} />
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-medium">{name}</p>
              <p className="text-dim">{about}</p>
              <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm">
                <span style={{ color: RARITY[a.rarity] }}>{t(a.rarity)}</span>
                <span className="text-lime">+{a.xp} XP</span>
                <span className="text-dim">
                  {a.unlockedAt ? ago(a.unlockedAt) : `${a.progress} / ${a.goal}`}
                </span>
              </p>
              {!a.unlockedAt && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink">
                  <div
                    className="h-full rounded-full bg-dim transition-[width] duration-1000 ease-glide"
                    style={{ width: `${(a.progress / a.goal) * 100}%` }}
                  />
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
function History({ d }: { d: ProgressData }) {
  const t = useT();
  const { ago } = useDates();
  return (
    <div className="grid gap-8 *:min-w-0 lg:grid-cols-2">
      <section>
        <Head title={t('history')} />
        {d.history.length ? (
          <ul className="panel divide-y divide-line/70">
            {d.history.map((h) => (
              <li key={h.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                <span>
                  {t(`x_${h.action}` as Key)}
                  <span className="block text-sm text-dim">{ago(h.created_at)}</span>
                </span>
                <span className={h.amount > 0 ? 'text-lime' : 'text-danger'}>
                  {h.amount > 0 && '+'}
                  {h.amount}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty text={t('noHistory')} />
        )}
      </section>
      <section>
        <Head title={t('howXp')} />
        <ul className="panel divide-y divide-line/70">
          {Object.entries(d.rules).map(([k, r]) => (
            <li key={k} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
              <span>
                {t(`x_${k}` as Key)}
                <span className="block text-sm text-dim">
                  {r.daily} {t('perDay')}
                </span>
              </span>
              <span className="font-medium text-lime">+{r.xp}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
