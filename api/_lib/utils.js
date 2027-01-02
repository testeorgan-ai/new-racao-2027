// ============================================================================
// UTILITÁRIOS SERVERLESS MULTI-TENANT — SUPABASE + MERCADO PAGO + NTFY
// ============================================================================
const crypto = require("crypto");

let PLATFORM_CONFIG = {};
try {
  PLATFORM_CONFIG = require("../../js/config") || {};
} catch (_) {
  PLATFORM_CONFIG = {};
}

function getPlatformConfig() {
  return PLATFORM_CONFIG;
}

function cleanEnv(val) {
  return String(val || "")
    .trim()
    .replace(/^["']|["']$/g, "");
}

function normalizeMpToken(raw) {
  return cleanEnv(raw)
    .replace(/^Bearer\s+/i, "")
    .trim();
}

function getCleanSaasMpToken() {
  return normalizeMpToken(process.env.SAAS_MP_ACCESS_TOKEN);
}

function getTodaySaoPauloIso() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  return `${map.year}-${map.month}-${map.day}`;
}

function addDaysToIsoDate(isoDateStr, days) {
  const [y, m, d] = String(isoDateStr).split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + Number(days || 30)));
  return utc.toISOString().slice(0, 10);
}

function isValidUuid(val) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(val || "").trim()
  );
}

function getSupabaseConfig() {
  const envUrl = cleanEnv(process.env.SUPABASE_URL);
  const cfgUrl = cleanEnv(PLATFORM_CONFIG?.credentials?.supabaseUrl);
  const supabaseUrl = (envUrl || cfgUrl).replace(/\/+$/, "");
  const serviceKey = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const anonKey =
    cleanEnv(process.env.SUPABASE_ANON_KEY) ||
    cleanEnv(PLATFORM_CONFIG?.credentials?.supabaseAnonKey);

  return {
    supabaseUrl,
    serviceKey,
    anonKey
  };
}

function buildSupabaseHeaders(apiKey, preferRepresentation = true) {
  const headers = {
    apikey: apiKey,
    "Content-Type": "application/json"
  };
  if (preferRepresentation) {
    headers.Prefer = "return=representation";
  }
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL"
});

function formatBRL(value) {
  const num = Number(value);
  return brlFormatter.format(Number.isFinite(num) ? num : 0);
}

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function isSafeImageUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url.trim());
}

function normalizeProductVariations(raw) {
  let list = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch (_) {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];

  const result = [];
  const seen = new Set();

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const label = String(item.label || item.nome || "").trim().slice(0, 60);
    const preco = Number(item.preco);
    const estoqueRaw = parseInt(item.estoque ?? 0, 10);
    const estoque = Number.isInteger(estoqueRaw) && estoqueRaw >= 0 ? estoqueRaw : 0;

    if (!label || !Number.isFinite(preco) || preco <= 0) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    result.push({
      label,
      preco: roundMoney(preco),
      estoque
    });
  }

  return result;
}

function splitFullName(fullName) {
  const parts = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { firstName: "Cliente", lastName: "Pet" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "Cliente" };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(" ")
  };
}

function isValidCPF(cpfRaw) {
  const digits = String(cpfRaw || "").replace(/\D/g, "");
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  let rest = (sum * 10) % 11;
  if (rest === 10) rest = 0;
  if (rest !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
  rest = (sum * 10) % 11;
  if (rest === 10) rest = 0;
  return rest === Number(digits[10]);
}

function generateOrderProtocol() {
  const now = new Date();
  const ymd = [
    now.getUTCFullYear().toString().slice(-2),
    String(now.getUTCMonth() + 1).padStart(2, "0"),
    String(now.getUTCDate()).padStart(2, "0")
  ].join("");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `PET-${ymd}-${rand}`;
}

function isValidHostHeader(rawHost) {
  return (
    Boolean(rawHost) &&
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::\d{1,5})?$/.test(
      rawHost
    )
  );
}

function normalizeHostname(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split(":")[0]
    .replace(/^www\./i, "");
}

