// Desenha os avatares em apps/web/public/avatars. Rodar só ao mudar o desenho: node scripts/agents/avatars.mjs
import { writeFileSync } from 'node:fs';
const BG = [
  ['#1d4d3a', '#a4ee65'],
  ['#2a2350', '#a98bff'],
  ['#4a1f2c', '#ff7a8a'],
  ['#123c52', '#5cc8ee'],
  ['#4d3513', '#ffd166'],
  ['#3b1d4d', '#f28fd0'],
  ['#173a2f', '#7fc8a9'],
  ['#4a2716', '#ff9b61'],
];
const SKIN = ['#f1c9a5', '#d9a071', '#a86b42', '#7b4a2d', '#e8b58c', '#5d3822'];
const HAIR = ['#1b1512', '#4a2c1a', '#8a4b22', '#d8b25a', '#7c3f98', '#2f6fb0', '#c2413a', '#d9dde0'];
const hair = [
  (c) => `<path d="M58 92q-4-52 42-54 46 2 42 54-8-26-42-28-34 2-42 28z" fill="${c}"/>`,
  (c) => `<path d="M56 100q-6-64 44-64t44 64v44h-16V96q-6-20-28-22-22 2-28 22v48H56z" fill="${c}"/>`,
  (c) => `<path d="M58 88l6-34 14 10 8-22 16 14 14-16 8 20 16-8 2 36q-10-18-42-18t-42 18z" fill="${c}"/>`,
  (c) =>
    `<g fill="${c}"><circle cx="68" cy="66" r="17"/><circle cx="90" cy="50" r="19"/><circle cx="114" cy="50" r="19"/><circle cx="133" cy="67" r="16"/></g>`,
  (c) =>
    `<path d="M58 90q0-46 42-50 42 4 42 50l-10-14q-30 6-50-12-6 18-24 26z" fill="${c}"/><circle cx="100" cy="32" r="13" fill="${c}"/>`,
  (c) =>
    `<path d="M54 84h92v-8q-4-38-46-38T54 76z" fill="${c}"/><path d="M50 84h64v9H50z" fill="${c}" opacity=".75"/>`,
];
const eyes = [
  '<circle cx="85" cy="98" r="5"/><circle cx="115" cy="98" r="5"/>',
  '<path d="M78 99q7-8 14 0M108 99q7-8 14 0" fill="none" stroke="#161a17" stroke-width="4" stroke-linecap="round"/>',
  '<path d="M79 95h13v6H79zM108 95h13v6h-13z"/>',
];
const mouth = [
  '<path d="M88 118q12 10 24 0" fill="none" stroke="#161a17" stroke-width="4" stroke-linecap="round"/>',
  '<path d="M90 120h20" stroke="#161a17" stroke-width="4" stroke-linecap="round"/>',
  '<path d="M87 116h26q-3 13-13 13t-13-13z"/>',
];
const beasts = {
  4: () =>
    `<path d="M58 60l8-34 26 22h16l26-22 8 34q8 60-42 66-50-6-42-66z" fill="#ff9b61"/><path d="M70 100q30 40 60 0-6 26-30 27-24-1-30-27z" fill="#fff3e4"/><g fill="#161a17"><circle cx="82" cy="84" r="6"/><circle cx="118" cy="84" r="6"/><path d="M93 104h14l-7 8z"/></g>`,
  12: () =>
    `<path d="M54 100q0-52 46-52t46 52-46 46-46-46z" fill="#74b84f"/><g fill="#74b84f"><circle cx="72" cy="52" r="17"/><circle cx="128" cy="52" r="17"/></g><g fill="#fff"><circle cx="72" cy="52" r="10"/><circle cx="128" cy="52" r="10"/></g><g fill="#161a17"><circle cx="74" cy="53" r="5"/><circle cx="126" cy="53" r="5"/></g><path d="M74 106q26 22 52 0" fill="none" stroke="#25451a" stroke-width="5" stroke-linecap="round"/>`,
  18: () =>
    `<path d="M60 140V88q2-44 40-46 38 2 40 46v52l-13-11-14 11-13-11-13 11-14-11z" fill="#eef3ee"/><g fill="#161a17"><ellipse cx="86" cy="88" rx="7" ry="10"/><ellipse cx="114" cy="88" rx="7" ry="10"/><ellipse cx="100" cy="110" rx="6" ry="8"/></g>`,
  9: (a) =>
    `<path d="M60 58l6-30 22 18h24l22-18 6 30q8 62-40 66-48-4-40-66z" fill="#3a4150"/><g fill="${a}"><path d="M74 82l18 6-16 6zM126 82l-18 6 16 6z"/></g><path d="M95 102h10l-5 6zM70 104l-18-4M70 110l-18 4M130 104l18-4M130 110l18 4" stroke="#aab3c0" stroke-width="3" fill="#aab3c0"/>`,
};
for (let i = 1; i <= 24; i++) {
  const [bg, a] = BG[(i * 3) % 8];
  const skin = SKIN[(i * 5) % 6];
  const h = HAIR[(i * 3 + (i >> 3)) % 8];
  const headset =
    i % 3 === 1
      ? `<path d="M54 100V92q2-48 46-50 44 2 46 50v8" fill="none" stroke="#20262a" stroke-width="9"/><rect x="45" y="88" width="17" height="32" rx="8" fill="${a}"/><rect x="138" y="88" width="17" height="32" rx="8" fill="${a}"/><path d="M58 118q4 20 28 18" fill="none" stroke="#20262a" stroke-width="5"/>`
      : '';
  const glasses =
    i % 5 === 2
      ? `<g fill="none" stroke="${a}" stroke-width="4"><rect x="73" y="87" width="22" height="20" rx="6"/><rect x="105" y="87" width="22" height="20" rx="6"/><path d="M95 95h10"/></g>`
      : '';
  const beard = [6, 15, 20].includes(i)
    ? `<path d="M64 104q4 42 36 42t36-42q-8 14-24 10-12-6-24 0-16 4-24-10z" fill="${h}"/>`
    : '';
  const body = `<path d="M30 200q4-54 70-54t70 54z" fill="${a}"/><path d="M80 146l20 22 20-22" fill="none" stroke="${bg}" stroke-width="6"/>`;
  const face =
    beasts[i]?.(a) ??
    `<rect x="88" y="124" width="24" height="30" rx="10" fill="${skin}"/><path d="M62 92q0-44 38-44t38 44q0 42-38 44-38-2-38-44z" fill="${skin}"/>${beard}<g fill="#161a17">${eyes[i % 3]}${mouth[(i >> 1) % 3]}</g>${hair[(i * 5 + (i >> 2)) % 6](h)}${glasses}`;
  writeFileSync(
    new URL(`../../apps/web/public/avatars/${String(i).padStart(2, '0')}.svg`, import.meta.url),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="${bg}"/><circle cx="100" cy="96" r="78" fill="${a}" opacity=".16"/>${body}${face}${headset}</svg>\n`,
  );
}
