// ============================================================================
// SERVERLESS: PÁGINA DA LOJA PARA SEO / OPEN GRAPH / IDENTIDADE COMPLETA
// ============================================================================
// Renderiza o <head> completo da loja ativa (/?loja=slug ou domínio próprio):
// favicon (todos os tamanhos), apple-touch-icon, manifest PWA, og:image,
// twitter:image, og:title, og:site_name, og:description, meta description,
// <title>, theme-color e JSON-LD. Sem loja ativa, mantém 100% PAR Pets.
// ============================================================================
const fs = require("fs");
const path = require("path");
const {
  getPlatformConfig,
  getSupabaseConfig,
  buildSupabaseHeaders,
  getRequestOrigin,
  getSafeBaseUrl,
  isSafeImageUrl,
  normalizeHostname
} = require("./utils");

const DEFAULT_PLATFORM_THEME_COLOR = "#EA580C";
const DEFAULT_PLATFORM_OG_FALLBACK_PATH = "/assets/img/og-image.png?v=2";

let cachedBaseHtml = null;

function getBaseHtml() {
  if (cachedBaseHtml) return cachedBaseHtml;

  const candidates = [
    path.join(__dirname, "..", "..", "index.html"),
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
    /\b(href|src|data-default-href)="(assets\/|css\/|js\/|manifest\.json|admin\.html)/g,
    '$1="/$2'
  );
  return cachedBaseHtml;
}

function sanitizeSlug(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
}

function isPlatformHost(hostname) {
  const clean = normalizeHostname(hostname);
  if (!clean) return true;
  if (clean === "localhost" || clean === "127.0.0.1" || clean.endsWith(".vercel.app")) {
    return true;
  }
  const cfg = getPlatformConfig();
  const configured = Array.isArray(cfg?.platformHosts)
    ? cfg.platformHosts.map(normalizeHostname).filter(Boolean)
    : [];
  return configured.includes(clean);
}

function normalizeThemeHex(rawHex, fallback = DEFAULT_PLATFORM_THEME_COLOR) {
  const val = String(rawHex || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(val)) return val.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(val)) {
    return (
      "#" +
      val
        .slice(1)
        .split("")
        .map((c) => c + c)
        .join("")
        .toLowerCase()
    );
  }
  return fallback;
}

function inferImageMimeType(url) {
  const cleanPath = String(url || "")
    .trim()
    .split("#")[0]
    .split("?")[0]
    .toLowerCase();
  if (cleanPath.endsWith(".webp")) return "image/webp";
  if (cleanPath.endsWith(".png")) return "image/png";
  if (cleanPath.endsWith(".jpg") || cleanPath.endsWith(".jpeg")) return "image/jpeg";
  if (cleanPath.endsWith(".svg")) return "image/svg+xml";
  if (cleanPath.endsWith(".ico")) return "image/x-icon";
  if (cleanPath.endsWith(".gif")) return "image/gif";
  return "";
}

function escapeAttr(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sendHtml(res, html, method) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
  res.setHeader("Vary", "Host");
  if (method === "HEAD") {
    return res.status(200).end();
  }
  return res.status(200).send(html);
}

async function resolveActiveStore(req) {
  const { supabaseUrl, serviceKey, anonKey } = getSupabaseConfig();
  const apiKey = serviceKey || anonKey;
  if (!supabaseUrl || !apiKey) return null;

  const rawHost = String(req?.headers?.["x-forwarded-host"] || req?.headers?.host || "")
    .split(",")[0]
    .trim();
  const host = normalizeHostname(rawHost);
  const explicitSlug = sanitizeSlug(req?.query?.loja);
  const defaultSlug = sanitizeSlug(getPlatformConfig()?.defaultStoreSlug || "");

  // 1. Tenta domínio próprio da loja primeiro
  if (host && !isPlatformHost(host)) {
    const domRes = await fetch(
      `${supabaseUrl}/rest/v1/lojas_publicas?dominio_customizado=eq.${encodeURIComponent(host)}&ativo=eq.true&select=*&limit=1`,
      {
        method: "GET",
        headers: buildSupabaseHeaders(apiKey, false)
      }
    );
    if (domRes.ok) {
      const domRows = await domRes.json();
      if (Array.isArray(domRows) && domRows[0]) {
        return { loja: domRows[0], viaCustomDomain: true };
      }
    }
    if (!explicitSlug) return null;
  }

  // 2. Fallback por ?loja=slug
  const slug = explicitSlug || defaultSlug;
  if (!slug) return null;

  const slugRes = await fetch(
    `${supabaseUrl}/rest/v1/lojas_publicas?slug=eq.${encodeURIComponent(slug)}&ativo=eq.true&select=*&limit=1`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(apiKey, false)
    }
  );
  if (!slugRes.ok) return null;

  const slugRows = await slugRes.json();
  if (!Array.isArray(slugRows) || !slugRows[0]) return null;

  return { loja: slugRows[0], viaCustomDomain: false };
}

