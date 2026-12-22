// Par de chaves que identifica o Lobby para os serviços de aviso (VAPID). Sai no stdout só para ir direto ao
// `wrangler secret put`; nunca rode com a saída visível. Trocar a chave desliga os avisos de todos os aparelhos.
import { generateKeyPairSync } from 'node:crypto';
if (process.stdout.isTTY)
  throw new Error('Use com pipe: node scripts/vapid.mjs | wrangler secret put VAPID_KEY');
const { kty, crv, x, y, d } = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({
  format: 'jwk',
});
process.stdout.write(JSON.stringify({ kty, crv, x, y, d }));
