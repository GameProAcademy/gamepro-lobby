import type { ReactNode } from 'react';
import { dark as shade, mix, pines, ridge, type Scene } from './art-kit';

/**
 * Um cenário por tipo de jogo, em SVG. São lugares genéricos inventados aqui: nada de logotipo, personagem, mapa ou
 * objeto que identifique um jogo. O que muda de um jogo para o outro é a cor e a composição, sorteada pelo código dele.
 * O cartão em pé mostra x de 310 a 910; o que importa fica nessa faixa, na metade de cima.
 */
type Draw = (s: Scene) => ReactNode;
/** Um pouco mais claro que no resto do site: a capa pequena precisa aparecer. */
const dark = (c: string, k: number) => shade(c, k * 0.84);
const light = (c: string, k: number) => mix(c, '#ffffff', k);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const r0 = (n: number) => Math.round(n);

const Sun = ({ c, url, rnd, y = 230, r = 60 }: Scene & { y?: number; r?: number }) => {
  const x = 480 + rnd() * 260;
  return (
    <>
      <circle cx={x} cy={y} r={r * 4.4} fill={url('glow')} />
      <circle cx={x} cy={y} r={r * (0.75 + rnd() * 0.5)} fill={light(c, 0.6)} />
    </>
  );
};
const Stars = ({ rnd, n = 46, h = 380 }: Pick<Scene, 'rnd'> & { n?: number; h?: number }) => (
  <path
    d={range(n)
      .map(() => `M${r0(rnd() * 1200)} ${r0(rnd() * h)}h.1`)
      .join('')}
    stroke="#ffffff"
    strokeWidth="3.4"
    strokeLinecap="round"
    opacity=".55"
  />
);

