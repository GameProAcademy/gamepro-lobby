// Declara o idioma certo antes de o app abrir: em inglês, o navegador ofereceria "traduzir" uma tela já em português.
try {
  document.documentElement.lang = localStorage.getItem('lobby.locale') || navigator.language || 'en';
} catch {
  document.documentElement.lang = navigator.language || 'en';
}
// iPhone e iPad: só o Lobby instalado na tela de início recebe avisos, então o manifesto dele continua valendo lá.
if (/iPhone|iPad/.test(navigator.userAgent))
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', '/manifest.webmanifest');
// Durante um deploy, o HTML novo pode pedir um arquivo a um ponto da rede que ainda tem a versão anterior.
// Recarrega até 3 vezes, com intervalo crescente. Fica fora do pacote porque o próprio pacote pode ser o arquivo ausente.
function retry() {
  try {
    const last = JSON.parse(sessionStorage.getItem('boot') || '{"n":0,"at":0}');
    const n = Date.now() - last.at > 60000 ? 0 : last.n;
    if (n >= 3) return;
    sessionStorage.setItem('boot', JSON.stringify({ n: n + 1, at: Date.now() }));
    setTimeout(() => location.reload(), 1500 * (n + 1));
  } catch {
    // Sem sessionStorage não há como limitar as tentativas; melhor não recarregar.
  }
}
addEventListener(
  'error',
  (e) => {
    const url = e.target && (e.target.src || e.target.href);
    // Só arquivo do próprio Lobby: o do App GamePro vem de outro endereço, e sem ele o Lobby funciona.
    if (url && String(url).startsWith(`${location.origin}/assets/`)) retry();
  },
  true,
);
// Tela carregada sob demanda por uma aba aberta antes do deploy.
addEventListener('vite:preloadError', retry);
