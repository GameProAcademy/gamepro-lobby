import { useState } from 'react';
import { useApi, type Card } from './api';
import { useDates, useT } from './i18n';
import { Empty, GameSelect, Load, Person } from './ui';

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
      <div className="mb-5 flex flex-wrap gap-3">
        <div className="flex rounded-lg border border-line p-1">
          {(
            [
              ['week', 'week'],
              ['month', 'month'],
              ['all', 'allTime'],
            ] as const
          ).map(([p, k]) => (
            <button
              key={p}
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
              className={`min-h-9 rounded-md px-3 font-medium transition-colors duration-300 ${period === p ? 'bg-raise text-lime' : 'text-dim'}`}
            >
              {t(k)}
            </button>
          ))}
        </div>
        {!community && (
          <div className="min-w-48">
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
                  <span
                    className={`w-8 text-right font-display text-lg font-semibold tabular-nums ${i < 3 ? 'text-lime' : 'text-dim'}`}
                  >
                    {i + 1}
                  </span>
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
