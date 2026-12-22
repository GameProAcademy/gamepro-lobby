/** O que pode passar numa sala: só provedores com player oficial para incorporar. */
export interface Media {
  provider: 'youtube' | 'twitch' | 'kick';
  /** Twitch: canal, ou `v` + número para vídeo gravado. */
  id: string;
  synced: boolean;
}
const TWITCH_PAGES = ['directory', 'videos', 'settings', 'downloads', 'search', 'p', 'store'];
export function parseMedia(raw: string): Media | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const [a = '', b = '', ...rest] = url.pathname.split('/').filter(Boolean);
  const youtube = (id: string, synced = true): Media | null =>
    /^[\w-]{11}$/.test(id) ? { provider: 'youtube', id, synced } : null;
  if (host === 'youtu.be') return youtube(a);
  if (host === 'youtube.com' || host === 'music.youtube.com') {
    if (a === 'watch') return youtube(url.searchParams.get('v') ?? '');
    if (a === 'live') return youtube(b, false);
    if (a === 'shorts' || a === 'embed') return youtube(b);
    return null;
  }
  if (host === 'twitch.tv') {
    if (a === 'videos' && /^\d{5,15}$/.test(b)) return { provider: 'twitch', id: `v${b}`, synced: true };
    if (!b && /^\w{3,25}$/.test(a) && !TWITCH_PAGES.includes(a.toLowerCase()))
      return { provider: 'twitch', id: a.toLowerCase(), synced: false };
    return null;
  }
  if (host === 'kick.com' && !b && !rest.length && /^[\w-]{3,30}$/.test(a))
    return { provider: 'kick', id: a.toLowerCase(), synced: false };
  return null;
}
/** Página original, para quem não consegue usar o player incorporado. */
export const mediaPage = ({ provider, id }: Pick<Media, 'provider' | 'id'>) =>
  provider === 'youtube'
    ? `https://www.youtube.com/watch?v=${id}`
    : provider === 'kick'
      ? `https://kick.com/${id}`
      : /^v\d+$/.test(id)
        ? `https://www.twitch.tv/videos/${id.slice(1)}`
        : `https://www.twitch.tv/${id}`;
