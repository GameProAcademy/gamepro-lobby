import type { Locale } from '@lobby/shared';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { use, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api, type Me } from './api';
import { LocaleContext, useT } from './i18n';
import { useQueryClient } from '@tanstack/react-query';

/** Mesma ordem, bandeiras e desenho do seletor de id.gamepro.gg, gamepro.academy e gamepro.network. */
const OPTIONS: [Locale, string, string][] = [
  ['pt-BR', 'br', 'Português (Brasil)'],
  ['en', 'us', 'English'],
  ['es', 'es', 'Español'],
  ['fr', 'fr', 'Français'],
  ['pt-PT', 'pt', 'Português (Portugal)'],
];
/** Nome do idioma com a bandeira. Imagem, não emoji: o Windows não desenha bandeira em emoji. */
export function Lang({ code }: { code: string }) {
  const o = OPTIONS.find(([l]) => l === code);
  if (!o) return code;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap" translate="no" lang={o[0]}>
      <Flag code={o[1]} />
      {o[2]}
    </span>
  );
}

const Flag = ({ code }: { code: string }) => (
  <img src={`/flags/${code}.svg`} alt="" width={16} height={12} className="lang-flag" />
);

/** Menu suspenso de idiomas: teclado, Esc, clique fora e foco. Um `select` do navegador não mostra bandeira. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = () => [...(box.current?.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]') ?? [])];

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
  return { open, setOpen, box, trigger, close, onKey };
}

/** Escolha de idioma em formulários e filtros. `any` é o texto de "nenhum em especial". */
export function LangSelect({
  value,
  onChange,
  any,
  name,
}: {
  value: string;
  onChange?: (l: string) => void;
  any?: string;
  name?: string;
}) {
  const t = useT();
  const m = useMenu();
  const [own, setOwn] = useState(value);
  const [flip, setFlip] = useState(false);
  const now = onChange ? value : own;
  return (
    <div ref={m.box} className="relative">
      {name && <input type="hidden" name={name} value={now} />}
      <button
        ref={m.trigger}
        type="button"
        className="field flex items-center justify-between gap-2 text-left"
        aria-label={`${t('language')}: ${OPTIONS.find(([l]) => l === now)?.[2] ?? any ?? ''}`}
        aria-haspopup="menu"
        aria-expanded={m.open}
        onClick={(e) => {
          // Perto da borda direita, o menu abre para a esquerda: não pode sair da tela do celular.
          setFlip(e.currentTarget.getBoundingClientRect().left + 230 > window.innerWidth);
          m.setOpen(!m.open);
        }}
      >
        {now ? <Lang code={now} /> : any}
        <ChevronDown size={16} aria-hidden className="shrink-0" />
      </button>
      {m.open && (
        <div
          role="menu"
          aria-label={t('language')}
          className={`lang-menu min-w-full ${flip ? '' : 'right-auto! left-0'}`}
          onKeyDown={m.onKey}
        >
          {[...(any ? [['', '', any] as const] : []), ...OPTIONS].map(([l, code, label]) => (
            <button
              key={l}
              type="button"
              role="menuitemradio"
              aria-checked={l === now}
              tabIndex={-1}
              className="lang-item"
              onClick={() => {
                setOwn(l);
                onChange?.(l);
                m.close();
              }}
            >
              {code && <Flag code={code} />}
              {label}
              {l === now && <Check size={16} aria-hidden className="absolute right-2" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Language({ me }: { me: Me | null }) {
  const { locale, setLocale } = use(LocaleContext);
  const t = useT();
  const { open, setOpen, box, trigger, close, onKey } = useMenu();
  const qc = useQueryClient();
  const current = OPTIONS.find(([l]) => l === locale) ?? OPTIONS[0];
  const choose = (l: Locale) => {
    setLocale(l);
    if (me)
      void api('/api/me', 'PATCH', { locale: l })
        // Vendo só no próprio idioma, trocar de idioma troca o que aparece.
        .then(() => (me.own_language ? qc.invalidateQueries() : undefined))
        .catch(() => {});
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
