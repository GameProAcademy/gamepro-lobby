import { BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, useMe } from './api';
import { useT, type Key } from './i18n';
import { Toggle, useAct } from './ui';

const MARK = 'lobby.push';
const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const apple = /iPhone|iPad/.test(navigator.userAgent);
const mark = (id?: string | null) => {
  try {
    if (id === undefined) return localStorage.getItem(MARK);
    if (id) localStorage.setItem(MARK, id);
    else localStorage.removeItem(MARK);
  } catch {
    /* armazenamento bloqueado */
  }
  return null;
};
const current = async () =>
  (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();
const register = (s: PushSubscription) => {
  const { endpoint, keys } = s.toJSON();
  return api('/api/push', 'POST', { endpoint, keys });
};
const bytes = (key: string) =>
  Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

async function turnOn(userId: string) {
  // O pedido vem primeiro: o navegador só o mostra logo após o clique.
  if ((await Notification.requestPermission()) !== 'granted') return false;
  const { key } = await api<{ key: string }>('/api/push');
  await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  const { pushManager } = await navigator.serviceWorker.ready;
  await register(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
  mark(userId);
  return true;
}
/** Também ao sair da conta: o próximo a usar este navegador não recebe avisos dela. */
export async function turnOff() {
  mark(null);
  if (!supported) return;
  const s = await current();
  if (!s) return;
  await api('/api/push', 'DELETE', { endpoint: s.endpoint }).catch(() => {});
  await s.unsubscribe();
}
/** A inscrição vale enquanto dura a sessão; ao entrar de novo, a mesma pessoa continua recebendo. */
export function useKeepPush(userId: string | undefined) {
  useEffect(() => {
    if (!supported || !userId || mark() !== userId || Notification.permission !== 'granted') return;
    void current()
      .then((s) => s && register(s))
      .catch(() => {});
  }, [userId]);
}

export function DevicePush() {
  const t = useT();
  const act = useAct();
  const me = useMe();
  const [state, setState] = useState<'on' | 'off' | 'denied' | 'unsupported' | null>(
    supported ? null : 'unsupported',
  );
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = me?.id;
  useEffect(() => {
    if (!id) return;
    void api<{ key: string | null }>('/api/push')
      .then((r) => setReady(Boolean(r.key)))
      .catch(() => {});
    if (!supported) return;
    if (Notification.permission === 'denied') return setState('denied');
    void current()
      .then((s) => setState(s && mark() === id ? 'on' : 'off'))
      .catch(() => setState('off'));
  }, [id]);
  if (!id || !ready || !state) return null;
  const note: Key =
    state === 'denied'
      ? 'pushDenied'
      : state === 'unsupported'
        ? apple
          ? 'pushApple'
          : 'pushUnsupported'
        : 'pushHelp';
  return (
    <section className="mb-8">
      <h2 className="mb-3 flex items-center gap-2 text-xl">
        <BellRing size={20} className="text-lime" />
        {t('thisDevice')}
      </h2>
      <div className="panel">
        {(state === 'on' || state === 'off') && (
          <Toggle
            label={t('pushToggle')}
            on={state === 'on'}
            disabled={busy}
            set={(on) => {
              setBusy(true);
              void act(async () => {
                if (!on) {
                  await turnOff();
                  setState('off');
                } else if (await turnOn(id)) setState('on');
                else setState(Notification.permission === 'denied' ? 'denied' : 'off');
              }).finally(() => setBusy(false));
            }}
          />
        )}
        <p className="px-4 py-3 text-sm text-dim">{t(note)}</p>
        {state === 'on' && (
          <div className="border-t border-line/70 px-4 py-3">
            <button
              className="btn-soft"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void act(async () => {
                  const s = await current();
                  await api('/api/push/test', 'POST', { endpoint: s?.endpoint ?? '' });
                }, 'pushTestSent').finally(() => setBusy(false));
              }}
            >
              {t('pushTest')}
            </button>
            {/Android/.test(navigator.userAgent) && (
              <p className="mt-3 text-sm text-dim">{t('pushAndroid')}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
