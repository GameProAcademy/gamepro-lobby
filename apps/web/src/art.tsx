import { useId, type ReactNode } from 'react';

/**
 * Cenários desenhados para o Lobby, em SVG: nenhum arquivo externo, nenhuma arte, marca ou personagem dos jogos.
 * Cada jogo do cadastro tem o seu clima; jogo novo ganha um sozinho, a partir da cor e do nome.
 */
function seeded(text: string) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
const mix = (hex: string, to: string, k: number) => {
  const at = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
  return `#${[1, 3, 5]
    .map((i) =>
      Math.round(at(hex, i) + (at(to, i) - at(hex, i)) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};
const dark = (c: string, k: number) => mix(c, '#080b09', k);
type Paint = (id: string) => string;
interface Scene {
  c: string;
  url: Paint;
  rnd: () => number;
}

/** Linha de relevo: do horizonte até a base do quadro. */
const ridge = (rnd: () => number, y: number, rough: number, step: number) => {
  let d = `M0 675V${y}`;
  for (let x = step; x <= 1200 + step; x += step) d += `L${x} ${(y + (rnd() - 0.5) * rough).toFixed(0)}`;
  return `${d}V675Z`;
};
const pines = (rnd: () => number, y: number, size: number, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const x = (1200 / n) * (i + rnd() * 0.8);
    const h = size * (0.7 + rnd() * 0.7);
    const w = h * 0.3;
    const b = y + rnd() * 14;
    return `M${x} ${b - h}l${w * 0.6} ${h * 0.4}h${-w * 0.25}l${w * 0.7} ${h * 0.6}h${-w * 2.1}l${w * 0.7} ${-h * 0.6}h${-w * 0.25}Z`;
  }).join('');

const Desert = ({ c, url }: Scene) => (
  <>
    <circle cx="830" cy="350" r="250" fill={url('glow')} />
    <circle cx="830" cy="352" r="74" fill={mix(c, '#ffffff', 0.55)} />
    <path d="M0 432l130-46 170 34 190-64 210 58 180-40 320 62v239H0Z" fill={dark(c, 0.55)} />
    <g fill={dark(c, 0.72)}>
      <path d="M60 470v-120h60v-34h90v34h46v-58h74v178Z" />
      <path d="M430 480V300h26v-46a34 34 0 0 1 68 0v46h26v180Z" />
      <path d="M930 480V330h84v-40h70v40h116v150Z" />
    </g>
    <path d="M0 500h1200v175H0Z" fill={url('floor')} />
    <g fill={dark(c, 0.9)}>
      <path d="M0 675V250h176v60h54v104h-42v-28a30 30 0 0 0-60 0v289Z" />
      <path d="M1200 675V180h-150v84h-62v150h56v-44a34 34 0 0 1 68 0v305Z" />
      <path d="M560 675v-88h92v-46h96v134Z" />
    </g>
    <g fill="#d9d3c4" opacity=".13">
      <ellipse cx="360" cy="560" rx="190" ry="76" />
      <ellipse cx="470" cy="520" rx="130" ry="70" />
      <ellipse cx="270" cy="520" rx="110" ry="58" />
    </g>
    <path d="M830 352L300 675h220ZM830 352L760 675h170Z" fill={mix(c, '#ffffff', 0.4)} opacity=".06" />
  </>
);
const Shards = ({ c, url }: Scene) => (
  <>
    <circle cx="640" cy="300" r="330" fill={url('glow')} />
    <path d="M0 520L420 210l90 40-260 425H0Z" fill={dark(c, 0.7)} />
    <path d="M1200 90L760 330l40 90 400-60Z" fill={dark(c, 0.62)} />
    <path d="M640 96l86 196-86 210-86-210Z" fill={mix(c, '#ffffff', 0.25)} />
    <path d="M640 96l86 196-86 40Z" fill="#ffffff" opacity=".35" />
    <path d="M640 502l-86-210 86 40Z" fill={dark(c, 0.35)} />
    <g fill={c}>
      <path d="M452 176l34 60-40 30-22-52Z" opacity=".85" />
      <path d="M836 420l54 26-30 66-46-36Z" opacity=".7" />
      <path d="M880 170l22 46-34 12Z" opacity=".9" />
      <path d="M380 430l26 40-44 22Z" opacity=".6" />
      <path d="M760 128l16 30-26 6Z" />
    </g>
    <path d="M0 675V560l330-70 300 90 280-84 290 60v119Z" fill={dark(c, 0.86)} />
    <path d="M0 675v-46l460-52 260 60 480-66v104Z" fill={dark(c, 0.94)} />
    <path d="M0 300L1200 60M0 640L1200 340" stroke={mix(c, '#ffffff', 0.3)} strokeWidth="2" opacity=".18" />
  </>
);
const Forest = ({ c, url, rnd }: Scene) => (
  <>
    <circle cx="600" cy="230" r="290" fill={url('glow')} />
    <circle cx="600" cy="190" r="58" fill={mix(c, '#ffffff', 0.7)} />
    <path d={ridge(rnd, 330, 120, 150)} fill={dark(c, 0.6)} />
    <path d={pines(rnd, 430, 110, 26)} fill={dark(c, 0.7)} />
    <path d="M0 420h1200v255H0Z" fill={dark(c, 0.74)} />
    <path
      d="M585 420c40 40-60 62-20 104s170 60 90 151H330c60-70 190-90 160-146s50-70 55-109Z"
      fill={url('floor')}
    />
    <path d="M600 296l26 60-26 76-26-76Z" fill={mix(c, '#ffffff', 0.45)} />
    <path d="M600 296l26 60-26 14Z" fill="#ffffff" opacity=".6" />
    <path d={pines(rnd, 545, 190, 17)} fill={dark(c, 0.84)} />
    <path d={pines(rnd, 690, 300, 9)} fill={dark(c, 0.95)} />
  </>
);
const Storm = ({ c, url }: Scene) => (
  <>
    <circle cx="640" cy="260" r="360" fill={url('glow')} />
    <g fill="none" stroke={mix(c, '#ffffff', 0.35)}>
      <ellipse cx="640" cy="250" rx="470" ry="150" strokeWidth="3" opacity=".7" />
      <ellipse cx="640" cy="250" rx="540" ry="184" strokeWidth="14" opacity=".14" />
      <ellipse cx="640" cy="250" rx="390" ry="114" strokeWidth="1.5" opacity=".5" />
    </g>
    <path d="M330 356l110-78 90 26 96-120 120 132 90-34 104 74Z" fill={dark(c, 0.45)} />
    <path d="M626 184l58 64-40 22-38-18Z" fill="#ffffff" opacity=".45" />
    <path d="M330 356h610l-84 74-70 20-50 96-92 34-70-90-104-24Z" fill={dark(c, 0.68)} />
    <path d="M330 356h610l-40 34H376Z" fill={mix(c, '#7bd88f', 0.45)} opacity=".75" />
    <path d="M150 240l70-26 60 26-54 60ZM1010 330l60-20 40 22-50 46Z" fill={dark(c, 0.6)} />
    <g fill={dark(c, 0.86)}>
      <ellipse cx="140" cy="668" rx="330" ry="92" />
      <ellipse cx="620" cy="700" rx="420" ry="86" />
      <ellipse cx="1090" cy="664" rx="330" ry="104" />
    </g>
  </>
);
const Ridges = ({ c, url, rnd }: Scene) => (
  <>
    <circle cx={300 + rnd() * 600} cy="270" r="290" fill={url('glow')} />
    {[0.5, 0.64, 0.78, 0.92].map((k, i) => (
      <path key={k} d={ridge(rnd, 330 + i * 84, 150 - i * 22, 130 - i * 14)} fill={dark(c, k)} />
    ))}
  </>
);
/** Arena vazia minutos antes da partida: refletores, arquibancada e a quadra acesa. */
const Arena = ({ c, url }: Scene) => (
  <>
    <ellipse cx="760" cy="430" rx="620" ry="250" fill={url('glow')} />
    <g fill={mix(c, '#ffffff', 0.35)} opacity=".1">
      <path d="M210 40L560 520h230ZM470 20L700 520h170ZM1050 20L720 520h170ZM1200 90L880 520h230Z" />
    </g>
    <path d="M0 210Q600 330 1200 210v170Q600 470 0 380Z" fill={dark(c, 0.82)} />
    <path d="M0 292Q600 402 1200 292v110Q600 490 0 402Z" fill={dark(c, 0.88)} />
    <g fill={mix(c, '#ffffff', 0.5)} opacity=".5">
      {Array.from({ length: 54 }, (_, i) => {
        const x = 12 + i * 22.4;
        const bow = 4 * (x / 1200) * (1 - x / 1200);
        return <circle key={i} cx={x} cy={252 + bow * 56 + (i % 3) * 22} r={i % 4 ? 1.4 : 2.2} />;
      })}
    </g>
    <path d="M150 675L470 452h580l330 223Z" fill={url('floor')} />
    <path
      d="M470 452h580M390 508h744M280 584h970M760 452v223M610 452L430 675M910 452l180 223"
      stroke={mix(c, '#ffffff', 0.35)}
      strokeWidth="2"
      opacity=".35"
      fill="none"
    />
    <g>
      <path d="M700 300h120l60 104-60 104H700l-60-104Z" fill="#0b0e0c" opacity=".55" />
      <path d="M700 300h120l60 104-60 104H700l-60-104Z" fill="none" stroke={c} strokeWidth="5" />
      <path d="M722 338h76l38 66-38 66h-76l-38-66Z" fill={c} opacity=".22" />
    </g>
    <g fill={mix(c, '#ffffff', 0.8)}>
      <circle cx="210" cy="40" r="9" />
      <circle cx="470" cy="20" r="9" />
      <circle cx="1050" cy="20" r="9" />
    </g>
    <g fill="#080b09">
      {Array.from({ length: 30 }, (_, i) => (
        <path key={i} d={`M${i * 42 - 14} 675v-${26 + ((i * 7) % 5) * 5}a20 20 0 0 1 40 0v90Z`} />
      ))}
    </g>
  </>
);
const SCENES: Record<string, (s: Scene) => ReactNode> = {
  arena: Arena,
  cs2: Desert,
  valorant: Shards,
  lol: Forest,
  fortnite: Storm,
};

export function Art({
  id,
  accent = '#a4ee65',
  className,
  tall,
}: {
  id: string;
  accent?: string;
  /** Cartão em pé: enquadra o ponto principal da cena, que no Counter-Strike 2 fica à direita. */
  tall?: boolean;
  className?: string;
}) {
  const key = useId();
  const url: Paint = (n) => `url(#${key}${n})`;
  const Draw = SCENES[id] ?? Ridges;
  return (
    <svg
      viewBox={tall ? `${id === 'cs2' ? 480 : 310} 0 600 675` : '0 0 1200 675'}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
      focusable="false"
      className={className}
    >
      <defs>
        <linearGradient id={`${key}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={dark(accent, 0.86)} />
          <stop offset=".62" stopColor={dark(accent, 0.6)} />
          <stop offset="1" stopColor={dark(accent, 0.8)} />
        </linearGradient>
        <radialGradient id={`${key}glow`}>
          <stop offset="0" stopColor={mix(accent, '#ffffff', 0.2)} stopOpacity=".75" />
          <stop offset=".45" stopColor={accent} stopOpacity=".28" />
          <stop offset="1" stopColor={accent} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${key}floor`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={mix(accent, '#ffffff', 0.1)} stopOpacity=".5" />
          <stop offset="1" stopColor={dark(accent, 0.85)} />
        </linearGradient>
      </defs>
      <path d="M0 0h1200v675H0Z" fill={url('sky')} />
      <Draw c={accent} url={url} rnd={seeded(id)} />
    </svg>
  );
}
