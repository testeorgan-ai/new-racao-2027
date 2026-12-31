// ============================================================================
// VERCEL ROUTING MIDDLEWARE — SEO / OPEN GRAPH POR LOJA NA RAIZ (/?loja=slug)
// ============================================================================
// Intercepta apenas "/" e "/index.html" quando houver ?loja=slug ou domínio
// próprio de lojista, fazendo rewrite interno para /api/store-page injetar
// <title>, Open Graph, favicon, apple-touch-icon, theme-color, manifest e
// JSON-LD reais da loja no HTML. Na raiz da plataforma sem ?loja=, segue direto
// para o index.html estático (100% PAR Pets).
// ============================================================================

export const config = {
  matcher: ["/", "/index.html"]
};

function normalizeHost(raw) {
  return String(raw || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split(":")[0]
    .replace(/^www\./i, "");
}

function isDefaultPlatformHost(hostname) {
  if (!hostname) return true;
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.endsWith(".vercel.app")
  );
}

export default function middleware(request) {
  try {
    const url = new URL(request.url);
    const rawSlug = String(url.searchParams.get("loja") || "").trim();
    const host = normalizeHost(
      request.headers.get("x-forwarded-host") ||
        request.headers.get("host") ||
        url.hostname
    );

    if (!rawSlug && isDefaultPlatformHost(host)) {
      return new Response(null, {
        headers: {
          "x-middleware-next": "1"
        }
      });
    }

    const target = new URL("/api/public", url.origin);
    url.searchParams.forEach((value, key) => {
      target.searchParams.append(key, value);
    });
    target.searchParams.set("route", "store-page");

    return new Response(null, {
      headers: {
        "x-middleware-rewrite": target.toString()
      }
    });
  } catch (_) {
    return new Response(null, {
      headers: {
        "x-middleware-next": "1"
      }
    });
  }
}
