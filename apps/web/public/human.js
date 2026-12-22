/* global turnstile, parent, location, document, URLSearchParams */
// Roda só dentro de /human (iframe). Devolve o resultado à página do Lobby, na mesma origem.
globalThis.startCheck = () => {
  const box = document.getElementById('check');
  const tell = (data) => parent.postMessage(data, location.origin);
  turnstile.render(box, {
    sitekey: box.dataset.sitekey,
    action: box.dataset.action,
    theme: 'dark',
    size: 'flexible',
    language: new URLSearchParams(location.search).get('lang') || 'auto',
    callback: (token) => tell({ human: token }),
    // Nova tentativa pronta para a pessoa: some o aviso da anterior.
    'before-interactive-callback': () => tell({ humanError: false }),
    'error-callback': () => tell({ humanError: true }),
  });
};
