import { useState } from 'react';
import { useApi, type Card } from './api';
import { useDates, useT } from './i18n';
import { Link } from 'react-router';
import { GameSelect } from './game-picker';
import { Empty, GameTag, Load, Person } from './ui';

export function RankList({ community }: { community?: string }) {
  const t = useT();
  const { num } = useDates();
  const [period, setPeriod] = useState('week');
  const [game, setGame] = useState('');
  const q = useApi<{ rows: { card: Card; xp: number }[] }>(
    `/api/leaderboard?period=${period}&game=${game}${community ? `&community=${community}` : ''}`,
  );
  return (
    <>
      <div className="flex flex-wrap gap-x-3">
        <Period value={period} set={setPeriod} />
        {!community && (
          <div className="mb-5 min-w-48">
            <GameSelect value={game} onChange={setGame} />
          </div>
        )}
      </div>
      <Load q={q}>
        {(d) =>
          d.rows.length ? (
            <ol className="panel divide-y divide-line/70">
              {d.rows.map((r, i) => (
                <li key={r.card.id} className="flex items-center gap-4 px-4 py-3">
                  <Place n={i + 1} />
                  <div className="min-w-0 flex-1">
                    <Person user={r.card} size={i < 3 ? 48 : 38} sub={`${t('level')} ${r.card.level}`} />
                  </div>
                  <span className="font-medium tabular-nums">{num(r.xp)} XP</span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty text={t('noRanking')} />
          )
        }
      </Load>
    </>
  );
}

export function CommunityRank() {
  const t = useT();
  const { num } = useDates();
  const [period, setPeriod] = useState('week');
  const q = useApi<{
    rows: { slug: string; name: string; game_id: string | null; member_count: number; xp: number }[];
  }>(`/api/leaderboard/communities?period=${period}`);
  return (
    <>
      <Period value={period} set={setPeriod} />
      <Load q={q}>
        {(d) =>
          d.rows.length ? (
            <ol className="panel divide-y divide-line/70">
              {d.rows.map((r, i) => (
                <li key={r.slug} className="flex items-center gap-4 px-4 py-3">
                  <Place n={i + 1} />
                  <span className="min-w-0 flex-1">
                    <Link to={`/c/${r.slug}`} className="block truncate font-medium hover:text-lime">
                      {r.name}
                    </Link>
                    <span className="flex gap-3 text-sm text-dim">
                      <GameTag id={r.game_id} />
                      {num(r.member_count)} {t('members')}
                    </span>
                  </span>
                  <span className="font-medium tabular-nums">{num(r.xp)} XP</span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty text={t('noRanking')} />
          )
        }
      </Load>
    </>
  );
}
export const Place = ({ n }: { n: number }) => (
  <span
    className={`inline-block w-8 text-right font-display text-lg font-semibold tabular-nums ${n < 4 ? 'text-lime' : 'text-dim'}`}
  >
    {n}
  </span>
);
function Period({ value, set }: { value: string; set: (v: string) => void }) {
  const t = useT();
  return (
    <div className="mb-5 flex w-fit rounded-lg border border-line p-1">
      {(
        [
          ['week', 'week'],
          ['month', 'month'],
          ['all', 'allTime'],
        ] as const
      ).map(([p, k]) => (
        <button
          key={p}
          aria-pressed={value === p}
          onClick={() => set(p)}
          className={`min-h-9 rounded-md px-3 font-medium transition-colors duration-300 ${value === p ? 'bg-raise text-lime' : 'text-dim'}`}
        >
          {t(k)}
        </button>
      ))}
    </div>
  );
}
