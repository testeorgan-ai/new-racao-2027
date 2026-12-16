// ============================================================================
// SERVERLESS: SITEMAP XML MULTI-TENANT (?loja=slug)
// ============================================================================
const {
  getSupabaseConfig,
  buildSupabaseHeaders,
  getSafeBaseUrl
} = require("./_lib/utils");

function xmlEscape(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).send("Method Not Allowed");
  }

  const origin = getSafeBaseUrl(req) || "https://localhost";
  const { supabaseUrl, serviceKey, anonKey } = getSupabaseConfig();
  const apiKey = serviceKey || anonKey;

  const urls = [];

  if (supabaseUrl && apiKey) {
    try {
      const [lojasRes, prodRes] = await Promise.all([
        fetch(`${supabaseUrl}/rest/v1/lojas_publicas?ativo=eq.true&select=id,slug`, {
          method: "GET",
          headers: buildSupabaseHeaders(apiKey, false)
        }),
        fetch(`${supabaseUrl}/rest/v1/produtos?ativo=eq.true&select=id,loja_id,updated_at&limit=500`, {
          method: "GET",
          headers: buildSupabaseHeaders(apiKey, false)
        })
      ]);

      const lojas = lojasRes.ok ? await lojasRes.json() : [];
      const produtos = prodRes.ok ? await prodRes.json() : [];
      const lojaById = new Map((lojas || []).map((l) => [l.id, l.slug]));

      for (const l of lojas || []) {
        urls.push({
          loc: `${origin}/?loja=${encodeURIComponent(l.slug)}`,
          changefreq: "daily",
          priority: "1.0"
        });
      }

      for (const p of produtos || []) {
        const slug = lojaById.get(p.loja_id);
        if (!slug) continue;
        urls.push({
          loc: `${origin}/p/${encodeURIComponent(p.id)}?loja=${encodeURIComponent(slug)}`,
          lastmod: p.updated_at ? new Date(p.updated_at).toISOString().split("T")[0] : undefined,
          changefreq: "weekly",
          priority: "0.8"
        });
      }
    } catch (_) {}
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${xmlEscape(u.loc)}</loc>
    ${u.lastmod ? `<lastmod>${xmlEscape(u.lastmod)}</lastmod>` : ""}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>`;

  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  if (req.method === "HEAD") return res.status(200).end();
  return res.status(200).send(xml);
};
