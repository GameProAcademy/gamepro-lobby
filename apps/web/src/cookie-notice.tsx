import { Cookie } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import {
  campaign,
  choose,
  cookieWindow,
  measures,
  screenOf,
  startCookies,
  useCookies,
  useCookieWindow,
} from './cookies';
import { useT } from './i18n';
import { Modal, Toggle } from './ui';

const PRIVACY = 'https://gamepro.network/privacy';

/** Aviso, janela de preferências e a medição, que só existe enquanto estiver permitida. */
export function CookieNotice() {
  const t = useT();
  const cookies = useCookies();
  const open = useCookieWindow();
  useEffect(() => void startCookies(), []);
  const ask = cookies.region === 'ask';
  const shown = Boolean(cookies.region && !cookies.choice);
  // Com o aviso na tela, o fim da página continua ao alcance.
  useEffect(() => {
    if (!shown) return;
    document.body.style.paddingBottom = '13rem';
    return () => void (document.body.style.paddingBottom = '');
  }, [shown]);
  return (
    <>
      {shown && !open && (
        <section
          aria-label={t('cookies')}
          className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-xl rounded-2xl border border-line bg-panel p-4 shadow-2xl shadow-black"
        >
          <p className="text-sm">{t(ask ? 'cookieAsk' : 'cookieOn')}</p>
          <div className="mt-3 flex flex-wrap justify-end gap-2 max-sm:*:flex-auto">
            <button className="btn-soft" onClick={() => cookieWindow(true)}>
              {t('cookiePrefs')}
            </button>
            {ask && (
              <button className="btn-soft" onClick={() => choose('denied')}>
                {t('cookieRefuse')}
              </button>
            )}
            <button className="btn-soft" onClick={() => choose('granted')}>
              {t(ask ? 'cookieAccept' : 'cookieOk')}
            </button>
          </div>
        </section>
      )}
      {open && <Preferences on={measures(cookies)} ask={ask} />}
      {measures(cookies) && <Measure />}
    </>
  );
}

function Preferences({ on, ask }: { on: boolean; ask: boolean }) {
  const t = useT();
  const [value, setValue] = useState(on);
  return (
    <Modal title={t('cookies')} onClose={() => cookieWindow(false)}>
      <div className="panel divide-y divide-line/70">
        <div>
          <Toggle label={`${t('cookieNeeded')} · ${t('cookieAlways')}`} on disabled set={() => {}} />
          <p className="px-4 pb-3 text-sm text-dim">{t('cookieNeededText')}</p>
        </div>
        <div>
          <Toggle
            label={ask ? t('cookieMeasure') : `${t('cookieMeasure')} · ${t('cookieDefault')}`}
            on={value}
            set={setValue}
          />
          <p className="px-4 pb-3 text-sm text-dim">{t('cookieMeasureText')}</p>
        </div>
      </div>
      <p className="my-4">
        <a href={PRIVACY} target="_blank" rel="noopener noreferrer" className="text-lime hover:underline">
          {t('rulesPrivacy')}
        </a>
      </p>
      <div className="flex flex-wrap gap-2 *:flex-auto">
        {ask && (
          <button className="btn-soft" onClick={() => choose('denied')}>
            {t('cookieRefuse')}
          </button>
        )}
        <button className="btn-soft" onClick={() => choose(value ? 'granted' : 'denied')}>
          {t('cookieSave')}
        </button>
        <button className="btn-soft" onClick={() => choose('granted')}>
          {t('cookieAccept')}
        </button>
      </div>
    </Modal>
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

export function CookieButton({ className = 'btn-soft' }: { className?: string }) {
  const t = useT();
  return (
    <button className={className} onClick={() => cookieWindow(true)}>
      {className === 'btn-soft' && <Cookie size={18} aria-hidden />}
      {t('cookies')}
    </button>
  );
}
