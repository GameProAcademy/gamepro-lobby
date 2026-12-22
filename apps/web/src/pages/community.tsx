import { Hash, Lock, Mail, Pencil, Plus, UserPlus, Users } from 'lucide-react';
import { PERMISSIONS } from '@lobby/shared';
import { use, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ReportHelp } from '../ai';
import {
  api,
  signIn,
  useApi,
  useMe,
  useSend,
  type CommunityCard,
  type CommunityPage,
  type Picture,
} from '../api';
import { LocaleContext, useDates, useT, type Key } from '../i18n';
import { Gallery, mediaUrl, Picked, PickButton, useImages } from '../images';
import { RankList } from '../rank';
import {
  AuditList,
  Confirm,
  Empty,
  Field,
  Form,
  GameSelect,
  GameTag,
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
import { NewTopic, TopicList } from './forum';

export function CommunityTile({ c }: { c: CommunityCard }) {
  const g = useGame(c.game_id);
  const t = useT();
  const { num } = useDates();
  return (
    <Link
      to={`/c/${c.slug}`}
      style={spine(g?.accent)}
      className="panel spine row-link flex flex-col overflow-hidden p-5"
    >
      {c.cover && (
        <img
          src={mediaUrl(c.cover)}
          alt=""
          loading="lazy"
          className="-mx-5 -mt-5 mb-4 h-28 w-[calc(100%+2.5rem)] max-w-none object-cover"
        />
      )}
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
  const [game, setGame] = useState('');
  const [open, setOpen] = useState(false);
  const cover = useImages(1, 1600);
  const list = useApi<{ communities: CommunityCard[] }>(
    `/api/communities?game=${game}&q=${encodeURIComponent(q)}`,
  );
  return (
    <>
      <PageHead title={t('communities')}>
        {me && (
          <button className="btn-main" onClick={() => setOpen(true)}>
            <Plus size={18} />
            {t('newCommunity')}
          </button>
        )}
      </PageHead>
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
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {d.communities.map((c) => (
                <CommunityTile key={c.id} c={c} />
              ))}
            </div>
          ) : (
            <Empty text={t('noCommunities')} />
          )
        }
      </Load>
      {open && (
        <Modal title={t('newCommunity')} onClose={() => setOpen(false)}>
          <Form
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
  const [old, setOld] = useState(c.cover);
  return (
    <Modal title={t('editCommunity')} onClose={onClose}>
      <Form
        action={t('save')}
        onSubmit={async (f) => {
          const next = cover.ids[0] ?? old;
          const ok = await onSave({
            name: str(f, 'name'),
            description: str(f, 'description'),
            rules: str(f, 'rules'),
            visibility: str(f, 'visibility'),
            ...(next === c.cover ? {} : { cover: next }),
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
        {old && !cover.list.length && (
          <img
            src={mediaUrl(old)}
            alt={t('imagePreview')}
            className="h-28 w-full rounded-lg border border-line object-cover"
          />
        )}
        <Picked images={cover} />
        <div className="flex flex-wrap gap-2">
          <PickButton images={cover}>{t(old ? 'changeCover' : 'addCover')}</PickButton>
          {old && !cover.list.length && (
            <button type="button" className="btn-ghost" onClick={() => setOld(null)}>
              {t('removeCover')}
            </button>
          )}
        </div>
      </Form>
    </Modal>
  );
}

type Tab = 'topics' | 'memberList' | 'ranking' | 'communityRoles' | 'rules' | 'moderation';
export function Community() {
  const { slug = '' } = useParams();
  const t = useT();
  const me = useMe();
  const { num } = useDates();
  const { locale } = use(LocaleContext);
  const act = useAct();
  const toast = use(ToastContext);
  const [tab, setTab] = useState<Tab>('topics');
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
        const tabs: Tab[] = [
          'topics',
          'memberList',
          ...(me ? (['ranking'] as const) : []),
          'rules',
          ...(can('administer') ? (['communityRoles'] as const) : []),
          ...(can('moderate') ? (['moderation'] as const) : []),
        ];
        return (
          <>
            <section
              className="panel spine mb-6 overflow-hidden p-5 sm:p-7"
              style={{
                ...spine(g?.accent),
                backgroundImage: `linear-gradient(100deg, ${g?.accent ?? '#a4ee65'}1f, transparent 55%)`,
              }}
            >
              {c.cover && (
                <img
                  src={mediaUrl(c.cover)}
                  alt=""
                  className="-mx-5 -mt-5 mb-5 h-36 w-[calc(100%+2.5rem)] max-w-none object-cover sm:-mx-7 sm:-mt-7 sm:h-56 sm:w-[calc(100%+3.5rem)]"
                />
              )}
              <PageHead title={c.name}>
                <div className="flex flex-wrap gap-2">
                  {can('edit_community') && (
                    <button className="btn-soft" onClick={() => setModal('edit')}>
                      <Pencil size={17} />
                      {t('edit')}
                    </button>
                  )}
                  {!me ? (
                    <button className="btn-main" onClick={() => signIn(locale)}>
                      {t('signIn')}
                    </button>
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
                        <button className="btn-ghost" onClick={() => void run('/leave', 'POST')}>
                          {t('leave')}
                        </button>
                      )}
                    </>
                  ) : c.status === 'pending' ? (
                    <span className="btn-soft" role="status">
                      {t('pending')}
                    </span>
                  ) : (
                    c.status !== 'banned' && (
                      <button className="btn-main" onClick={() => void run('/join', 'POST')}>
                        {t(c.visibility === 'public' ? 'join' : 'requestJoin')}
                      </button>
                    )
                  )}
                </div>
              </PageHead>
              <p className="-mt-3 max-w-[72ch] text-dim">{c.description}</p>
              <p className="mt-4 flex flex-wrap gap-x-5 text-dim">
                <GameTag id={c.game_id} />
                <span>
                  {num(c.member_count)} {t('members')}
                </span>
                <span>{t(`v_${c.visibility}`)}</span>
              </p>
            </section>
            {c.limited ? null : (
              <div className="grid gap-6 *:min-w-0 xl:grid-cols-[17rem_minmax(0,1fr)]">
                <aside>
                  <div className="mb-2 flex min-h-11 items-center justify-between">
                    <h2 className="text-lg">{t('channels')}</h2>
                    {can('manage_channels') && (
                      <button
                        className="icon-btn"
                        aria-label={t('newChannel')}
                        title={t('newChannel')}
                        onClick={() => setModal('channel')}
                      >
                        <Plus size={18} />
                      </button>
                    )}
                  </div>
                  <ul className="flex gap-2 overflow-x-auto pb-1 xl:grid xl:gap-1">
                    {d.channels.map((ch) => (
                      <li key={ch.id} className="shrink-0">
                        <Link
                          to={`/c/${slug}/chat/${ch.id}`}
                          className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-dim hover:bg-raise hover:text-text max-xl:border max-xl:border-line"
                        >
                          <Hash size={17} />
                          {ch.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </aside>
                <div className="min-w-0">
                  <Tabs list={tabs} value={tab} onChange={setTab}>
                    {can('publish') && c.status === 'active' && (
                      <button className="btn-main mb-2 ml-auto" onClick={() => setModal('topic')}>
                        <Plus size={18} />
                        {t('newTopic')}
                      </button>
                    )}
                  </Tabs>
                  {tab === 'topics' && <TopicList query={`community=${slug}`} />}
                  {tab === 'rules' && (c.rules ? <Prose text={c.rules} /> : <Empty text="–" />)}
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
                                  ? m.role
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
              </div>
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
                  {r.details && <p className="mt-2">{r.details}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button className="btn-soft" onClick={() => setOpen({ id: r.id, status: 'actioned' })}>
                      {t('actioned')}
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
  const { locale } = use(LocaleContext);
  const q = useApi<{ community: CommunityCard }>(me ? `/api/invites/${code}` : null);
  if (!me)
    return (
      <Empty text={t('pitch')}>
        <button className="btn-main" onClick={() => signIn(locale)}>
          {t('signIn')}
        </button>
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