/** Avenida à noite, com janelas acesas. */
const City: Draw = (s) => {
  const { c, rnd } = s;
  const row = (y: number, h: number, w: number) => {
    let d = '';
    const lit: string[] = [];
    for (let x = -20; x < 1200;) {
      const bw = w * (0.6 + rnd() * 0.8);
      const top = y - h * (0.4 + rnd());
      d += `M${r0(x)} 675V${r0(top)}h${r0(bw)}V675Z`;
      if (rnd() > 0.7) d += `M${r0(x + bw / 2)} ${r0(top)}v-46h5v46Z`;
      for (let wy = top + 16; wy < 560; wy += 24)
        for (let wx = x + 12; wx < x + bw - 14; wx += 22)
          if (rnd() > 0.72) lit.push(`M${r0(wx)} ${r0(wy)}h9v11h-9Z`);
      x += bw + 6;
    }
    return [d, lit.join('')] as const;
  };
  const far = row(430, 200, 90);
  const near = row(540, 250, 150);
  return (
    <>
      <Sun {...s} y={190} r={52} />
      <path d={far[0]} fill={dark(c, 0.62)} />
      <path d={far[1]} fill={light(c, 0.4)} opacity=".35" />
      <path d={near[0]} fill={dark(c, 0.82)} />
      <path d={near[1]} fill={light(c, 0.5)} opacity=".7" />
      <path d="M0 640h1200v35H0Z" fill={dark(c, 0.94)} />
    </>
  );
};
/** Zona industrial abandonada: chaminés, galpões e fumaça. */
const Ruins: Draw = (s) => {
  const { c, rnd } = s;
  const stacks = range(4).map((i) => ({ x: 330 + i * 150 + rnd() * 70, h: 150 + rnd() * 170 }));
  return (
    <>
      <Sun {...s} y={260} r={48} />
      <path d={ridge(rnd, 400, 70, 140)} fill={dark(c, 0.52)} />
      {stacks.map((k, i) => (
        <g key={i}>
          <path d={`M${r0(k.x)} 520l9-${r0(k.h)}h26l9 ${r0(k.h)}Z`} fill={dark(c, 0.72)} />
          <path
            d={`M${r0(k.x + 22)} ${r0(520 - k.h)}q30-50 90-54t120-46`}
            stroke={light(c, 0.4)}
            strokeWidth="26"
            strokeLinecap="round"
            fill="none"
            opacity=".12"
          />
        </g>
      ))}
      <path
        d={`M180 675V480l90-50v50l90-50v50l90-50v245ZM${r0(560 + rnd() * 80)} 675V450h190v-40h90v265ZM960 675V500l120-60 160 60v175Z`}
        fill={dark(c, 0.82)}
      />
      <path
        d={range(7)
          .map((i) => `M${380 + i * 74} ${r0(500 + rnd() * 30)}h26v18h-26Z`)
          .join('')}
        fill={light(c, 0.45)}
        opacity=".4"
      />
      <path d={ridge(rnd, 610, 34, 60)} fill={dark(c, 0.94)} />
    </>
  );
};
/** Salto sobre a ilha. */
const Drop: Draw = (s) => {
  const { c, rnd } = s;
  return (
    <>
      <Sun {...s} y={300} r={44} />
      <path d="M0 440h1200v235H0Z" fill={dark(c, 0.5)} />
      <path
        d={`M190 470q170-${r0(90 + rnd() * 80)} 330-40t420 20q90 40 60 70t-810 20Z`}
        fill={dark(c, 0.76)}
      />
      <path d={pines(rnd, 500, 70, 22)} fill={dark(c, 0.84)} />
      {range(5).map((i) => {
        const k = 0.45 + rnd() * 0.8;
        const x = 360 + i * 112 + rnd() * 50;
        const y = 70 + rnd() * 230;
        return (
          <g key={i} transform={`translate(${r0(x)} ${r0(y)}) scale(${k.toFixed(2)})`}>
            <path
              d="M-62 0a62 54 0 0 1 124 0q-16-14-31 0-15-14-31 0-15-14-31 0-15-14-31 0Z"
              fill={light(c, i % 2 ? 0.2 : 0.5)}
            />
            <path d="M-60 0L0 74 60 0M-30 0L0 74 30 0" stroke={light(c, 0.6)} strokeWidth="1.6" fill="none" />
            <path d="M-7 72h14v30h-14Z" fill="#0b0e0c" />
          </g>
        );
      })}
      <path d={ridge(rnd, 640, 26, 90)} fill={dark(c, 0.95)} />
    </>
  );
};
/** Fortaleza no alto do morro. */
const Castle: Draw = (s) => {
  const { c, rnd } = s;
  const tower = (x: number, w: number, h: number) =>
    `M${x} 520V${520 - h}h${w}V520ZM${x - 8} ${520 - h}l${w / 2 + 8}-${r0(w * 1.25)} ${w / 2 + 8} ${r0(w * 1.25)}Z`;
  const list = range(6).map((i) => [365 + i * 78 + rnd() * 22, 34 + rnd() * 30, 120 + rnd() * 190] as const);
  return (
    <>
      <Sun {...s} y={220} r={64} />
      <path d={ridge(rnd, 390, 170, 170)} fill={dark(c, 0.52)} />
      <path d={list.map(([x, w, h]) => tower(r0(x), r0(w), r0(h))).join('')} fill={dark(c, 0.78)} />
      <path
        d="M350 520v-78h30v16h30v-16h30v16h30v-16h30v16h30v-16h30v16h30v-16h30v16h30v-16h30v16h30v-16h30v16h30v-16h30v78Z"
        fill={dark(c, 0.84)}
      />
      <path
        d={list.map(([x, w, h]) => `M${r0(x + w / 2 - 4)} ${r0(546 - h)}h8v18h-8Z`).join('')}
        fill={light(c, 0.65)}
      />
      <path d="M600 520v-34a22 22 0 0 1 44 0v34Z" fill={light(c, 0.5)} opacity=".75" />
      <path d="M120 675q180-170 480-168t500 168Z" fill={dark(c, 0.9)} />
      <path d={pines(rnd, 690, 130, 15)} fill={dark(c, 0.96)} />
    </>
  );
};
const Portal: Draw = (s) => {
  const { c, url, rnd } = s;
  const x = 540 + rnd() * 120;
  const w = 84 + rnd() * 40;
  return (
    <>
      <Stars rnd={rnd} n={26} />
      <path d={ridge(rnd, 330, 190, 110)} fill={dark(c, 0.62)} />
      <circle cx={x} cy="350" r="300" fill={url('glow')} />
      <path d={`M${x - w} 560V330a${w} ${w} 0 0 1 ${2 * w} 0v230Z`} fill={light(c, 0.35)} opacity=".85" />
      <path
        d={`M${x - w * 0.55} 560V350a${w * 0.55} ${w * 0.7} 0 0 1 ${w * 1.1} 0v210Z`}
        fill="#ffffff"
        opacity=".35"
      />
      <path
        d={`M${x - w - 44} 575V320a${w + 44} ${w + 44} 0 0 1 ${2 * w + 88} 0v255h-44V330a${w} ${w} 0 0 0-${2 * w} 0v245Z`}
        fill={dark(c, 0.8)}
      />
      <path
        d={range(4)
          .map((i) => {
            const px = 340 + i * 165 + rnd() * 40;
            const h = 90 + rnd() * 150;
            return Math.abs(px - x) < w + 60 ? '' : `M${r0(px)} 590l5-${r0(h)}h32l5 ${r0(h)}Z`;
          })
          .join('')}
        fill={dark(c, 0.86)}
      />
      <path
        d={`M${x - 190} 610h380l-26-22H${x - 164}ZM${x - 230} 640h460l-30-24H${x - 200}Z`}
        fill={dark(c, 0.74)}
      />
      <path d={ridge(rnd, 636, 24, 80)} fill={dark(c, 0.94)} />
    </>
  );
};
const Ocean: Draw = (s) => {
  const { c, rnd } = s;
  const wave = (y: number, a: number, w: number) => {
    let d = `M-${r0(rnd() * w)} ${y}`;
    for (let i = 0; i < 1500 / w; i++) d += `q${w / 4}-${a} ${w / 2} 0t${w / 2} 0`;
    return `${d}V675H-200Z`;
  };
  return (
    <>
      <Sun {...s} y={300} r={70} />
      <path d={`M${r0(250 + rnd() * 80)} 430q120-150 210-60t170 60Z`} fill={dark(c, 0.55)} />
      <path d={wave(420, 14, 180)} fill={dark(c, 0.56)} />
      <g transform={`translate(${r0(590 + rnd() * 60)} 430)`} fill={dark(c, 0.86)}>
        <path d="M-120 0h250q-20 56-60 60H-70Q-110 50-120 0ZM-4 0v-230h8V0Z" />
        <path d="M10-222q92 40 84 150H10ZM-10-196q-84 50-88 140h88Z" fill={light(c, 0.35)} />
        <path d="M10-62h80q0 26-10 42H10Z" fill={light(c, 0.15)} />
      </g>
      <path d={wave(484, 22, 220)} fill={dark(c, 0.7)} />
      <path d={wave(552, 30, 260)} fill={dark(c, 0.82)} />
      <path d={wave(620, 34, 320)} fill={dark(c, 0.93)} />
    </>
  );
};
/** Esquadra em formação no horizonte. */
const Fleet: Draw = (s) => {
  const { c, rnd } = s;
  return (
    <>
      <Sun {...s} y={260} r={54} />
      <path d="M0 420h1200v255H0Z" fill={dark(c, 0.62)} />
      {[
        [400, 428, 0.5],
        [820, 440, 0.7],
        [590, 500, 1.35],
      ].map(([x = 0, y = 0, k = 1], i) => (
        <path
          key={i}
          transform={`translate(${r0(x + rnd() * 40)} ${y}) scale(${k})`}
          d="M-180 0h370l-34 44h-306ZM-60 0v-34h30v-34h26v-46h10v46h30v34h44V0ZM-140 0v-18h40l-50-8v-5l60 9h20V0ZM110 0v-22h20l56-14v5l-50 14v17Z"
          fill={dark(c, 0.78 + i * 0.07)}
        />
      ))}
      <path
        d={range(16)
          .map(() => `M${r0(300 + rnd() * 600)} ${r0(560 + rnd() * 100)}h${r0(30 + rnd() * 80)}`)
          .join('')}
        stroke={light(c, 0.4)}
        strokeWidth="3"
        opacity=".25"
      />
    </>
  );
};
const Space: Draw = (s) => {
  const { c, url, rnd } = s;
  const x = 470 + rnd() * 280;
  const y = 190 + rnd() * 110;
  const r = 84 + rnd() * 66;
  const tilt = r0(-32 + rnd() * 64);
  return (
    <>
      <Stars rnd={rnd} n={110} h={660} />
      <circle cx={x} cy={y} r={r * 2.6} fill={url('glow')} />
      <circle cx={x} cy={y} r={r} fill={mix(c, '#080b09', 0.18)} />
      <path
        d={`M${x - r} ${y}a${r} ${r} 0 0 0 ${2 * r} 0a${r * 1.2} ${r * 0.8} 0 0 1-${2 * r} 0Z`}
        fill={dark(c, 0.6)}
      />
      <ellipse
        cx={x}
        cy={y}
        rx={r * 1.75}
        ry={r * 0.36}
        transform={`rotate(${tilt} ${x} ${y})`}
        fill="none"
        stroke={light(c, 0.5)}
        strokeWidth={6 + rnd() * 10}
        opacity=".5"
      />
      <circle cx={x + r * 1.6} cy={y + r * 1.5} r={r * 0.2} fill={light(c, 0.4)} />
      {range(3).map((i) => (
        <path
          key={i}
          transform={`translate(${r0(380 + i * 170 + rnd() * 60)} ${r0(400 + rnd() * 90)}) rotate(-24) scale(${(0.6 + rnd() * 0.7).toFixed(2)})`}
          d="M0-10L70 0 0 10l-16 24-10-4 4-20-22-10 22-10-4-20 10-4Z"
          fill={light(c, 0.55)}
        />
      ))}
      <path
        d={`M0 675V${r0(590 + rnd() * 20)}Q600 ${r0(500 + rnd() * 40)} 1200 600v75Z`}
        fill={dark(c, 0.86)}
      />
    </>
  );
};
/** Estrada em perspectiva. */
const Track: Draw = (s) => {
  const { c, rnd } = s;
  const x = 520 + rnd() * 180;
  const bend = -120 + rnd() * 240;
  return (
    <>
      <Sun {...s} y={270} r={72} />
      <path d={ridge(rnd, 350, 130, 120)} fill={dark(c, 0.56)} />
      <path d="M0 400h1200v275H0Z" fill={dark(c, 0.74)} />
      <path d={`M${x - 10} 400q${bend} 90-250 275h620Q${x + bend} 500 ${x + 14} 400Z`} fill={dark(c, 0.9)} />
      <path
        d={`M${x - 10} 400q${bend} 90-250 275M${x + 14} 400Q${x + bend} 500 ${x + 360} 675`}
        stroke={light(c, 0.35)}
        strokeWidth="7"
        fill="none"
        opacity=".8"
      />
      <path
        d={`M${x + 2} 404q${r0(bend * 0.8)} 90 50 271`}
        stroke="#ffffff"
        strokeWidth="6"
        strokeDasharray="26 24"
        fill="none"
        opacity=".55"
      />
      <path
        d={range(6)
          .map(
            (i) =>
              `M${i % 2 ? 330 - i * 4 : 850 + i * 6} ${430 + i * 26}v-${60 + i * 22}h${4 + i}v${60 + i * 22}Z`,
          )
          .join('')}
        fill={dark(c, 0.95)}
      />
    </>
  );
};
const lamps = (c: string) =>
  [405, 815].map((x) => (
    <g key={x}>
      <path d={`M${x} 90L${x < 600 ? 700 : 500} 560h-220Z`} fill={light(c, 0.5)} opacity=".08" />
      <path d={`M${x - 4} 420V90h8v330Z`} fill={dark(c, 0.8)} />
      <path d={`M${x - 42} 66h84v34h-84Z`} fill={dark(c, 0.85)} />
      <path
        d={range(4)
          .map((i) => `M${x - 31 + i * 21} 83h.1`)
          .join('')}
        stroke="#ffffff"
        strokeWidth="12"
        strokeLinecap="round"
      />
    </g>
  ));
