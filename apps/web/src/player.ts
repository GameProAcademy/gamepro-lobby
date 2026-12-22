// Um só jeito de falar com os players oficiais. Só YouTube e vídeos gravados da Twitch oferecem tocar/pausar/avançar;
// ao vivo e Kick aparecem no player do provedor, sem controle nosso.
export interface Source {
  provider: 'youtube' | 'twitch' | 'kick';
  id: string;
  synced: boolean;
}
export interface Player {
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  time: () => number;
  /** `busy`: anúncio, carregando ou ainda não começou. Nesse estado não mexemos no player. */
  state: () => 'playing' | 'paused' | 'busy';
  destroy: () => void;
}
interface Events {
  ready: () => void;
  /** `position`: quando o provedor informa para onde foi; a Twitch avisa antes de atualizar o próprio relógio. */
  change: (playing: boolean, position?: number) => void;
  blocked: () => void;
  failed: () => void;
}
interface YouTubePlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (s: number, ahead: boolean) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}
interface TwitchPlayer {
  play: () => void;
  pause: () => void;
  seek: (s: number) => void;
  getCurrentTime: () => number;
  isPaused: () => boolean;
  addEventListener: (name: string, fn: (e?: { position?: number }) => void) => void;
}
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, options: object) => YouTubePlayer };
    onYouTubeIframeAPIReady?: () => void;
    Twitch?: { Player: (new (el: HTMLElement, options: object) => TwitchPlayer) & Record<string, string> };
  }
}
const scripts = new Map<string, Promise<void>>();
function script(src: string) {
  let p = scripts.get(src);
  if (!p) {
    p = new Promise<void>((done, fail) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => done();
      s.onerror = () => {
        scripts.delete(src);
        fail(new Error('script'));
      };
      document.head.append(s);
    });
    scripts.set(src, p);
  }
  return p;
}
async function youtubeApi() {
  if (!window.YT?.Player) {
    // O script avisa por esta função global quando termina de carregar a segunda parte.
    const ready = new Promise<void>((done) => (window.onYouTubeIframeAPIReady = done));
    await script('https://www.youtube.com/iframe_api');
    await ready;
  }
  return window.YT;
}

export async function mountPlayer(box: HTMLElement, src: Source, on: Events): Promise<Player> {
  const spot = document.createElement('div');
  spot.className = 'h-full w-full';
  box.replaceChildren(spot);
  const destroy = () => box.replaceChildren();
  if (src.provider === 'kick') {
    const frame = document.createElement('iframe');
    frame.src = `https://player.kick.com/${src.id}`;
    frame.allow = 'autoplay; fullscreen';
    frame.title = 'Kick';
    frame.className = 'h-full w-full';
    box.replaceChildren(frame);
    on.ready();
    return { play() {}, pause() {}, seek() {}, time: () => 0, state: () => 'busy', destroy };
  }
  if (src.provider === 'youtube') {
    const YT = await youtubeApi();
    if (!YT) throw new Error('youtube');
    const p = new YT.Player(spot, {
      width: '100%',
      height: '100%',
      videoId: src.id,
      playerVars: { playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: on.ready,
        onStateChange: (e: { data: number }) => {
          if (e.data === 1) on.change(true);
          if (e.data === 2 || e.data === 0) on.change(false);
        },
        onAutoplayBlocked: on.blocked,
        onError: on.failed,
      },
    });
    return {
      play: () => p.playVideo(),
      pause: () => p.pauseVideo(),
      seek: (s) => p.seekTo(s, true),
      time: () => p.getCurrentTime(),
      state: () => (({ 1: 'playing', 2: 'paused', 0: 'paused' })[p.getPlayerState()] as 'playing') ?? 'busy',
      destroy: () => {
        p.destroy();
        destroy();
      },
    };
  }
  await script('https://player.twitch.tv/js/embed/v1.js');
  const Twitch = window.Twitch;
  if (!Twitch) throw new Error('twitch');
  const p = new Twitch.Player(spot, {
    width: '100%',
    height: '100%',
    autoplay: false,
    ...(src.synced ? { video: src.id.slice(1) } : { channel: src.id }),
  });
  const listen = (name: string, fn: (e?: { position?: number }) => void) =>
    p.addEventListener(Twitch.Player[name] ?? '', fn);
  listen('READY', on.ready);
  listen('PLAY', () => on.change(true));
  listen('PAUSE', () => on.change(false));
  listen('SEEK', (e) => on.change(!p.isPaused(), e?.position));
  listen('PLAYBACK_BLOCKED', on.blocked);
  return {
    play: () => p.play(),
    pause: () => p.pause(),
    seek: (s) => p.seek(s),
    time: () => p.getCurrentTime(),
    state: () => (p.isPaused() ? 'paused' : 'playing'),
    destroy,
  };
}
