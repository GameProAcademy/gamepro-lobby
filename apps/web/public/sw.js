/* global self, navigator, URL */
// Só recebe avisos. Não guarda páginas nem intercepta pedidos: cada versão do Lobby vem sempre da rede.
const apple = /iPhone|iPad|Macintosh(?!.*(Chrome|Firefox))/.test(navigator.userAgent);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  e.waitUntil(
    (async () => {
      let n = {};
      try {
        n = e.data?.json() ?? {};
      } catch {
        /* aviso ilegível: mostra o genérico */
      }
      const open = await self.clients.matchAll({ type: 'window' });
      // Com o Lobby à vista, o sino já avisou. A Apple cancela a inscrição de quem recebe e não mostra.
      if (!apple && open.some((c) => c.visibilityState === 'visible' && c.focused)) return;
      await self.registration.showNotification(n.title || 'GamePro Lobby', {
        body: n.body || '',
        icon: '/icon-192.png',
        badge: '/badge.png',
        tag: n.tag || 'lobby',
        renotify: true,
        data: { link: n.link },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = String(e.notification.data?.link ?? '/');
  // Só caminhos do próprio Lobby.
  const url = new URL(/^\/(?![/\\])/.test(link) ? link : '/', self.location.origin).href;
  e.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window' });
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      return open.navigate(url).catch(() => self.clients.openWindow(url));
    })(),
  );
});