function getRequestOrigin(req) {
  const rawHost = String(req?.headers?.["x-forwarded-host"] || req?.headers?.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase();

  if (isValidHostHeader(rawHost)) {
    const proto = rawHost.startsWith("localhost") || rawHost.startsWith("127.0.0.1") ? "http" : "https";
    return `${proto}://${rawHost}`;
  }

  return getSafeBaseUrl(req);
}

function getSafeBaseUrl(req) {
  const configured = cleanEnv(process.env.SITE_URL || process.env.PUBLIC_URL);
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, "");
  }

  const vercelProd = cleanEnv(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }

  const vercelUrl = cleanEnv(process.env.VERCEL_URL);
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }

  const rawHost = String(req?.headers?.["x-forwarded-host"] || req?.headers?.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase();

  if (isValidHostHeader(rawHost)) {
    const proto = rawHost.startsWith("localhost") || rawHost.startsWith("127.0.0.1") ? "http" : "https";
    return `${proto}://${rawHost}`;
  }

  return "";
}

/**
 * Consulta permissões do plano da loja em public.planos_saas.
 */
async function getPlanFeaturesServer(planoCodigo) {
  const code = String(planoCodigo || "basico").trim().toLowerCase();
  const isProOrAbove = code === "pro" || code === "enterprise";
  const isEnterprise = code === "enterprise";
  const fallback = {
    permite_dominio_proprio: isProOrAbove,
    permite_mp_online: isProOrAbove,
    permite_cupons: isProOrAbove,
    permite_taxa_bairros: isProOrAbove,
    permite_funcionarios: isProOrAbove,
    permite_ntfy: isEnterprise,
    permite_recompra_notif: isEnterprise,
    suporte_24h_prioritario: isEnterprise
  };

  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) return fallback;

  try {
    let res = await fetch(
      `${supabaseUrl}/rest/v1/planos_saas?codigo=eq.${encodeURIComponent(code)}&select=permite_dominio_proprio,permite_mp_online,permite_ntfy,permite_cupons,permite_recompra_notif,suporte_24h_prioritario,permite_taxa_bairros,permite_funcionarios&limit=1`,
      {
        method: "GET",
        headers: buildSupabaseHeaders(serviceKey, false)
      }
    );
    if (!res.ok) {
      res = await fetch(
        `${supabaseUrl}/rest/v1/planos_saas?codigo=eq.${encodeURIComponent(code)}&select=permite_dominio_proprio,permite_mp_online,permite_ntfy,permite_cupons,permite_recompra_notif,suporte_24h_prioritario,permite_taxa_bairros&limit=1`,
        {
          method: "GET",
          headers: buildSupabaseHeaders(serviceKey, false)
        }
      );
    }
    if (!res.ok) {
      res = await fetch(
        `${supabaseUrl}/rest/v1/planos_saas?codigo=eq.${encodeURIComponent(code)}&select=permite_dominio_proprio,permite_mp_online,permite_ntfy,permite_cupons,permite_recompra_notif,suporte_24h_prioritario&limit=1`,
        {
          method: "GET",
          headers: buildSupabaseHeaders(serviceKey, false)
        }
      );
    }
    if (!res.ok) return fallback;
    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return fallback;

    return {
      permite_dominio_proprio: Boolean(row.permite_dominio_proprio),
      permite_mp_online: Boolean(row.permite_mp_online),
      permite_cupons: Boolean(row.permite_cupons),
      permite_taxa_bairros:
        row.permite_taxa_bairros !== undefined ? Boolean(row.permite_taxa_bairros) : isProOrAbove,
      permite_funcionarios:
        row.permite_funcionarios !== undefined ? Boolean(row.permite_funcionarios) : isProOrAbove,
      permite_ntfy: Boolean(row.permite_ntfy),
      permite_recompra_notif: Boolean(row.permite_recompra_notif),
      suporte_24h_prioritario: Boolean(row.suporte_24h_prioritario)
    };
  } catch (_) {
    return fallback;
  }
}

/**
 * Busca os dados completos da loja (incluindo mp_access_token e mp_webhook_secret)
 * exclusivamente no back-end via SUPABASE_SERVICE_ROLE_KEY.
 */
