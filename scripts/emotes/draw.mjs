/**
 * Desenha os pacotes de emojis e figurinhas do Lobby em apps/web/public/emotes. Arte original, sem personagem de ninguém.
 * Uso: node scripts/emotes/draw.mjs. O catálogo (níveis e nomes) fica em packages/shared/src/emotes.ts.
 *
 * Cada arquivo se anima sozinho por CSS e para com "movimento reduzido" no aparelho ou com #still no endereço.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const OUT = new URL('../../apps/web/public/emotes/', import.meta.url);
const LETTERS = JSON.parse(readFileSync(new URL('./letters.json', import.meta.url), 'utf8'));
const INK = '#141a16';
const line = `stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
const mix = (a, b, k) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

// ───────────── Mascotes: cabeça em 128×128, com olhos em (45,64) e (83,64) e boca em (64,90)
const HEADS = {
  slime: {
    c: '#8fdc6a',
    d: (c, k) => `
      <path d="M64 16c30 0 48 24 48 54 0 22-4 44-14 44-8 0-8-9-16-9s-9 11-18 11-10-11-18-11-8 9-16 9c-10 0-14-22-14-44 0-30 18-54 48-54z" fill="${c}" ${line}/>
      <path d="M34 42q8-14 22-17" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".65"/>
      <circle cx="98" cy="42" r="5" fill="${k}"/><circle cx="90" cy="31" r="3" fill="${k}"/>`,
  },
  fox: {
    c: '#ff9149',
    d: (c, k) => `
      <path d="M18 56L16 10l30 20zM110 56l2-46-30 20z" fill="${c}" ${line}/>
      <path d="M25 40l-1-16 13 9zM103 40l1-16-13 9z" fill="${k}"/>
      <path d="M64 26c32 0 50 16 50 42 0 22-28 50-50 50S14 90 14 68c0-26 18-42 50-42z" fill="${c}" ${line}/>
      <path d="M17 74c18-2 30 2 47 14 17-12 29-16 47-14-4 20-28 42-47 42S21 94 17 74z" fill="#fff6ea"/>
      <path d="M57 77h14l-7 7z" fill="${INK}"/>`,
  },
  robot: {
    c: '#6fb7d6',
    d: (c, k) => `
      <path d="M64 26V12" ${line}/><circle class="blink" cx="64" cy="11" r="7" fill="#ff5d6c" ${line}/>
      <rect x="6" y="56" width="16" height="28" rx="6" fill="${k}" ${line}/><rect x="106" y="56" width="16" height="28" rx="6" fill="${k}" ${line}/>
      <rect x="16" y="26" width="96" height="88" rx="22" fill="${c}" ${line}/>
      <rect x="26" y="42" width="76" height="62" rx="15" fill="#e9fbff"/>
      <path d="M34 34h22" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".7"/>`,
  },
  ninja: {
    c: '#6f7bf7',
    d: (c, k) => `
      <g class="wave"><path d="M104 40q16-6 20-20M106 46q14 2 20-6" fill="none" stroke="${k}" stroke-width="8" stroke-linecap="round"/></g>
      <path d="M64 14c34 0 50 22 50 52s-20 50-50 50-50-20-50-50 16-52 50-52z" fill="${c}" ${line}/>
      <path d="M22 62c0-14 18-18 42-18s42 4 42 18v22c0 14-18 22-42 22s-42-8-42-22z" fill="#ffe0c2"/>
      <path d="M16 46q48-16 96 0l1 9q-49-14-98 0z" fill="${k}" ${line}/>
      <path d="M52 36h24v12H52z" fill="#dfe6ee" ${line}/>`,
  },
  panda: {
    c: '#f6f3ff',
    d: (c, k) => `
      <circle cx="26" cy="28" r="18" fill="#2b2f3a" ${line}/><circle cx="102" cy="28" r="18" fill="#2b2f3a" ${line}/>
      <path d="M64 18c34 0 50 20 50 50 0 28-22 48-50 48S14 96 14 68c0-30 16-50 50-50z" fill="${c}" ${line}/>
      <path d="M30 60c2-14 24-16 28 0 2 14-10 24-20 22-8-2-10-12-8-22zM98 60c-2-14-24-16-28 0-2 14 10 24 20 22 8-2 10-12 8-22z" fill="${k}"/>
      <path d="M57 77h14l-7 6z" fill="${INK}"/>`,
  },
  shark: {
    c: '#f08fd0',
    d: (c, k) => `
      <path d="M52 30Q58 8 84 4q-4 14 2 28z" fill="${k}" ${line}/>
      <path d="M12 78L2 62q14-2 20 6zM116 78l10-16q-14-2-20 6z" fill="${k}" ${line}/>
      <path d="M64 22c34 0 50 22 50 50 0 26-22 44-50 44S14 98 14 72c0-28 16-50 50-50z" fill="${c}" ${line}/>
      <path d="M18 80c16 8 30 10 46 10s30-2 46-10c-4 22-24 34-46 34S22 102 18 80z" fill="#fff"/>
      <path d="M30 44q8-10 20-12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".6"/>`,
  },
  dragon: {
    c: '#ff7a45',
    d: (c, k) => `
      <path d="M30 34Q12 26 16 4q20 4 28 22zM98 34q18-8 14-30-20 4-28 22z" fill="${k}" ${line}/>
      <path d="M12 74L0 58l18-4zM116 74l12-16-18-4z" fill="${k}" ${line}/>
      <path d="M52 24l12-18 12 18z" fill="${k}" ${line}/>
      <path d="M64 20c34 0 50 20 50 48 0 30-22 48-50 48S14 98 14 68c0-28 16-48 50-48z" fill="${c}" ${line}/>
      <path d="M26 82q38-16 76 0c0 20-18 32-38 32S26 102 26 82z" fill="#ffe3b0"/>
      <circle cx="57" cy="79" r="2.6" fill="${INK}"/><circle cx="71" cy="79" r="2.6" fill="${INK}"/>`,
  },
  skull: {
    c: '#ffe9a8',
    d: (c, k) => `
      <path d="M64 12c34 0 52 22 52 50 0 18-8 28-16 34v14q0 8-8 8H36q-8 0-8-8V96c-8-6-16-16-16-34 0-28 18-50 52-50z" fill="${c}" ${line}/>
      <circle cx="44" cy="64" r="19" fill="${k}"/><circle cx="84" cy="64" r="19" fill="${k}"/>
      <path d="M60 84l4-8 4 8z" fill="${INK}"/>
      <path d="M90 22l-6 12 8 6-5 9" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  lion: {
    c: '#ffd166',
    d: (c, k) => `
      <path class="mane" d="M64 6l14 10 18-4 5 17 17 7-4 18 10 15-13 13 1 18-18 4-9 15-17-6-17 6-9-15-18-4 1-18L4 69l10-15-4-18 17-7 5-17 18 4z" fill="${k}" ${line}/>
      <circle cx="30" cy="38" r="11" fill="${c}" ${line}/><circle cx="98" cy="38" r="11" fill="${c}" ${line}/>
      <path d="M64 30c28 0 40 16 40 38 0 26-18 42-40 42S24 94 24 68c0-22 12-38 40-38z" fill="${c}" ${line}/>
      <path d="M42 90c0-10 12-14 22-12 10-2 22 2 22 12 0 12-10 18-22 18s-22-6-22-18z" fill="#fff6dc"/>
      <path d="M56 74h16l-8 8z" fill="${INK}"/>
      <path d="M40 32L36 8l16 11L64 2l12 17L92 8l-4 24q-24-9-48 0z" fill="#a4ee65" ${line}/><circle cx="64" cy="20" r="4" fill="#fff"/>`,
  },
};
HEADS.wolf = {
  c: '#3a4440',
  d: (c, k) => `
      <path d="M20 58L12 6l34 24zM108 58l8-52-34 24z" fill="${c}" ${line}/>
      <path class="glow" d="M25 40l-5-21 16 12zM103 40l5-21-16 12z" fill="${k}"/>
      <path d="M64 24c22 0 38 8 46 24l10 14-9 4 8 15-11 2 2 14-12-1c-8 14-20 22-34 22s-26-8-34-22l-12 1 2-14-11-2 8-15-9-4 10-14c8-16 24-24 46-24z" fill="${c}" ${line}/>
      <path d="M64 74c14 0 27 6 30 18-6 14-17 22-30 22s-24-8-30-22c3-12 16-18 30-18z" fill="#dfe9e2"/>
      <path class="glow" d="M68 24L55 41h8l-4 13 14-18h-8z" fill="${k}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      <path class="glow" d="M17 66l13 4M111 66l-13 4M21 80l11 0M107 80l-11 0" stroke="${k}" stroke-width="4" stroke-linecap="round"/>
      <path d="M56 75h16l-8 8z" fill="${INK}"/>`,
};
const SECOND = {
  wolf: '#a4ee65',
  slime: '#5fae42',
  fox: '#7a3a1a',
  robot: '#3b7f9f',
  ninja: '#ff5d6c',
  panda: '#2b2f3a',
  shark: '#b8569a',
  dragon: '#ffd166',
  skull: '#3a2f52',
  lion: '#e0762f',
};
/** Caveira e panda têm a órbita escura: os olhos precisam ser claros. */
const DARK_EYES = new Set(['panda', 'skull', 'wolf']);

