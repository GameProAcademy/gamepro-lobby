import {
  codeOf,
  emoteOf,
  levelForXp,
  ownsPack,
  passPlans,
  packsBetween,
  PACKS,
  EMOTES,
  splitEmotes,
  type Emote as Item,
} from '@lobby/shared';
import { ArrowUpRight, Lock, Smile } from 'lucide-react';
import { use, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useMe } from './api';
import { LocaleContext, useT } from './i18n';
import { Modal, PassMedal, Toggle } from './ui';

// ───────────── Animar ou não, por aparelho. Quem pediu menos movimento no sistema já vê tudo parado (regra no próprio desenho).
const KEY = 'lobby.emotes';
const listeners = new Set<() => void>();
let moving = true;
try {
  moving = localStorage.getItem(KEY) !== 'still';
} catch {
  /* vale o padrão */
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
const useMoving = () => useSyncExternalStore(subscribe, () => moving);
export function EmoteToggle() {
  const t = useT();
  const on = useMoving();
  return (
    <Toggle
      label={t('emoteMotion')}
      on={on}
      set={(v) => {
        moving = v;
        try {
          if (v) localStorage.removeItem(KEY);
          else localStorage.setItem(KEY, 'still');
        } catch {
          /* vale só nesta visita */
        }
        listeners.forEach((f) => f());
      }}
    />
  );
}

const useName = () => {
  const t = useT();
  return (e: Item) => `${t(`pk_${e.pack}`)}: ${e.face ? t(`fc_${e.face}`) : e.plain}`;
};
export function Emote({ e, size, mute }: { e: Item; size: number; mute?: boolean }) {
  const name = useName()(e);
  const on = useMoving();
  return (
    <img
      src={`/emotes/${encodeURIComponent(e.id)}.svg${on ? '' : '#still'}`}
      alt={mute ? '' : name}
      title={name}
      width={size}
      height={e.face ? size : Math.round(size * 0.75)}
      loading="lazy"
      decoding="async"
      draggable={false}
      className="inline-block shrink-0 align-[-0.35em]"
    />
  );
}
/** Reação: emoji comum ou de pacote. */
export function Reaction({ code, size = 24 }: { code: string; size?: number }) {
  const e = emoteOf(code);
  return e ? <Emote e={e} size={size} /> : code;
}

/** Quantos desenhos um texto mostra. Daí em diante vira emoji comum, para ninguém travar a tela dos outros. */
const MAX = 30;
/** Texto com emojis. Mensagem só de emojis aparece maior, e figurinha sempre aparece grande. */
export function withEmotes(text: string, rest: (s: string, key: string) => ReactNode): ReactNode {
  const parts = splitEmotes(text);
  const drawn = parts.filter((p) => typeof p !== 'string').length;
  if (!drawn) return rest(text, 't');
  const alone = drawn <= 6 && parts.every((p) => typeof p !== 'string' || !p.trim());
  let n = 0;
  return parts.map((p, i) => {
    if (typeof p === 'string') return rest(p, `t${i}`);
    if (++n > MAX) return p.plain;
    return <Emote key={i} e={p} size={p.face ? (alone ? 64 : 28) : n <= 3 ? 176 : 64} />;
  });
}

// ───────────── Escolher
export function EmotePicker({
  faces,
  onPick,
  onClose,
}: {
  /** Só emojis, sem figurinhas: reações. */
  faces?: boolean;
  onPick: (e: Item) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Modal title={t('emotes')} onClose={onClose}>
      <PackList faces={faces} onPick={onPick} />
      <Link to="/progress/emotes" className="btn-soft mt-5" onClick={onClose}>
        {t('emotesAll')}
      </Link>
    </Modal>
  );
}
export function PackList({ faces, onPick }: { faces?: boolean | undefined; onPick?: (e: Item) => void }) {
  const t = useT();
  const me = useMe();
  const { locale } = use(LocaleContext);
  const who = { level: levelForXp(me?.xp ?? 0), pass: me?.pass === true };
  // O do Passe vem primeiro: é o mais especial, e sozinho no fim da lista ninguém acharia.
  const packs = [...PACKS].sort((a, b) => a.level - b.level);
  return (
    <ul className={onPick ? 'grid gap-5' : 'grid gap-4 xl:grid-cols-2'}>
      {packs.map((p) => {
        const open = ownsPack(p, who);
        const pass = p.id === 'wolf';
        const items = [...EMOTES.values()].filter((e) => e.pack === p.id && (e.face || !faces));
        return (
          <li
            key={p.id}
            data-pack={p.id}
            data-open={open}
            className={onPick ? '' : `panel p-4 sm:p-5 ${pass ? 'xl:col-span-2' : ''}`}
            style={
              onPick || !(open || pass)
                ? {}
                : {
                    borderColor: `${p.color}66`,
                    backgroundImage: `linear-gradient(120deg, ${p.color}1f, transparent 55%)`,
                  }
            }
          >
            <p className="mb-2 flex items-baseline justify-between gap-3">
              <span
                className="flex items-center gap-2 font-display text-lg font-medium"
                style={open ? { color: p.color } : {}}
              >
                {pass && <PassMedal size={24} />}
                {t(`pk_${p.id}`)}
              </span>
              <span className={`flex items-center gap-1.5 text-sm ${open ? 'text-lime' : 'text-dim'}`}>
                {!open && <Lock size={14} />}
                {open ? t('emoteOpen') : pass ? t('passOnly') : t('emoteAt').replace('{n}', String(p.level))}
              </span>
            </p>
            {pass && !onPick && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-[62ch] text-dim">{t(open ? 'passPackMine' : 'passPackHelp')}</p>
                {!open && !me?.covered && (
                  <a className="btn-main" href={passPlans(locale, 'emotes')} target="_blank" rel="noopener">
                    {t('passSee')}
                    <ArrowUpRight size={17} aria-hidden />
                  </a>
                )}
              </div>
            )}
            {[items.filter((e) => e.face), items.filter((e) => !e.face)].map((row, i) => (
              <div
                key={i}
                className={`flex flex-wrap items-center gap-1 ${open ? '' : 'opacity-65 saturate-[.35]'}`}
              >
                {row.map((e) =>
                  onPick ? (
                    <button
                      key={e.id}
                      type="button"
                      disabled={!open}
                      className="grid min-h-12 min-w-12 place-items-center rounded-lg p-1 transition-transform duration-300 enabled:hover:-translate-y-0.5 enabled:hover:bg-raise disabled:cursor-not-allowed"
                      onClick={() => onPick(e)}
                    >
                      <Emote e={e} size={e.face ? 40 : 96} />
                    </button>
                  ) : (
                    <span key={e.id} className="p-1">
                      <Emote e={e} size={e.face ? 52 : 120} />
                    </span>
                  ),
                )}
              </div>
            ))}
          </li>
        );
      })}
    </ul>
  );
}