async function getLojaByIdServer(lojaId) {
  const cleanId = String(lojaId || "").trim();
  if (!isValidUuid(cleanId)) return null;

  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) {
    throw new Error("SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configurados na Vercel.");
  }

  const res = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(cleanId)}&ativo=eq.true&select=*&limit=1`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(serviceKey, false)
    }
  );

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Erro ao consultar loja no Supabase (${res.status}): ${txt}`);
  }

  const rows = await res.json();
  const loja = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  if (!loja) return null;

  loja.plan_features = await getPlanFeaturesServer(loja.plano);
  return loja;
}

/**
 * Calcula entrega local (Motoboy próprio / Retirada na loja) no back-end.
 */
function calculateTenantLocalShipping({ loja, subtotal = 0, tipoEntrega = "entrega", bairroRow = null }) {
  const sub = Math.max(0, roundMoney(subtotal));
  const rawBaseTaxa = bairroRow ? bairroRow.taxa : loja?.taxa_entrega_fixa;
  const taxaBase = Math.max(0, roundMoney(rawBaseTaxa || 0));

  const rawFreeSource =
    bairroRow &&
    bairroRow.frete_gratis_acima !== null &&
    bairroRow.frete_gratis_acima !== undefined &&
    bairroRow.frete_gratis_acima !== ""
      ? bairroRow.frete_gratis_acima
      : loja?.frete_gratis_acima_de;

  const freteGratisAcima =
    rawFreeSource !== null && rawFreeSource !== undefined && rawFreeSource !== ""
      ? Math.max(0, roundMoney(rawFreeSource))
      : null;

  const permiteRetirada = Boolean(loja?.aceita_retirada);
  const modo = tipoEntrega === "retirada" && permiteRetirada ? "retirada" : "entrega";

  if (modo === "retirada") {
    return {
      tipoEntrega: "retirada",
      taxaEntrega: 0,
      freteGratis: true,
      total: sub
    };
  }

  const isFree = freteGratisAcima !== null && sub >= freteGratisAcima;
  const taxa = isFree ? 0 : taxaBase;

  return {
    tipoEntrega: "entrega",
    taxaEntrega: taxa,
    freteGratis: taxa === 0,
    total: roundMoney(sub + taxa)
  };
}

async function getPedidoByProtocoloServer({ lojaId, protocolo }) {
  const cleanLoja = String(lojaId || "").trim();
  const cleanProto = String(protocolo || "").trim();
  if (!isValidUuid(cleanLoja) || !cleanProto) return null;

  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) return null;

  const res = await fetch(
    `${supabaseUrl}/rest/v1/pedidos?loja_id=eq.${encodeURIComponent(cleanLoja)}&protocolo=eq.${encodeURIComponent(cleanProto)}&select=*&limit=1`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(serviceKey, false)
    }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function getPedidoByMpPaymentIdServer({ lojaId, mpPaymentId }) {
  const cleanLoja = String(lojaId || "").trim();
  const cleanPayId = String(mpPaymentId || "").trim();
  if (!isValidUuid(cleanLoja) || !cleanPayId) return null;

  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) return null;

  const res = await fetch(
    `${supabaseUrl}/rest/v1/pedidos?loja_id=eq.${encodeURIComponent(cleanLoja)}&mp_payment_id=eq.${encodeURIComponent(cleanPayId)}&select=*&limit=1`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(serviceKey, false)
    }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function updatePedidoMpInfoServer({ lojaId, pedidoId, mpPaymentId, mpStatus }) {
  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) return;

  await fetch(
    `${supabaseUrl}/rest/v1/pedidos?id=eq.${encodeURIComponent(pedidoId)}&loja_id=eq.${encodeURIComponent(lojaId)}`,
    {
      method: "PATCH",
      headers: buildSupabaseHeaders(serviceKey, false),
      body: JSON.stringify({
        mp_payment_id: mpPaymentId ? String(mpPaymentId) : undefined,
        mp_status: mpStatus ? String(mpStatus) : undefined
      })
    }
  );
}