// ───────────── Expressões
const heart = (x, y, s, cls = '', fill = '#ff4d6d') =>
  `<path class="${cls}" style="transform-origin:${x}px ${y}px" d="M${x} ${y + 9 * s}C${x - 16 * s} ${y - 2 * s} ${x - 9 * s} ${y - 13 * s} ${x} ${y - 5 * s}C${x + 9 * s} ${y - 13 * s} ${x + 16 * s} ${y - 2 * s} ${x} ${y + 9 * s}z" fill="${fill}" stroke="${INK}" stroke-width="${3 * Math.min(1, s)}" stroke-linejoin="round"/>`;
const drop = (x, y, cls, s = 1) =>
  `<path class="${cls}" d="M${x} ${y - 9 * s}q${8 * s} ${10 * s} ${8 * s} ${15 * s}a${8 * s} ${8 * s} 0 0 1-${16 * s} 0q0-${5 * s} ${8 * s}-${15 * s}z" fill="#5cc8ee" stroke="${INK}" stroke-width="2.5"/>`;
const FACES = {
  laugh: (ink) => `
    <g fill="none" stroke="${ink}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"><path d="M36 58l15 8-15 8M92 58l-15 8 15 8"/></g>
    <path d="M44 84h40q0 24-20 24T44 84z" fill="#5a1526" ${line}/><path d="M52 101q12-10 24 0-5 7-12 7t-12-7z" fill="#ff7a8a"/>
    ${drop(22, 70, 'fly l')}${drop(106, 70, 'fly r')}`,
  rage: (ink) => `
    <g fill="${ink}"><circle cx="46" cy="68" r="7"/><circle cx="82" cy="68" r="7"/></g>
    <path d="M30 50l26 11M98 50L72 61" stroke="${ink}" stroke-width="8" stroke-linecap="round"/>
    <rect x="42" y="86" width="44" height="19" rx="7" fill="#fff" ${line}/><path d="M42 95.500h44M53 86v19M64 86v19M75 86v19" stroke="${INK}" stroke-width="2.500"/>
    <g fill="#fff" stroke="${INK}" stroke-width="2.500"><path class="puff l" d="M14 34a8 8 0 1 1 8-12 7 7 0 1 1-1 13z"/><path class="puff r" d="M114 34a8 8 0 1 0-8-12 7 7 0 1 0 1 13z"/></g>`,
  cry: (ink, dark) => `
    <path class="stream" d="M37 74h16v46H37zM75 74h16v46H75z" fill="#5cc8ee"/><path class="stream two" d="M42 74h4v46h-4zM82 74h4v46h-4z" fill="#d6f4ff"/>
    <g fill="${dark ? '#fff' : INK}"><circle cx="45" cy="64" r="12"/><circle cx="83" cy="64" r="12"/></g><g class="shine" fill="${dark ? INK : '#fff'}"><circle cx="41" cy="60" r="4.500"/><circle cx="79" cy="60" r="4.500"/><circle cx="49" cy="69" r="2.500"/><circle cx="87" cy="69" r="2.500"/></g>
    <path d="M32 47l16-5M96 47l-16-5" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>
    <path class="lip" d="M52 99q6-9 12-4t12 4" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`,
  love: () => `
    ${heart(45, 64, 1.35, 'beat')}${heart(83, 64, 1.35, 'beat')}
    <path d="M48 88q16 17 32 0" fill="none" stroke="${INK}" stroke-width="5.500" stroke-linecap="round"/>
    ${heart(18, 30, 0.7, 'rise a')}${heart(110, 34, 0.9, 'rise b')}`,
  wow: () => `
    <g fill="#fff" ${line}><circle cx="45" cy="62" r="14"/><circle cx="83" cy="62" r="14"/></g><g fill="${INK}"><circle class="dot" cx="45" cy="62" r="5"/><circle class="dot" cx="83" cy="62" r="5"/></g>
    <ellipse class="gasp" cx="64" cy="96" rx="10" ry="12" fill="#5a1526" ${line}/>
    <g class="spark" stroke="#fff3a8" stroke-width="5" stroke-linecap="round"><path d="M10 24l-6-8M24 10L21 1M118 24l6-8M104 10l3-9"/></g>`,
  cool: () => `
    <path d="M50 92q16 9 30-5" fill="none" stroke="${INK}" stroke-width="5.500" stroke-linecap="round"/>
    <g class="shades"><path d="M20 52h88l-3 14q-3 13-17 13T69 66l-1-4h-8l-1 4Q57 79 41 79T23 66z" fill="${INK}"/><path class="glint" d="M30 58l9 0-6 13zM76 58l9 0-6 13z" fill="#a4ee65"/></g>`,
};
const TINT = { rage: ['#ff3b3b', 0.62], cry: ['#5c8fee', 0.18], love: ['#ff8fb8', 0.15] };
const BODY = { laugh: 'jig', rage: 'shake', cry: 'sob', love: 'sway', wow: 'pop', cool: 'nod' };

