import { ArrowUpRight, Lock } from 'lucide-react';
import { useT } from './i18n';

/** Planeta com um livro aberto em órbita. Desenho próprio, nas cores do Buks Space. */
export function Planet({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden className="shrink-0">
      <defs>
        <radialGradient id="books-globe" cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#d9c6ff" />
          <stop offset=".45" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#3b1a86" />
        </radialGradient>
      </defs>
      <path d="M12 74a52 17 -18 0 1 96-30" fill="none" stroke="#f0abfc" strokeWidth="4" opacity=".45" />
      <circle cx="60" cy="58" r="33" fill="url(#books-globe)" />
      <path d="M34 47q24 9 49-5M31 66q28 12 58-3" fill="none" stroke="#fff" strokeWidth="3" opacity=".22" />
      <path d="M12 74a52 17 -18 0 0 96-30" fill="none" stroke="#f0abfc" strokeWidth="4" />
      <g stroke="#3b1a86" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M60 84q-13-9-28-5v24q15-4 28 5z" fill="#fff" />
        <path d="M60 84q13-9 28-5v24q-15-4-28 5z" fill="#efe6ff" />
      </g>
      <path
        d="M39 87q7-1 14 3M39 94q7-1 14 3M81 87q-7-1-14 3M81 94q-7-1-14 3"
        fill="none"
        stroke="#a78bfa"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <g fill="#fff">
        <circle cx="18" cy="26" r="2" />
        <circle cx="102" cy="22" r="2.6" />
        <circle cx="106" cy="80" r="1.8" />
      </g>
    </svg>
  );
}

/** 30 dias no Buks Space. O endereço vem do servidor, e só para quem completou metade das conquistas. */
export function BooksPrize({ won, need, url }: { won: number; need: number; url: string | null }) {
  const t = useT();
  return (
    <section
      data-prize="books"
      className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-4 rounded-xl border p-5 sm:p-6"
      style={{
        borderColor: url ? '#a78bfa' : 'var(--color-line)',
        background: 'linear-gradient(110deg, #2a1458, #170c33 60%, #10101c)',
      }}
    >
      <Planet size={104} />
      <div className="min-w-60 flex-1">
        <h2 className="text-2xl">{t('booksTitle')}</h2>
        <p className="mt-1 max-w-[60ch]">{t('booksBody')}</p>
        {url ? (
          <p className="mt-2 max-w-[68ch] text-sm text-[#c9bde6]">{t('booksTerms')}</p>
        ) : (
          <>
            <p className="mt-3 flex flex-wrap items-center gap-x-2 text-sm text-[#c9bde6]">
              <Lock size={15} aria-hidden />
              <span>{t('booksHow')}</span>
              <span className="font-medium text-text tabular-nums">
                {won} / {need}
              </span>
            </p>
            <div className="mt-2 h-2 max-w-md overflow-hidden rounded-full bg-ink">
              <div
                className="h-full rounded-full bg-[#a78bfa] transition-[width] duration-1000 ease-glide"
                style={{ width: `${Math.min(100, (won / need) * 100)}%` }}
              />
            </div>
          </>
        )}
      </div>
      {url && (
        <a className="btn-main max-sm:w-full" href={url} target="_blank" rel="noopener">
          {t('booksGo')}
          <ArrowUpRight size={18} aria-hidden />
        </a>
      )}
    </section>
  );
}
