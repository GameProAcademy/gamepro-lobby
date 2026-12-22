import { expect, it } from 'vitest';
import { pushService, seal } from '../src/push';

const bytes = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));

it('cifra igual ao exemplo oficial (RFC 8291, apêndice A)', async () => {
  const x = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const raw = bytes(x);
  const part = (a: number, b: number) => Buffer.from(raw.slice(a, b)).toString('base64url');
  const pub = { kty: 'EC', crv: 'P-256', x: part(1, 33), y: part(33, 65) };
  const ec = { name: 'ECDH', namedCurve: 'P-256' };
  const pair = {
    publicKey: await crypto.subtle.importKey('jwk', pub, ec, true, []),
    privateKey: await crypto.subtle.importKey(
      'jwk',
      { ...pub, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' },
      ec,
      true,
      ['deriveBits'],
    ),
  } as CryptoKeyPair;
  const out = await seal(
    'When I grow up, I want to be a watermelon',
    {
      p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    },
    { salt: bytes('DGv6ra1nlYgDCS1FRnbzlw'), pair },
  );
  expect(Buffer.from(out).toString('base64url')).toBe(
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  );
});
it('só aceita os serviços oficiais de aviso', () => {
  for (const ok of [
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ])
    expect(pushService(ok), ok).toBe(true);
  for (const bad of [
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com.evil.com/x',
    'https://evil.com/fcm.googleapis.com',
    'https://fcm.googleapis.com:8443/x',
    'https://a@fcm.googleapis.com/x',
    'https://evilnotify.windows.com/x',
    'https://169.254.169.254/x',
    'x',
  ])
    expect(pushService(bad), bad).toBe(false);
});
