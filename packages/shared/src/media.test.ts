import { expect, it } from 'vitest';
import { mediaPage, parseMedia } from './media';

it.each([
  ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s', 'youtube', 'dQw4w9WgXcQ', true],
  ['youtu.be/dQw4w9WgXcQ', 'youtube', 'dQw4w9WgXcQ', true],
  ['https://m.youtube.com/live/dQw4w9WgXcQ?si=x', 'youtube', 'dQw4w9WgXcQ', false],
  ['https://www.twitch.tv/videos/1234567890', 'twitch', 'v1234567890', true],
  ['twitch.tv/Gaules', 'twitch', 'gaules', false],
  ['https://kick.com/Some-Channel', 'kick', 'some-channel', false],
])('%s', (url, provider, id, synced) => {
  const m = parseMedia(url);
  expect(m).toEqual({ provider, id, synced });
  // A página original leva de volta ao mesmo conteúdo.
  expect(m && parseMedia(mediaPage(m))).toMatchObject({ provider, id });
});
it.each([
  '',
  'javascript:alert(1)',
  'https://youtube.com.golpe.example/watch?v=dQw4w9WgXcQ',
  'https://golpe.example/?u=youtube.com/watch?v=dQw4w9WgXcQ',
  'https://youtube.com/watch?v=curto',
  'https://youtube.com/watch?v=dQw4w9WgXcQ"onload',
  'https://twitch.tv/directory',
  'https://twitch.tv/gaules/clip/abc',
  'https://kick.com/canal/videos/1',
])('recusa %s', (url) => {
  const m = parseMedia(url);
  // O único aceitável seria um id já validado; aspas nunca passam.
  expect(m).toBeNull();
});