/**
 * Baixa o estoque dos produtos comprados (considerando variações JSONB e estoque geral),
 * sempre isolado pelo loja_id.
 */
async function decrementTenantProductsStock({ lojaId, itens = [] }) {
  if (!isValidUuid(lojaId) || !Array.isArray(itens) || itens.length === 0) return;
  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) return;

  // Agrupa quantidades por produto e variação
  const byProd = new Map();
  for (const item of itens) {
    const pid = String(item.produto_id || item.id || "").trim();
    if (!isValidUuid(pid)) continue;
    const qty = Math.max(1, parseInt(item.quantidade || 1, 10));
    const varLabel = String(item.variacao_label || "").trim();
    if (!byProd.has(pid)) byProd.set(pid, []);
    byProd.get(pid).push({ varLabel, qty });
  }

  for (const [prodId, deductions] of byProd.entries()) {
    try {
      const res = await fetch(
        `${supabaseUrl}/rest/v1/produtos?id=eq.${encodeURIComponent(prodId)}&loja_id=eq.${encodeURIComponent(lojaId)}&select=id,estoque,variacoes&limit=1`,
        {
          method: "GET",
          headers: buildSupabaseHeaders(serviceKey, false)
        }
      );
      if (!res.ok) continue;
      const rows = await res.json();
      const prod = Array.isArray(rows) ? rows[0] : null;
      if (!prod) continue;

      const vars = normalizeProductVariations(prod.variacoes);
      let nextEstoque = Math.max(0, Number(prod.estoque || 0));

      if (vars.length > 0) {
        for (const ded of deductions) {
          const idx = vars.findIndex((v) => v.label.toLowerCase() === ded.varLabel.toLowerCase());
          if (idx >= 0) {
            vars[idx].estoque = Math.max(0, Number(vars[idx].estoque || 0) - ded.qty);
          } else {
            nextEstoque = Math.max(0, nextEstoque - ded.qty);
          }
        }
        nextEstoque = vars.reduce((s, v) => s + Number(v.estoque || 0), 0);
      } else {
        const totalQty = deductions.reduce((s, d) => s + d.qty, 0);
        nextEstoque = Math.max(0, nextEstoque - totalQty);
      }

      await fetch(
        `${supabaseUrl}/rest/v1/produtos?id=eq.${encodeURIComponent(prodId)}&loja_id=eq.${encodeURIComponent(lojaId)}`,
        {
          method: "PATCH",
          headers: buildSupabaseHeaders(serviceKey, false),
          body: JSON.stringify({
            estoque: nextEstoque,
            variacoes: vars
          })
        }
      );
    } catch (err) {
      console.warn(`Falha ao baixar estoque do produto ${prodId}:`, err.message);
    }
  }
}

function buildTenantNtfyPayload({ loja, pedido, statusOverride }) {
  const lojaNome = String(loja?.nome || "Casa de Ração").trim();
  const protocolo = String(pedido?.protocolo || "").trim();
  const modalidade = pedido?.tipo_entrega === "retirada" ? "RETIRADA NA LOJA" : "MOTOBOY";
  const forma =
    pedido?.forma_pagamento === "dinheiro_entrega"
      ? "Dinheiro na entrega"
      : pedido?.forma_pagamento === "cartao_entrega"
        ? "Cartão na entrega (maquininha)"
        : "Mercado Pago Online";

  const statusLabel = statusOverride || pedido?.status || "aguardando_preparo";
  const title = `[${lojaNome}] Novo Pedido ${protocolo} (${modalidade})`;

  const lines = [
    `Status: ${statusLabel}`,
    `Cliente: ${pedido?.cliente_nome || "Não informado"}`,
    `WhatsApp: ${pedido?.cliente_whatsapp || "-"}`,
    `Modalidade: ${modalidade}`,
    `Pagamento: ${forma}`
  ];

  if (pedido?.forma_pagamento === "dinheiro_entrega") {
    const troco = Number(pedido?.troco_para || 0);
    lines.push(troco > 0 ? `Troco para: ${formatBRL(troco)}` : "Troco: Não precisa");
  }

  if (pedido?.tipo_entrega !== "retirada" && pedido?.endereco_entrega) {
    const e = pedido.endereco_entrega;
    const addr = [e.rua, e.numero, e.bairro, e.complemento, e.referencia]
      .filter(Boolean)
      .join(", ");
    if (addr) lines.push(`Endereço: ${addr}`);
  }

  const itens = Array.isArray(pedido?.itens_resumo) ? pedido.itens_resumo : [];
  if (itens.length > 0) {
    lines.push("", "Itens:");
    for (const item of itens) {
      const varTxt = item.variacao_label ? ` (${item.variacao_label})` : "";
      lines.push(`• ${item.quantidade}x ${item.produto_nome}${varTxt} - ${formatBRL(item.subtotal)}`);
    }
  }

  lines.push(
    "",
    `Subtotal: ${formatBRL(pedido?.subtotal || 0)}`,
    `Entrega: ${Number(pedido?.taxa_entrega || 0) > 0 ? formatBRL(pedido.taxa_entrega) : "Grátis"}`,
    `Total: ${formatBRL(pedido?.total || 0)}`
  );

  if (pedido?.observacoes) {
    lines.push(`Obs: ${pedido.observacoes}`);
  }

  return {
    title,
    message: lines.join("\n")
  };
}

