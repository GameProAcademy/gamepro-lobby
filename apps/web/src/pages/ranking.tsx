import { MEDALS } from '@lobby/shared';
import { useState } from 'react';
import { useApi, useMe, type Card } from '../api';
import { useDates, useT } from '../i18n';
import { CommunityRank, Place, RankList } from '../rank';
import { Empty, Load, Medal, Medals, PassMedal, PageHead, Person, SignIn } from '../ui';

interface Row {
  card: Card;
  xp: number;
  achievements: number;
}
const AREAS = ['rankGeneral', 'rankPeriod', 'rankCommunities'] as const;
const ORDERS = [
  ['xp', 'rankByXp'],
  ['achievements', 'achievements'],
  ['medals', 'medals'],
] as const;

/** Ranking do Lobby: geral de sempre, por período e das comunidades. */
export function Ranking() {
  const t = useT();
  const me = useMe();
  const [area, setArea] = useState<(typeof AREAS)[number]>('rankGeneral');
  if (!me)
    return (
      <>
        <PageHead title={t('ranking')} />
        <Empty text={t('needSignIn')}>
          <SignIn />
        </Empty>
      </>
    );
  return (
    <>
      <PageHead title={t('ranking')} />
      <div className="max-w-5xl">
        <Pick label={t('ranking')} list={AREAS.map((k) => [k, t(k)] as const)} value={area} set={setArea} />
        {area === 'rankGeneral' ? <General /> : area === 'rankPeriod' ? <RankList /> : <CommunityRank />}
      </div>
    </>
  );
}

function Pick<T extends string>({
  label,
  list,
  value,
  set,
}: {
  label: string;
  list: readonly (readonly [T, string])[];
  value: T;
  set: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="mb-5 flex flex-wrap gap-2">
      {list.map(([k, text]) => (
        <button
          key={k}
          aria-pressed={value === k}
          className={`btn-soft ${value === k ? 'border-lime/60 text-lime' : ''}`}
          onClick={() => set(k)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function General() {
  const t = useT();
  const [by, setBy] = useState<(typeof ORDERS)[number][0]>('xp');
  const [page, setPage] = useState(1);
  const q = useApi<{ rows: Row[]; more: boolean; me: (Row & { place: number }) | null }>(
    `/api/ranking?by=${by}&page=${page}`,
  );
  return (
    <>
      <Pick
        label={t('rankOrder')}
        list={ORDERS.map(([k, text]) => [k, t(text)] as const)}
        value={by}
        set={(k) => {
          setBy(k);
          setPage(1);
        }}
      />
      <Load q={q}>
        {(d) => (
          <>
            {d.me && (
              <section aria-label={t('rankMine')} className="mb-5">
                <p className="mb-2 text-dim">{t('rankMine')}</p>
                <Table rows={[{ ...d.me, place: d.me.place }]} mine />
              </section>
            )}
            {d.rows.length ? (
              <Table rows={d.rows.map((r, i) => ({ ...r, place: (page - 1) * 50 + i + 1 }))} />
            ) : (
              <Empty text={t('noRanking')} />
            )}
            {(page > 1 || d.more) && (
              <div className="mt-4 flex justify-between gap-3">
                <button className="btn-soft" disabled={page === 1} onClick={() => setPage(page - 1)}>
                  {t('rankPrev')}
                </button>
                <button className="btn-soft" disabled={!d.more} onClick={() => setPage(page + 1)}>
                  {t('rankNext')}
                </button>
              </div>
            )}
          </>
        )}
      </Load>
      <section className="mt-8">
        <h2 className="text-xl">{t('medals')}</h2>
        <p className="mt-1 text-dim">{t('medalsHelp')}</p>
        <MedalGuide />
      </section>
    </>
  );
}

export function MedalGuide({ won = 4, pass = true }: { won?: number; pass?: boolean }) {
  const t = useT();
  return (
    <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
      {MEDALS.map((m, i) => (
        <li key={m.id} className={`panel flex items-center gap-3 p-3 ${i < won ? '' : 'opacity-45'}`}>
          <Medal n={i + 1} size={32} />
          <span>
            <span className="block font-medium">{t(`m_${m.id}`)}</span>
            <span className="block text-sm text-dim">{t(`m_${m.id}_how`)}</span>
          </span>
        </li>
      ))}
      <li className={`panel flex items-center gap-3 p-3 max-md:col-span-2 ${pass ? '' : 'opacity-45'}`}>
        <PassMedal size={34} />
        <span>
          <span className="block font-medium">{t('passMedal')}</span>
          <span className="block text-sm text-dim">{t('passMedalHow')}</span>
        </span>
      </li>
    </ul>
  );
}

function Table({ rows, mine }: { rows: (Row & { place: number })[]; mine?: boolean }) {
  const t = useT();
  const { num } = useDates();
  // Mesma largura nas duas tabelas: a linha da pessoa fica alinhada com a lista.
  const cell = 'min-w-28 px-3 py-3 text-right tabular-nums max-sm:hidden';
  return (
    <div className={`panel overflow-hidden ${mine ? 'border-lime/50' : ''}`}>
      <table className="w-full">
        <thead className={mine ? 'sr-only' : 'border-b border-line text-sm text-dim max-sm:sr-only'}>
          <tr>
            <th className="w-12 py-2.5 pl-3 text-right font-medium">#</th>
            <th className="px-3 text-left font-medium">{t('rankPlayers')}</th>
            <th className="px-3 text-right font-medium">{t('level')}</th>
            <th className="px-3 text-right font-medium">XP</th>
            <th className="px-3 text-right font-medium">{t('achievements')}</th>
            <th className="px-3 text-right font-medium">{t('medals')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line/70">
          {rows.map((r) => (
            <tr key={r.card.id}>
              <td className="py-3 pl-3">
                <Place n={r.place} />
              </td>
              <td className="w-full max-w-0 px-3 py-3">
                <Person user={r.card} size={!mine && r.place < 4 ? 48 : 38} sub={`@${r.card.handle}`} />
                <span className="mt-1.5 block text-sm text-dim sm:hidden">
                  {t('level')} {r.card.level}, {num(r.xp)} XP, {num(r.achievements)}{' '}
                  {t('achievements').toLowerCase()}
                </span>
              </td>
              <td className={cell}>{r.card.level}</td>
              <td className={`${cell} font-medium`}>{num(r.xp)}</td>
              <td className={cell}>{num(r.achievements)}</td>
              <td className={`${cell} whitespace-nowrap`}>
                {r.card.medal ? <Medals n={r.card.medal} /> : <span className="text-dim">0</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