// ───────────── Efeitos que crescem com o nível
const AURA = {
  wolf: (c) =>
    `<g class="spin" opacity=".55">${rays(64, 66, 63, 10, c)}</g><circle class="ring" cx="64" cy="66" r="52" fill="none" stroke="#ffd166" stroke-width="5"/><circle class="ring late" cx="64" cy="66" r="52" fill="none" stroke="${c}" stroke-width="4"/><g fill="#fff8d6">${[
      [10, 24],
      [118, 26],
      [12, 112],
      [116, 110],
    ]
      .map(([x, y], i) => star(x, y, 8, `twinkle t${i}`))
      .join('')}</g>`,
  ninja: (c) =>
    `<g class="slash" stroke="${c}" stroke-width="5" stroke-linecap="round"><path d="M4 100l22-22M102 26l22-22"/></g>`,
  panda: (c) => `<circle class="ring" cx="64" cy="66" r="54" fill="none" stroke="${c}" stroke-width="5"/>`,
  shark: (c) =>
    `<circle class="ring" cx="64" cy="68" r="54" fill="none" stroke="${c}" stroke-width="6"/><circle class="ring late" cx="64" cy="68" r="54" fill="none" stroke="#fff" stroke-width="3"/>`,
  dragon: () => flames(64, 108, 0.84, 34),
  skull: (c) =>
    `<g class="spin" opacity=".55">${rays(64, 64, 62, 8, c)}</g><circle cx="64" cy="64" r="50" fill="${c}" opacity=".18"/>`,
  lion: (c) =>
    `<g class="spin" opacity=".8">${rays(64, 66, 63, 12, c)}</g><g fill="#fff8d6">${[
      [8, 22],
      [120, 30],
      [10, 108],
      [118, 110],
    ]
      .map(([x, y], i) => star(x, y, 7, `twinkle t${i}`))
      .join('')}</g>`,
};
function rays(x, y, r, n, c) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const w = Math.PI / n / 1.9;
    const p = (t) => `${(x + Math.cos(t) * r).toFixed(1)} ${(y + Math.sin(t) * r).toFixed(1)}`;
    d += `M${x} ${y}L${p(a - w)}L${p(a + w)}z`;
  }
  return `<path d="${d}" fill="${c}"/>`;
}
function star(x, y, r, cls = '') {
  const k = r * 0.28;
  return `<path class="${cls}" style="transform-origin:${x}px ${y}px" d="M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}z"/>`;
}
function flames(x, y, s, side = 46) {
  const f = (dx, h, w, cls, c) =>
    `<path class="${cls}" style="transform-origin:${x + dx * s}px ${y}px" d="M${x + (dx - w) * s} ${y}q${-4 * s} ${-h * 0.5 * s} ${w * 0.7 * s} ${-h * 0.62 * s}q0 ${-h * 0.2 * s} ${w * 0.4 * s} ${-h * 0.38 * s}q${w * 1.5 * s} ${h * 0.45 * s} ${w * 0.9 * s} ${h * s}z" fill="${c}"/>`;
  return (
    f(-side, 92, 20, 'flick', '#ff5d3b') +
    f(side, 92, 20, 'flick b', '#ff5d3b') +
    f(-22, 124, 22, 'flick b', '#ff9b3d') +
    f(22, 124, 22, 'flick', '#ff9b3d') +
    f(0, 134, 20, 'flick c', '#ffd166')
  );
}

