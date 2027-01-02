import type { AI_VERDICTS, PassSubject } from '@lobby/shared';
import { Bot, LoaderCircle, PenLine } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api, useApi, useMe, useSend, type AiState } from './api';
import { useDates, useT, type Key } from './i18n';
import { PassHint } from './pass';
import { Empty, Field, Form, Load, PageHead, str, useAct } from './ui';

/** Uma chamada por clique. Nada aqui roda sozinho. */
function useAi<T>(path: string) {
  const act = useAct();
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const send = useSend((v: object) => api<T>(path, 'POST', v), ['/api/ai']);
  const ask = async (v: object = {}) => {
    setBusy(true);
    await act(async () => setData(await send.mutateAsync(v)));
    setBusy(false);
  };
  return { data, busy, ask, clear: () => setData(null) };
}
function AskButton({
  busy,
  disabled,
  onClick,
  children,
}: {
  busy: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="btn-soft" disabled={busy || disabled} onClick={onClick}>
      {busy ? <LoaderCircle size={18} className="animate-spin" /> : <Bot size={18} />}
      {children}
    </button>
  );
}
/** Tudo o que a IA escreve aparece nesta moldura, sempre com o aviso. */
function Made({ note, children }: { note: Key; children: ReactNode }) {
  const t = useT();
  return (
    <section className="panel rise grid gap-3 p-4" aria-live="polite">
      {children}
      <p className="flex items-start gap-2 text-sm text-dim">
        <Bot size={16} className="mt-0.5 shrink-0" />
        {t(note)}
      </p>
    </section>
  );
}
const Text = ({ children }: { children: string }) => (
  <p className="max-w-[72ch] leading-relaxed break-words whitespace-pre-wrap">{children}</p>
);
const Points = ({ list }: { list: string[] }) => (
  <ul className="grid max-w-[72ch] list-disc gap-1 pl-5 marker:text-dim">
    {list.map((p, i) => (
      <li key={i} className="break-words">
        {p}
      </li>
    ))}
  </ul>
);

export function TopicSummary({ id }: { id: number }) {
  const t = useT();
  const ai = useAi<{ summary: string; points: string[]; solution: string | null; partial: boolean }>(
    `/api/ai/topics/${id}/summary`,
  );
  const d = ai.data;
  if (!d)
    return (
      <AskButton busy={ai.busy} onClick={() => void ai.ask()}>
        {t('aiSummarize')}
      </AskButton>
    );
  return (
    <Made note="aiMade">
      <h2 className="text-lg">{t('aiSummary')}</h2>
      <Text>{d.summary}</Text>
      <Points list={d.points} />
      {d.solution && (
        <div>
          <h3 className="font-medium text-lime">{t('solution')}</h3>
          <Text>{d.solution}</Text>
        </div>
      )}
      {d.partial && <p className="text-sm text-dim">{t('aiPartial')}</p>}
    </Made>
  );
}

export interface Draft {
  title: string;
  text: string;
  tags: string[];
}
/** Troca o valor de um campo simples do formulário em volta. */
export const fill = (form: HTMLFormElement, name: string, value: string) => {
  const el = form.elements.namedItem(name);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.value = value;
};
export function DraftHelp({
  kind,
  onUse,
}: {
  kind: 'topic' | 'event' | 'lfg';
  onUse: (d: Draft, form: HTMLFormElement) => void;
}) {
  const t = useT();
  const me = useMe();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const ai = useAi<Draft>('/api/ai/draft');
  if (!me?.ai) return null;
  if (!open)
    return (
      <button type="button" className="btn-soft justify-self-start" onClick={() => setOpen(true)}>
        <PenLine size={18} />
        {t('aiHelpWrite')}
      </button>
    );
  const d = ai.data;
  return (
    <div ref={box} className="grid gap-3 rounded-xl border border-line p-4">
      <Field label={t('aiNotes')}>
        <textarea
          className="field"
          rows={3}
          maxLength={3000}
          autoFocus
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <AskButton
          busy={ai.busy}
          disabled={notes.trim().length < 10}
          onClick={() => void ai.ask({ kind, notes })}
        >
          {t(d ? 'aiAgain' : 'aiSuggest')}
        </AskButton>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
          {t('close')}
        </button>
      </div>
      {d && (
        <Made note="aiReview">
          <p className="font-display text-lg font-medium break-words">{d.title}</p>
          <Text>{d.text}</Text>
          {kind === 'topic' && d.tags.length > 0 && (
            <p className="text-sm text-dim">{d.tags.map((g) => `#${g}`).join(' ')}</p>
          )}
          <button
            type="button"
            className="btn-main justify-self-start"
            onClick={() => {
              const form = box.current?.closest('form');
              if (form) onUse(d, form);
              setOpen(false);
            }}
          >
            {t('aiUse')}
          </button>
        </Made>
      )}
    </div>
  );
}

