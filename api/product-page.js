// ============================================================================
// SERVERLESS: PÁGINA DE PRODUTO PARA SEO / OPEN GRAPH MULTI-TENANT
// ============================================================================
const fs = require("fs");
const path = require("path");
const {
  isValidUuid,
  getSupabaseConfig,
  buildSupabaseHeaders,
  getRequestOrigin,
  getSafeBaseUrl,
  formatBRL,
  isSafeImageUrl,
  normalizeProductVariations
} = require("./_lib/utils");

let cachedBaseHtml = null;

function getBaseHtml() {
  if (cachedBaseHtml) return cachedBaseHtml;

  const candidates = [
    path.join(__dirname, "..", "index.html"),
    path.join(process.cwd(), "index.html")
  ];

  let rawHtml = "";
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      rawHtml = fs.readFileSync(filePath, "utf8");
      break;
    }
  }

  if (!rawHtml) {
    throw new Error("Template index.html não encontrado.");
  }

  cachedBaseHtml = rawHtml.replace(
    /\b(href|src)="(assets\/|css\/|js\/|manifest\.json|admin\.html)/g,
    '$1="/$2'
  );
  return cachedBaseHtml;
}

function escapeAttr(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sendFallbackHtml(res, html) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
  return res.status(200).send(html);
}

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).send("Method Not Allowed");
  }

  const html = getBaseHtml();
  const productId = String(req.query?.id || "").trim();
  const { supabaseUrl, serviceKey, anonKey } = getSupabaseConfig();
  const apiKey = serviceKey || anonKey;

  if (!isValidUuid(productId) || !supabaseUrl || !apiKey) {
    return sendFallbackHtml(res, html);
  }

  try {
    const prodRes = await fetch(
      `${supabaseUrl}/rest/v1/produtos?id=eq.${encodeURIComponent(productId)}&ativo=eq.true&select=id,loja_id,nome,descricao,preco,preco_promocional,estoque,imagem_url,variacoes,categoria&limit=1`,
      {
        method: "GET",
        headers: buildSupabaseHeaders(apiKey, false)
      }
    );

    if (!prodRes.ok) {
      return sendFallbackHtml(res, html);
    }

    const prodRows = await prodRes.json();
    const product = Array.isArray(prodRows) ? prodRows[0] : null;
    if (!product) {
      return sendFallbackHtml(res, html);
    }

    const lojaRes = await fetch(
      `${supabaseUrl}/rest/v1/lojas_publicas?id=eq.${encodeURIComponent(product.loja_id)}&ativo=eq.true&select=id,slug,dominio_customizado,nome,slogan,logo_url&limit=1`,
      {
        method: "GET",
        headers: buildSupabaseHeaders(apiKey, false)
      }
    );
    const lojaRows = lojaRes.ok ? await lojaRes.json() : [];
    const loja = Array.isArray(lojaRows) ? lojaRows[0] : null;
    if (!loja) {
      return sendFallbackHtml(res, html);
    }

    const origin = getRequestOrigin(req) || getSafeBaseUrl(req) || "https://localhost";
    const storeName = String(loja.nome || "Casa de Ração").trim();
    const customDomain = String(loja.dominio_customizado || "").trim().toLowerCase();
    const productUrl = customDomain
      ? `https://${customDomain}/p/${encodeURIComponent(product.id)}`
      : `${origin}/p/${encodeURIComponent(product.id)}?loja=${encodeURIComponent(loja.slug)}`;
    const imageUrl = isSafeImageUrl(product.imagem_url)
      ? product.imagem_url.trim()
      : isSafeImageUrl(loja.logo_url)
        ? loja.logo_url.trim()
        : `${origin}/assets/img/android-chrome-512x512.png`;

    const variations = normalizeProductVariations(product.variacoes);
    const promo = Number(product.preco_promocional);
    const regular = Number(product.preco || 0);
    const basePrice =
      variations.length > 0
        ? variations[0].preco
        : Number.isFinite(promo) && promo > 0 && promo < regular
          ? promo
          : regular;

    const inStock =
      variations.length > 0
        ? variations.some((v) => Number(v.estoque || 0) > 0)
        : Number(product.estoque || 0) > 0;

    const pageTitle = `${product.nome} | ${storeName}`;
    const socialTitle = `${product.nome} — ${formatBRL(basePrice)}`;
    const summaryText = String(product.descricao || loja.slogan || "Rações e produtos pet com entrega local.")
      .replace(/\s+/g, " ")
      .trim();
    const metaDesc = `${formatBRL(basePrice)} • ${summaryText}`.slice(0, 200);

    const jsonLd = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.nome,
      description: summaryText,
      image: [imageUrl],
      sku: String(product.id),
      category: product.categoria || "Pet Shop",
      brand: { "@type": "Brand", name: storeName },
      offers: {
        "@type": "Offer",
        url: productUrl,
        priceCurrency: "BRL",
        price: basePrice.toFixed(2),
        availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock"
      }
    })
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e");

    const seoHead = [
      `  <title>${escapeAttr(pageTitle)}</title>`,
      `  <link rel="canonical" href="${escapeAttr(productUrl)}" />`,
      `  <meta property="og:type" content="product" />`,
      `  <meta property="og:site_name" content="${escapeAttr(storeName)}" />`,
      `  <meta property="og:locale" content="pt_BR" />`,
      `  <meta property="og:title" content="${escapeAttr(socialTitle)}" />`,
      `  <meta property="og:description" content="${escapeAttr(metaDesc)}" />`,
      `  <meta property="og:image" content="${escapeAttr(imageUrl)}" />`,
      `  <meta property="og:url" content="${escapeAttr(productUrl)}" />`,
      `  <meta property="product:price:amount" content="${basePrice.toFixed(2)}" />`,
      `  <meta property="product:price:currency" content="BRL" />`,
      `  <meta name="twitter:card" content="summary_large_image" />`,
      `  <meta name="twitter:title" content="${escapeAttr(socialTitle)}" />`,
      `  <meta name="twitter:description" content="${escapeAttr(metaDesc)}" />`,
      `  <meta name="twitter:image" content="${escapeAttr(imageUrl)}" />`,
      `  <meta name="description" content="${escapeAttr(metaDesc)}" />`,
      `  <script id="productJsonLd" type="application/ld+json">${jsonLd}</script>`
    ].join("\n");

    const strippedHtml = html
      .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
      .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, "")
      .replace(/<meta\s+(?:property="(?:og|product):[^"]+"|name="(?:description|twitter:[^"]+)")[^>]*>\s*/gi, "");

    const viewportTag = '<meta name="viewport" content="width=device-width, initial-scale=1.0" />';
    const finalHtml = strippedHtml.includes(viewportTag)
      ? strippedHtml.replace(viewportTag, `${viewportTag}\n${seoHead}`)
      : strippedHtml.replace("</head>", `${seoHead}\n</head>`);

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");

    if (req.method === "HEAD") {
      return res.status(200).end();
    }
    return res.status(200).send(finalHtml);
  } catch (err) {
    console.warn("Falha ao renderizar product-page SEO:", err.message);
    return sendFallbackHtml(res, html);
  }
};
