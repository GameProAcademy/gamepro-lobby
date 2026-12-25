import { Link } from 'react-router';

/**
 * O ícone da GamePro com a palavra LOBBY, no mesmo estilo de "HUB ID" e "ACADEMY" (IBM Plex Sans 600, 12px,
 * 0.25em). As duas peças se encaixam, as letras acendem uma a uma, e tudo sai do mesmo jeito (`.mark`).
 */
export const Logo = () => (
  <Link to="/" aria-label="GamePro Lobby" className="mark">
    <svg viewBox="0 0 141 140" aria-hidden="true">
      <path
        className="mark-g"
        fill="#a4ee65"
        d="M40.1 7.2A70 70 0 1 0 133.2 100.9L92.6 59.2H52.3L95 102.5A40.8 40.8 0 1 1 62.5 30Z"
      />
      <path className="mark-p" fill="#fff" d="M55 1H140V86.5L111.2 59V29.8H82.2Z" />
    </svg>
    <span aria-hidden="true" className="mark-word">
      {[...'LOBBY'].map((letter, i) => (
        <span key={i} style={{ animationDelay: `${String(i * 0.14)}s` }}>
          {letter}
        </span>
      ))}
    </span>
  </Link>
);
