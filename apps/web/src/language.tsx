import type { Locale } from '@lobby/shared';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { use, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api, type Me } from './api';
import { LocaleContext, useT } from './i18n';

/** Mesma ordem, bandeiras e desenho do seletor de id.gamepro.gg, gamepro.academy e gamepro.network. */
const OPTIONS: [Locale, string, string][] = [
  ['pt-BR', 'br', 'Português (Brasil)'],
  ['en', 'us', 'English'],
  ['es', 'es', 'Español'],
  ['fr', 'fr', 'Français'],
  ['pt-PT', 'pt', 'Português (Portugal)'],
];
const Flag = ({ code }: { code: string }) => (
  <img src={`/flags/${code}.svg`} alt="" width={16} height={12} className="lang-flag" />
);

export function Language({ me }: { me: Me | null }) {
  const { locale, setLocale } = use(LocaleContext);
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = () => [...(box.current?.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]') ?? [])];
  const current = OPTIONS.find(([l]) => l === locale) ?? OPTIONS[0];

  useEffect(() => {
    if (!open) return;
    items()
      .find((b) => b.ariaChecked === 'true')
      ?.focus();
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return close();
    if (e.key === 'Tab') return setOpen(false);
    const list = items();
    const at = list.findIndex((b) => b === document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    list.at(to % list.length)?.focus();
  };
  const choose = (l: Locale) => {
    setLocale(l);
    if (me) void api('/api/me', 'PATCH', { locale: l }).catch(() => {});
    close();
  };

  return (
    <div ref={box} className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        className="lang-trigger"
        aria-label={`${t('language')}: ${current?.[2] ?? ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Globe size={14} aria-hidden className="text-dim" />
        <Flag code={current?.[1] ?? 'br'} />
        <ChevronDown size={16} aria-hidden className="opacity-50" />
      </button>
      {open && (
        <div role="menu" aria-label={t('language')} className="lang-menu" onKeyDown={onKey}>
          {OPTIONS.map(([l, code, name]) => (
            <button
              key={l}
              type="button"
              role="menuitemradio"
              aria-checked={l === locale}
              tabIndex={-1}
              lang={l}
              className="lang-item"
              onClick={() => choose(l)}
            >
              <Flag code={code} />
              {name}
              {l === locale && <Check size={16} aria-hidden className="absolute right-2" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
