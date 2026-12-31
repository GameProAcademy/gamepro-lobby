import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, ImageUp, LoaderCircle, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiFailure, type Me } from './api';
import { useT } from './i18n';
import { shrink } from './images';
import { Avatar, useAct } from './ui';

/**
 * A foto é a do GamePro ID, igual em todas as plataformas. Vai do navegador direto para lá, com a sessão que a pessoa já
 * tem em id.gamepro.gg; o Lobby nunca guarda a imagem, só o endereço dela.
 */
async function send(me: Me, path: string, photo?: Blob) {
  const res = await fetch(`${me.identity}${path}`, {
    method: 'POST',
    credentials: 'include',
    // Quem está no Lobby e no GamePro ID tem de ser a mesma pessoa: o GamePro ID confere e recusa.
    headers: { 'x-gamepro-id': me.gamepro_id ?? '', ...(photo ? { 'content-type': photo.type } : {}) },
    ...(photo ? { body: photo } : {}),
  }).catch(() => {
    throw new ApiFailure(502, 'identity_unavailable');
  });
  if (res.ok) return;
  throw new ApiFailure(
    res.status,
    { 401: 'photo_login', 409: 'photo_login', 413: 'image_large', 415: 'image_invalid' }[res.status] ??
      'identity_unavailable',
  );
}

export function PhotoEditor({ me }: { me: Me }) {
  const t = useT();
  const act = useAct();
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [away, setAway] = useState(false);
  const refresh = async () => {
    await api('/api/me/photo', 'POST');
    await cache.invalidateQueries();
  };
  const run = async (fn: () => Promise<void>, done: 'photoSaved' | 'photoRemoved') => {
    setBusy(true);
    await act(async () => {
      await fn();
      await refresh();
    }, done);
    setBusy(false);
  };
  // Voltou da página da conta: confere se a foto mudou lá.
  useEffect(() => {
    if (!away) return;
    const back = () => {
      setAway(false);
      void refresh().catch(() => {});
    };
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  });
  const account = (
    <a
      className={me.photoUpload ? 'btn-ghost' : 'btn-soft'}
      href={`${me.identity}/account#foto`}
      target="_blank"
      rel="noopener"
      onClick={() => setAway(true)}
    >
      <ExternalLink size={18} />
      {t(me.photoUpload ? 'photoAccount' : 'photoChange')}
    </a>
  );
  return (
    <section
      id="foto"
      aria-label={t('photo')}
      className="panel mb-6 flex scroll-mt-24 flex-wrap items-center gap-5 p-5"
    >
      <Avatar user={me} size={96} />
      <div className="min-w-52 flex-1">
        <h2 className="text-xl">{t('photo')}</h2>
        <p className="mt-1 text-dim">{t('photoHelp')}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {me.photoUpload && (
            <label className={`btn-main cursor-pointer ${busy ? 'pointer-events-none opacity-60' : ''}`}>
              {busy ? <LoaderCircle size={18} className="animate-spin" /> : <ImageUp size={18} />}
              {t('photoChange')}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file)
                    void run(async () => send(me, '/account/avatar', await shrink(file, 1024)), 'photoSaved');
                }}
              />
            </label>
          )}
          {me.photoUpload && me.avatar && (
            <button
              type="button"
              className="btn-soft"
              disabled={busy}
              onClick={() => void run(() => send(me, '/account/avatar/delete'), 'photoRemoved')}
            >
              <Trash2 size={18} />
              {t('photoRemove')}
            </button>
          )}
          {account}
        </div>
      </div>
    </section>
  );
}
