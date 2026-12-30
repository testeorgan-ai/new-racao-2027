// ============================================================================
// SERVICE WORKER PWA — CACHE + WEB PUSH NATIVO PARA LEMBRETE DE RECOMPRA
// ============================================================================
const CACHE_NAME = "par-pets-v11";
const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/css/theme.css",
  "/css/style.css",
  "/js/config.js",
  "/js/utils.js",
  "/js/notify.js",
  "/js/store-context.js",
  "/js/shipping.js",
  "/js/app.js",
  "/manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Nunca interceptar rotas serverless (/api/*), painéis, landing nem domínios externos
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/admin") ||
    url.pathname.startsWith("/superadmin") ||
    url.pathname.startsWith("/vender") ||
    url.pathname.startsWith("/planos")
  ) {
    return;
  }

  const isCodeAsset =
    url.pathname === "/" ||
    url.pathname.startsWith("/js/") ||
    url.pathname.startsWith("/css/") ||
    url.pathname === "/manifest.json" ||
    url.pathname.endsWith(".html");

  if (req.mode === "navigate" || isCodeAsset) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || (req.mode === "navigate" ? caches.match("/index.html") : undefined)))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      });
    })
  );
});

// Notificação Push nativa para Lembrete de Recompra (Plano Enterprise)
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { title: "Lembrete de Recompra", body: event.data ? event.data.text() : "" };
  }

  const title = data.title || "Hora de repor a ração do seu pet!";
  const options = {
    body: data.body || "Volte à loja e repita seu último pedido em 1 clique.",
    icon: "/assets/img/android-chrome-512x512.png",
    badge: "/assets/img/favicon-32x32.png",
    tag: data.tag || "recompra-parpets",
    data: { url: data.url || "/" }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((winList) => {
      for (const client of winList) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
