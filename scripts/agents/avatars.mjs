// Gera os 24 avatares dos primeiros personagens: `node scripts/agents/avatars.mjs`. O desenho é o mesmo das contas sem foto.
// Fictícios, não retratam ninguém. Os demais personagens não têm arquivo: o Lobby desenha o avatar deles, como o de qualquer pessoa sem foto.
import { writeFileSync } from 'node:fs';
import { drawAvatar } from '../../packages/shared/src/avatar.ts';

const BEASTS = { 4: 0, 12: 1, 18: 2, 9: 3 };
for (let i = 1; i <= 24; i++)
  writeFileSync(
    new URL(`../../apps/web/public/avatars/${String(i).padStart(2, '0')}.svg`, import.meta.url),
    drawAvatar({
      bg: i * 3,
      skin: i * 5,
      hair: i * 5 + (i >> 2),
      color: i * 3 + (i >> 3),
      eyes: i,
      mouth: i >> 1,
      headset: i % 3 === 1,
      glasses: i % 5 === 2,
      beard: [6, 15, 20].includes(i),
      beast: BEASTS[i],
    }) + '\n',
  );
