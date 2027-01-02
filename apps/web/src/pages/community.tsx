import { Hash, Lock, Mail, Pencil, Plus, UserPlus, Users } from 'lucide-react';
import { PERMISSIONS, type Gif } from '@lobby/shared';
import { use, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { AskHelp, ReportHelp } from '../ai';
import {
  api,
  useApi,
  useMe,
  useSend,
  type CommunityCard,
  type CommunityPage,
  type EventCard,
  type Picture,
} from '../api';
import { Art } from '../art';
import { GifView } from '../gif';
import { PassHint, day } from '../pass';
import { useDates, useT, type Key } from '../i18n';
import { CoverPick, Gallery, mediaUrl, Picked, PickButton, useImages } from '../images';
import { RankList } from '../rank';
import { GameSelect } from '../game-picker';
import {
  SignIn,
  AuditList,
  Confirm,
  Empty,
  Field,
  Form,
  GameTag,
  Head,
  Load,
  Modal,
  orNull,
  PageHead,
  Person,
  Prose,
  spine,
  str,
  Tabs,
  ToastContext,
  useAct,
  useGame,
  type AuditRow,
} from '../ui';
import { AppealQueue } from './appeals';
import { NewTopic, TopicList } from './forum';
import { Explore } from './games';
import { EventRow } from './play';

export function CommunityTile({ c }: { c: CommunityCard }) {
  const g = useGame(c.game_id);
  const t = useT();
  const { num } = useDates();
  return (
    <Link
      to={`/c/${c.slug}`}
      style={spine(g?.accent)}
      className="panel lift flex flex-col overflow-hidden p-5"
    >
      <span aria-hidden className="relative -mx-5 -mt-5 mb-4 block h-28 overflow-hidden">
        {c.cover ? (
          <img src={mediaUrl(c.cover)} alt="" loading="lazy" className="scene object-cover" />
        ) : (
          <Art id={c.game_id ?? c.slug} {...(g ? { accent: g.accent } : {})} className="scene" />
        )}
        <span className="absolute inset-x-0 bottom-0 h-12 bg-linear-to-t from-[#1c221d] to-transparent" />
      </span>
      <span className="flex items-center gap-2 font-display text-lg font-medium">
        {c.visibility !== 'public' && (
          <Lock size={16} className="shrink-0 text-dim" aria-label={t(`v_${c.visibility}`)} />
        )}
        <span className="truncate">{c.name}</span>
      </span>
      <span className="mt-1 line-clamp-2 min-h-12 text-dim">{c.description}</span>
      <span className="mt-3 flex items-center gap-4 text-sm text-dim">
        <GameTag id={c.game_id} />
        <span className="ml-auto flex items-center gap-1.5">
          <Users size={15} aria-label={t('members')} />
          {num(c.member_count)}
        </span>
      </span>
    </Link>
  );
}

export function Communities() {
  const t = useT();
  const me = useMe();
  const act = useAct();
  const go = useNavigate();
  const [q, setQ] = useState('');
  const [params, setParams] = useSearchParams();
  const game = params.get('game') ?? '';
  const setGame = (v: string) => setParams(v ? { game: v } : {}, { replace: true });
  const [open, setOpen] = useState(false);
  const cover = useImages(1, 1600);
  const list = useApi<{ communities: CommunityCard[] }>(
    `/api/communities?game=${game}&q=${encodeURIComponent(q)}`,
  );
  return (
    <>
      <Explore />
      <PageHead title={t('communities')}>
        {me && (
          <button className="btn-main" onClick={() => setOpen(true)}>
            <Plus size={18} />
            {t('newCommunity')}
          </button>
        )}
      </PageHead>
      <p className="-mt-3 mb-5 max-w-[70ch] text-dim">{t('communitiesText')}</p>
      <div className="mb-6 grid gap-3 sm:grid-cols-[2fr_1fr]">
        <input
          type="search"
          className="field"
          placeholder={t('search')}
          aria-label={t('search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <GameSelect value={game} onChange={setGame} />
      </div>
      <Load q={list}>
        {(d) =>
          d.communities.length ? (
            <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {d.communities.map((c) => (
                <CommunityTile key={c.id} c={c} />
              ))}
            </div>
          ) : (
            <Empty text={t('noCommunities')}>
              {me && (
                <button className="btn-main" onClick={() => setOpen(true)}>
                  <Plus size={18} />
                  {t('newCommunity')}
                </button>
              )}
            </Empty>
          )
        }
      </Load>
      {open && (
        <Modal title={t('newCommunity')} onClose={() => setOpen(false)}>
          <Form
            wait={cover.busy > 0}
            action={t('newCommunity')}
            onSubmit={async (f) => {
              let slug = '';
              if (
                await act(async () => {
                  slug = (
                    await api<{ slug: string }>('/api/communities', 'POST', {
                      name: str(f, 'name'),
                      description: str(f, 'description'),
                      rules: str(f, 'rules'),
                      gameId: orNull(f, 'game'),
                      visibility: str(f, 'visibility'),
                      ...(cover.ids[0] ? { cover: cover.ids[0] } : {}),
                    })
                  ).slug;
                })
              )
                void go(`/c/${slug}`);
            }}
          >
            <Field label={t('name')}>
              <input name="name" className="field" required minLength={3} maxLength={60} autoFocus />
            </Field>
            <Field label={t('description')}>
              <textarea name="description" className="field" rows={2} maxLength={1000} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('game')}>
                <GameSelect />
              </Field>
              <Field label={t('visibility')}>
                <select name="visibility" className="field">
                  {(['public', 'private', 'invite'] as const).map((v) => (
                    <option key={v} value={v}>
                      {t(`v_${v}`)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label={t('rules')}>
              <textarea name="rules" className="field" rows={3} maxLength={4000} />
            </Field>
            <PickButton images={cover}>{t('addCover')}</PickButton>
            <Picked images={cover} />
          </Form>
        </Modal>
      )}
    </>
  );
}

type RoleRow = CommunityPage['roles'][number];
function Roles({
  page,
  run,
}: {
  page: CommunityPage;
  run: (path: string, method: string, data?: unknown, done?: Key) => Promise<boolean>;
}) {
  const t = useT();
  const [open, setOpen] = useState<RoleRow | 'new' | null>(null);
  const [drop, setDrop] = useState<RoleRow | null>(null);
  const owner = page.community.isOwner;
  const role = open === 'new' ? null : open;
  return (
    <>
      <div className="mb-4 flex justify-end">
        <button className="btn-main" onClick={() => setOpen('new')}>
          <Plus size={18} />
          {t('newRole')}
        </button>
      </div>
      <ul className="panel divide-y divide-line/70">
        {page.roles.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-medium">{r.name}</p>
              <p className="text-sm text-dim">
                {r.permissions.map((p) => t(`can_${p}` as Key)).join(', ') || t('can_nothing')}
              </p>
            </div>
            {r.position < 30 && (
              <div className="flex gap-2">
                <button className="btn-soft" onClick={() => setOpen(r)}>
                  {t('edit')}
                </button>
                {!r.is_default && (
                  <button className="btn-ghost" onClick={() => setDrop(r)}>
                    {t('remove')}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {open && (
        <Modal title={role?.name ?? t('newRole')} onClose={() => setOpen(null)}>
          <Form
            action={t('save')}
            onSubmit={async (f) => {
              const data = { name: role?.name ?? str(f, 'name'), permissions: f.getAll('can') };
              if (await run('/roles', 'POST', data, 'saved')) setOpen(null);
            }}
          >
            {!role && (
              <Field label={t('name')}>
                <input name="name" className="field" required maxLength={40} />
              </Field>
            )}
            <fieldset className="grid gap-1">
              <legend className="label">{t('roleCan')}</legend>
              {PERMISSIONS.filter((p) => p !== 'administer' || owner).map((p) => (
                <label key={p} className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    name="can"
                    value={p}
                    className="size-5 accent-lime"
                    defaultChecked={role ? role.permissions.includes(p) : p === 'publish' || p === 'reply'}
                  />
                  {t(`can_${p}`)}
                </label>
              ))}
            </fieldset>
          </Form>
        </Modal>
      )}
      {drop && (
        <Confirm
          title={`${t('remove')}: ${drop.name}`}
          text={t('dropRoleText')}
          action={t('remove')}
          onClose={() => setDrop(null)}
          onOk={() => run(`/roles/${drop.id}`, 'DELETE')}
        />
      )}
    </>
  );
}

function EditCommunity({
  c,
  onSave,
  onClose,
}: {
  c: CommunityPage['community'];
  onSave: (data: object) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useT();
  const cover = useImages(1, 1600);
  return (
    <Modal title={t('editCommunity')} onClose={onClose}>
      <Form
        wait={cover.busy > 0}
        action={t('save')}
        onSubmit={async (f) => {
          const ok = await onSave({
            name: str(f, 'name'),
            description: str(f, 'description'),
            rules: str(f, 'rules'),
            visibility: str(f, 'visibility'),
            ...cover.change(c.cover),
          });
          if (ok) onClose();
        }}
      >
        <Field label={t('name')}>
          <input name="name" className="field" required minLength={3} maxLength={60} defaultValue={c.name} />
        </Field>
        <Field label={t('description')}>
          <textarea
            name="description"
            className="field"
            rows={2}
            maxLength={1000}
            defaultValue={c.description}
          />
        </Field>
        <Field label={t('visibility')}>
          <select name="visibility" className="field" defaultValue={c.visibility}>
            {(['public', 'private', 'invite'] as const).map((v) => (
              <option key={v} value={v}>
                {t(`v_${v}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('rules')}>
          <textarea name="rules" className="field" rows={3} maxLength={4000} defaultValue={c.rules} />
        </Field>
        <CoverPick images={cover} current={c.cover} />
      </Form>
    </Modal>
  );
}

const TABS = [
  'overview',
  'chat',
  'discussions',
  'memberList',
  'events',
  'ranking',
  'rules',
  'communityRoles',
  'moderation',
] as const;
type Tab = (typeof TABS)[number];
export function Community() {
  const { slug = '' } = useParams();
  const t = useT();
  /** Os três cargos de fábrica têm nome em inglês no banco; os que a comunidade criou aparecem como foram escritos. */
  const roleName = (r: string) =>
    r === 'Admin'
      ? t('roleAdmin')
      : r === 'Moderator'
        ? t('s_moderator')
        : r === 'Member'
          ? t('roleMember')
          : r;
  const me = useMe();
  const { num } = useDates();
  const act = useAct();
  const toast = use(ToastContext);
  const [params, setParams] = useSearchParams();
  const asked = TABS.find((x) => x === params.get('tab')) ?? 'overview';
  const setTab = (x: Tab) => setParams(x === 'overview' ? {} : { tab: x }, { replace: true });
  const [modal, setModal] = useState<'topic' | 'channel' | 'edit' | null>(null);
  const [sanction, setSanction] = useState<{
    id: string;
    action: 'timeout' | 'kick' | 'ban' | 'unban';
  } | null>(null);
  const q = useApi<CommunityPage>(`/api/communities/${slug}`);
  const send = useSend(
    (v: [string, string, unknown?]) => api(`/api/communities/${slug}${v[0]}`, v[1], v[2]),
    ['/api/communities'],
  );
  const run = (path: string, method: string, data?: unknown, done?: Key) =>
    act(() => send.mutateAsync([path, method, data]), done);
  const g = useGame(q.data?.community.game_id ?? null);
  return (
    <Load q={q}>
      {(d) => {
        const c = d.community;
        const can = (p: string) => (c.permissions as string[]).includes(p);
        const tabs = TABS.filter(
          (x) =>
            (x !== 'ranking' || me) &&
            (x !== 'communityRoles' || can('administer')) &&
            (x !== 'moderation' || can('moderate')),
        );
        const tab = tabs.includes(asked) ? asked : 'overview';
        const member = c.status === 'active';
        return (
          <>
            <section
              style={spine(g?.accent)}
              className="rise relative isolate mb-6 overflow-hidden rounded-2xl border border-line p-5 sm:p-8 sm:pt-28"
            >
              {c.cover ? (
                <img src={mediaUrl(c.cover)} alt="" className="scene -z-20 object-cover" />
              ) : (
                <Art id={c.game_id ?? c.slug} {...(g ? { accent: g.accent } : {})} className="scene -z-20" />
              )}
              <div className="veil-side -z-10" />
              <PageHead title={c.name}>
                <div className="flex flex-wrap gap-2">
                  {can('edit_community') && (
                    <button className="btn-soft" onClick={() => setModal('edit')}>
                      <Pencil size={17} />
                      {t('edit')}
                    </button>
                  )}
                  {!me ? (
                    <SignIn />
                  ) : c.status === 'active' ? (
                    <>
                      {can('manage_invites') && (
                        <button
                          className="btn-soft"
                          onClick={() =>
                            void act(async () => {
                              const r = await api<{ code: string }>(
                                `/api/communities/${slug}/invites`,
                                'POST',
                              );
                              await navigator.clipboard.writeText(`${location.origin}/invite/${r.code}`);
                              toast(t('copied'));
                            })
                          }
                        >
                          <UserPlus size={18} />
                          {t('invite')}
                        </button>
                      )}
                      {!c.isOwner && (
                        <button className="btn-soft" onClick={() => void run('/leave', 'POST')}>
                          {t('leave')}
                        </button>
                      )}
                    </>
                  ) : c.status === 'pending' ? (
                    <span className="btn-soft" role="status">
                      {t('pending')}
                    </span>
                  ) : c.status === 'banned' ? (
                    <Link to="/appeals" className="btn-soft">
                      {t('appeal')}
                    </Link>
                  ) : (
                    <button className="btn-main" onClick={() => void run('/join', 'POST')}>
                      {t(c.visibility === 'public' ? 'join' : 'requestJoin')}
                    </button>
                  )}
                </div>
              </PageHead>
              {c.status === 'banned' && (
                <p role="status" className="-mt-3 mb-5 text-danger">
                  {t('err_banned')}
                </p>
              )}
              <p className="-mt-3 max-w-[72ch] text-text/85">{c.description}</p>
              <p className="mt-4 flex flex-wrap gap-x-5 text-text/75">
                <GameTag id={c.game_id} />
                <span>
                  {num(c.member_count)} {t('members')}
                </span>
                <span>{t(`v_${c.visibility}`)}</span>
              </p>
            </section>
            {c.limited ? null : (
              <>
                <Tabs list={tabs} value={tab} onChange={setTab}>
                  {can('publish') && member && (
                    <button className="btn-main mb-2 ml-auto" onClick={() => setModal('topic')}>
                      <Plus size={18} />
                      {t('newTopic')}
                    </button>
                  )}
                </Tabs>
                <div key={tab} className="page-in min-w-0">
                  {tab === 'overview' && (
                    <div className="grid gap-8 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_22rem]">
                      <section>
                        <Head title={t('discussions')} to={`/c/${slug}?tab=discussions`} />
                        <TopicList query={`community=${slug}`} max={5} />
                      </section>
                      <aside className="grid content-start gap-8">
                        <section>
                          <Head title={t('chat')} to={`/c/${slug}?tab=chat`} />
                          <Channels d={d} member={member} max={5} />
                        </section>
                        <PassHint
                          place="community"
                          game={c.game_id}
                          text={[c.name, c.description]}
                          seed={day()}
                        />
                        <ComingUp slug={slug} />
                        <section>
                          <Head title={t('memberList')} to={`/c/${slug}?tab=memberList`} />
                          <ul className="panel grid gap-3 p-4">
                            {d.members
                              .filter((m) => m.status === 'active')
                              .slice(0, 5)
                              .map((m) => (
                                <li key={m.card.id}>
                                  <Person user={m.card} size={36} sub={roleName(m.role)} />
                                </li>
                              ))}
                          </ul>
                        </section>
                        {me && <AskHelp community={slug} />}
                      </aside>
                    </div>
                  )}
                  {tab === 'chat' && (
                    <section className="max-w-3xl">
                      <div className="mb-4 flex items-center justify-between gap-4">
                        <p className="text-dim">{t('chatVsTopics')}</p>
                        {can('manage_channels') && (
                          <button className="btn-soft shrink-0" onClick={() => setModal('channel')}>
                            <Plus size={18} />
                            {t('newChannel')}
                          </button>
                        )}
                      </div>
                      <Channels d={d} member={member} />
                    </section>
                  )}
                  {tab === 'discussions' && (
                    <>
                      <p className="mb-4 text-dim">{t('topicsVsChat')}</p>
                      <TopicList query={`community=${slug}`} />
                    </>
                  )}
                  {tab === 'events' && <ComingUp slug={slug} all />}
                  {tab === 'rules' && (c.rules ? <Prose text={c.rules} /> : <Empty text={t('noRules')} />)}
                  {tab === 'memberList' && (
                    <ul className="panel divide-y divide-line/70">
                      {d.members.map((m) => (
                        <li key={m.card.id} className="flex flex-wrap items-center gap-3 p-3">
                          <div className="min-w-0 flex-1">
                            <Person
                              user={m.card}
                              size={38}
                              sub={
                                m.status === 'active'
                                  ? roleName(m.role)
                                  : t(m.status === 'banned' ? 'banned' : 'pending')
                              }
                            />
                          </div>
                          {m.card.id !== me?.id && (
                            <div className="flex flex-wrap gap-1">
                              {m.status === 'pending' && can('manage_members') && (
                                <button
                                  className="btn-main"
                                  onClick={() =>
                                    void run(`/members/${m.card.id}`, 'POST', { action: 'approve' })
                                  }
                                >
                                  {t('approve')}
                                </button>
                              )}
                              {m.status === 'active' && can('manage_members') && (
                                <select
                                  className="field w-auto"
                                  aria-label={t('role')}
                                  value={m.roleId}
                                  onChange={(e) =>
                                    void run(`/members/${m.card.id}`, 'POST', {
                                      action: 'role',
                                      roleId: e.target.value,
                                    })
                                  }
                                >
                                  {d.roles.map((r) => (
                                    <option key={r.id} value={r.id}>
                                      {r.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                              {can('moderate') &&
                                (m.status === 'banned'
                                  ? (['unban'] as const)
                                  : (['timeout', 'kick', 'ban'] as const)
                                ).map((a) => (
                                  <button
                                    key={a}
                                    className={a === 'ban' ? 'btn-bad' : 'btn-ghost'}
                                    onClick={() => setSanction({ id: m.card.id, action: a })}
                                  >
                                    {t(a)}
                                  </button>
                                ))}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {tab === 'ranking' && <RankList community={c.id} />}
                  {tab === 'communityRoles' && <Roles page={d} run={run} />}
                  {tab === 'moderation' && <Moderation slug={slug} />}
                </div>
              </>
            )}
            {modal === 'topic' && <NewTopic onClose={() => setModal(null)} communityId={c.id} />}
            {modal === 'edit' && (
              <EditCommunity
                c={c}
                onClose={() => setModal(null)}
                onSave={async (data) => Boolean(await run('', 'PATCH', data, 'saved'))}
              />
            )}
            {modal === 'channel' && (
              <Modal title={t('newChannel')} onClose={() => setModal(null)}>
                <Form
                  action={t('newChannel')}
                  onSubmit={async (f) => {
                    if (await run('/channels', 'POST', { name: str(f, 'name') })) setModal(null);
                  }}
                >
                  <Field label={t('name')}>
                    <input name="name" className="field" required maxLength={60} autoFocus />
                  </Field>
                </Form>
              </Modal>
            )}
            {sanction && (
              <Confirm
                title={t(sanction.action)}
                text={t('askReason')}
                action={t('confirm')}
                reason
                onClose={() => setSanction(null)}
                onOk={(reason) =>
                  run(`/members/${sanction.id}`, 'POST', {
                    action: sanction.action,
                    reason,
                    ...(sanction.action === 'timeout' ? { minutes: 60 } : {}),
                  })
                }
              />
            )}
          </>
        );
      }}
    </Load>
  );
}

/** Canais: conversa ao vivo. Quem não é membro vê que existem, mas entra na comunidade para conversar. */
function Channels({ d, member, max = 100 }: { d: CommunityPage; member: boolean; max?: number }) {
  const t = useT();
  return (
    <>
      <ul className="panel divide-y divide-line/70 overflow-hidden">
        {d.channels.slice(0, max).map((ch) => (
          <li key={ch.id}>
            {member ? (
              <Link
                to={`/chat/${ch.id}`}
                className="row-link flex min-h-12 items-center gap-3 px-4 font-medium"
              >
                <Hash size={18} className="text-lime" />
                <span className="truncate">{ch.name}</span>
              </Link>
            ) : (
              <span className="flex min-h-12 items-center gap-3 px-4 text-dim">
                <Hash size={18} />
                <span className="truncate">{ch.name}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
      {!member && <p className="mt-3 text-sm text-dim">{t('joinToChat')}</p>}
    </>
  );
}
function ComingUp({ slug, all }: { slug: string; all?: boolean }) {
  const t = useT();
  const q = useApi<{ events: EventCard[] }>(`/api/events?community=${slug}`);
  const list = q.data?.events ?? [];
  if (!all && !list.length) return null;
  return (
    <section>
      {!all && <Head title={t('upcoming')} to={`/c/${slug}?tab=events`} />}
      <Load q={q} rows={2}>
        {() =>
          list.length ? (
            <ul className="panel divide-y divide-line/70 overflow-hidden">
              {list.slice(0, all ? 100 : 3).map((e) => (
                <EventRow key={e.id} e={e} />
              ))}
            </ul>
          ) : (
            <Empty text={t('noEvents')}>
              <Link to="/events" className="btn-soft">
                {t('events')}
              </Link>
            </Empty>
          )
        }
      </Load>
    </section>
  );
}

interface ReportRow {
  id: number;
  target_type: string;
  reason: string;
  details: string;
  created_at: string;
  reporter: string;
  community: string | null;
  content: string | null;
  images: Picture[];
  gif: Gif | null;
}
export function Moderation({ slug }: { slug?: string }) {
  const t = useT();
  const me = useMe();
  const act = useAct();
  const { ago } = useDates();
  const reports = useApi<{ reports: ReportRow[] }>(`/api/reports${slug ? `?community=${slug}` : ''}`);
  const log = useApi<{
    events: AuditRow[];
  }>(slug ? `/api/communities/${slug}/audit` : null);
  const [open, setOpen] = useState<{ id: number; status: 'actioned' | 'dismissed' } | null>(null);
  const send = useSend(
    (v: { id: number; status: string; reason: string }) => api(`/api/reports/${v.id}`, 'POST', v),
    ['/api/reports'],
  );
  return (
    <>
      <h2 className="mb-3 text-lg">{t('openReports')}</h2>
      <Load q={reports} rows={2}>
        {(d) =>
          d.reports.length ? (
            <ul className="grid gap-3">
              {d.reports.map((r) => (
                <li key={r.id} className="panel p-4">
                  <p className="font-medium">
                    {t(`r_${r.reason}` as Key)}{' '}
                    <span className="font-normal text-dim">
                      @{r.reporter}, {ago(r.created_at)}
                    </span>
                  </p>
                  {r.content && (
                    <blockquote className="mt-2 border-l-2 border-line pl-3 break-words text-dim">
                      {r.content}
                    </blockquote>
                  )}
                  <Gallery images={r.images} by={t('reports')} />
                  {r.gif && <GifView of={`report:${r.id}`} gif={r.gif} by={t('reports')} />}
                  {r.details && <p className="mt-2">{r.details}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button className="btn-soft" onClick={() => setOpen({ id: r.id, status: 'actioned' })}>
                      {t(r.target_type === 'room' ? 'closeRoom' : 'actioned')}
                    </button>
                    <button className="btn-ghost" onClick={() => setOpen({ id: r.id, status: 'dismissed' })}>
                      {t('dismissed')}
                    </button>
                    {me?.ai && r.content && (r.community || r.target_type !== 'message') && (
                      <ReportHelp id={r.id} />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty text={t('noReports')} />
          )
        }
      </Load>
      <AppealQueue {...(slug ? { slug } : {})} />
      {slug && (
        <>
          <h2 className="mt-8 mb-3 text-lg">{t('auditLog')}</h2>
          <Load q={log} rows={2}>
            {(d) => <AuditList events={d.events} />}
          </Load>
        </>
      )}
      {open && (
        <Confirm
          title={t(open.status)}
          text={t('askReason')}
          action={t('confirm')}
          reason
          onClose={() => setOpen(null)}
          onOk={(reason) => act(() => send.mutateAsync({ ...open, reason }))}
        />
      )}
    </>
  );
}

export function Invite() {
  const { code = '' } = useParams();
  const t = useT();
  const me = useMe();
  const go = useNavigate();
  const act = useAct();
  const q = useApi<{ community: CommunityCard }>(me ? `/api/invites/${code}` : null);
  if (!me)
    return (
      <Empty text={t('pitch')}>
        <SignIn />
      </Empty>
    );
  if (q.error) return <Empty text={t('err_invite_invalid')} />;
  return (
    <Load q={q}>
      {(d) => (
        <section className="panel mx-auto grid max-w-lg justify-items-center gap-4 p-8 text-center">
          <Mail size={32} className="text-lime" />
          <h1 className="text-2xl">{d.community.name}</h1>
          <p className="text-dim">{d.community.description}</p>
          <button
            className="btn-main"
            onClick={() =>
              void act(async () => {
                const r = await api<{ slug: string }>(`/api/invites/${code}/accept`, 'POST');
                void go(`/c/${r.slug}`);
              })
            }
          >
            {t('join')}
          </button>
        </section>
      )}
    </Load>
  );
}