function renderStoreHeadHtml(baseHtml, loja, viaCustomDomain, req) {
  const origin =
    getRequestOrigin(req) ||
    getSafeBaseUrl(req) ||
    "https://new-racao-2027.vercel.app";

  const rawName = String(loja.nome || "").trim();
  const storeName = rawName || "PAR Pets";
  const cityName = String(loja.cidade || "").trim();
  const sloganText = String(loja.slogan || "").trim();
  const slug = sanitizeSlug(loja.slug);
  const customDomain = normalizeHostname(loja.dominio_customizado || "");

  const pageTitle = rawName
    ? cityName
      ? `${storeName} — Casa de Ração em ${cityName}`
      : `${storeName} — Casa de Ração`
    : "PAR Pets | Crie a Loja Online de Delivery da Sua Casa de Ração";

  const metaDesc = rawName
    ? `${storeName}${cityName ? ` em ${cityName}` : ""}: ${sloganText || "Rações, petiscos e cuidados para seu pet com entrega local."}`
    : "Sistema completo de delivery local para Casas de Ração e Pet Shops. 0% de comissão sobre vendas, venda por kg ou granel, Pix e motoboy próprio.";

  const themeColor = normalizeThemeHex(loja.cor_primaria, DEFAULT_PLATFORM_THEME_COLOR);
  const hasLogo = isSafeImageUrl(loja.logo_url);
  const logoUrl = hasLogo ? String(loja.logo_url).trim() : "";
  const logoMime = hasLogo ? inferImageMimeType(logoUrl) : "";
  const defaultOgImage = `${origin}${DEFAULT_PLATFORM_OG_FALLBACK_PATH}`;
  const socialImage = hasLogo ? logoUrl : defaultOgImage;

  const storeUrl =
    viaCustomDomain && customDomain
      ? `https://${customDomain}/`
      : slug
        ? `${origin}/?loja=${encodeURIComponent(slug)}`
        : `${origin}/`;

  const manifestHref = slug
    ? `/api/manifest?loja=${encodeURIComponent(slug)}`
    : "/manifest.json";

  const cleanEndereco = String(loja.endereco_texto || "").trim();
  const cleanHorario = String(loja.horario_funcionamento || "").trim();

  const jsonLdObj = rawName
    ? {
        "@context": "https://schema.org",
        "@type": "PetStore",
        name: storeName,
        description: metaDesc,
        url: storeUrl,
        ...(hasLogo ? { logo: logoUrl, image: logoUrl } : {}),
        ...(cleanHorario ? { openingHours: cleanHorario } : {}),
        address: {
          "@type": "PostalAddress",
          ...(cleanEndereco ? { streetAddress: cleanEndereco } : {}),
          ...(cityName ? { addressLocality: cityName } : {}),
          addressCountry: "BR"
        }
      }
    : {
        "@context": "https://schema.org",
        "@type": "Organization",
        name: "PAR Pets",
        description: metaDesc
      };

  const jsonLdString = JSON.stringify(jsonLdObj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e");

  const typeAttr = logoMime ? ` type="${escapeAttr(logoMime)}"` : "";
  const iconTags = hasLogo
    ? [
        `  <link id="faviconIcoLink" rel="icon"${typeAttr} href="${escapeAttr(logoUrl)}" data-default-href="/assets/img/favicon.ico?v=2" data-default-type="image/x-icon" />`,
        `  <link id="favicon32Link" rel="icon"${typeAttr} sizes="32x32" href="${escapeAttr(logoUrl)}" data-default-href="/assets/img/favicon-32x32.png?v=2" data-default-type="image/png" />`,
        `  <link id="favicon16Link" rel="icon"${typeAttr} sizes="16x16" href="${escapeAttr(logoUrl)}" data-default-href="/assets/img/favicon-16x16.png?v=2" data-default-type="image/png" />`,
        `  <link id="appleTouchIconLink" rel="apple-touch-icon" sizes="180x180" href="${escapeAttr(logoUrl)}" data-default-href="/assets/img/apple-touch-icon.png?v=2" />`
      ].join("\n")
    : [
        `  <link id="faviconIcoLink" rel="icon" type="image/x-icon" href="/assets/img/favicon.ico?v=2" data-default-href="/assets/img/favicon.ico?v=2" data-default-type="image/x-icon" />`,
        `  <link id="favicon32Link" rel="icon" type="image/png" sizes="32x32" href="/assets/img/favicon-32x32.png?v=2" data-default-href="/assets/img/favicon-32x32.png?v=2" data-default-type="image/png" />`,
        `  <link id="favicon16Link" rel="icon" type="image/png" sizes="16x16" href="/assets/img/favicon-16x16.png?v=2" data-default-href="/assets/img/favicon-16x16.png?v=2" data-default-type="image/png" />`,
        `  <link id="appleTouchIconLink" rel="apple-touch-icon" sizes="180x180" href="/assets/img/apple-touch-icon.png?v=2" data-default-href="/assets/img/apple-touch-icon.png?v=2" />`
      ].join("\n");

  const ogDimensionsBlock = hasLogo
    ? ""
    : [
        `  <meta property="og:image:width" content="1200" />`,
        `  <meta property="og:image:height" content="630" />`
      ].join("\n");

  const storeHeadBlock = [
    `  <title>${escapeAttr(pageTitle)}</title>`,
    `  <meta name="theme-color" content="${escapeAttr(themeColor)}" id="metaThemeColor" data-default-content="${DEFAULT_PLATFORM_THEME_COLOR}" />`,
    `  <link id="appManifestLink" rel="manifest" href="${escapeAttr(manifestHref)}" data-default-href="/manifest.json" />`,
    iconTags,
    `  <link rel="canonical" href="${escapeAttr(storeUrl)}" />`,
    `  <meta property="og:type" content="website" />`,
    `  <meta property="og:site_name" content="${escapeAttr(storeName)}" />`,
    `  <meta property="og:locale" content="pt_BR" />`,
    `  <meta property="og:title" content="${escapeAttr(pageTitle)}" />`,
    `  <meta property="og:description" content="${escapeAttr(metaDesc)}" />`,
    `  <meta property="og:image" content="${escapeAttr(socialImage)}" data-default-content="${escapeAttr(defaultOgImage)}" />`,
    ...(ogDimensionsBlock ? [ogDimensionsBlock] : []),
    `  <meta property="og:url" content="${escapeAttr(storeUrl)}" />`,
    `  <meta name="twitter:card" content="summary_large_image" />`,
    `  <meta name="twitter:title" content="${escapeAttr(pageTitle)}" />`,
    `  <meta name="twitter:description" content="${escapeAttr(metaDesc)}" />`,
    `  <meta name="twitter:image" content="${escapeAttr(socialImage)}" data-default-content="${escapeAttr(defaultOgImage)}" />`,
    `  <meta name="description" content="${escapeAttr(metaDesc)}" />`,
    `  <script id="storeJsonLd" type="application/ld+json">${jsonLdString}</script>`
  ].join("\n");

  const stripped = baseHtml
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
    .replace(/<meta\s+name="theme-color"[^>]*>\s*/gi, "")
    .replace(/<link\s+[^>]*rel="(?:manifest|icon|shortcut icon|apple-touch-icon|canonical)"[^>]*>\s*/gi, "")
    .replace(/<meta\s+(?:property="og:[^"]+"|name="(?:description|twitter:[^"]+)")[^>]*>\s*/gi, "")
    .replace(/<script\s+id="storeJsonLd"[^>]*>[\s\S]*?<\/script>\s*/i, "");

  const viewportTag = '<meta name="viewport" content="width=device-width, initial-scale=1.0" />';
  return stripped.includes(viewportTag)
    ? stripped.replace(viewportTag, `${viewportTag}\n${storeHeadBlock}`)
    : stripped.replace("</head>", `${storeHeadBlock}\n</head>`);
}

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).send("Method Not Allowed");
  }

  let baseHtml = "";
  try {
    baseHtml = getBaseHtml();
  } catch (err) {
    console.error("Erro ao ler template index.html em store-page:", err.message);
    return res.status(500).send("Internal Server Error");
  }

  try {
    const resolved = await resolveActiveStore(req);
    if (!resolved || !resolved.loja) {
      return sendHtml(res, baseHtml, req.method);
    }

    const finalHtml = renderStoreHeadHtml(
      baseHtml,
      resolved.loja,
      resolved.viaCustomDomain,
      req
    );
    return sendHtml(res, finalHtml, req.method);
  } catch (err) {
    console.warn("Falha ao renderizar store-page SEO:", err.message);
    return sendHtml(res, baseHtml, req.method);
  }
};
