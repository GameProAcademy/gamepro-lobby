import { use, useState } from 'react';
import { api, signIn, useApi, useMe, useSend, type Card } from '../api';
import { LocaleContext, useDates, useT, type Key } from '../i18n';
import { Empty, Field, Form, Load, Modal, PageHead, Person, str, useAct } from '../ui';

interface Mine {
  sanctions: {
    id: number;
    kind: 'suspension' | 'ban';
    reason: string | null;
    until: string | null;
    community: string | null;
    appealed: boolean;
  }[];
  appeals: {
    sanction_id: number;
    status: 'open' | 'accepted' | 'denied';
    answer: string | null;
    body: string;
    reason: string | null;
    community: string | null;
    created_at: string;
  }[];
}

/** Punições da própria pessoa e o que ela já contestou. Abre mesmo com a conta suspensa. */
export function Appeals() {
  const t = useT();
  const me = useMe();
  const act = useAct();
  const { when, ago } = useDates();
  const { locale } = use(LocaleContext);
  const q = useApi<Mine>(me ? '/api/appeals/mine' : null);
  const send = useSend((v: object) => api('/api/appeals', 'POST', v), ['/api/appeals']);
  if (!me)
    return (
      <Empty text={t('pitch')}>
        <button className="btn-main" onClick={() => signIn(locale)}>
          {t('signIn')}
        </button>
      </Empty>
    );
  return (
    <div className="max-w-3xl">
      <PageHead title={t('appeals')} />
      <Load q={q} rows={2}>
        {(d) => (
          <>
            {!d.sanctions.length && !d.appeals.length && <Empty text={t('noSanctions')} />}
            <ul className="grid gap-4">
              {d.sanctions.map((s) => (
                <li key={s.id} className="panel p-5">
                  <h2 className="text-lg">{s.kind === 'ban' ? s.community : t('suspendedAccount')}</h2>
                  <p className="text-danger">
                    {s.until ? `${t('suspendedUntil')} ${when(s.until)}` : t('banned')}
                  </p>
                  {s.reason && (
                    <p className="mt-2">
                      <span className="text-dim">{t('appealReason')}</span> {s.reason}
                    </p>
                  )}
                  {!s.appealed && (
                    <div className="mt-4">
                      <Form
                        action={t('sendAppeal')}
                        onSubmit={(f) =>
                          act(
                            () => send.mutateAsync({ sanctionId: s.id, body: str(f, 'body') }),
                            'appealSent',
                          )
                        }
                      >
                        <Field label={t('appealText')}>
                          <textarea
                            name="body"
                            className="field"
                            rows={4}
                            required
                            minLength={20}
                            maxLength={1000}
                          />
                        </Field>
                        <p className="-mt-2 text-sm text-dim">{t('appealHelp')}</p>
                      </Form>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {d.appeals.length > 0 && (
              <>
                <h2 className="mt-8 mb-3 text-xl">{t('sentAppeals')}</h2>
                <ul className="panel divide-y divide-line/70">
                  {d.appeals.map((a) => (
                    <li key={a.sanction_id} className="p-4">
                      <p className="flex flex-wrap gap-x-3">
                        <span className="font-medium">{a.community ?? t('suspendedAccount')}</span>
                        <span
                          className={
                            a.status === 'accepted'
                              ? 'text-lime'
                              : a.status === 'denied'
                                ? 'text-danger'
                                : 'text-gold'
                          }
                        >
                          {t(`ap_${a.status}` as Key)}
                        </span>
                        <span className="ml-auto text-sm text-dim">{ago(a.created_at)}</span>
                      </p>
                      <p className="mt-1 break-words text-dim">{a.body}</p>
                      {a.answer && (
                        <p className="mt-2 break-words">
                          <span className="text-dim">{t('appealAnswer')}</span> {a.answer}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </Load>
    </div>
  );
}

interface QueueRow {
  id: number;
  body: string;
  created_at: string;
  card: Card;
  reason: string | null;
  punished_at: string;
  by: string | null;
  mine_to_judge: boolean;
}
/** Fila de recursos: sem `slug`, os da plataforma. */
export function AppealQueue({ slug }: { slug?: string }) {
  const t = useT();
  const act = useAct();
  const { ago } = useDates();
  const q = useApi<{ appeals: QueueRow[] }>(`/api/appeals${slug ? `?community=${slug}` : ''}`);
  const [open, setOpen] = useState<{ id: number; accept: boolean } | null>(null);
  const send = useSend(
    (v: { id: number; accept: boolean; answer: string }) => api(`/api/appeals/${v.id}`, 'POST', v),
    ['/api/appeals', '/api/communities', '/api/admin'],
  );
  return (
    <>
      <h2 className="mt-8 mb-3 text-lg">{t('openAppeals')}</h2>
      <Load q={q} rows={1}>
        {(d) =>
          d.appeals.length ? (
            <ul className="grid gap-3">
              {d.appeals.map((a) => (
                <li key={a.id} className="panel p-4">
                  <Person user={a.card} size={38} sub={`@${a.card.handle}, ${ago(a.created_at)}`} />
                  <blockquote className="mt-3 border-l-2 border-line pl-3 break-words">{a.body}</blockquote>
                  <p className="mt-3 text-sm text-dim">
                    {t('punishedBy')} @{a.by ?? '–'}, {ago(a.punished_at)}. {a.reason}
                  </p>
                  {a.mine_to_judge ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button className="btn-soft" onClick={() => setOpen({ id: a.id, accept: true })}>
                        {t('acceptAppeal')}
                      </button>
                      <button className="btn-ghost" onClick={() => setOpen({ id: a.id, accept: false })}>
                        {t('denyAppeal')}
                      </button>
                    </div>
                  ) : (
                    <p className="mt-3 text-sm text-gold">{t('err_own_decision')}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty text={t('noAppeals')} />
          )
        }
      </Load>
      {open && (
        <Modal title={t(open.accept ? 'acceptAppeal' : 'denyAppeal')} onClose={() => setOpen(null)}>
          <Form
            action={t('confirm')}
            onSubmit={async (f) => {
              if (await act(() => send.mutateAsync({ ...open, answer: str(f, 'answer') }), 'saved'))
                setOpen(null);
            }}
          >
            <Field label={t('answerSeen')}>
              <textarea name="answer" className="field" rows={3} required minLength={3} maxLength={300} />
            </Field>
          </Form>
        </Modal>
      )}
    </>
  );
}
