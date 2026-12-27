import { Check, ChevronDown, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useGames, useMe, type Game } from './api';
import { Art } from './art';
import { hasKey, useT } from './i18n';
import { Modal, spine } from './ui';

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Gênero no idioma de quem lê; gênero novo, criado no Admin, aparece como foi escrito. */
export function useGenre() {
  const t = useT();
  return (genre: string) => {
    const key = `genre_${genre.toLowerCase().replace(/[^a-z]+/g, '_')}`;
    return hasKey(key) ? t(key) : genre;
  };
}

/** Busca pelo nome, pelo apelido ("cs", "fifa", "xadrez") ou pelo gênero; o que começa igual vem antes. */
export function useGameSearch(text: string, among?: Game[]) {
  const all = useGames();
  const genre = useGenre();
  const list = among ?? all;
  const words = plain(text).split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const start = words.join(' ');
  return list
    .flatMap((g) => {
      const name = plain(g.name);
      const known = plain(`${g.name} ${g.id} ${g.aliases}`);
      const hay = `${known} ${plain(`${g.genre} ${genre(g.genre)}`)}`;
      if (!words.every((w) => hay.includes(w))) return [];
      const rank =
        name.startsWith(start) || g.aliases.split(' ').includes(start)
          ? 0
          : ` ${known}`.includes(` ${start}`)
            ? 1
            : 2;
      return [{ g, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.g);
}

/** Janela para achar um jogo entre todos. Com `picked`, marca vários; sem, escolhe um e fecha. */
export function GamePicker({
  picked,
  full,
  none,
  onPick,
  onClose,
}: {
  picked?: string[];
  /** Já escolheu o máximo: só dá para desmarcar. */
  full?: boolean;
  /** Primeira linha para não escolher jogo nenhum. */
  none?: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const me = useMe();
  const genre = useGenre();
  const [text, setText] = useState('');
  const found = useGameSearch(text);
  const mine = useMemo(() => new Set(me?.games.map((g) => g.gameId)), [me]);
  // Sem busca, os jogos da própria pessoa vêm primeiro.
  const list = text.trim()
    ? found
    : [...found].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));
  const choose = (id: string) => {
    onPick(id);
    if (!picked) onClose();
  };
  const row =
    'flex w-full min-h-14 items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-raise disabled:opacity-50';
  // Fora do formulário que abriu a janela: um formulário não pode ficar dentro do outro.
  return createPortal(
    <Modal title={t('pickGame')} onClose={onClose}>
      <form
        role="search"
        className="sticky top-0 z-10 bg-panel pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const first = list[0];
          if (first && text.trim() && !(full && !picked?.includes(first.id))) choose(first.id);
        }}
      >
        <span className="relative block">
          <Search size={18} aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
          <input
            type="search"
            className="field pl-10"
            aria-label={t('searchGames')}
            placeholder={t('searchGames')}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </span>
      </form>
      <ul className="grid min-h-72 content-start gap-0.5">
        {none && !text.trim() && (
          <li>
            <button type="button" className={row} onClick={() => choose('')}>
              {none}
            </button>
          </li>
        )}
        {list.map((g) => {
          const on = picked?.includes(g.id);
          return (
            <li key={g.id} className="[contain-intrinsic-size:auto_3.5rem] [content-visibility:auto]">
              <button
                type="button"
                className={row}
                disabled={Boolean(full && !on)}
                {...(picked ? { 'aria-pressed': Boolean(on) } : {})}
                onClick={() => choose(g.id)}
              >
                <span className="relative h-11 w-9 shrink-0 overflow-hidden rounded-md border border-line">
                  <Art id={g.id} accent={g.accent} className="absolute inset-0 size-full" tall />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{g.name}</span>
                  <span className="block truncate text-sm text-dim">{genre(g.genre)}</span>
                </span>
                {on && <Check size={20} className="shrink-0 text-lime" aria-hidden />}
              </button>
            </li>
          );
        })}
        {!list.length && <li className="p-4 text-dim">{t('searchNone')}</li>}
      </ul>
      {picked && (
        <div className="sticky bottom-0 -mx-1 bg-panel px-1 pt-3">
          <button type="button" className="btn-main w-full" onClick={onClose}>
            {t('pickDone')}
            {picked.length > 0 && ` (${picked.length})`}
          </button>
        </div>
      )}
    </Modal>,
    document.body,
  );
}

/** Campo de um jogo só, para filtros e formulários. */
export function GameSelect({
  value,
  onChange,
  name = 'game',
  any = true,
  disabled,
}: {
  value?: string;
  onChange?: (id: string) => void;
  name?: string;
  any?: boolean;
  disabled?: boolean;
}) {
  const t = useT();
  const games = useGames();
  const [own, setOwn] = useState(value ?? '');
  const [open, setOpen] = useState(false);
  const id = onChange ? (value ?? '') : own;
  const none = any ? t(onChange ? 'allGames' : 'any') : undefined;
  const label = games.find((g) => g.id === id)?.name ?? none ?? t('pickGame');
  return (
    <>
      <button
        type="button"
        className="field flex items-center gap-2 text-left"
        aria-haspopup="dialog"
        aria-label={`${t('game')}: ${label}`}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronDown size={17} aria-hidden className="shrink-0 text-dim" />
      </button>
      {!onChange && <input type="hidden" name={name} value={id} />}
      {open && (
        <GamePicker {...(none ? { none } : {})} onPick={onChange ?? setOwn} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

/** Vários jogos, cada um com os próprios campos (patente, função, modo...). */
export function GameList<T extends { gameId: string }>({
  value,
  onChange,
  blank,
  max,
  children,
}: {
  value: T[];
  onChange: (list: T[]) => void;
  blank: (id: string) => T;
  max: number;
  children: (g: Game, item: T, patch: (v: Partial<T>) => void) => ReactNode;
}) {
  const t = useT();
  const games = useGames();
  const [open, setOpen] = useState(false);
  const drop = (id: string) => onChange(value.filter((x) => x.gameId !== id));
  return (
    <div className="grid gap-2">
      {value.map((item) => {
        const g = games.find((x) => x.id === item.gameId);
        if (!g) return null;
        const fields = children(g, item, (v) =>
          onChange(value.map((x) => (x.gameId === g.id ? { ...x, ...v } : x))),
        );
        return (
          <div key={g.id} style={spine(g.accent)} className="spine rounded-lg bg-coal py-1 pr-1 pl-3">
            <div className="flex min-h-11 items-center gap-3">
              <span className="min-w-0 flex-1 truncate font-medium">{g.name}</span>
              <button
                type="button"
                className="btn-ghost"
                aria-label={`${t('dropGame')}: ${g.name}`}
                onClick={() => drop(g.id)}
              >
                {t('dropGame')}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 pr-2 pb-2 empty:hidden">{fields}</div>
          </div>
        );
      })}
      <button
        type="button"
        className="btn-soft justify-self-start"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {t('newGame')}
      </button>
      {open && (
        <GamePicker
          picked={value.map((x) => x.gameId)}
          full={value.length >= max}
          onPick={(id) => (value.some((x) => x.gameId === id) ? drop(id) : onChange([...value, blank(id)]))}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
