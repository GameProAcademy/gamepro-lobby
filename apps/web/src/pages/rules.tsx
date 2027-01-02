import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router';
import { useMe } from '../api';
import { CookieButton } from '../cookie-notice';
import { useT, type Key } from '../i18n';
import { PageHead } from '../ui';

const PARTS = [
  'rulesDo',
  'rulesDont',
  'rulesHow',
  'rulesData',
  'rulesBeta',
] as const satisfies readonly Key[];
/** Os documentos do ecossistema que a pessoa aceita ao criar o GamePro ID. */
const DOCS = [
  ['https://gamepro.network/terms', 'rulesTerms'],
  ['https://gamepro.network/privacy', 'rulesPrivacy'],
] as const satisfies readonly (readonly [string, Key])[];

/** Cada texto é "Título|item|item…", para o tradutor ver a seção inteira. */
export function Rules() {
  const t = useT();
  const me = useMe();
  return (
    <>
      <PageHead title={t('rulesTitle')} />
      <div className="grid max-w-3xl gap-8">
        {PARTS.map((k) => {
          const [title, ...items] = t(k).split('|');
          return (
            <section key={k}>
              <h2 className="mb-3 text-xl">{title}</h2>
              <ul className="grid list-disc gap-2 pl-5 text-dim marker:text-lime">
                {items.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </section>
          );
        })}
        <div className="flex flex-wrap gap-3">
          {DOCS.map(([href, k]) => (
            <a key={k} href={href} target="_blank" rel="noopener noreferrer" className="btn-soft">
              {t(k)}
              <ExternalLink size={16} aria-hidden />
            </a>
          ))}
          <CookieButton />
          {me && (
            <Link to="/settings" className="btn-soft">
              {t('settings')}
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