// ───────────── Movimento. Só transform e opacity, e nada pisca mais de 3 vezes por segundo.
const CSS = `
*{transform-box:view-box}
.jig{animation:jig .5s ease-in-out infinite;transform-origin:50% 90%}@keyframes jig{0%,to{transform:rotate(-5deg)}50%{transform:translateY(-4px) rotate(5deg)}}
.shake{animation:shake .36s linear infinite}@keyframes shake{0%,to{transform:translate(-2px,1px)}25%{transform:translate(2px,-1px)}50%{transform:translate(-1px,-2px)}75%{transform:translate(2px,2px)}}
.sob{animation:sob 1s ease-in-out infinite;transform-origin:50% 100%}@keyframes sob{50%{transform:scaleY(.96)}}
.sway{animation:sway 1.6s ease-in-out infinite;transform-origin:50% 100%}@keyframes sway{0%,to{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}
.pop{animation:pop 1.8s cubic-bezier(.3,1.6,.5,1) infinite;transform-origin:50% 100%}@keyframes pop{0%,55%,to{transform:none}8%{transform:scale(.94,.9)}22%{transform:translateY(-7px) scale(1.03,1.06)}}
.nod{animation:nod 2.4s ease-in-out infinite;transform-origin:50% 100%}@keyframes nod{0%,60%,to{transform:none}70%{transform:translateY(3px)}80%{transform:translateY(-2px)}}
.fly{animation:fly .9s ease-out infinite;transform-origin:50% 60%}.fly.l{--x:-12px}.fly.r{--x:12px;animation-delay:-.45s}@keyframes fly{0%{transform:scale(.4);opacity:0}30%{opacity:1}to{transform:translate(var(--x),-18px);opacity:0}}
.puff{animation:puff 1s ease-out infinite;transform-origin:50% 30%}.puff.r{animation-delay:-.5s}@keyframes puff{0%{transform:translateY(8px) scale(.6);opacity:0}35%{opacity:1}to{transform:translateY(-10px) scale(1.1);opacity:0}}
.stream{animation:stream 1s ease-in-out infinite;transform-origin:50% 58%}.two{animation-delay:-.5s}@keyframes stream{0%,to{transform:scaleY(.9)}50%{transform:scaleY(1.05)}}
.shine{animation:shine 1.2s ease-in-out infinite}@keyframes shine{50%{transform:translate(2px,1px)}}
.lip{animation:lip .8s ease-in-out infinite}@keyframes lip{50%{transform:translateY(2px)}}
.beat{animation:beat .8s ease-in-out infinite}@keyframes beat{0%,to{transform:scale(.88)}40%{transform:scale(1.14)}}
.rise{animation:rise 2s ease-out infinite}.rise.b{animation-delay:-1s}@keyframes rise{0%{transform:translateY(18px) scale(.3);opacity:0}30%{opacity:1}to{transform:translateY(-20px) scale(1.1);opacity:0}}
.gasp{animation:gasp 1.8s ease-in-out infinite;transform-origin:64px 90px}@keyframes gasp{0%,to{transform:scale(.8)}25%,55%{transform:scale(1.18)}}
.dot{animation:dot 1.8s linear infinite}@keyframes dot{0%,20%,60%,to{transform:none}30%{transform:translateX(3px)}45%{transform:translateX(-3px)}}
.spark{animation:spark 1.8s ease-out infinite}@keyframes spark{0%,10%{opacity:0}25%,50%{opacity:1}70%,to{opacity:0}}
.shades{animation:shades 2.4s cubic-bezier(.3,1.4,.5,1) infinite}@keyframes shades{0%{transform:translateY(-58px)}22%,92%{transform:none}to{transform:translateY(-58px)}}
.glint{animation:glint 2.4s ease-in-out infinite}@keyframes glint{0%,30%,60%,to{opacity:0}45%{opacity:.95}}
.glow{animation:glow 1.8s ease-in-out infinite}@keyframes glow{50%{opacity:.5}}
.blink{animation:blink 1.6s steps(1) infinite}@keyframes blink{50%{opacity:.35}}
.wave{animation:wave 1.1s ease-in-out infinite;transform-origin:82% 34%}@keyframes wave{50%{transform:rotate(12deg)}}
.slash{animation:slash 1.4s ease-out infinite}@keyframes slash{0%{transform:translate(-14px,14px);opacity:0}30%{opacity:1}60%,to{transform:translate(12px,-12px);opacity:0}}
.ring{animation:ring 1.6s ease-out infinite;transform-origin:50% 52%}.late{animation-delay:-.8s}@keyframes ring{0%{transform:scale(.85);opacity:.9}to{transform:scale(1.18);opacity:0}}
.spin{animation:spin 9s linear infinite;transform-origin:50% 51%}@keyframes spin{to{transform:rotate(1turn)}}
.twinkle{animation:twinkle 1.6s ease-in-out infinite}.t1{animation-delay:-.4s}.t2{animation-delay:-.8s}.t3{animation-delay:-1.200s}@keyframes twinkle{0%,to{transform:scale(.2)}50%{transform:scale(1.2)}}
.flick{animation:flick .7s ease-in-out infinite}.flick.b{animation-delay:-.3s}.flick.c{animation-delay:-.5s}@keyframes flick{0%,to{transform:scale(1,.9)}50%{transform:scale(.94,1.08)}}
.lt{animation:lt 1.8s cubic-bezier(.3,1.5,.5,1) infinite;animation-delay:calc(var(--i)*.09s - 1.800s)}@keyframes lt{0%,45%,to{transform:none}18%{transform:translateY(-16px) rotate(-3deg)}}
.slam{animation:slam 2.2s cubic-bezier(.2,1.5,.4,1) infinite;transform-origin:50% 50%}@keyframes slam{0%{transform:scale(1.25) rotate(-4deg)}16%,88%{transform:none}to{transform:scale(1.25) rotate(-4deg)}}
.drift{animation:drift 2.4s ease-in-out infinite;transform-origin:50% 50%}@keyframes drift{0%,to{transform:translateY(-4px) rotate(-2deg)}50%{transform:translateY(5px) rotate(2deg)}}
.dash{animation:dash .8s linear infinite}@keyframes dash{0%{transform:translateX(40px);opacity:0}40%{opacity:1}to{transform:translateX(-60px);opacity:0}}
.boom{animation:boom 1.6s ease-out infinite;transform-origin:50% 50%}@keyframes boom{0%{transform:scale(.6) rotate(-8deg)}30%{transform:scale(1.06) rotate(2deg)}to{transform:scale(1) rotate(0)}}
.ember{animation:ember 2s linear infinite}@keyframes ember{0%{transform:translateY(20px);opacity:0}25%{opacity:1}to{transform:translateY(-90px);opacity:0}}
.hp{animation:hp 2.4s ease-in-out infinite;transform-origin:60px 0}@keyframes hp{0%,10%{transform:scaleX(1)}55%,to{transform:scaleX(.06)}}
.zz{animation:zz 2.4s ease-in-out infinite}.zz.b{animation-delay:-.8s}.zz.c{animation-delay:-1.600s}@keyframes zz{0%{transform:translate(-8px,10px) scale(.7);opacity:0}40%{opacity:1}to{transform:translate(14px,-22px);opacity:0}}
.hide{animation:hide 2.8s ease-in-out infinite}@keyframes hide{0%,35%,to{opacity:1}55%,75%{opacity:.22}}
.sheen{animation:sheen 2.6s ease-in-out infinite}@keyframes sheen{0%,20%{transform:translateX(-260px)}70%,to{transform:translateX(360px)}}
#still:target *{animation:none!important}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
/** Só as regras que o desenho usa: o arquivo fica pequeno. */
function style(body) {
  const used = new Set([...body.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
  const rows = CSS.trim().split('\n');
  const keep = rows.filter((r) => !r.startsWith('.') || used.has(/^\.([a-z]+)/.exec(r)[1]));
  return `<style>${keep.join('')}</style>`;
}
const tidy = (s) =>
  s
    .replace(/(\d+\.\d*?)0+(?=[^\d])/g, '$1')
    .replace(/(\d)\.(?=[^\d])/g, '$1')
    .replace(/\s*\n\s*/g, '');
const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" id="still" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${style(body)}${tidy(body)}</svg>\n`;