async function sendTenantNtfyPush({ loja, pedido, statusOverride }) {
  if (loja?.plan_features && loja.plan_features.permite_ntfy === false) {
    return { sent: false, reason: "plan_disallows_ntfy" };
  }

  const topic = cleanEnv(loja?.ntfy_topic || process.env.NTFY_TOPIC);
  if (!topic) return { sent: false, reason: "no_topic" };

  try {
    const { title, message } = buildTenantNtfyPayload({ loja, pedido, statusOverride });
    const res = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers: {
        Title: title,
        Priority: "high",
        Tags: "paw_prints,shopping_cart"
      },
      body: message
    });
    return { sent: res.ok, status: res.status };
  } catch (err) {
    console.warn("Falha ao enviar push ntfy:", err.message);
    return { sent: false, error: err.message };
  }
}

async function sendCustomTenantNtfy({
  loja,
  title,
  message,
  tags = "shield",
  priority = "high"
}) {
  if (loja?.plan_features && loja.plan_features.permite_ntfy === false) {
    return { sent: false, reason: "plan_disallows_ntfy" };
  }

  const topic = cleanEnv(loja?.ntfy_topic);
  if (!topic) return { sent: false, reason: "no_topic" };

  try {
    const res = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers: {
        Title: String(title || "Alerta da Loja").slice(0, 120),
        Priority: priority,
        Tags: tags
      },
      body: String(message || "")
    });
    return { sent: res.ok, status: res.status };
  } catch (err) {
    console.warn("Falha ao enviar alerta customizado ntfy:", err.message);
    return { sent: false, error: err.message };
  }
}

/**
 * Marca o pedido como pago (apenas uma vez, evitando baixa dupla de estoque),
 * desconta estoque dos produtos e dispara notificação no ntfy da loja.
 */
async function markTenantOrderPaidAndDecrementStock({ loja, pedido, mpStatus, mpPaymentId }) {
  if (!loja || !pedido) return { updated: false };

  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) return { updated: false };

  const patchRes = await fetch(
    `${supabaseUrl}/rest/v1/pedidos?id=eq.${encodeURIComponent(pedido.id)}&loja_id=eq.${encodeURIComponent(loja.id)}&status=in.(pendente,aguardando_preparo)`,
    {
      method: "PATCH",
      headers: buildSupabaseHeaders(serviceKey, true),
      body: JSON.stringify({
        status: "pago",
        mp_status: mpStatus || "approved",
        mp_payment_id: mpPaymentId ? String(mpPaymentId) : pedido.mp_payment_id
      })
    }
  );

  if (!patchRes.ok) {
    return { updated: false };
  }

  const updatedRows = await patchRes.json();
  if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
    // Pedido já havia sido pago anteriormente
    return { updated: false, alreadyPaid: true };
  }

  const updatedPedido = updatedRows[0];
  await decrementTenantProductsStock({
    lojaId: loja.id,
    itens: updatedPedido.itens_resumo || pedido.itens_resumo || []
  });

  await sendTenantNtfyPush({
    loja,
    pedido: updatedPedido,
    statusOverride: "pago (Mercado Pago Aprovado)"
  });

  return { updated: true, pedido: updatedPedido };
}

