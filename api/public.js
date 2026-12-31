// ============================================================================
// SERVERLESS: ROTEADOR ÚNICO DE ENDPOINTS PÚBLICOS (PLANO HOBBY <= 12 FUNÇÕES)
// ============================================================================
// Consolida as rotas públicas somente leitura em uma única Serverless Function:
//   - /api/public?route=manifest      (alias: /api/manifest)
//   - /api/public?route=store-page    (alias: /api/store-page, via middleware /)
//   - /api/public?route=product-page  (alias: /api/product-page, /p/:id)
//   - /api/public?route=sitemap       (alias: /api/sitemap, /sitemap.xml)
//   - /api/public?route=keep-alive    (alias: /api/keep-alive, cron diário)
// ============================================================================
const manifestHandler = require("./_lib/manifest");
const storePageHandler = require("./_lib/store-page");
const productPageHandler = require("./_lib/product-page");
const sitemapHandler = require("./_lib/sitemap");
const keepAliveHandler = require("./_lib/keep-alive");

const ROUTE_HANDLERS = {
  manifest: manifestHandler,
  "store-page": storePageHandler,
  "product-page": productPageHandler,
  sitemap: sitemapHandler,
  "keep-alive": keepAliveHandler
};

module.exports = async (req, res) => {
  const rawRoute = req?.query?.route;
  const routeKey = String(Array.isArray(rawRoute) ? rawRoute[0] : rawRoute || "")
    .trim()
    .toLowerCase();

  const handler = Object.prototype.hasOwnProperty.call(ROUTE_HANDLERS, routeKey)
    ? ROUTE_HANDLERS[routeKey]
    : null;

  if (!handler) {
    return res.status(404).json({ error: "Rota pública não encontrada." });
  }

  return handler(req, res);
};
