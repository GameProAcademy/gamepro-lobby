import { api, useMe, useSend } from './api';
import { useT } from './i18n';
import { Lang } from './language';
import { Toggle, useAct } from './ui';

/** Liga e desliga "só no meu idioma". O filtro é do servidor, então tudo o que já foi carregado é buscado de novo. */
function useOwnLanguage() {
  const act = useAct();
  const send = useSend((on: boolean) => api('/api/me', 'PATCH', { ownLanguage: on }), ['']);
  return { busy: send.isPending, set: (on: boolean) => void act(() => send.mutateAsync(on)) };
}

/** A chave do perfil e das configurações. */
export function OwnLanguageToggle() {
  const t = useT();
  const me = useMe();
  const { set, busy } = useOwnLanguage();
  if (!me) return null;
  return (
    <div data-testid="own-language">
      <Toggle label={t('ownLang')} on={me.own_language} set={set} disabled={busy} />
      <p className="flex flex-wrap items-center gap-x-1.5 px-4 pb-3 text-sm text-dim">
        {me.own_language ? (
          <>
            {t('ownLangOn')} <Lang code={me.locale} />
          </>
        ) : (
          t('ownLangOff')
        )}
      </p>
    </div>
  );
}

/** Com a chave ligada, diz por que a lista está menor e deixa voltar com um toque. */
export function OwnLanguageNote({ className = 'mb-5' }: { className?: string }) {
  const t = useT();
  const me = useMe();
  const { set, busy } = useOwnLanguage();
  if (!me?.own_language) return null;
  return (
    <p role="note" className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-dim ${className}`}>
      <span className="inline-flex flex-wrap items-center gap-x-1.5">
        {t('ownLangOn')} <Lang code={me.locale} />
      </span>
      <button
        className="min-h-8 font-medium text-lime hover:underline"
        disabled={busy}
        onClick={() => set(false)}
      >
        {t('ownLangAll')}
      </button>
    </p>
  );
}