export function ReportHelp({ id }: { id: number }) {
  const t = useT();
  const ai = useAi<{ verdict: (typeof AI_VERDICTS)[number]; why: string; check: string[] }>(
    `/api/ai/reports/${id}`,
  );
  const d = ai.data;
  if (!d)
    return (
      <AskButton busy={ai.busy} onClick={() => void ai.ask()}>
        {t('aiTriage')}
      </AskButton>
    );
  return (
    <div className="basis-full">
      <Made note="aiHuman">
        <p className="font-medium">{t(`v_${d.verdict}`)}</p>
        <Text>{d.why}</Text>
        <Points list={d.check} />
      </Made>
    </div>
  );
}

export function Assistant() {
  const t = useT();
  const act = useAct();
  const { num } = useDates();
  const q = useApi<AiState>('/api/ai');
  const turn = useSend((on: boolean) => api('/api/me', 'PATCH', { aiEnabled: on }), ['/api/me', '/api/ai']);
  const ai = useAi<{
    answer: string | null;
    topics: { id: number; title: string; community: string }[];
    communities: { slug: string; name: string }[];
    course?: PassSubject | null;
  }>('/api/ai/ask');
  const d = ai.data;
  return (
    <div className="max-w-3xl">
      <PageHead title={t('assistant')} />
      <Load q={q} rows={2}>
        {(s) =>
          !s.available ? (
            <Empty text={t('err_ai_off')} />
          ) : !s.enabled ? (
            <section className="grid justify-items-start gap-5">
              <p className="max-w-[60ch] text-lg">{t('aiIntro')}</p>
              <Points list={[t('aiCan1'), t('aiCan2'), t('aiCan3')]} />
              <p className="max-w-[60ch] text-dim">{t('aiPrivacy')}</p>
              <button
                className="btn-main"
                disabled={turn.isPending}
                onClick={() => void act(() => turn.mutateAsync(true))}
              >
                {t('aiEnable')}
              </button>
            </section>
          ) : (
            <div className="grid gap-6">
              <Form action={t('aiAsk')} onSubmit={(f) => ai.ask({ question: str(f, 'question') })}>
                <Field label={t('aiQuestion')}>
                  <textarea
                    name="question"
                    className="field"
                    rows={3}
                    required
                    minLength={5}
                    maxLength={300}
                  />
                </Field>
              </Form>
              {d && !ai.busy && (
                <Made note={d.answer ? 'aiMade' : 'aiPublicOnly'}>
                  <Text>{d.answer ?? t('aiNone')}</Text>
                  {d.topics.length > 0 && (
                    <div>
                      <h2 className="mb-1 text-base">{t('aiSources')}</h2>
                      <ul className="grid gap-1">
                        {d.topics.map((x) => (
                          <li key={x.id}>
                            <Link to={`/t/${x.id}`} className="font-medium hover:text-lime">
                              {x.title}
                            </Link>{' '}
                            <span className="text-dim">{x.community}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {d.communities.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="basis-full text-base">{t('communities')}</h2>
                      {d.communities.map((x) => (
                        <Link key={x.slug} to={`/c/${x.slug}`} className="btn-soft">
                          {x.name}
                        </Link>
                      ))}
                    </div>
                  )}
                </Made>
              )}
              {d?.course && !ai.busy && <PassHint place="ai" game={null} subject={d.course} />}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4 text-sm text-dim">
                <p>
                  {t('aiLeft')}: {num(s.left)} / {num(s.perDay)}
                </p>
                <button
                  className="btn-ghost"
                  onClick={() => void act(() => turn.mutateAsync(false), 'saved')}
                >
                  {t('aiDisable')}
                </button>
                <p className="basis-full">{t('aiPrivacy')}</p>
              </div>
            </div>
          )
        }
      </Load>
    </div>
  );
}

interface Panel {
  enabled: boolean;
  cap: number;
  perUser: number;
  today: string;
  days: { day: string; neurons: number; requests: number; people: number }[];
}
export function AiAdmin() {
  const t = useT();
  const act = useAct();
  const { num } = useDates();
  const q = useApi<Panel>('/api/admin/ai');
  const turn = useSend(
    (enabled: boolean) => api('/api/admin/ai', 'PUT', { enabled }),
    ['/api/admin', '/api/me', '/api/ai'],
  );
  return (
    <Load q={q} rows={2}>
      {(d) => {
        const today = d.days.find((x) => x.day === d.today);
        const used = today?.neurons ?? 0;
        return (
          <div className="grid max-w-3xl gap-6">
            <section className="panel grid gap-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-medium">{t(d.enabled ? 'aiIsOn' : 'aiIsOff')}</p>
                <button
                  className={d.enabled ? 'btn-bad' : 'btn-main'}
                  disabled={turn.isPending}
                  onClick={() => void act(() => turn.mutateAsync(!d.enabled), 'saved')}
                >
                  {t(d.enabled ? 'aiTurnOff' : 'aiTurnOn')}
                </button>
              </div>
              <div>
                <p className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-sm text-dim">
                  <span>{t('aiBudget')}</span>
                  <span className="tabular-nums">
                    {num(Math.round(used))} / {num(d.cap)}
                  </span>
                </p>
                <div
                  role="progressbar"
                  aria-label={t('aiBudget')}
                  aria-valuemin={0}
                  aria-valuemax={d.cap}
                  aria-valuenow={Math.round(used)}
                  className="h-2 overflow-hidden rounded-full bg-ink"
                >
                  <div
                    className="h-full rounded-full bg-lime"
                    style={{ width: `${Math.min(100, (used / d.cap) * 100)}%` }}
                  />
                </div>
                <p className="mt-2 text-sm text-dim">{t('aiBudgetHelp')}</p>
              </div>
            </section>
            {d.days.length > 0 && (
              <table className="w-full text-left tabular-nums">
                <thead className="text-sm text-dim">
                  <tr>
                    {(['aiDay', 'aiRequests', 'aiPeople', 'aiSpent'] as const).map((k) => (
                      <th key={k} className="py-2 pr-3 font-normal">
                        {t(k)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.days.map((x) => (
                    <tr key={x.day} className="border-t border-line/70">
                      <td className="py-2 pr-3">{x.day}</td>
                      <td className="py-2 pr-3">{num(x.requests)}</td>
                      <td className="py-2 pr-3">{num(x.people)}</td>
                      <td className="py-2">{num(Math.round(x.neurons))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      }}
    </Load>
  );
}

/** Pergunta à IA no próprio lugar: no Início, sobre o Lobby; numa comunidade, só sobre ela. */
export function AskHelp({ community }: { community?: string }) {
  const t = useT();
  const me = useMe();
  const ai = useAi<{ answer: string | null; topics: { id: number; title: string }[] }>('/api/ai/ask');
  if (!me) return null;
  const d = ai.data;
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 text-xl">
        <Bot size={20} className="text-lime" />
        {t('assistant')}
      </h2>
      <div className="panel grid gap-4 p-4">
        <p className="text-dim">{t(community ? 'aiHereCommunity' : 'aiHere')}</p>
        {me.ai ? (
          <Form
            action={t('aiAsk')}
            onSubmit={(f) => ai.ask({ question: str(f, 'question'), community: community ?? null })}
          >
            <Field label={t('aiQuestion')}>
              <input name="question" className="field" required minLength={5} maxLength={300} />
            </Field>
          </Form>
        ) : (
          <Link to="/assistant" className="btn-soft justify-self-start">
            {t('aiKnow')}
          </Link>
        )}
        {d && !ai.busy && (
          <Made note={d.answer ? 'aiMade' : 'aiPublicOnly'}>
            <Text>{d.answer ?? t('aiNone')}</Text>
            {d.topics.map((x) => (
              <Link key={x.id} to={`/t/${x.id}`} className="font-medium hover:text-lime">
                {x.title}
              </Link>
            ))}
          </Made>
        )}
      </div>
    </section>
  );
}
export interface Wanted {
  game: string | null;
  rank: string | null;
  role: string | null;
  region: string | null;
  mode: string | null;
  language: string | null;
  style: string | null;
  now: boolean;
  mic: boolean;
}
/** Descrição livre vira filtros, que a pessoa vê e muda. A IA não vê jogador nenhum. */
export function PlayerHelp({ onFilters }: { onFilters: (f: Wanted) => void }) {
  const t = useT();
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const send = useSend((want: string) => api<Wanted>('/api/ai/players', 'POST', { want }), ['/api/ai']);
  return (
    <form
      className="mb-4 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const want = str(new FormData(e.currentTarget), 'want');
        setBusy(true);
        void act(async () => onFilters(await send.mutateAsync(want))).then(() => setBusy(false));
      }}
    >
      <label className="min-w-60 flex-1">
        <span className="label">{t('aiPlayers')}</span>
        <input
          name="want"
          className="field"
          required
          minLength={5}
          maxLength={300}
          placeholder={t('aiPlayersHint')}
        />
      </label>
      <button className="btn-soft" disabled={busy}>
        {busy ? <LoaderCircle size={18} className="animate-spin" /> : <Bot size={18} />}
        {t('aiFill')}
      </button>
    </form>
  );
}
export function ProgressHelp() {
  const t = useT();
  const ai = useAi<{ summary: string; tips: string[] }>('/api/ai/progress');
  const d = ai.data;
  return d ? (
    <Made note="aiMade">
      <Text>{d.summary}</Text>
      <Points list={d.tips} />
    </Made>
  ) : (
    <div>
      <AskButton busy={ai.busy} onClick={() => void ai.ask()}>
        {t('aiProgress')}
      </AskButton>
    </div>
  );
}