/**
 * Valida assinatura HMAC-SHA256 (`x-signature`) enviada pelo Mercado Pago quando
 * a loja ou a plataforma possuir um Webhook Secret configurado.
 */
function verifyMpWebhookSignature({ req, webhookSecret }) {
  const secret = cleanEnv(webhookSecret);
  if (!secret) return { checked: false, valid: true };

  const signatureHeader = String(req?.headers?.["x-signature"] || "").trim();
  const requestId = String(req?.headers?.["x-request-id"] || "").trim();
  if (!signatureHeader) return { checked: true, valid: false };

  const parts = {};
  for (const chunk of signatureHeader.split(",")) {
    const [k, v] = chunk.split("=");
    if (k && v) parts[k.trim()] = v.trim();
  }

  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return { checked: true, valid: false };

  const dataId = String(req?.query?.["data.id"] || req?.body?.data?.id || "").trim();
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");

  try {
    const a = Buffer.from(v1, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length) return { checked: true, valid: false };
    return { checked: true, valid: crypto.timingSafeEqual(a, b) };
  } catch (_) {
    return { checked: true, valid: false };
  }
}

/**
 * Ativa uma fatura SaaS de forma idempotente e estende a validade da loja (+dias_ciclo).
 */
async function activateSaasInvoiceAndExtendStore({ faturaId, mpPaymentId, mpStatus }) {
  if (!isValidUuid(faturaId)) return { activated: false, reason: "invalid_fatura_id" };
  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) return { activated: false, reason: "missing_supabase_config" };

  const headers = buildSupabaseHeaders(serviceKey, true);
  const patchRes = await fetch(
    `${supabaseUrl}/rest/v1/assinaturas_pagamentos?id=eq.${encodeURIComponent(faturaId)}&status=eq.pendente`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        status: "pago",
        mp_payment_id: mpPaymentId ? String(mpPaymentId) : undefined,
        mp_status: mpStatus ? String(mpStatus) : "approved",
        pago_em: new Date().toISOString()
      })
    }
  );

  if (!patchRes.ok) {
    return { activated: false, reason: `invoice_patch_${patchRes.status}` };
  }

  const updatedFaturas = await patchRes.json();
  if (!Array.isArray(updatedFaturas) || updatedFaturas.length === 0) {
    return { activated: false, alreadyPaid: true };
  }

  const fatura = updatedFaturas[0];
  const lojaRes = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(fatura.loja_id)}&select=id,assinatura_valida_ate&limit=1`,
    { headers: buildSupabaseHeaders(serviceKey, false) }
  );
  const lojaRows = lojaRes.ok ? await lojaRes.json() : [];
  const loja = Array.isArray(lojaRows) ? lojaRows[0] : null;
  if (!loja) return { activated: false, reason: "loja_not_found" };

  const today = getTodaySaoPauloIso();
  const currentValid = loja.assinatura_valida_ate ? String(loja.assinatura_valida_ate).slice(0, 10) : "";
  const baseDate = currentValid && currentValid > today ? currentValid : today;
  const nextValidUntil = addDaysToIsoDate(baseDate, fatura.dias_ciclo || 30);

  const lojaPatch = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(loja.id)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        ativo: true,
        plano: fatura.plano_codigo,
        status_assinatura: "ativa",
        assinatura_valida_ate: nextValidUntil
      })
    }
  );

  if (!lojaPatch.ok) {
    return { activated: false, reason: `loja_patch_${lojaPatch.status}` };
  }

  return {
    activated: true,
    loja_id: loja.id,
    plano: fatura.plano_codigo,
    assinatura_valida_ate: nextValidUntil
  };
}

/**
 * Valida um cupom de desconto para a loja e calcula o valor do desconto no servidor.
 */
async function validateTenantCouponServer({ loja, codigo, subtotal = 0 }) {
  const cleanCode = String(codigo || "").trim().toUpperCase();
  if (!cleanCode) return { valid: false, error: "Informe o código do cupom." };

  if (loja?.plan_features && loja.plan_features.permite_cupons === false) {
    return { valid: false, error: "Cupons de desconto não estão habilitados no plano desta loja." };
  }

  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) {
    return { valid: false, error: "Servidor sem configuração do Supabase." };
  }

  const res = await fetch(
    `${supabaseUrl}/rest/v1/cupons_desconto?loja_id=eq.${encodeURIComponent(loja.id)}&codigo=eq.${encodeURIComponent(cleanCode)}&ativo=eq.true&select=*&limit=1`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(serviceKey, false)
    }
  );
  if (!res.ok) {
    return { valid: false, error: "Não foi possível consultar o cupom." };
  }

  const rows = await res.json();
  const cupom = Array.isArray(rows) ? rows[0] : null;
  if (!cupom) {
    return { valid: false, error: "Cupom inválido ou inativo." };
  }

  const today = getTodaySaoPauloIso();
  if (cupom.valido_ate && String(cupom.valido_ate).slice(0, 10) < today) {
    return { valid: false, error: "Este cupom já expirou." };
  }

  if (cupom.limite_usos !== null && cupom.limite_usos !== undefined) {
    if (Number(cupom.usos_atuais || 0) >= Number(cupom.limite_usos)) {
      return { valid: false, error: "Este cupom atingiu o limite máximo de usos." };
    }
  }

  const sub = Math.max(0, roundMoney(subtotal));
  const minVal = Math.max(0, roundMoney(cupom.valor_minimo || 0));
  if (minVal > 0 && sub < minVal) {
    return {
      valid: false,
      error: `Este cupom exige compra mínima de ${formatBRL(minVal)}.`
    };
  }

  let desconto = 0;
  if (cupom.tipo === "percentual") {
    const pct = Math.min(100, Math.max(0, Number(cupom.valor || 0)));
    desconto = roundMoney(sub * (pct / 100));
  } else {
    desconto = roundMoney(Number(cupom.valor || 0));
  }

  desconto = Math.min(sub, Math.max(0, desconto));

  return {
    valid: true,
    cupom,
    codigo: cupom.codigo,
    tipo: cupom.tipo,
    valor: Number(cupom.valor),
    desconto
  };
}

async function incrementCouponUsageServer({ cupomId, currentUses }) {
  if (!isValidUuid(cupomId)) return;
  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) return;

  await fetch(
    `${supabaseUrl}/rest/v1/cupons_desconto?id=eq.${encodeURIComponent(cupomId)}`,
    {
      method: "PATCH",
      headers: buildSupabaseHeaders(serviceKey, false),
      body: JSON.stringify({
        usos_atuais: Math.max(0, Number(currentUses || 0)) + 1
      })
    }
  ).catch(() => {});
}

module.exports = {
  getPlatformConfig,
  cleanEnv,
  normalizeMpToken,
  getCleanSaasMpToken,
  getTodaySaoPauloIso,
  addDaysToIsoDate,
  isValidUuid,
  getSupabaseConfig,
  buildSupabaseHeaders,
  formatBRL,
  roundMoney,
  isSafeImageUrl,
  normalizeProductVariations,
  splitFullName,
  isValidCPF,
  generateOrderProtocol,
  normalizeHostname,
  getRequestOrigin,
  getSafeBaseUrl,
  getPlanFeaturesServer,
  getLojaByIdServer,
  calculateTenantLocalShipping,
  getPedidoByProtocoloServer,
  getPedidoByMpPaymentIdServer,
  updatePedidoMpInfoServer,
  decrementTenantProductsStock,
  buildTenantNtfyPayload,
  sendTenantNtfyPush,
  sendCustomTenantNtfy,
  markTenantOrderPaidAndDecrementStock,
  verifyMpWebhookSignature,
  activateSaasInvoiceAndExtendStore,
  validateTenantCouponServer,
  incrementCouponUsageServer
};