const Pitch: Draw = (s) => {
  const { c, url, rnd } = s;
  const x = r0(560 + rnd() * 80);
  const ball = r0(420 + rnd() * 360);
  return (
    <>
      <ellipse cx="600" cy="330" rx="460" ry="260" fill={url('glow')} />
      <path d="M0 230Q600 330 1200 230v200H0Z" fill={dark(c, 0.8)} />
      <path
        d={range(90)
          .map(() => `M${r0(rnd() * 1200)} ${r0(290 + rnd() * 110)}h.1`)
          .join('')}
        stroke={light(c, 0.5)}
        strokeWidth="5"
        strokeLinecap="round"
        opacity=".45"
      />
      {lamps(c)}
      <path d="M0 420h1200v255H0Z" fill={mix(c, '#080b09', 0.5)} />
      <path
        d={range(5)
          .map((i) => `M${i * 260 - 60} 420h130l-60 255h-170Z`)
          .join('')}
        fill={mix(c, '#080b09', 0.58)}
      />
      <path d={`M${x - 130} 470V330h260v140`} stroke="#ffffff" strokeWidth="9" fill="none" />
      <path
        d={
          range(9)
            .map((i) => `M${x - 120 + i * 30} 336v128`)
            .join('') + `M${x - 126} 366h252M${x - 126} 400h252M${x - 126} 434h252`
        }
        stroke="#ffffff"
        strokeWidth="1.6"
        opacity=".4"
      />
      <path
        d={`M${x - 330} 640L${x - 240} 470h480l90 170`}
        stroke="#ffffff"
        strokeWidth="5"
        fill="none"
        opacity=".55"
      />
      <circle cx={ball} cy="560" r="30" fill="#ffffff" />
      <path d={`M${ball} 546l13 10-5 15h-16l-5-15Z`} fill={dark(c, 0.8)} />
    </>
  );
};
const Gridiron: Draw = (s) => {
  const { c, url } = s;
  return (
    <>
      <ellipse cx="600" cy="300" rx="460" ry="260" fill={url('glow')} />
      <path d="M0 250Q600 340 1200 250v180H0Z" fill={dark(c, 0.8)} />
      {lamps(c)}
      <path d="M0 420h1200v255H0Z" fill={mix(c, '#080b09', 0.52)} />
      <path d="M0 460h1200M0 510h1200M0 575h1200M0 655h1200" stroke="#ffffff" strokeWidth="4" opacity=".5" />
      <path d="M596 440v-90H490V120M596 350h118V120" stroke={light(c, 0.7)} strokeWidth="13" fill="none" />
      <path d="M520 575q80-66 170 0-86 66-170 0Z" fill={dark(c, 0.86)} />
      <path d="M570 575h70M586 566v18M604 566v18M622 566v18" stroke="#ffffff" strokeWidth="5" />
    </>
  );
};
const Court: Draw = (s) => {
  const { c, url } = s;
  return (
    <>
      <circle cx="610" cy="270" r="330" fill={url('glow')} />
      <path d="M0 330q600 90 1200 0v140H0Z" fill={dark(c, 0.84)} />
      <path d="M470 110h280v180H470Z" fill={dark(c, 0.66)} stroke={light(c, 0.6)} strokeWidth="8" />
      <path d="M560 190h100v76H560Z" stroke={light(c, 0.6)} strokeWidth="6" fill="none" />
      <ellipse cx="610" cy="296" rx="62" ry="15" stroke={c} strokeWidth="10" fill="none" />
      <path
        d="M552 302l22 82M590 310l6 74M630 310l-6 74M668 302l-22 82M556 330l94 50M664 330l-94 50"
        stroke="#ffffff"
        strokeWidth="3.4"
        opacity=".7"
      />
      <circle cx="746" cy="80" r="44" fill={light(c, 0.12)} />
      <path
        d="M702 80h88M746 36v88M716 48q30 32 0 64M776 48q-30 32 0 64"
        stroke={dark(c, 0.8)}
        strokeWidth="4"
        fill="none"
      />
      <path d="M0 470h1200v205H0Z" fill={mix(c, '#080b09', 0.62)} />
      <path
        d="M400 675l80-205h260l80 205M480 560a130 40 0 0 0 260 0"
        stroke="#ffffff"
        strokeWidth="5"
        fill="none"
        opacity=".5"
      />
    </>
  );
};
/** Tablado de luta, com holofote e plateia. */
const Ring: Draw = (s) => {
  const { c, url, rnd } = s;
  const y = r0(420 + rnd() * 30);
  const open = 60 + rnd() * 70;
  return (
    <>
      <circle cx="610" cy="330" r="330" fill={url('glow')} />
      <path
        d={`M${610 - open} 0h${2 * open}l170 ${y + 40}H${440 - open}Z`}
        fill={light(c, 0.6)}
        opacity=".16"
      />
      <path
        d={range(70)
          .map(() => `M${r0(rnd() * 1200)} ${r0(250 + rnd() * 140)}h.1`)
          .join('')}
        stroke={light(c, 0.4)}
        strokeWidth="7"
        strokeLinecap="round"
        opacity=".22"
      />
      <path d={`M340 ${y + 130}L430 ${y}h360l90 130Z`} fill={mix(c, '#080b09', 0.45)} />
      <path d={`M340 ${y + 130}h540v60H340Z`} fill={dark(c, 0.82)} />
      <ellipse
        cx="610"
        cy={y + 66}
        rx="120"
        ry="30"
        fill="none"
        stroke={light(c, 0.6)}
        strokeWidth="6"
        opacity=".6"
      />
      <path
        d={`M424 ${y + 4}v-150h14v150ZM782 ${y + 4}v-150h14v150ZM328 ${y + 134}v-210h20v210ZM872 ${y + 134}v-210h20v210Z`}
        fill={dark(c, 0.9)}
      />
      {[0, 44, 88].map((k) => (
        <path
          key={k}
          d={`M338 ${y - 62 + k * 1.3}L431 ${y - 134 + k}h358l93 ${72 + k * 0.3}`}
          stroke={k === 44 ? '#ffffff' : c}
          strokeWidth="6"
          fill="none"
          opacity=".85"
        />
      ))}
    </>
  );
};
/** Templo ao entardecer: outro palco de luta. */
const Dojo: Draw = (s) => {
  const { c, rnd } = s;
  return (
    <>
      <Sun {...s} y={230} r={104} />
      <path d={ridge(rnd, 420, 120, 130)} fill={dark(c, 0.58)} />
      <path d="M360 330q60-6 90-50h320q30 44 90 50l-20 24H380Z" fill={dark(c, 0.84)} />
      <path d="M430 280q40-10 60-44h240q20 34 60 44Z" fill={dark(c, 0.78)} />
      <path
        d="M410 354h30v176h-30ZM780 354h30v176h-30ZM560 354h16v176h-16ZM644 354h16v176h-16Z"
        fill={dark(c, 0.88)}
      />
      <path d="M445 366h110v164H445ZM665 366h110v164H665Z" fill={light(c, 0.45)} opacity=".5" />
      {[330, 890].map((x) => (
        <g key={x}>
          <circle cx={x} cy="430" r="54" fill={light(c, 0.3)} opacity=".3" />
          <path d={`M${x - 18} 404h36l6 26-6 26h-36l-6-26Z`} fill={light(c, 0.6)} />
          <path d={`M${x - 3} 456v110h6V456Z`} fill={dark(c, 0.9)} />
        </g>
      ))}
      <path d="M260 530h700l70 60H190Z" fill={dark(c, 0.76)} />
      <path d="M130 590h960v85H130Z" fill={dark(c, 0.92)} />
    </>
  );
};
/** Cartas no ar, com desenhos geométricos próprios. */
const Cards: Draw = (s) => {
  const { c, url, rnd } = s;
  const mark = [
    'M0-46L40 0 0 46-40 0Z',
    'M0-44a44 44 0 1 1-.1 0ZM0-20a20 20 0 1 0 .1 0Z',
    'M0-46L44 34H-44Z',
    'M-38-38h30v76h-30ZM8-38h30v76H8Z',
    'M0-48l14 34 36 2-28 24 10 36-32-20-32 20 10-36-28-24 36-2Z',
  ];
  const first = Math.floor(rnd() * 5);
  return (
    <>
      <circle cx="610" cy="300" r="350" fill={url('glow')} />
      <Stars rnd={rnd} n={34} h={620} />
      {[-2, -1, 1, 2, 0].map((i) => (
        <g
          key={i}
          transform={`translate(${610 + i * 104} ${300 + Math.abs(i) * 30 + r0(rnd() * 20)}) rotate(${r0(i * 12 + rnd() * 5)})`}
        >
          <rect
            x="-86"
            y="-126"
            width="172"
            height="252"
            rx="16"
            fill={dark(c, i ? 0.72 : 0.5)}
            stroke={light(c, 0.45)}
            strokeWidth="5"
          />
          <rect x="-68" y="-108" width="136" height="150" rx="8" fill={dark(c, i ? 0.5 : 0.24)} />
          <path
            d={mark[(first + i + 5) % 5]}
            transform="translate(0 -33)"
            fill={light(c, 0.65)}
            fillRule="evenodd"
          />
          <path
            d="M-60 66h120M-60 90h76"
            stroke={light(c, 0.4)}
            strokeWidth="8"
            strokeLinecap="round"
            opacity=".6"
          />
        </g>
      ))}
      <path d="M0 610h1200v65H0Z" fill={dark(c, 0.92)} />
    </>
  );
};
const PAWN = 'M-34 0h68v-16h-12q-14-40-10-66h12v-12h-13a25 25 0 1 0-22 0h-13v12h12q4 26-10 66h-12Z';
const TOWER = 'M-40 0h80v-20h-14v-80h14v-46h-20v16h-10v-16h-20v16h-10v-16h-20v46h14v80h-14Z';
const Board: Draw = (s) => {
  const { c, url } = s;
  return (
    <>
      <circle cx="610" cy="270" r="340" fill={url('glow')} />
      <path d="M200 675L400 400h420l200 275Z" fill={dark(c, 0.72)} />
      <path
        d={range(4)
          .flatMap((row) => {
            const y = [400, 448, 508, 584, 675];
            const y0 = y[row] ?? 0;
            const y1 = y[row + 1] ?? 0;
            const px = (k: number, yy: number) => {
              const f = (yy - 400) / 275;
              const a = 400 - 200 * f;
              return r0(a + ((820 + 200 * f - a) * k) / 6);
            };
            return range(6)
              .filter((k) => (k + row) % 2)
              .map((k) => `M${px(k, y0)} ${y0}H${px(k + 1, y0)}L${px(k + 1, y1)} ${y1}H${px(k, y1)}Z`);
          })
          .join('')}
        fill={light(c, 0.35)}
        opacity=".7"
      />
      <path d={PAWN} transform="translate(470 470) scale(1.15)" fill={dark(c, 0.9)} />
      <path d={TOWER} transform="translate(770 480) scale(1.35)" fill={dark(c, 0.88)} />
      <path d={PAWN} transform="translate(610 560) scale(2.5)" fill={light(c, 0.75)} />
    </>
  );
};
/** Tabuleiro de hexágonos com peças abstratas. */
const Hexes: Draw = (s) => {
  const { c, url, rnd } = s;
  return (
    <>
      <circle cx="610" cy="260" r="340" fill={url('glow')} />
      <Stars rnd={rnd} n={30} />
      {range(24).map((i) => {
        const row = Math.floor(i / 6);
        const x = 330 + (i % 6) * 112 + (row % 2) * 56;
        const y = 220 + row * 84;
        const on = rnd() > 0.72;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path
              d="M0-44l52 26v36L0 44l-52-26v-36Z"
              fill={on ? mix(c, '#080b09', 0.25) : dark(c, 0.74)}
              stroke={light(c, 0.35)}
              strokeWidth="3"
              strokeOpacity=".5"
            />
            {on && <path d="M0-96l26 44L0-4l-26-48Z" fill={light(c, 0.6)} />}
            {on && <path d="M0-96l26 44L0-52Z" fill="#ffffff" opacity=".5" />}
          </g>
        );
      })}
    </>
  );
};
/** Duas bases, três caminhos e um rio: o desenho de qualquer jogo do gênero. */
const Lanes: Draw = (s) => {
  const { c, url, rnd } = s;
  const turn = r0(-8 + rnd() * 16);
  return (
    <>
      <circle cx="610" cy="290" r="380" fill={url('glow')} />
      <g transform={`translate(92 58) scale(.85) rotate(${turn} 610 300)`}>
        <path
          d="M610 20L900 300 610 580 320 300Z"
          fill={dark(c, 0.68)}
          stroke={light(c, 0.4)}
          strokeWidth="5"
        />
        <path
          d="M400 222q110 40 210 78t210 78"
          stroke={mix(c, '#7fd8ff', 0.6)}
          strokeWidth="22"
          fill="none"
          opacity=".4"
        />
        <path
          d="M610 540L360 300 610 60M610 540L860 300 610 60M610 540V60"
          stroke={light(c, 0.45)}
          strokeWidth="13"
          fill="none"
          strokeLinejoin="round"
          opacity=".7"
        />
        <g fill={dark(c, 0.86)}>
          {range(16).map((i) => {
            const side = i % 2 ? 1 : -1;
            return (
              <circle
                key={i}
                cx={610 + side * (50 + rnd() * 110)}
                cy={r0(200 + rnd() * 200)}
                r={13 + rnd() * 13}
              />
            );
          })}
        </g>
        <path d="M610 494l40 40-40 40-40-40Z" fill={light(c, 0.7)} />
        <path d="M610 26l40 40-40 40-40-40Z" fill="#ff7a6b" />
        <path
          d="M466 402h.1M754 402h.1M610 404h.1M466 198h.1M754 198h.1M610 196h.1"
          stroke="#ffffff"
          strokeWidth="24"
          strokeLinecap="round"
        />
      </g>
      <path d={ridge(rnd, 636, 20, 90)} fill={dark(c, 0.94)} />
    </>
  );
};
/** Campo de batalha com blindados genéricos. */
const Field: Draw = (s) => {
  const { c, rnd } = s;
  const tank =
    'M-92 0q-16-4-16-20t18-18h180q18 2 18 18T92 0ZM-62-42l14-26h84l22 26ZM-26-68l10-24h48l10 24ZM34-86h96v9H34Z';
  return (
    <>
      <Sun {...s} y={270} r={50} />
      <path d={ridge(rnd, 380, 100, 150)} fill={dark(c, 0.54)} />
      <path
        d={range(3)
          .map((i) => `M${r0(400 + i * 170 + rnd() * 50)} 420q-20-80 20-130t0-130`)
          .join('')}
        stroke={dark(c, 0.8)}
        strokeWidth="34"
        strokeLinecap="round"
        fill="none"
        opacity=".4"
      />
      <path d={ridge(rnd, 440, 40, 100)} fill={dark(c, 0.68)} />
      <path d={tank} transform={`translate(${r0(420 + rnd() * 60)} 470) scale(.7)`} fill={dark(c, 0.82)} />
      <path
        d={tank}
        transform={`translate(${r0(820 + rnd() * 40)} 480) scale(-.8 .8)`}
        fill={dark(c, 0.84)}
      />
      <path d={ridge(rnd, 540, 40, 90)} fill={dark(c, 0.84)} />
      <path d={tank} transform={`translate(${r0(580 + rnd() * 60)} 570) scale(1.45)`} fill={dark(c, 0.93)} />
      <path d={ridge(rnd, 610, 26, 70)} fill={dark(c, 0.96)} />
    </>
  );
};
/** Acampamento sob as estrelas. */
const Camp: Draw = (s) => {
  const { c, rnd } = s;
  const x = r0(500 + rnd() * 220);
  return (
    <>
      <Stars rnd={rnd} n={80} />
      <Sun {...s} y={150} r={38} />
      <path d={ridge(rnd, 370, 170, 140)} fill={dark(c, 0.58)} />
      <path d={pines(rnd, 500, 180, 18)} fill={dark(c, 0.76)} />
      <path d="M0 500h1200v175H0Z" fill={dark(c, 0.84)} />
      <circle cx={x} cy="540" r="190" fill={light(c, 0.3)} opacity=".2" />
      <path d={`M${x - 230} 575l90-150 90 150Z`} fill={dark(c, 0.55)} />
      <path d={`M${x - 165} 575l25-100 25 100Z`} fill={light(c, 0.55)} opacity=".8" />
      <path d={`M${x + 40} 580q-36-40 0-84 6 26 20 30 4-34-6-54 58 40 34 108Z`} fill={light(c, 0.55)} />
      <path d={`M${x + 54} 580q-16-22 6-46 26 24 12 46Z`} fill="#ffffff" />
      <path d={`M${x + 10} 584h100v10H${x + 10}Z`} fill={dark(c, 0.95)} />
      <path d={pines(rnd, 700, 220, 8)} fill={dark(c, 0.96)} />
    </>
  );
};
const Haunted: Draw = (s) => {
  const { c, rnd } = s;
  const x = r0(560 + rnd() * 90);
  const lit = 1 + Math.floor(rnd() * 3);
  const tree = (tx: number, k: number) =>
    `M${tx} 610l${8 * k}-${200 * k}-${50 * k}-${60 * k} ${4 * k}-${4 * k} ${48 * k} ${44 * k} ${2 * k}-${90 * k}h${7 * k}l${4 * k} ${70 * k} ${50 * k}-${60 * k} ${5 * k} ${5 * k}-${52 * k} ${76 * k} ${10 * k} ${219 * k}Z`;
  return (
    <>
      <Sun {...s} y={170} r={72} />
      <path d={ridge(rnd, 450, 60, 130)} fill={dark(c, 0.62)} />
      <path
        d={`M${x - 130} 580V350l-24 6 90-100 60 62v-90l-16 4 66-80 66 80-16-4v352Z`}
        fill={dark(c, 0.88)}
      />
      {[
        [-80, 370],
        [40, 270],
        [-80, 460],
        [50, 400],
      ].map(([dx = 0, y = 0], i) => (
        <path key={i} d={`M${x + dx} ${y}h34v46h-34Z`} fill={i === lit ? light(c, 0.7) : dark(c, 0.7)} />
      ))}
      <path d={tree(r0(330 + rnd() * 40), 1.15) + tree(r0(850 + rnd() * 30), 1.35)} fill={dark(c, 0.94)} />
      <g fill="#d7dfe0" opacity=".12">
        <ellipse cx={420 + rnd() * 80} cy="580" rx="260" ry="44" />
        <ellipse cx={780 + rnd() * 80} cy="600" rx="280" ry="48" />
      </g>
      <path d={ridge(rnd, 606, 20, 80)} fill={dark(c, 0.96)} />
    </>
  );
};
const Farm: Draw = (s) => {
  const { c, rnd } = s;
  return (
    <>
      <Sun {...s} y={210} r={66} />
      <path d={ridge(rnd, 370, 80, 190)} fill={dark(c, 0.42)} />
      <path d="M0 420q600-60 1200 0v255H0Z" fill={mix(c, '#080b09', 0.5)} />
      <path
        d={range(9)
          .map((i) => `M600 400L${i * 260 - 440} 675h120Z`)
          .join('')}
        fill={dark(c, 0.66)}
      />
      <path d="M430 440V330l70-60 70 60v110Z" fill="#8e4335" />
      <path d="M418 336l82-74 82 74-12 12-70-62-70 62Z" fill={dark(c, 0.85)} />
      <path d="M474 440v-64h52v64Z" fill={dark(c, 0.8)} />
      <path d="M690 440V290a34 34 0 0 1 68 0v150Z" fill={dark(c, 0.62)} />
      <path
        d={range(7)
          .map((i) => `M${330 + i * 88} 520v-44M${315 + i * 88} 492h118`)
          .join('')}
        stroke={light(c, 0.6)}
        strokeWidth="8"
        opacity=".6"
      />
    </>
  );
};
/** Ilhas flutuantes. */
const Isles: Draw = (s) => {
  const { c, url, rnd } = s;
  return (
    <>
      <circle cx="610" cy="240" r="380" fill={url('glow')} />
      <g fill="#ffffff" opacity=".12">
        {range(5).map((i) => (
          <ellipse
            key={i}
            cx={r0(300 + rnd() * 640)}
            cy={r0(90 + rnd() * 420)}
            rx={r0(90 + rnd() * 90)}
            ry="24"
          />
        ))}
      </g>
      {[
        [0.55, 170],
        [0.7, 330],
        [1.25, 300],
      ].map(([k = 1, y = 0], i) => (
        <g
          key={i}
          transform={`translate(${r0([400, 830, 600][i]! + rnd() * 50)} ${r0(y + rnd() * 50)}) scale(${k})`}
        >
          <path d="M-130 0h260l-46 70-30 14-40 76-34-60-52-26Z" fill={dark(c, 0.7)} />
          <path d="M-138 0q20-26 70-22 66-22 136 0 50-4 70 22-138 26-276 0Z" fill={mix(c, '#080b09', 0.25)} />
          <path d="M44 6h26v150q-13 20-26 0Z" fill="#ffffff" opacity=".4" />
          <path d="M-74-16v-50h12v50Z" fill={dark(c, 0.85)} />
          <circle cx="-68" cy={-84} r={30 + rnd() * 12} fill={light(c, 0.25)} />
          <path d="M-14-18v-50l28-26 28 26v50Z" fill={light(c, 0.5)} />
        </g>
      ))}
      <path d="M0 675q200-90 420-40t420-20 360 60Z" fill={dark(c, 0.86)} />
    </>
  );
};
/** Pista de obstáculos de brinquedo. */
const Playground: Draw = (s) => {
  const { c, url, rnd } = s;
  const hue = [light(c, 0.5), mix(c, '#5ac8ff', 0.6), mix(c, '#ffd24a', 0.7), mix(c, '#ff6fae', 0.6)];
  const at = Math.floor(rnd() * 4);
  const of = (i: number) => hue[(at + i) % 4];
  return (
    <>
      <circle cx="610" cy="250" r="380" fill={url('glow')} />
      {range(4).map((i) => (
        <g key={i} transform={`translate(${430 + (i % 2) * 330 + r0(rnd() * 40)} ${560 - i * 105})`}>
          <path d="M-150 0h300v30a30 30 0 0 1-30 30h-240a30 30 0 0 1-30-30Z" fill={dark(c, 0.72)} />
          <rect x="-160" y="-16" width="320" height="30" rx="15" fill={of(i)} />
        </g>
      ))}
      {range(3).map((i) => {
        const x = 420 + i * 180;
        const a = r0(-34 + rnd() * 68);
        return (
          <g key={i} transform={`rotate(${a} ${x} -20)`}>
            <path d={`M${x - 4} 0h8v${180 + i * 24}h-8Z`} fill={dark(c, 0.8)} />
            <circle cx={x} cy={200 + i * 24} r="44" fill={of(i + 1)} />
            <circle cx={x - 14} cy={186 + i * 24} r="12" fill="#ffffff" opacity=".5" />
          </g>
        );
      })}
    </>
  );
};
/** Cúpula com uma bola gigante. */
const Dome: Draw = (s) => {
  const { c, url } = s;
  return (
    <>
      <circle cx="610" cy="280" r="380" fill={url('glow')} />
      <path d="M120 470a490 430 0 0 1 980 0Z" fill={dark(c, 0.72)} />
      <path
        d="M610 40v430M330 118q-60 160-60 352M890 118q60 160 60 352M190 300q420-120 840 0M270 180q340-90 680 0"
        stroke={light(c, 0.4)}
        strokeWidth="4"
        fill="none"
        opacity=".4"
      />
      <path d="M0 470h1200v205H0Z" fill={mix(c, '#080b09', 0.55)} />
      <ellipse
        cx="610"
        cy="560"
        rx="260"
        ry="44"
        fill="none"
        stroke="#ffffff"
        strokeWidth="6"
        opacity=".55"
      />
      <ellipse cx="640" cy="556" rx="120" ry="20" fill="#080b09" opacity=".5" />
      <circle cx="610" cy="330" r="118" fill={light(c, 0.72)} />
      <path d="M610 212a118 118 0 0 1 0 236 150 118 0 0 0 0-236Z" fill={dark(c, 0.4)} opacity=".45" />
      <path
        d="M610 280l48 34-18 56h-60l-18-56ZM610 280v-66M658 314l62-20M640 370l40 54M580 370l-40 54M562 314l-62-20"
        stroke={dark(c, 0.6)}
        strokeWidth="6"
        fill="none"
      />
    </>
  );
};
/** Horizonte de luz: espaço de encontro. */
const Neon: Draw = (s) => {
  const { c, url, rnd } = s;
  return (
    <>
      <Stars rnd={rnd} n={60} h={300} />
      <circle cx="610" cy="290" r="340" fill={url('glow')} />
      <circle cx="610" cy="290" r="150" fill={light(c, 0.35)} />
      <path d="M450 250h320v9H450ZM450 290h320v13H450ZM450 334h320v18H450Z" fill={dark(c, 0.7)} />
      <path d={ridge(rnd, 390, 80, 90)} fill={dark(c, 0.76)} />
      <path d="M0 420h1200v255H0Z" fill={dark(c, 0.86)} />
      <path
        d={
          range(13)
            .map((i) => `M${510 + i * 17} 420L${i * 260 - 950} 675`)
            .join('') + 'M0 436h1200M0 462h1200M0 500h1200M0 556h1200M0 634h1200'
        }
        stroke={c}
        strokeWidth="3"
        opacity=".6"
      />
      {range(3).map((i) => (
        <path
          key={i}
          transform={`translate(${r0(400 + i * 200 + rnd() * 40)} ${r0(120 + rnd() * 130)}) rotate(${r0(rnd() * 80)})`}
          d="M-34-34h68v68h-68Z"
          fill="none"
          stroke={light(c, 0.6)}
          strokeWidth="6"
        />
      ))}
    </>
  );
};
/** Colinas em degraus com um riacho: mundo para construir. */
const Terraces: Draw = (s) => {
  const { c, rnd } = s;
  const steps = (y: number, h: number) => {
    let d = 'M0 675';
    for (let x = 0; x < 1200; x += 60) d += `V${r0(y - Math.floor(rnd() * 4) * h)}H${x + 60}`;
    return `${d}V675Z`;
  };
  return (
    <>
      <Sun {...s} y={190} r={56} />
      <path d={steps(400, 44)} fill={dark(c, 0.44)} />
      <path d={steps(490, 38)} fill={dark(c, 0.6)} />
      <path
        d={range(6)
          .map((i) => `M${r0(340 + i * 100 + rnd() * 30)} 470v-60h12v60Z`)
          .join('')}
        fill={dark(c, 0.86)}
      />
      {range(6).map((i) => (
        <ellipse
          key={i}
          cx={r0(350 + i * 102 + rnd() * 20)}
          cy="396"
          rx={r0(28 + rnd() * 16)}
          ry={r0(30 + rnd() * 16)}
          fill={mix(c, '#080b09', 0.3)}
        />
      ))}
      <path d={steps(570, 30)} fill={dark(c, 0.76)} />
      <path
        d="M560 675q40-60 0-100t60-90h50q-70 50-30 90t0 100Z"
        fill={mix(c, '#7fd8ff', 0.7)}
        opacity=".6"
      />
      <path d={steps(650, 20)} fill={dark(c, 0.92)} />
    </>
  );
};
const Peaks: Draw = (s) => {
  const { c, rnd } = s;
  const peak = (x: number, y: number, w: number) => (
    <g key={x}>
      <path d={`M${x - w} 560L${x} ${y}l${w} ${560 - y}Z`} fill={dark(c, 0.62)} />
      <path d={`M${x} ${y}l${w} ${560 - y}H${x + w * 0.2}Z`} fill={dark(c, 0.76)} />
      <path
        d={`M${x} ${y}l${r0(w * 0.3)} ${r0((560 - y) * 0.3)}-${r0(w * 0.16)}-10-${r0(w * 0.14)} 26-${r0(w * 0.14)}-26-${r0(w * 0.16)} 10Z`}
        fill="#ffffff"
        opacity=".85"
      />
    </g>
  );
  return (
    <>
      <Stars rnd={rnd} n={40} h={240} />
      <Sun {...s} y={170} r={46} />
      {peak(r0(400 + rnd() * 40), r0(220 + rnd() * 60), 230)}
      {peak(r0(830 + rnd() * 40), r0(230 + rnd() * 60), 220)}
      {peak(r0(590 + rnd() * 50), r0(110 + rnd() * 60), 280)}
      <path d={pines(rnd, 580, 110, 26)} fill={dark(c, 0.86)} />
      <path d="M0 575h1200v100H0Z" fill={dark(c, 0.9)} />
      <path d={pines(rnd, 700, 190, 10)} fill={dark(c, 0.96)} />
    </>
  );
};
/** Selva fechada com ruínas ao fundo. */
const Jungle: Draw = (s) => {
  const { c, rnd } = s;
  const leaf = (x: number, y: number, k: number, a: number) =>
    range(5)
      .map((i) => {
        const t = ((a + i * 34) * Math.PI) / 180;
        const dx = r0(Math.cos(t) * 190 * k);
        const dy = r0(Math.sin(t) * 190 * k);
        return `M${x} ${y}q${r0(dx / 2 - dy / 5)} ${r0(dy / 2 + dx / 5)} ${dx} ${dy}q${r0(-dx / 2 - dy / 5)} ${r0(-dy / 2 + dx / 5)} ${-dx} ${-dy}Z`;
      })
      .join('');
  return (
    <>
      <Sun {...s} y={230} r={70} />
      <path d={ridge(rnd, 400, 110, 120)} fill={dark(c, 0.5)} />
      <path d="M470 520v-50h30v-50h30v-50h30v-44h80v44h30v50h30v50h30v50Z" fill={dark(c, 0.7)} />
      <path d="M582 372h36v40h-36Z" fill={light(c, 0.55)} opacity=".7" />
      <path d={ridge(rnd, 510, 30, 50)} fill={dark(c, 0.78)} />
      <path
        d={leaf(300, 120, 1.2, 0) + leaf(920, 90, 1.3, 90) + leaf(300, 620, 1.4, 215)}
        fill={dark(c, 0.84)}
      />
      <path d={leaf(930, 660, 1.5, 180) + leaf(600, 700, 1, 200)} fill={dark(c, 0.94)} />
    </>
  );
};
/** Planície seca com mesas de pedra. */
const Mesa: Draw = (s) => {
  const { c, rnd } = s;
  const x = r0(400 + rnd() * 80);
  return (
    <>
      <Sun {...s} y={270} r={96} />
      <path
        d={`M${x} 470l26-190 40-14 80 6 30 20 20 178ZM${x + 270} 470l18-140 70-20 60 24 14 136Z`}
        fill={dark(c, 0.62)}
      />
      <path d="M0 460q600-40 1200 0v215H0Z" fill={dark(c, 0.74)} />
      <path
        d="M340 675V520q-40 4-40-50v-20h20v24q0 20 20 20v-110q14-20 28 0v140q20 0 20-24v-24h20v26q0 46-40 48v125Z"
        fill={dark(c, 0.94)}
      />
      <path d={ridge(rnd, 610, 30, 100)} fill={dark(c, 0.9)} />
    </>
  );
};