/** Põe o código onde está o cursor, com espaço em volta, e devolve o texto novo. */
export function insertEmote(field: HTMLTextAreaElement | null, text: string, e: Item): string {
  const at = field?.selectionStart ?? text.length;
  const to = field?.selectionEnd ?? at;
  const before = text.slice(0, at);
  const gap = before && !/\s$/.test(before) ? ' ' : '';
  const next = `${before}${gap}${codeOf(e.id)} ${text.slice(to).trimStart()}`;
  const caret = at + gap.length + codeOf(e.id).length + 1;
  // Depois do próximo desenho da tela: antes disso o campo ainda tem o texto antigo.
  requestAnimationFrame(() => {
    field?.focus();
    field?.setSelectionRange(caret, caret);
  });
  return next;
}
/** Botão que abre os pacotes, ao lado de um campo de texto. */
export function EmoteButton({
  className = 'icon-btn',
  onPick,
}: {
  className?: string;
  onPick: (e: Item) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={t('emotePick')}
        title={t('emotePick')}
        onClick={() => setOpen(true)}
      >
        <Smile size={20} />
      </button>
      {open && (
        <EmotePicker
          onClose={() => setOpen(false)}
          onPick={(e) => {
            setOpen(false);
            onPick(e);
          }}
        />
      )}
    </>
  );
}
/** O campo mostra o código; aqui dá para ver o desenho antes de enviar. */
export function EmotePreview({ text }: { text: string }) {
  const t = useT();
  const items = splitEmotes(text).filter((p) => typeof p !== 'string');
  if (!items.length) return null;
  return (
    <p className="mb-2 flex flex-wrap items-center gap-1 px-1" aria-label={t('emotePreview')}>
      {items.slice(0, 12).map((e, i) => (
        <Emote key={i} e={e} size={e.face ? 32 : 56} />
      ))}
    </p>
  );
}
/** Pacotes que abriram nesta subida de nível. */
export function NewPacks({ from, to }: { from: number; to: number }) {
  const t = useT();
  const packs = packsBetween(from, to);
  if (!packs.length) return null;
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-2">
      <Link to="/progress/emotes" className="font-medium text-lime hover:underline">
        {t('emoteNew')}
      </Link>
      {packs.slice(0, 3).map((p) => {
        const e = EMOTES.get(`${p.id}-cool`);
        return e && <Emote key={p.id} e={e} size={34} />;
      })}
    </span>
  );
}
