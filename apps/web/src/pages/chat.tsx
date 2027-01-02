import { codeOf, plainEmotes, REACTIONS, type Gif } from '@lobby/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Hash,
  Info,
  MessagesSquare,
  Pencil,
  Pin,
  Plus,
  Reply as ReplyIcon,
  Search,
  Send,
  SmilePlus,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  api,
  openSocket,
  useApi,
  useFriends,
  useMe,
  type Card,
  type ChatPage,
  type CommunityPage,
  type Message,
  type Picture,
  ApiFailure,
} from '../api';
import { EmoteButton, EmotePicker, EmotePreview, insertEmote, Reaction } from '../emotes';
import { GifPicker, GifView, useGifKey } from '../gif';
import { OwnLanguageNote } from '../own-language';
import { PassHint } from '../pass';
import { useDates, useT, type Key } from '../i18n';
import { Gallery, Picked, PickButton, useImages } from '../images';
import {
  PageHead,
  Avatar,
  Confirm,
  Empty,
  Field,
  Form,
  Load,
  Modal,
  Person,
  Prose,
  Report,
  str,
  useAct,
} from '../ui';

interface Pending {
  clientId: string;
  body: string;
  replyTo: number | null;
  images: Picture[];
  gif: Gif | null;
  failed: boolean;
}

interface Talk {
  id: string;
  kind: 'dm' | 'group';
  name: string | null;
  team: string | null;
  others: Card[];
  preview: string | null;
  unread: number;
  last_message_at: string | null;
}
interface Channel {
  id: string;
  name: string;
  slug: string;
  community: string;
  game_id: string | null;
  unread: number;
}
const AREAS = ['chatDirect', 'chatGroups', 'chatChannels'] as const;
type Area = (typeof AREAS)[number];