function head(who, face) {
  const h = HEADS[who];
  const [tint, k] = TINT[face] ?? ['#000000', 0];
  const dark = DARK_EYES.has(who);
  return `<g class="${BODY[face]}">${h.d(mix(h.c, tint, k), SECOND[who])}${FACES[face](dark ? '#fff' : INK, dark)}</g>`;
}

// ───────────── Figurinhas 320×240: mascote, palavra e efeito
function word(text, { x = 160, y = 214, size = 0.9, fill, edge = INK, motion = 'lt', gap = 3 }) {
  const width = [...text].reduce((n, ch) => n + (LETTERS[ch][0] + gap) * size, -gap * size);
  let at = x - width / 2;
  const draw = [...text].map((ch, i) => {
    const [w, d] = LETTERS[ch];
    const g = `<g ${motion === 'lt' ? `class="lt" style="--i:${i};transform-origin:${Math.round(at)}px ${y}px"` : ''}><path transform="translate(${at.toFixed(1)} ${y}) scale(${size})" d="${d}"/></g>`;
    at += (w + gap) * size;
    return g;
  });
  const all = draw.join('');
  const body = `<g fill="${edge}" stroke="${edge}" stroke-width="${16 * size}" stroke-linejoin="round" style="paint-order:stroke">${all}</g><g fill="${fill}">${all}</g>`;
  return motion === 'lt' ? body : `<g class="${motion}">${body}</g>`;
}
const at = (x, y, s, inner) => `<g transform="translate(${x} ${y}) scale(${s})">${inner}</g>`;
const mascot = (who, face, x = 96, y = 8, s = 1) => at(x, y, s, head(who, face));
const embers = (c) =>
  [30, 74, 128, 190, 244, 288]
    .map(
      (x, i) =>
        `<circle class="ember" style="animation-delay:${(-i * 0.37).toFixed(2)}s" cx="${x}" cy="${150 - (i % 3) * 20}" r="${4 + (i % 3)}" fill="${c[i % c.length]}"/>`,
    )
    .join('');
