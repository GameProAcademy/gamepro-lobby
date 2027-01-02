import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { campaign, choose, screenOf, useChoice } from './cookies';
import { useT } from './i18n';

/** Aviso e medição, que só existe depois de permitida. */
export function CookieNotice() {
  const t = useT();
  const choice = useChoice();
  const shown = !choice;
  // Com o aviso na tela, o fim da página continua ao alcance.
  useEffect(() => {
    if (!shown) return;
    document.body.style.paddingBottom = '13rem';
    return () => void (document.body.style.paddingBottom = '');
  }, [shown]);
  if (choice === 'granted') return <Measure />;
  if (!shown) return null;
  return (
    <section
      aria-label={t('cookies')}
      className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-xl flex-wrap items-center gap-3 rounded-2xl border border-line bg-panel p-4 shadow-2xl shadow-black"
    >
      <p className="text-sm">{t('cookieAsk')}</p>
      <div className="ml-auto flex gap-2">
        <button className="btn-soft" onClick={() => choose('denied')}>
          {t('cookieRefuse')}
        </button>
        <button className="btn-main" onClick={() => choose('granted')}>
          {t('cookieAccept')}
        </button>
      </div>
    </section>
  );
}

/** O Google Analytics mora num iframe do próprio Lobby (/measure) e só recebe o nome genérico da tela. */
function Measure() {
  const { pathname } = useLocation();
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const last = useRef('');
  const screen = screenOf(pathname);
  useEffect(() => {
    const hear = (e: MessageEvent<{ measure?: string }>) => {
      if (e.origin === location.origin && e.source === frame.current?.contentWindow && e.data.measure)
        setReady(true);
    };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  }, []);
  useEffect(() => {
    if (!ready || last.current === screen) return;
    const first = !last.current;
    const before = last.current ? location.origin + last.current : outside();
    last.current = screen;
    frame.current?.contentWindow?.postMessage(
      {
        page_location: location.origin + screen + (first ? campaign(location.search) : ''),
        page_title: `Lobby ${screen}`,
        page_referrer: before,
      },
      location.origin,
    );
  }, [ready, screen]);
  // Sem origem: o endereço verdadeiro da tela não chega ao Google nem como página de origem.
  return (
    <iframe
      ref={frame}
      src="/measure"
      title=""
      referrerPolicy="no-referrer"
      hidden
      aria-hidden
      tabIndex={-1}
    />
  );
}
/** De onde a pessoa veio: só o site, sem a página. */
function outside() {
  try {
    const { origin } = new URL(document.referrer);
    return origin === location.origin ? '' : `${origin}/`;
  } catch {
    return '';
  }
}