/** Central de Chat: diretas, grupos e canais num lugar só. No celular, a lista e a conversa se revezam. */
export function ChatHub() {
  const { id } = useParams();
  const t = useT();
  const { ago } = useDates();
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState('');
  const [open, setOpen] = useState<'dm' | 'group' | null>(null);
  const q = useApi<{ conversations: Talk[]; channels: Channel[] }>('/api/conversations');
  const friends = useFriends();
  const d = q.data;
  const talk = d?.conversations.find((c) => c.id === id);
  const kind: Area | undefined = talk
    ? talk.kind === 'dm'
      ? 'chatDirect'
      : 'chatGroups'
    : d?.channels.some((c) => c.id === id)
      ? 'chatChannels'
      : undefined;
  const asked = AREAS.find((a) => a === params.get('area'));
  const area = asked ?? kind ?? 'chatDirect';
  useEffect(() => {
    if (!id) document.title = `${t('chat')} · GamePro Lobby`;
  }, [id]);
  const has = (...v: (string | null)[]) => v.join(' ').toLowerCase().includes(text.trim().toLowerCase());
  const talks = (d?.conversations ?? []).filter(
    (c) =>
      (area === 'chatDirect' ? c.kind === 'dm' : c.kind === 'group') &&
      has(c.name, ...c.others.map((o) => `${o.name} ${o.handle}`)),
  );
  const channels = (d?.channels ?? []).filter((c) => has(c.name, c.community));
  const sum = (l: { unread: number }[]) => l.filter((x) => x.unread > 0).length;
  const counts: Record<Area, number> = {
    chatDirect: sum((d?.conversations ?? []).filter((c) => c.kind === 'dm')),
    chatGroups: sum((d?.conversations ?? []).filter((c) => c.kind === 'group')),
    chatChannels: sum(d?.channels ?? []),
  };
  const on = 'bg-raise text-text';
  // Sem conta não há lista: um só pedido de entrada na tela.
  const out = !d && q.error instanceof ApiFailure && q.error.status === 401;
  if (out && !id)
    return (
      <>
        <PageHead title={t('chat')} />
        <Load q={q}>{() => null}</Load>
      </>
    );
  return (
    <div
      className={`lg:-mb-4 lg:grid lg:h-[calc(100dvh-7rem)] lg:gap-4 ${out ? '' : 'lg:grid-cols-[19rem_minmax(0,1fr)] xl:grid-cols-[22rem_minmax(0,1fr)]'}`}
    >
      {!out && (
        <section
          aria-label={t('conversations')}
          className={`panel min-h-0 flex-col overflow-hidden flex ${id ? 'max-lg:hidden' : ''}`}
        >
          <div className="flex items-center justify-between gap-2 p-4 pb-2">
            {id ? <h2 className="text-2xl">{t('chat')}</h2> : <h1 className="text-2xl">{t('chat')}</h1>}
            <button className="btn-main px-3" onClick={() => setOpen(area === 'chatGroups' ? 'group' : 'dm')}>
              <Plus size={18} />
              {t(area === 'chatGroups' ? 'newGroup' : 'newTalk')}
            </button>
          </div>
          <div className="px-4">
            <input
              type="search"
              className="field"
              aria-label={t('searchTalks')}
              placeholder={t('searchTalks')}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div role="group" aria-label={t('chat')} className="grid grid-cols-3 gap-1 p-4 pb-2">
            {AREAS.map((a) => (
              <button
                key={a}
                aria-pressed={area === a}
                onClick={() => setParams({ area: a }, { replace: true })}
                className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-1 text-sm font-medium transition-colors duration-300 ${area === a ? 'bg-raise text-lime' : 'text-dim hover:text-text'}`}
              >
                {t(a)}
                {counts[a] > 0 && <span className="count">{counts[a]}</span>}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 max-lg:min-h-[50dvh]">
            <Load q={q}>
              {() =>
                area === 'chatChannels' ? (
                  channels.length ? (
                    <ul className="grid gap-4 pt-1">
                      {[...new Set(channels.map((c) => c.slug))].map((slug) => {
                        const list = channels.filter((c) => c.slug === slug);
                        return (
                          <li key={slug}>
                            <Link
                              to={`/c/${slug}`}
                              className="mb-1 flex min-h-9 items-center gap-2 px-2 font-display font-medium hover:text-lime"
                            >
                              <span className="min-w-0 truncate">{list[0]?.community}</span>
                            </Link>
                            <ul>
                              {list.map((c) => (
                                <li key={c.id}>
                                  <Link
                                    to={`/chat/${c.id}`}
                                    aria-current={c.id === id ? 'page' : undefined}
                                    className={`flex min-h-11 items-center gap-2 rounded-lg px-3 transition-colors duration-300 hover:bg-raise/70 ${c.id === id ? on : 'text-dim'}`}
                                  >
                                    <Hash size={17} className="shrink-0" />
                                    <span
                                      className={`min-w-0 flex-1 truncate ${c.unread ? 'font-medium text-text' : ''}`}
                                    >
                                      {c.name}
                                    </span>
                                    {c.unread > 0 && c.id !== id && (
                                      <span className="count">{c.unread > 98 ? '99+' : c.unread}</span>
                                    )}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <Empty text={t(text ? 'searchNone' : 'noChannels')}>
                      {!text && (
                        <Link to="/communities" className="btn-soft">
                          {t('communities')}
                        </Link>
                      )}
                    </Empty>
                  )
                ) : talks.length ? (
                  <ul>
                    {talks.map((c) => {
                      const other = c.others[0];
                      const presence =
                        c.kind === 'dm' ? friends.find((f) => f.card.id === other?.id)?.presence : undefined;
                      return (
                        <li key={c.id}>
                          <Link
                            to={`/chat/${c.id}`}
                            aria-current={c.id === id ? 'page' : undefined}
                            className={`flex items-center gap-3 rounded-lg p-2.5 transition-colors duration-300 hover:bg-raise/70 ${c.id === id ? on : ''}`}
                          >
                            <span className="relative shrink-0">
                              {c.kind === 'group' ? (
                                <span className="hex grid h-[45px] w-[42px] place-items-center bg-raise text-lime">
                                  {c.team ? <Swords size={19} /> : <Users size={19} />}
                                </span>
                              ) : (
                                other && <Avatar user={other} size={42} presence={presence} />
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span
                                className={`block truncate ${c.unread ? 'font-semibold' : 'font-medium'}`}
                              >
                                {c.name ?? c.others.map((o) => o.name).join(', ')}
                                {presence && presence !== 'offline' && (
                                  <span className="sr-only">, {t(`p_${presence}` as Key)}</span>
                                )}
                              </span>
                              <span className="block truncate text-sm text-dim">
                                {c.preview === '' ? t('image') : plainEmotes(c.preview ?? t('chatEmpty'))}
                              </span>
                            </span>
                            <span className="grid shrink-0 justify-items-end gap-1 text-xs text-dim">
                              {c.last_message_at && ago(c.last_message_at)}
                              {c.unread > 0 && c.id !== id && (
                                <span className="count">{c.unread > 98 ? '99+' : c.unread}</span>
                              )}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <Empty text={t(text ? 'searchNone' : area === 'chatDirect' ? 'noMessages' : 'noGroups')}>
                    {!text && (
                      <button
                        className="btn-soft"
                        onClick={() => setOpen(area === 'chatDirect' ? 'dm' : 'group')}
                      >
                        {t(area === 'chatDirect' ? 'newTalk' : 'newGroup')}
                      </button>
                    )}
                  </Empty>
                )
              }
            </Load>
          </div>
        </section>
      )}
      {id ? (
        <Room key={id} id={id} />
      ) : (
        <div className="panel hidden min-h-0 place-items-center p-8 lg:grid">
          <div className="grid max-w-sm justify-items-center gap-4 text-center">
            <MessagesSquare size={42} strokeWidth={1.4} className="text-lime" />
            <p className="font-display text-xl">{t('chatPick')}</p>
            <p className="text-dim">{t('chatPickText')}</p>
          </div>
        </div>
      )}
      {open === 'group' && <NewGroup onClose={() => setOpen(null)} />}
      {open === 'dm' && <NewTalk onClose={() => setOpen(null)} onGroup={() => setOpen('group')} />}
    </div>
  );
}
function NewTalk({ onClose, onGroup }: { onClose: () => void; onGroup: () => void }) {
  const t = useT();
  const act = useAct();
  const go = useNavigate();
  const friends = useFriends();
  const [text, setText] = useState('');
  const found = useApi<{ users: { card: Card; bio: string }[] }>(
    text.trim().length > 1 ? `/api/users?q=${encodeURIComponent(text.trim())}` : null,
  );
  const list =
    text.trim().length > 1 ? (found.data?.users ?? []).map((u) => u.card) : friends.map((f) => f.card);
  return (
    <Modal title={t('newTalk')} onClose={onClose}>
      <input
        type="search"
        className="field mb-4"
        aria-label={t('findPlayers')}
        placeholder={t('findPlayers')}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {list.length ? (
        <ul className="grid max-h-[50dvh] gap-1 overflow-y-auto">
          {list.map((c) => (
            <li key={c.id}>
              <button
                className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-raise"
                onClick={() =>
                  void act(async () => {
                    const r = await api<{ id: string }>('/api/conversations', 'POST', { userIds: [c.id] });
                    onClose();
                    void go(`/chat/${r.id}`);
                  })
                }
              >
                <Avatar user={c} size={40} />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block truncate text-sm text-dim">@{c.handle}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty text={t(text.trim().length > 1 ? 'searchNone' : 'noFriends')} />
      )}
      <button className="btn-soft mt-5" onClick={onGroup}>
        <Users size={18} />
        {t('newGroup')}
      </button>
    </Modal>
  );
}

export function Room({
  id,
  embedded = false,
  onEvent,
  socket,
}: {
  id: string;
  /** Ao lado do vídeo: sem cabeçalho de navegação e com altura própria. */
  embedded?: boolean;
  onEvent?: (e: Record<string, unknown>) => void;
  socket?: RefObject<((raw: string) => void) | undefined>;
}) {
  const t = useT();
  const { clock } = useDates();
  const me = useMe();
  const act = useAct();
  const qc = useQueryClient();
  const base = `/api/conversations/${id}/messages`;
  const first = useApi<ChatPage>(base);
  const [list, setList] = useState<Message[]>([]);
  const [older, setOlder] = useState<boolean | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [online, setOnline] = useState(false);
  const [lost, setLost] = useState(false);
  const [present, setPresent] = useState(0);
  const [typing, setTyping] = useState<Record<string, { name: string; at: number }>>({});
  const [text, setText] = useState('');
  const images = useImages();
  const [replying, setReplying] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [removing, setRemoving] = useState<Message | null>(null);
  const [picker, setPicker] = useState<number | null>(null);
  /** Mensagem que vai receber um emoji de pacote. */
  const [more, setMore] = useState<Message | null>(null);
  const gifs = Boolean(useGifKey() ?? me?.gifsSoon);
  const [gifOpen, setGifOpen] = useState(false);
  const [group, setGroup] = useState(false);
  const [thread, setThread] = useState<number | null>(null);
  const [find, setFind] = useState<string | null>(null);
  const found = useApi<ChatPage>(find && find.length > 1 ? `${base}?q=${encodeURIComponent(find)}` : null);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const sock = useRef<ReturnType<typeof openSocket>>(undefined);
  const last = useRef(0);
  const typedAt = useRef(0);
  /** "Só no meu idioma": a mesma regra do servidor, para o que chega ao vivo num canal. */
  const foreign = useRef<(m: Message) => boolean>(() => false);

  const merge = useCallback(
    /** `live`: acabou de ser escrita, então a contagem da conversa ainda não a inclui. */
    (incoming: Message[], live = false) =>
      setList((cur) => {
        const map = new Map(cur.map((m) => [m.id, m]));
        for (const m of incoming) {
          const root = live && m.thread_id && !map.has(m.id) ? map.get(m.thread_id) : undefined;
          if (root) map.set(root.id, { ...root, replies: root.replies + 1 });
          map.set(m.id, m);
        }
        return [...map.values()].sort((a, b) => a.id - b.id);
      }),
    [],
  );
  useEffect(() => {
    if (first.data) {
      merge(first.data.messages);
      setOlder((o) => o ?? first.data.more);
    }
  }, [first.data, merge]);
  useEffect(() => {
    last.current = list.at(-1)?.id ?? 0;
  }, [list]);
  const loaded = Boolean(first.data);
  const conv = first.data?.conversation;
  const open = conv?.kind !== 'dm' && conv?.kind !== 'group';
  useEffect(() => {
    foreign.current = (m) =>
      Boolean(me?.own_language && open && m.lang) &&
      m.lang !== me?.locale &&
      m.author.id !== me?.id &&
      m.parent?.by !== me?.id &&
      !m.body.toLowerCase().includes(`@${me?.handle}`);
  }, [me?.own_language, me?.locale, me?.id, me?.handle, open]);
  useEffect(() => {
    if (conv && !embedded)
      document.title = `${conv.name ?? conv.others.map((o) => o.name).join(', ')} · GamePro Lobby`;
  }, [conv, embedded]);
  useEffect(() => {
    if (!loaded) return;
    // Ao (re)conectar, busca o que foi gravado durante a queda: nada se perde.
    const catchUp = async () => {
      for (let more = true; more;) {
        const r = await api<ChatPage>(`${base}?after=${last.current || 1}`);
        merge(r.messages, true);
        last.current = r.messages.at(-1)?.id ?? last.current;
        more = r.more;
      }
    };
    const s = openSocket(`/ws/rooms/${id}`, {
      state: (open, gone) => {
        setOnline(open);
        if (gone) setLost(true);
        if (open) onEvent?.({ t: 'open' });
        if (open) void catchUp().catch(() => {});
      },
      event: (e) => {
        onEvent?.(e);
        if (e.t === 'message' || e.t === 'update') {
          const m = e.message as Message;
          if (foreign.current(m)) return;
          merge([m], e.t === 'message');
          setPending((p) => p.filter((x) => x.clientId !== m.client_id));
          setTyping((x) => ({ ...x, [m.author.id]: { name: '', at: 0 } }));
        }
        if (e.t === 'delete')
          setList((l) => {
            const gone = l.find((m) => m.id === e.id && !m.deleted);
            return l.map((m) =>
              m.id === e.id
                ? { ...m, deleted: true, body: '', images: [], gif: null }
                : gone && m.id === gone.thread_id
                  ? { ...m, replies: Math.max(0, m.replies - 1) }
                  : m,
            );
          });
        if (e.t === 'reaction')
          void api<ChatPage>(`${base}?after=${Number(e.id) - 1}`)
            .then((r) => merge(r.messages))
            .catch(() => {});
        if (e.t === 'presence') setPresent(e.total as number);
        if (e.t === 'typing')
          setTyping((x) => ({ ...x, [e.id as string]: { name: e.name as string, at: Date.now() } }));
      },
    });
    sock.current = s;
    if (socket) socket.current = s.send;
    return () => s.close();
  }, [id, base, loaded, merge, onEvent, socket]);
  useEffect(() => {
    const i = setInterval(
      () =>
        setTyping((x) =>
          Object.values(x).some((v) => v.at)
            ? Object.fromEntries(Object.entries(x).filter(([, v]) => Date.now() - v.at < 4000))
            : x,
        ),
      1500,
    );
    return () => clearInterval(i);
  }, []);
  useLayoutEffect(() => {
    if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [list, pending]);
  const newest = list.at(-1)?.id;
  useEffect(() => {
    if (!newest || document.hidden) return;
    const timer = setTimeout(
      () =>
        void api(`/api/conversations/${id}/read`, 'PUT', { lastId: newest })
          .then(() => {
            void qc.invalidateQueries({ queryKey: ['/api/conversations'], exact: true });
            void qc.invalidateQueries({ queryKey: ['/api/me'], exact: true });
          })
          .catch(() => {}),
      1200,
    );
    return () => clearTimeout(timer);
  }, [newest, id, qc]);

  const deliver = async (p: Pending) => {
    setPending((l) => [...l.filter((x) => x.clientId !== p.clientId), { ...p, failed: false }]);
    // Só sai de "enviando" quando o servidor confirma que gravou. Reenvio usa o mesmo id: não duplica.
    const ok = await act(async () => {
      const r = await api<{ message: Message }>(base, 'POST', {
        clientId: p.clientId,
        body: p.body,
        replyTo: p.replyTo,
        images: p.images.map((i) => i.id),
        gif: p.gif,
      });
      merge([r.message], true);
    });
    setPending((l) =>
      ok
        ? l.filter((x) => x.clientId !== p.clientId)
        : l.map((x) => (x.clientId === p.clientId ? { ...x, failed: true } : x)),
    );
  };
  const submit = async () => {
    const value = text.trim();
    if (editing ? !value : (!value && !images.list.length) || images.busy) return;
    if (editing) {
      if (
        await act(async () =>
          merge([
            (await api<{ message: Message }>(`/api/messages/${editing.id}`, 'PATCH', { body: value }))
              .message,
          ]),
        )
      ) {
        setEditing(null);
        setText('');
      }
      return;
    }
    stick.current = true;
    setText('');
    setReplying(null);
    images.setList([]);
    await deliver({
      clientId: crypto.randomUUID(),
      body: value,
      replyTo: replying?.id ?? null,
      images: images.list,
      gif: null,
      failed: false,
    });
  };
  const closeGifs = useCallback(() => setGifOpen(false), []);
  const react = (m: Message, emoji: string) => {
    setPicker(null);
    void act(async () => {
      await api(`/api/reactions/message/${m.id}`, 'PUT', { emoji });
    });
  };
  const loadOlder = () =>
    void act(async () => {
      const el = box.current;
      const from = el?.scrollHeight ?? 0;
      stick.current = false;
      const r = await api<ChatPage>(`${base}?before=${list[0]?.id ?? 0}`);
      merge(r.messages);
      setOlder(r.more);
      requestAnimationFrame(() => {
        if (el) el.scrollTop += el.scrollHeight - from;
      });
    });
  const who = Object.values(typing)
    .filter((v) => v.at)
    .map((v) => v.name);

  if (lost)
    return (
      <Empty text={t('chatLost')}>
        <Link to="/" className="btn-soft">
          {t('home')}
        </Link>
      </Empty>
    );
  return (
    <Load q={first}>
      {(d) => {
        const c = d.conversation;
        const title = c.name ?? c.others.map((o) => o.name).join(', ');
        // Só em canal de comunidade, nunca em conversa privada. O texto é lido aqui no aparelho e não sai dele.
        const near = c.community && !embedded && find === null ? d.messages.slice(-12) : [];
        const at = near.at(-4)?.id;
        const hint = at ? { at, text: [near.map((m) => m.body).join(' '), c.name ?? ''] } : null;
        const shown = find !== null && found.data ? found.data.messages : list;
        return (
          <section
            className={`panel flex flex-col overflow-hidden ${embedded ? 'h-[70dvh] xl:h-[calc(100dvh-7rem)]' : '-mx-2 -mb-20 h-[calc(100dvh-10.5rem)] lg:mx-0 lg:mb-0 lg:h-full'}`}
            aria-label={title}
          >
            <header className="flex min-h-15 items-center gap-2 border-b border-line px-2 sm:px-4">
              {!embedded && (
                <Link
                  to={`/chat?area=${c.community ? 'chatChannels' : c.kind === 'group' ? 'chatGroups' : 'chatDirect'}`}
                  className="icon-btn lg:hidden"
                  aria-label={t('conversations')}
                >
                  <ArrowLeft size={20} />
                </Link>
              )}
              <div className="min-w-0 flex-1 max-xl:pl-2">
                {embedded ? (
                  <h2 className="truncate text-lg">{t('chat')}</h2>
                ) : (
                  <h1 className="flex items-baseline gap-2 text-lg">
                    <span className="truncate">{title}</span>
                    {c.community && (
                      <Link
                        to={`/c/${c.community}`}
                        className="min-w-0 truncate font-sans text-sm font-normal text-dim hover:text-lime"
                      >
                        {c.communityName}
                      </Link>
                    )}
                  </h1>
                )}
                <p className="flex items-center gap-2 text-sm text-dim" role="status">
                  <span className={`size-2 shrink-0 rounded-full ${online ? 'bg-lime' : 'bg-gold'}`} />
                  {online ? (present > 1 ? `${present} ${t('hereNow')}` : t('connected')) : t('reconnecting')}
                </p>
              </div>
              {!embedded && (
                <button
                  className="icon-btn"
                  aria-label={t(c.kind === 'group' ? 'groupPeople' : 'talkInfo')}
                  title={t(c.kind === 'group' ? 'groupPeople' : 'talkInfo')}
                  onClick={() => setGroup(true)}
                >
                  {c.kind === 'group' ? <Users size={19} /> : <Info size={19} />}
                </button>
              )}
              <button
                className="icon-btn"
                aria-label={t('search')}
                aria-pressed={find !== null}
                onClick={() => setFind(find === null ? '' : null)}
              >
                {find === null ? <Search size={19} /> : <X size={19} />}
              </button>
            </header>
            {open && !embedded && <OwnLanguageNote className="border-b border-line px-4 py-1.5" />}
            {find !== null && (
              <div className="border-b border-line p-3">
                <input
                  type="search"
                  autoFocus
                  className="field"
                  aria-label={t('search')}
                  placeholder={t('search')}
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                />
              </div>
            )}
            <div
              ref={box}
              className="flex-1 overflow-y-auto overscroll-contain px-2 py-4 sm:px-4"
              role="log"
              aria-label={title}
              onScroll={(e) => {
                const el = e.currentTarget;
                stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              }}
            >
              {older && find === null && (
                <div className="mb-4 text-center">
                  <button className="btn-soft" onClick={loadOlder}>
                    {t('loadMore')}
                  </button>
                </div>
              )}
              {!shown.length && !pending.length && <Empty text={t('chatEmpty')} />}
              <ol>
                {shown.map((m, i) => {
                  const prev = shown[i - 1];
                  const grouped =
                    prev?.author.id === m.author.id &&
                    Date.parse(m.created_at) - Date.parse(prev.created_at) < 300_000 &&
                    !m.parent;
                  const mine = m.author.id === me?.id;
                  return (
                    <Fragment key={m.id}>
                      <li
                        className={`group relative flex gap-3 rounded-lg px-2 hover:bg-raise/40 focus-within:bg-raise/40 ${grouped ? 'py-0.5' : 'mt-3 py-1'}`}
                      >
                        <span className="w-10 shrink-0">
                          {!grouped && <Avatar user={m.author} size={40} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          {m.parent && (
                            <p className="truncate text-sm text-dim">
                              <ReplyIcon size={14} className="mr-1 inline" />
                              {m.parent.name}: {plainEmotes(m.parent.body) || t('image')}
                            </p>
                          )}
                          {!grouped && (
                            <p className="flex items-baseline gap-2">
                              <Link to={`/u/${m.author.handle}`} className="font-medium hover:text-lime">
                                {m.author.name}
                              </Link>
                              <time className="text-sm text-dim" dateTime={m.created_at}>
                                {clock(m.created_at)}
                              </time>
                              {m.pinned && <Pin size={14} className="text-lime" aria-label={t('pin')} />}
                            </p>
                          )}
                          {m.deleted ? (
                            <p className="text-dim italic">{t('removed')}</p>
                          ) : (
                            <>
                              {m.body && <Prose text={m.body} emotes />}
                              <Gallery images={m.images} by={m.author.name} />
                              {m.gif && <GifView of={m.client_id} gif={m.gif} by={m.author.name} />}
                              {m.edited_at && <span className="text-sm text-dim">({t('edited')})</span>}
                            </>
                          )}
                          {m.reactions.length > 0 && !m.deleted && (
                            <p className="mt-1 flex flex-wrap gap-1">
                              {m.reactions.map((r) => (
                                <button
                                  key={r.emoji}
                                  aria-pressed={r.users.includes(me?.id ?? '')}
                                  onClick={() => react(m, r.emoji)}
                                  className={`flex min-h-8 items-center gap-1.5 rounded-md border px-2 text-sm ${r.users.includes(me?.id ?? '') ? 'border-lime/60 bg-lime/10' : 'border-line'}`}
                                >
                                  <Reaction code={r.emoji} /> {r.users.length}
                                </button>
                              ))}
                            </p>
                          )}
                          {m.replies > 0 && (
                            <button
                              className="mt-1 flex min-h-8 items-center gap-1.5 text-sm text-lime hover:underline"
                              onClick={() => setThread(m.id)}
                            >
                              <MessagesSquare size={15} />
                              {m.replies === 1 ? t('oneReply') : `${m.replies} ${t('replies')}`}
                            </button>
                          )}
                        </div>
                        {!m.deleted && c.canSend && (
                          <div className="absolute -top-4 right-2 hidden rounded-lg border border-line bg-panel group-focus-within:flex group-hover:flex">
                            {picker === m.id ? (
                              <>
                                {REACTIONS.map((e) => (
                                  <button
                                    key={e}
                                    className="size-10 hover:bg-raise"
                                    onClick={() => react(m, e)}
                                  >
                                    {e}
                                  </button>
                                ))}
                                <button
                                  className="icon-btn size-10"
                                  aria-label={t('emotePick')}
                                  title={t('emotePick')}
                                  onClick={() => setMore(m)}
                                >
                                  <Plus size={17} />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  className="icon-btn size-10"
                                  aria-label="Emoji"
                                  onClick={() => setPicker(m.id)}
                                >
                                  <SmilePlus size={17} />
                                </button>
                                <button
                                  className="icon-btn size-10"
                                  aria-label={t('reply')}
                                  onClick={() => {
                                    setReplying(m);
                                    document.getElementById('msg')?.focus();
                                  }}
                                >
                                  <ReplyIcon size={17} />
                                </button>
                                <button
                                  className="icon-btn size-10"
                                  aria-label={t('openThread')}
                                  title={t('openThread')}
                                  onClick={() => setThread(m.thread_id ?? m.id)}
                                >
                                  <MessagesSquare size={16} />
                                </button>
                                {mine && m.body && (
                                  <button
                                    className="icon-btn size-10"
                                    aria-label={t('edit')}
                                    onClick={() => {
                                      setEditing(m);
                                      setText(m.body);
                                      document.getElementById('msg')?.focus();
                                    }}
                                  >
                                    <Pencil size={16} />
                                  </button>
                                )}
                                {(c.canModerate || c.kind === 'dm' || c.kind === 'group') && (
                                  <button
                                    className="icon-btn size-10"
                                    aria-label={t(m.pinned ? 'unpin' : 'pin')}
                                    onClick={() =>
                                      void act(() =>
                                        api(`/api/messages/${m.id}`, 'PATCH', { pinned: !m.pinned }),
                                      )
                                    }
                                  >
                                    <Pin size={16} />
                                  </button>
                                )}
                                {(mine || c.canModerate) && (
                                  <button
                                    className="icon-btn size-10 hover:text-danger"
                                    aria-label={t('remove')}
                                    onClick={() => setRemoving(m)}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                )}
                                {!mine && <Report type="message" id={m.id} />}
                              </>
                            )}
                          </div>
                        )}
                      </li>
                      {m.id === hint?.at && (
                        <PassHint as="li" compact place="chat" game={c.gameId} text={hint.text} seed={m.id} />
                      )}
                    </Fragment>
                  );
                })}
                {find === null &&
                  pending
                    .filter((p) => !list.some((m) => m.client_id === p.clientId))
                    .map((p) => (
                      <li key={p.clientId} className="mt-2 flex gap-3 px-2 opacity-70">
                        <span className="w-10 shrink-0">{me && <Avatar user={me} />}</span>
                        <div>
                          {p.body && <Prose text={p.body} emotes />}
                          <Gallery images={p.images} by={me?.name ?? ''} />
                          {p.gif && <GifView of={p.clientId} gif={p.gif} by={me?.name ?? ''} />}
                          {p.failed ? (
                            <button className="text-sm text-danger underline" onClick={() => void deliver(p)}>
                              {t('notSent')}
                            </button>
                          ) : (
                            <span className="text-sm text-dim">{t('sending')}</span>
                          )}
                        </div>
                      </li>
                    ))}
              </ol>
            </div>
            <p className="h-6 truncate px-4 text-sm text-dim" aria-live="polite">
              {who.length > 0 && `${who.slice(0, 3).join(', ')} ${t('typing')}`}
            </p>
            {c.canSend && (
              <form
                className="border-t border-line p-2 sm:p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit();
                }}
              >
                {(replying ?? editing) && (
                  <p className="mb-2 flex items-center justify-between gap-2 px-1 text-sm text-dim">
                    <span className="truncate">
                      {editing
                        ? t('edit')
                        : `${t('replyTo')} ${replying?.author.name}: ${plainEmotes(replying?.body ?? '') || (replying?.gif ? 'GIF' : t('image'))}`}
                    </span>
                    <button
                      type="button"
                      className="icon-btn size-8"
                      aria-label={t('cancel')}
                      onClick={() => {
                        setReplying(null);
                        if (editing) setText('');
                        setEditing(null);
                      }}
                    >
                      <X size={16} />
                    </button>
                  </p>
                )}
                {!editing && (
                  <div className="mb-2 px-1 empty:hidden">
                    <Picked images={images} />
                  </div>
                )}
                <EmotePreview text={text} />
                <div className="flex items-end gap-2">
                  {!editing && (
                    <PickButton images={images} className="icon-btn size-11 shrink-0 max-sm:w-9" />
                  )}
                  {!editing && gifs && (
                    <button
                      type="button"
                      className="icon-btn -ml-2 size-11 shrink-0 text-sm font-semibold max-sm:w-9"
                      aria-label={t('gifPick')}
                      title={t('gifPick')}
                      onClick={() => setGifOpen(true)}
                    >
                      GIF
                    </button>
                  )}
                  <EmoteButton
                    className="icon-btn -ml-2 size-11 shrink-0 max-sm:w-9"
                    onPick={(e) => {
                      // Figurinha sai na hora, como o GIF. Emoji entra no texto.
                      if (e.face || editing) {
                        const field = document.getElementById('msg') as HTMLTextAreaElement | null;
                        setText(insertEmote(field, text, e));
                        return;
                      }
                      setReplying(null);
                      stick.current = true;
                      void deliver({
                        clientId: crypto.randomUUID(),
                        body: codeOf(e.id),
                        replyTo: replying?.id ?? null,
                        images: [],
                        gif: null,
                        failed: false,
                      });
                    }}
                  />
                  <textarea
                    id="msg"
                    rows={1}
                    className="field field-sizing-content max-h-40 resize-none max-sm:px-3 max-sm:placeholder:text-sm"
                    maxLength={4000}
                    placeholder={t('writeMessage')}
                    aria-label={t('writeMessage')}
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      if (Date.now() - typedAt.current > 2500) {
                        typedAt.current = Date.now();
                        sock.current?.send('typing');
                      }
                    }}
                    onPaste={(e) => {
                      if (!editing && e.clipboardData.files.length) {
                        e.preventDefault();
                        void images.add([...e.clipboardData.files]);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void submit();
                      }
                    }}
                  />
                  <button
                    className="btn-main size-11 shrink-0 px-0"
                    aria-label={t('send')}
                    disabled={images.busy > 0 || (!text.trim() && (editing !== null || !images.list.length))}
                  >
                    <Send size={19} />
                  </button>
                </div>
              </form>
            )}
            {thread !== null && (
              <Thread
                root={thread}
                base={base}
                live={list}
                canSend={c.canSend}
                onClose={() => setThread(null)}
                onSend={(body) =>
                  void deliver({
                    clientId: crypto.randomUUID(),
                    body,
                    replyTo: thread,
                    images: [],
                    gif: null,
                    failed: false,
                  })
                }
              />
            )}
            {more && (
              <EmotePicker
                faces
                onClose={() => setMore(null)}
                onPick={(e) => {
                  setMore(null);
                  react(more, codeOf(e.id));
                }}
              />
            )}
            {gifOpen && (
              <GifPicker
                onClose={closeGifs}
                onPick={(gif) => {
                  setGifOpen(false);
                  setReplying(null);
                  stick.current = true;
                  void deliver({
                    clientId: crypto.randomUUID(),
                    body: '',
                    replyTo: replying?.id ?? null,
                    images: [],
                    gif,
                    failed: false,
                  });
                }}
              />
            )}
            {group &&
              (c.kind === 'group' ? (
                <GroupPeople id={id} others={c.others} team={c.team} onClose={() => setGroup(false)} />
              ) : (
                <TalkInfo c={c} title={title} onClose={() => setGroup(false)} />
              ))}
            {removing && (
              <Confirm
                title={t('remove')}
                text={t('confirmRemove')}
                action={t('remove')}
                onClose={() => setRemoving(null)}
                onOk={() => act(() => api(`/api/messages/${removing.id}`, 'DELETE'))}
              />
            )}
          </section>
        );
      }}
    </Load>
  );
}

/** Uma mensagem e tudo o que responderam a ela. As respostas continuam também no canal, na ordem em que chegaram. */
function Thread({
  root,
  base,
  live,
  canSend,
  onSend,
  onClose,
}: {
  root: number;
  base: string;
  live: Message[];
  canSend: boolean;
  onSend: (body: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { when } = useDates();
  const q = useApi<ChatPage>(`${base}?thread=${root}`);
  const [text, setText] = useState('');
  const end = useRef<HTMLLIElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const map = new Map((q.data?.messages ?? []).map((m) => [m.id, m]));
  for (const m of live) if (m.id === root || m.thread_id === root) map.set(m.id, m);
  const all = [...map.values()].sort((a, b) => a.id - b.id);
  const size = all.length;
  useEffect(() => {
    if (size > 1) end.current?.scrollIntoView({ block: 'nearest' });
  }, [size]);
  const send = () => {
    const value = text.trim();
    if (!value) return;
    setText('');
    onSend(value);
  };
  return (
    <Modal title={t('thread')} onClose={onClose}>
      <Load q={q} rows={2}>
        {() => (
          <ol
            className="grid max-h-[55dvh] gap-4 overflow-y-auto overscroll-contain"
            tabIndex={0}
            aria-label={t('thread')}
          >
            {all.map((m) => (
              <li key={m.id} className={`flex gap-3 ${m.id === root ? 'border-b border-line pb-4' : ''}`}>
                <Avatar user={m.author} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{m.author.name}</span>
                    <time className="text-sm text-dim" dateTime={m.created_at}>
                      {when(m.created_at)}
                    </time>
                  </p>
                  {m.deleted ? (
                    <p className="text-dim italic">{t('removed')}</p>
                  ) : (
                    <>
                      {m.body && <Prose text={m.body} emotes />}
                      <Gallery images={m.images} by={m.author.name} />
                      {m.gif && <GifView of={m.client_id} gif={m.gif} by={m.author.name} />}
                    </>
                  )}
                </div>
              </li>
            ))}
            <li ref={end} aria-hidden="true" />
          </ol>
        )}
      </Load>
      {canSend && (
        <form
          className="mt-4 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <EmoteButton
            className="icon-btn size-11 shrink-0"
            onPick={(e) => (e.face ? setText(insertEmote(field.current, text, e)) : onSend(codeOf(e.id)))}
          />
          <textarea
            ref={field}
            rows={1}
            className="field field-sizing-content max-h-32 resize-none"
            maxLength={4000}
            placeholder={t('writeReply')}
            aria-label={t('writeReply')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button className="btn-main size-11 shrink-0 px-0" aria-label={t('send')} disabled={!text.trim()}>
            <Send size={19} />
          </button>
        </form>
      )}
    </Modal>
  );
}

/** De quem ou de onde é a conversa, com o caminho para o perfil ou a comunidade. */
function TalkInfo({
  c,
  title,
  onClose,
}: {
  c: ChatPage['conversation'];
  title: string;
  onClose: () => void;
}) {
  const t = useT();
  const page = useApi<CommunityPage>(c.community ? `/api/communities/${c.community}` : null);
  const people = c.community
    ? (page.data?.members ?? []).filter((m) => m.status === 'active').map((m) => m.card)
    : c.others;
  return (
    <Modal title={title} onClose={onClose}>
      {c.community && (
        <Link to={`/c/${c.community}`} className="btn-soft mb-5">
          <Hash size={17} />
          {c.communityName}
        </Link>
      )}
      <h3 className="mb-3 text-lg">{t(c.community ? 'members' : 'participants')}</h3>
      <ul className="grid max-h-[50dvh] gap-3 overflow-y-auto">
        {people.map((o) => (
          <li key={o.id}>
            <Person user={o} size={40} sub={`@${o.handle}`} />
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function GroupPeople({
  id,
  others,
  team,
  onClose,
}: {
  id: string;
  others: Card[];
  /** Numa equipe, entrar é por convite, na página dela. */
  team: string | null;
  onClose: () => void;
}) {
  const t = useT();
  const act = useAct();
  const go = useNavigate();
  const qc = useQueryClient();
  const [leaving, setLeaving] = useState(false);
  const more = useFriends().filter((f) => !others.some((o) => o.id === f.card.id));
  const refresh = () =>
    qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('/api/conv') });
  if (leaving)
    return (
      <Confirm
        title={t('leaveGroup')}
        text={t('leaveGroupText')}
        action={t('leaveGroup')}
        onClose={() => setLeaving(false)}
        onOk={async () => {
          if (await act(() => api(`/api/conversations/${id}/members/me`, 'DELETE'))) {
            void go('/chat?area=chatGroups');
            void refresh();
          }
        }}
      />
    );
  return (
    <Modal title={t('groupPeople')} onClose={onClose}>
      <ul className="grid gap-3">
        {others.map((o) => (
          <li key={o.id}>
            <Person user={o} size={38} sub={`@${o.handle}`} />
          </li>
        ))}
      </ul>
      {team && (
        <Link to={`/play/team/${team}`} className="btn-main mt-6">
          <Swords size={18} />
          {t('teamPage')}
        </Link>
      )}
      {!team && more.length > 0 && others.length < 9 && (
        <>
          <h3 className="mt-6 mb-3 font-display text-lg font-semibold">{t('addFriend')}</h3>
          <ul className="grid gap-3">
            {more.map((f) => (
              <li key={f.card.id} className="flex items-center justify-between gap-3">
                <Person user={f.card} size={38} />
                <button
                  className="btn-soft"
                  onClick={() =>
                    void act(async () => {
                      await api(`/api/conversations/${id}/members`, 'POST', { userId: f.card.id });
                      await refresh();
                    })
                  }
                >
                  {t('addToGroup')}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <button className="btn-bad mt-6" onClick={() => setLeaving(true)}>
        {t('leaveGroup')}
      </button>
    </Modal>
  );
}

function NewGroup({ onClose }: { onClose: () => void }) {
  const t = useT();
  const act = useAct();
  const go = useNavigate();
  const friends = useFriends();
  return (
    <Modal title={t('newGroup')} onClose={onClose}>
      {friends.length ? (
        <Form
          action={t('newGroup')}
          onSubmit={(f) =>
            act(async () => {
              const r = await api<{ id: string }>('/api/conversations', 'POST', {
                name: str(f, 'name'),
                userIds: f.getAll('who'),
              });
              void go(`/chat/${r.id}`);
            })
          }
        >
          <Field label={t('name')}>
            <input name="name" className="field" required maxLength={60} />
          </Field>
          <fieldset className="grid gap-1">
            <legend className="label">{t('friends')}</legend>
            {friends.map((f) => (
              <label
                key={f.card.id}
                className="flex min-h-12 items-center gap-3 rounded-lg px-2 hover:bg-raise"
              >
                <input type="checkbox" name="who" value={f.card.id} className="size-5 accent-lime" />
                <Avatar user={f.card} size={34} />
                <span className="truncate">{f.card.name}</span>
              </label>
            ))}
          </fieldset>
        </Form>
      ) : (
        <Empty text={t('groupNeedsFriends')}>
          <Link className="btn-soft" to="/friends">
            {t('findPlayers')}
          </Link>
        </Empty>
      )}
    </Modal>
  );
}