const PLACES = {
  City,
  Ruins,
  Drop,
  Castle,
  Portal,
  Ocean,
  Fleet,
  Space,
  Track,
  Pitch,
  Gridiron,
  Court,
  Ring,
  Dojo,
  Cards,
  Board,
  Hexes,
  Lanes,
  Field,
  Camp,
  Haunted,
  Farm,
  Isles,
  Playground,
  Dome,
  Neon,
  Terraces,
  Peaks,
  Jungle,
  Mesa,
};
/** Cada cenário e os jogos que o usam. Jogo fora daqui ganha uma paisagem simples na cor dele. */
const WHERE: Record<keyof typeof PLACES, string> = {
  City: 'gta-online warzone rainbow-six-siege marvel-rivals the-finals overwatch deadlock',
  Ruins: 'escape-from-tarkov arc-raiders dayz delta-force team-fortress-2 point-blank',
  Drop: 'pubg pubg-mobile free-fire apex',
  Castle: 'clash-of-clans clash-royale lineage-2 albion-online age-of-empires-2 mu-online',
  Portal: 'path-of-exile path-of-exile-2 diablo-4 lost-ark elder-scrolls-online old-school-runescape',
  Ocean: 'sea-of-thieves',
  Fleet: 'world-of-warships',
  Space: 'destiny-2 eve-online starcraft-2 warframe helldivers-2',
  Track: 'f1 forza-horizon-6 gran-turismo-7 mario-kart-world euro-truck-simulator-2',
  Pitch: 'ea-fc efootball',
  Gridiron: 'madden-nfl',
  Court: 'nba-2k',
  Ring: 'ufc tekken-8 brawlhalla',
  Dojo: 'street-fighter-6 mortal-kombat-1',
  Cards: 'hearthstone magic-arena marvel-snap pokemon-tcg-pocket',
  Board: 'chess',
  Hexes: 'teamfight-tactics',
  Lanes: 'dota-2 wild-rift mobile-legends honor-of-kings',
  Field: 'war-thunder world-of-tanks battlefield-6 call-of-duty cod-mobile',
  Camp: 'rust palworld',
  Haunted: 'dead-by-daylight phasmophobia left-4-dead-2',
  Farm: 'stardew-valley',
  Isles: 'genshin-impact ragnarok-online maplestory final-fantasy-xiv aion-2 smash-bros-ultimate',
  Playground: 'fall-guys stumble-guys splatoon-3 brawl-stars',
  Dome: 'rocket-league',
  Neon: 'vrchat roblox among-us',
  Terraces: 'minecraft terraria pokemon-go',
  Peaks: 'wow valheim guild-wars-2 black-desert',
  Jungle: 'ark-survival-ascended monster-hunter-wilds tibia',
  Mesa: 'red-dead-online',
};
export const GAME_SCENES: Record<string, Draw> = Object.fromEntries(
  (Object.keys(WHERE) as (keyof typeof PLACES)[]).flatMap((k) =>
    WHERE[k].split(' ').map((id) => [id, PLACES[k]]),
  ),
);
