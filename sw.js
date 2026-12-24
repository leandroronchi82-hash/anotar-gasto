// Service worker: guarda a página no celular pra ela abrir sem internet.
// Só mexe nos arquivos do próprio app; não guarda nem envia nenhuma anotação.
// Ao publicar uma versão nova do app, aumente o número em VERSAO.
const VERSAO = "anotar-gasto-v2";
const ARQUIVOS = [
  "./", "index.html", "style.css", "app.js", "manifest.webmanifest",
  "icon-180.png", "icon-192.png", "icon-512.png",
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Abre sempre do cache (rápido e offline) e, com internet, atualiza o cache em
// segundo plano — a versão nova aparece na abertura seguinte.
self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  ev.respondWith(
    caches.open(VERSAO).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((emCache) => {
        const rede = fetch(req).then((resp) => {
          if (resp && resp.ok) cache.put(req, resp.clone());
          return resp;
        }).catch(() => emCache);
        return emCache || rede;
      })
    )
  );
});
