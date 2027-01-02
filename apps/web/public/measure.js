/* global addEventListener, document, parent, location, window */
// Roda só dentro de /measure, a página isolada que carrega o Google Analytics. Ela não enxerga o Lobby: recebe
// do app apenas o nome genérico da tela ("/chat", "/u/:perfil"), nunca endereços, nomes nem conteúdo.
const ID = 'G-8TSYRQ6D0B';
window.dataLayer = [];
function gtag() {
  window.dataLayer.push(arguments);
}
const off = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
gtag('consent', 'default', { ...off, analytics_storage: 'granted' });
let ready = false;
addEventListener('message', (e) => {
  if (e.origin !== location.origin || e.source !== parent || typeof e.data?.page_location !== 'string')
    return;
  const { page_location, page_title, page_referrer } = e.data;
  const view = { page_location, page_title, page_referrer };
  gtag('set', view);
  if (ready) return gtag('event', 'page_view', view);
  ready = true;
  // A primeira tela é contada pelo próprio config (o script do Google a envia mesmo com send_page_view: false).
  gtag('js', new Date());
  gtag('config', ID, { allow_google_signals: false });
  // O script só entra com tudo configurado: antes disso ele contaria esta página por conta própria.
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`;
  document.head.append(script);
});
parent.postMessage({ measure: 'ready' }, location.origin);