const burst = (c, n = 14, r1 = 150, r2 = 96, y = 118) => {
  const p = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const r = i % 2 ? r2 : r1;
    p.push(`${(160 + Math.cos(a) * r).toFixed(0)} ${(y + Math.sin(a) * r * 0.76).toFixed(0)}`);
  }
  return `<path class="boom" d="M${p.join('L')}z" fill="${c}" ${line}/>`;
};
const CROWN = (x, y, s) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-30 14L-36-16l18 13L0-24l18 21 18-13-6 30z" fill="#ffd166" ${line}/><circle cx="0" cy="2" r="4" fill="#fff"/></g>`;
const STICKERS = {
  wolf: {
    vip: () =>
      `<g class="spin">${rays(160, 108, 190, 16, '#2f4a1c')}</g>${mascot('wolf', 'cool', 88, 22, 1.1)}<g class="drift">${CROWN(160, 32, 0.95)}</g>${word('VIP', { y: 230, size: 1.12, fill: '#ffd166', motion: 'slam' })}<g fill="#f3ffd9">${star(40, 54, 18, 'twinkle')}${star(284, 60, 22, 'twinkle t1')}${star(276, 150, 13, 'twinkle t2')}${star(42, 148, 15, 'twinkle t3')}</g>`,
    hype: () =>
      `${burst('#a4ee65', 16)}${burst('#ffd166', 12, 116, 78)}${mascot('wolf', 'wow', 94, 20, 1.02)}${word('HYPE!', { y: 228, size: 0.95, fill: '#a4ee65' })}${embers(['#a4ee65', '#fff8d6'])}`,
    carry: () =>
      `<g class="drift">${at(108, -2, 0.62, head('slime', 'laugh'))}</g>${mascot('wolf', 'rage', 88, 54, 1.1)}<g stroke="#a4ee65" stroke-width="8" stroke-linecap="round">${[
        [14, 70, 60],
        [6, 110, 74],
        [238, 84, 66],
        [246, 124, 60],
      ]
        .map(
          ([x, y, w], i) => `<path class="dash" style="animation-delay:${-i * 0.2}s" d="M${x} ${y}h${w}"/>`,
        )
        .join('')}</g>${word('CARRY', { y: 230, size: 0.84, fill: '#dfffc4', motion: 'slam' })}`,
    legend: () =>
      `${flames(160, 200, 1.5).replaceAll('#ff5d3b', '#4b8f2c').replaceAll('#ff9b3d', '#a4ee65').replaceAll('#ffd166', '#f3ffd9')}${mascot('wolf', 'rage', 92, 28, 1.04)}${CROWN(160, 30, 0.8)}${word('LEGEND', { y: 228, size: 0.72, fill: '#ffd166' })}${embers(['#ffd166', '#a4ee65'])}`,
  },
  slime: {
    hello: () =>
      `<path d="M30 20h150q20 0 20 20v60q0 20-20 20H92l-28 26 4-26H30q-20 0-20-20V40q0-20 20-20z" fill="#eef8e8" ${line}/>${word('HEY!', { x: 105, y: 96, size: 0.72, fill: '#4f9c34', edge: '#eef8e8' })}${mascot('slime', 'love', 176, 92, 1.1)}`,
    glhf: () =>
      `${mascot('slime', 'laugh', 90, 4, 1.1)}${word('GLHF', { fill: '#a4ee65' })}<g fill="#fff3a8">${star(48, 60, 14, 'twinkle')}${star(272, 48, 18, 'twinkle t1')}${star(284, 120, 10, 'twinkle t2')}</g>`,
  },
  fox: {
    nice: () => `${mascot('fox', 'cool', 90, 4, 1.1)}${word('NICE!', { fill: '#ffb37d' })}`,
    team: () =>
      `${at(18, 32, 0.86, head('slime', 'laugh'))}${at(192, 32, 0.86, head('robot', 'laugh'))}${mascot('fox', 'laugh', 92, 2, 1.06)}${word('TEAM!', { fill: '#7fe0b0' })}`,
  },
  robot: {
    gg: () =>
      `<rect x="40" y="18" width="240" height="140" rx="18" fill="#102a36" ${line}/><path d="M56 40h60M56 56h34M56 72h48" stroke="#2f7d99" stroke-width="6" stroke-linecap="round"/>${mascot('robot', 'laugh', 116, 14, 1.08)}${word('GG', { y: 226, size: 1.15, fill: '#7be0ff', motion: 'slam' })}`,
    afk: () =>
      `${at(40, 22, 1.1, `<g class="sob">${HEADS.robot.d(mix(HEADS.robot.c, '#3a4a58', 0.4), SECOND.robot)}<path d="M36 64h18M74 64h18M54 90h20" stroke="${INK}" stroke-width="6" stroke-linecap="round"/></g>`)}<g fill="#bfefff">${[
        ['', 200, 110, 0.4],
        ['b', 224, 78, 0.55],
        ['c', 252, 44, 0.72],
      ]
        .map(
          ([c, x, y, s]) =>
            `<g class="zz ${c}"><path transform="translate(${x} ${y}) scale(${s})" d="${LETTERS.Z[1]}"/></g>`,
        )
        .join('')}</g>${word('AFK', { fill: '#9fb4c2', motion: 'drift' })}`,
  },
  ninja: {
    clutch: () =>
      `<g stroke="#c9ceff" stroke-width="8" stroke-linecap="round">${[
        [20, 60, 90],
        [10, 96, 60],
        [230, 50, 70],
        [250, 110, 60],
      ]
        .map(
          ([x, y, w], i) => `<path class="dash" style="animation-delay:${-i * 0.2}s" d="M${x} ${y}h${w}"/>`,
        )
        .join(
          '',
        )}</g>${mascot('ninja', 'rage', 92, 4, 1.08)}${word('CLUTCH', { size: 0.64, fill: '#aab2ff', motion: 'slam' })}`,
    shh: () =>
      `<g class="hide">${mascot('ninja', 'cool', 92, 4, 1.08)}</g><g fill="#3b4070">${[40, 90, 230, 280].map((x, i) => `<circle class="drift" cx="${x}" cy="${130 - (i % 2) * 24}" r="${20 - (i % 2) * 6}"/>`).join('')}</g>${word('SHHH', { fill: '#dfe2ff', motion: 'drift' })}`,
  },
  panda: {
    ggwp: () =>
      `<circle class="ring" cx="160" cy="76" r="76" fill="none" stroke="#a98bff" stroke-width="7"/>${mascot('panda', 'love', 90, 4, 1.1)}${word('GGWP', { fill: '#c8b4ff' })}`,
    chill: () =>
      `<g class="drift">${at(92, 2, 1.06, `${HEADS.panda.d(HEADS.panda.c, SECOND.panda)}<path d="M34 66q10 8 20 0M74 66q10 8 20 0" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M52 92q12 9 24 0" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M4 62q-2-52 60-54 62 2 60 54" fill="none" stroke="#a98bff" stroke-width="9" stroke-linecap="round"/><rect x="-4" y="54" width="18" height="34" rx="8" fill="#a98bff" ${line}/><rect x="114" y="54" width="18" height="34" rx="8" fill="#a98bff" ${line}/>`)}</g><g fill="#c8b4ff">${[
        ['', 52, 70],
        ['b', 262, 54],
        ['c', 278, 110],
      ]
        .map(
          ([c, x, y]) =>
            `<g class="zz ${c}"><ellipse cx="${x}" cy="${y}" rx="9" ry="7"/><path d="M${x + 6} ${y}v-30l16 6v9l-11-4v19z"/></g>`,
        )
        .join('')}</g>${word('CHILL', { fill: '#e6dcff', motion: 'drift' })}`,
  },
  shark: {
    rush: () =>
      `<g stroke="#ffd0ee" stroke-width="9" stroke-linecap="round">${[
        [210, 30, 90],
        [226, 66, 80],
        [214, 102, 96],
        [20, 120, 60],
      ]
        .map(
          ([x, y, w], i) => `<path class="dash" style="animation-delay:${-i * 0.2}s" d="M${x} ${y}h${w}"/>`,
        )
        .join('')}</g>${mascot('shark', 'rage', 72, 4, 1.1)}${word('RUSH!', { fill: '#ff9fdc' })}`,
    boom: () =>
      `${burst('#b8569a')}${burst('#ffd166', 12, 116, 78)}${mascot('shark', 'wow', 96, 30, 1)}${word('BOOM', { y: 226, size: 0.95, fill: '#fff', motion: 'slam' })}`,
  },
  dragon: {
    fire: () =>
      `${flames(160, 196, 1.45)}${mascot('dragon', 'laugh', 98, 34, 0.98)}${embers(['#ffd166', '#ff9b3d'])}${word('ON FIRE', { y: 226, size: 0.72, fill: '#ffd166' })}`,
    ace: () =>
      `${burst('#ff5d3b', 16)}${mascot('dragon', 'rage', 92, 18, 1.06)}${word('ACE', { y: 226, size: 1.12, fill: '#ffe3b0', motion: 'slam' })}${embers(['#ffd166', '#fff3a8'])}`,
  },
  skull: {
    rip: () =>
      `<path d="M72 190V84q0-74 88-74t88 74v106z" fill="#5d5878" ${line}/><path d="M96 46q20-22 54-22" fill="none" stroke="#8f89b3" stroke-width="7" stroke-linecap="round"/>${mascot('skull', 'cry', 106, 34, 0.84)}${word('RIP', { y: 226, size: 1.02, fill: '#ffe9a8', motion: 'drift' })}`,
    '1hp': () =>
      `${mascot('skull', 'wow', 96, 2, 0.98)}<rect x="50" y="138" width="220" height="26" rx="13" fill="${INK}" stroke="#ffe9a8" stroke-width="4"/><rect class="hp" x="58" y="145" width="204" height="12" rx="6" fill="#ff4d4d"/>${word('1 HP', { y: 232, size: 0.84, fill: '#ff8a8a' })}`,
  },
  lion: {
    mvp: () =>
      `<g class="spin">${rays(160, 108, 190, 16, '#7a5a17')}</g>${mascot('lion', 'cool', 88, 6, 1.14)}${word('MVP', { y: 228, size: 1.1, fill: '#ffd166', motion: 'slam' })}<g fill="#fff8d6">${star(40, 50, 18, 'twinkle')}${star(284, 60, 22, 'twinkle t1')}${star(270, 150, 13, 'twinkle t2')}${star(44, 146, 15, 'twinkle t3')}</g>`,
    goat: () =>
      `${flames(160, 200, 1.5).replaceAll('#ff5d3b', '#5fae42').replaceAll('#ff9b3d', '#a4ee65').replaceAll('#ffd166', '#f3ffd9')}${mascot('lion', 'rage', 92, 16, 1.08)}${word('GOAT', { y: 228, size: 1, fill: '#a4ee65' })}${embers(['#a4ee65', '#fff8d6'])}`,
  },
};

mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith('.svg')) rmSync(new URL(f, OUT));
let bytes = 0;
const save = (name, text) => {
  writeFileSync(new URL(`${name}.svg`, OUT), text);
  bytes += text.length;
};
for (const who of Object.keys(HEADS)) {
  for (const face of Object.keys(FACES))
    save(`${who}-${face}`, svg(128, 128, `${AURA[who]?.(AURA_COLOR(who)) ?? ''}${head(who, face)}`));
  for (const [name, art] of Object.entries(STICKERS[who])) save(`${who}-${name}`, svg(320, 240, art()));
}
function AURA_COLOR(who) {
  return {
    ninja: '#aab2ff',
    panda: '#a98bff',
    shark: '#ff9fdc',
    skull: '#ffd166',
    lion: '#a4ee65',
    wolf: '#a4ee65',
  }[who];
}
console.log(`${readdirSync(OUT).length} arquivos, ${Math.round(bytes / 1024)} KB`);
