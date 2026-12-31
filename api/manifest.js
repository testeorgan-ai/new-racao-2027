// ============================================================================
// SERVERLESS: MANIFEST PWA DINÂMICO POR LOJA (MULTI-TENANT)
// ============================================================================
// GET /api/manifest?loja=slug  (ou resolvido via Host para domínio próprio)
// Devolve manifest com nome, short_name, start_url, id, theme_color e ícone
// da loja, com fallback seguro para o manifest padrão da plataforma PAR Pets.
// ============================================================================
const {
  getPlatformConfig,
  getSupabaseConfig,
  buildSupabaseHeaders,
  isSafeImageUrl,
  normalizeHostname
} = require("./_lib/utils");

const PLATFORM_MANIFEST = {
  id: "/",
  name: "PAR Pets",
  short_name: "PAR Pets",
  description:
    "Rações, petiscos, higiene e acessórios com entrega rápida no seu bairro ou retirada grátis na loja.",
  lang: "pt-BR",
  start_url: "/",
  scope: "/",
  display: "standalone",
  orientation: "portrait",
  background_color: "#0C1017",
  theme_color: "#EA580C",
  icons: [
    {
      src: "/assets/img/icon-192.png",
      sizes: "192x192",
      type: "image/png",
      purpose: "any"
    },
    {
      src: "/assets/img/icon-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "any"
    },
    {
      src: "/assets/img/maskable-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable"
    }
  ]
};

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

function buildShortName(fullName, maxLen = 12) {
  const clean = String(fullName || "").trim().replace(/\s+/g, " ");
  if (!clean) return "Loja Pet";
  if (clean.length <= maxLen) return clean;

  const words = clean.split(" ");
  let acc = "";
  for (const w of words) {
    const candidate = acc ? `${acc} ${w}` : w;
    if (candidate.length <= maxLen) {
      acc = candidate;
    } else {
      break;
    }
  }
  return acc || clean.slice(0, maxLen).trim();
}

function normalizeThemeHex(rawHex, fallback = "#EA580C") {
  const val = String(rawHex || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(val)) return val.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(val)) {
    return (
      "#" +
      val
        .slice(1)
        .split("")
        .map((c) => c + c)
        .join("")
        .toUpperCase()
    );
  }
  return fallback;
}

function parsePngDimensions(buf) {
  if (buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    type: "image/png"
  };
}

function parseWebpDimensions(buf) {
  if (buf.length < 30) return null;
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    return null;
  }
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X" && buf.length >= 30) {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width: w, height: h, type: "image/webp" };
  }
  if (chunk === "VP8L" && buf.length >= 25) {
    const bits = buf.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
      type: "image/webp"
    };
  }
  if (chunk === "VP8 " && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
    return {
      width: buf.readUInt16LE(26) & 0x3fff,
      height: buf.readUInt16LE(28) & 0x3fff,
      type: "image/webp"
    };
  }
  return null;
}

function parseJpegDimensions(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 8 < buf.length) {
    if (buf[offset] !== 0xff) break;
    const marker = buf[offset + 1];
    if (marker === 0xd9 || marker === 0xda) break;
    const segLen = buf.readUInt16BE(offset + 2);
    if (segLen < 2) break;
    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)) {
      return {
        height: buf.readUInt16BE(offset + 5),
        width: buf.readUInt16BE(offset + 7),
        type: "image/jpeg"
      };
    }
    offset += 2 + segLen;
  }
  return null;
}

async function resolveStoreIconList(logoUrl) {
  if (!isSafeImageUrl(logoUrl)) return PLATFORM_MANIFEST.icons;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);

  try {
    const imgRes = await fetch(logoUrl.trim(), {
      method: "GET",
      signal: controller.signal
    });
    if (!imgRes.ok) return PLATFORM_MANIFEST.icons;

    const ct = String(imgRes.headers.get("content-type") || "").toLowerCase().split(";")[0].trim();
    if (ct === "image/svg+xml") {
      return [{ src: logoUrl.trim(), sizes: "any", type: "image/svg+xml", purpose: "any" }];
    }

    const buf = Buffer.from(await imgRes.arrayBuffer());
    const dims = parsePngDimensions(buf) || parseWebpDimensions(buf) || parseJpegDimensions(buf);
    if (!dims || !dims.width || !dims.height) {
      return PLATFORM_MANIFEST.icons;
    }

    // PWA exige ícone >= 192px de lado; se a logo for menor, mantém ícones padrão legíveis
    if (dims.width < 192 || dims.height < 192) {
      return PLATFORM_MANIFEST.icons;
    }

    return [
      {
        src: logoUrl.trim(),
        sizes: `${dims.width}x${dims.height}`,
        type: dims.type || ct || "image/png",
        purpose: "any"
      }
    ];
  } catch (_) {
    return PLATFORM_MANIFEST.icons;
  } finally {
    clearTimeout(timer);
  }
}

function sendManifest(res, manifestObj, method) {
  res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300, s-maxage=300");
  if (method === "HEAD") {
    return res.status(200).end();
  }
  return res.status(200).send(JSON.stringify(manifestObj, null, 2));
}

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ error: "Método não permitido." });
  }

  try {
    const { supabaseUrl, serviceKey, anonKey } = getSupabaseConfig();
    const apiKey = serviceKey || anonKey;
    if (!supabaseUrl || !apiKey) {
      return sendManifest(res, PLATFORM_MANIFEST, req.method);
    }

    const requestedSlug = sanitizeSlug(req.query?.loja);
    const reqHost = normalizeHostname(req?.headers?.["x-forwarded-host"] || req?.headers?.host || "");

    let queryFilter = "";
    if (requestedSlug) {
      queryFilter = `slug=eq.${encodeURIComponent(requestedSlug)}`;
    } else if (reqHost && !isPlatformHost(reqHost)) {
      queryFilter = `dominio_customizado=eq.${encodeURIComponent(reqHost)}`;
    } else {
      return sendManifest(res, PLATFORM_MANIFEST, req.method);
    }

    const lojaRes = await fetch(
      `${supabaseUrl}/rest/v1/lojas_publicas?${queryFilter}&ativo=eq.true&select=slug,nome,slogan,logo_url,cor_primaria&limit=1`,
      {
        method: "GET",
        headers: buildSupabaseHeaders(apiKey, false)
      }
    );

    if (!lojaRes.ok) {
      return sendManifest(res, PLATFORM_MANIFEST, req.method);
    }

    const rows = await lojaRes.json();
    const loja = Array.isArray(rows) ? rows[0] : null;
    if (!loja || !loja.slug) {
      return sendManifest(res, PLATFORM_MANIFEST, req.method);
    }

    const storeName = String(loja.nome || "Loja Pet").trim();
    const storeSlug = sanitizeSlug(loja.slug);
    const storeUrl = `/?loja=${encodeURIComponent(storeSlug)}`;
    const icons = await resolveStoreIconList(loja.logo_url);

    const storeManifest = {
      id: storeUrl,
      name: storeName,
      short_name: buildShortName(storeName, 12),
      description: String(loja.slogan || "").trim() || PLATFORM_MANIFEST.description,
      lang: "pt-BR",
      start_url: storeUrl,
      scope: "/",
      display: "standalone",
      orientation: "portrait",
      background_color: "#0C1017",
      theme_color: normalizeThemeHex(loja.cor_primaria, "#EA580C"),
      icons
    };

    return sendManifest(res, storeManifest, req.method);
  } catch (_) {
    return sendManifest(res, PLATFORM_MANIFEST, req.method);
  }
};
