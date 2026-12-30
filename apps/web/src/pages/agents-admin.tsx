import { api, useApi, useSend } from '../api';
import { useDates, useT } from '../i18n';
import { Lang } from '../language';
import { Empty, Load, useAct } from '../ui';

interface Run {
  id: number;
  started_at: string;
  ended_at: string | null;
  turns: number;
  actions: number;
  failures: number;
  cost: number;
  detail: { locale?: string; errors?: { where: string; code: string; n: number }[]; stopped?: string };
}
interface Panel {
  on: boolean;
  usd: number;
  until: string | null;
  accounts: number;
  today: number;
  total: number;
  runs: Run[];
}

/** Contas automáticas do teste beta: liga, desliga e mostra gasto e falhas. */
export function AgentsAdmin() {
  const t = useT();
  const act = useAct();
  const { num, when, ago } = useDates();
  const q = useApi<Panel>('/api/admin/agents');
  const turn = useSend((on: boolean) => api('/api/admin/agents', 'PUT', { on }), ['/api/admin']);
  const usd = (n: number) => `US$ ${num(Math.round(n * 100) / 100)}`;
  return (
    <Load q={q} rows={3}>
      {(d) => (
        <div className="grid max-w-3xl gap-8">
          <section className="panel grid gap-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-medium">{t(d.on ? 'agentsOn' : 'agentsOff')}</p>
              <button
                className={d.on ? 'btn-bad' : 'btn-main'}
                disabled={turn.isPending}
                onClick={() => void act(() => turn.mutateAsync(!d.on), 'saved')}
              >
                {t(d.on ? 'agentsTurnOff' : 'agentsTurnOn')}
              </button>
            </div>
            <p className="text-sm text-dim">{t('agentsOffHelp')}</p>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {(
                [
                  ['agentsAccounts', num(d.accounts)],
                  ['agentsToday', `${usd(d.today)} / ${num(d.usd)}`],
                  ['agentsTotal', usd(d.total)],
                  ['agentsUntil', d.until ? when(d.until) : '-'],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-sm text-dim">{t(k)}</dt>
                  <dd className="font-medium tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="grid gap-3">
            <h2 className="font-display text-xl font-semibold">{t('agentsRuns')}</h2>
            {d.runs.length ? (
              <ul className="grid gap-2">
                {d.runs.map((r) => (
                  <li key={r.id} className="panel grid gap-1 p-3 tabular-nums">
                    <p className="flex flex-wrap justify-between gap-x-4">
                      <span className="flex flex-wrap gap-x-3">
                        {ago(r.started_at)}
                        {r.detail.locale && <Lang code={r.detail.locale} />}
                      </span>
                      <span>
                        {num(r.actions)} {t('agentsActions')},{' '}
                        <span className={r.failures ? 'text-danger' : ''}>
                          {num(r.failures)} {t('agentsFailures')}
                        </span>
                        , {usd(r.cost)}
                      </span>
                    </p>
                    {(r.detail.errors ?? []).map((e) => (
                      <p key={e.where + e.code} className="text-sm wrap-anywhere text-danger">
                        {e.n}× {e.where}: {e.code}
                      </p>
                    ))}
                    {r.detail.stopped && <p className="text-sm text-gold">{r.detail.stopped}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty text={t('agentsNoRuns')} />
            )}
          </section>
        </div>
      )}
    </Load>
  );
}
