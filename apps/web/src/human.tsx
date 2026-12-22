import { use, useEffect, useRef, useState } from 'react';
import { api, onHuman } from './api';
import { LocaleContext, useT } from './i18n';
import { Modal, useAct } from './ui';

/** Abre quando o servidor pede; ao passar, a ação que a pessoa tentou continua sozinha. */
export function HumanCheck() {
  const t = useT();
  const act = useAct();
  const { locale } = use(LocaleContext);
  const [open, setOpen] = useState(0);
  const [failed, setFailed] = useState(false);
  const done = useRef<(ok: boolean) => void>(undefined);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(
    () =>
      onHuman(
        () =>
          new Promise((ok) => {
            done.current = ok;
            setFailed(false);
            setOpen((n) => n + 1);
          }),
      ),
    [],
  );
  const finish = (ok: boolean) => {
    done.current?.(ok);
    done.current = undefined;
    setOpen(0);
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });
  useEffect(() => {
    if (!open) return;
    const hear = (e: MessageEvent<{ human?: string; humanError?: boolean }>) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data.humanError !== undefined) setFailed(e.data.humanError);
      if (e.data.human)
        void act(() => api('/api/human', 'POST', { token: e.data.human })).then((ok) =>
          finishRef.current(ok),
        );
    };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  }, [open, act]);
  if (!open) return null;
  return (
    <Modal title={t('humanTitle')} onClose={() => finish(false)}>
      <p className="mb-4 text-dim">{t('humanText')}</p>
      <iframe
        ref={frame}
        src={`/human?lang=${locale.toLowerCase()}`}
        title={t('humanTitle')}
        className="h-20 w-full rounded-lg"
      />
      {failed && (
        <p role="alert" className="mt-3 text-danger">
          {t('err_human_failed')}
        </p>
      )}
    </Modal>
  );
}
