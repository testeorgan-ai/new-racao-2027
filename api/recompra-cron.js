// ============================================================================
// SERVERLESS: CRON & DISPARO MANUAL DE LEMBRETE DE RECOMPRA (ENTERPRISE)
// ============================================================================
const {
  isValidUuid,
  getSupabaseConfig,
  buildSupabaseHeaders,
  getTodaySaoPauloIso,
  getLojaByIdServer
} = require("./_lib/utils");
const { isWebPushConfigured, sendWebPushNotification } = require("./_lib/webpush");

async function sendRepurchasePushForOrder({ supabaseUrl, serviceKey, loja, pedido }) {
  if (!isWebPushConfigured()) {
    return { sentCount: 0, reason: "vapid_unconfigured" };
  }

  const headers = buildSupabaseHeaders(serviceKey, false);
  const subsRes = await fetch(
    `${supabaseUrl}/rest/v1/push_subscriptions?loja_id=eq.${encodeURIComponent(loja.id)}&ativo=eq.true&select=*`,
    { headers }
  );
  const allSubs = subsRes.ok ? (await subsRes.json()) || [] : [];

  const cleanWa = String(pedido.cliente_whatsapp || "").replace(/\D/g, "");
  const matching = allSubs.filter((s) => {
    if (pedido.cliente_user_id && s.cliente_user_id === pedido.cliente_user_id) return true;
    if (cleanWa && s.cliente_whatsapp && s.cliente_whatsapp.endsWith(cleanWa.slice(-9))) return true;
    return false;
  });

  if (matching.length === 0) {
    return { sentCount: 0, reason: "no_matching_subscription" };
  }

  const firstItem = Array.isArray(pedido.itens_resumo) && pedido.itens_resumo[0]
    ? pedido.itens_resumo[0].produto_nome
    : "a ração do seu pet";

  const payload = {
    title: `🐾 ${loja.nome} — Hora de repor o estoque!`,
    body: `Olá ${pedido.cliente_nome || ""}! ${firstItem} já deve estar acabando. Peça de novo em 1 clique!`,
    url: loja.dominio_customizado
      ? `https://${loja.dominio_customizado}/`
      : `/?loja=${encodeURIComponent(loja.slug)}`,
    tag: `recompra-${pedido.id}`
  };

  let sentCount = 0;
  for (const sub of matching) {
    try {
      const r = await sendWebPushNotification(sub, payload);
      if (r.sent) sentCount++;
      if (r.expired) {
        await fetch(`${supabaseUrl}/rest/v1/push_subscriptions?id=eq.${encodeURIComponent(sub.id)}`, {
          method: "PATCH",
          headers,
          body: JSON.stringify({ ativo: false })
        });
      }
    } catch (_) {}
  }

  if (sentCount > 0) {
    await fetch(`${supabaseUrl}/rest/v1/pedidos?id=eq.${encodeURIComponent(pedido.id)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ lembrete_recompra_enviado_em: new Date().toISOString() })
    });
  }

  return { sentCount };
}

module.exports = async (req, res) => {
  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({ error: "Supabase não configurado na Vercel." });
  }

  try {
    // ------------------------------------------------------------------------
    // POST: DISPARO MANUAL PELO LOJISTA ENTERPRISE NO PAINEL /admin
    // ------------------------------------------------------------------------
    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      const lojaId = String(body.loja_id || "").trim();
      const pedidoId = String(body.pedido_id || "").trim();
      const action = String(body.action || "send_single").trim();

      if (!isValidUuid(lojaId) || !isValidUuid(pedidoId)) {
        return res.status(400).json({ error: "Parâmetros loja_id e pedido_id inválidos." });
      }

      const token = String(req.headers?.authorization || "").replace(/^Bearer\s+/i, "").trim();
      if (!token) return res.status(401).json({ error: "Não autenticado." });

      const uRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: { apikey: serviceKey, Authorization: `Bearer ${token}` }
      });
      if (!uRes.ok) return res.status(401).json({ error: "Sessão inválida." });
      const user = await uRes.json();

      const loja = await getLojaByIdServer(lojaId);
      if (!loja || loja.owner_id !== user.id) {
        return res.status(403).json({ error: "Acesso negado a esta loja." });
      }
      if (loja.plan_features && loja.plan_features.permite_recompra_notif === false) {
        return res.status(403).json({ error: "Recurso exclusivo do Plano Enterprise." });
      }

      const headers = buildSupabaseHeaders(serviceKey, false);
      if (action === "mark_sent") {
        await fetch(
          `${supabaseUrl}/rest/v1/pedidos?id=eq.${encodeURIComponent(pedidoId)}&loja_id=eq.${encodeURIComponent(loja.id)}`,
          {
            method: "PATCH",
            headers,
            body: JSON.stringify({ lembrete_recompra_enviado_em: new Date().toISOString() })
          }
        );
        return res.status(200).json({ ok: true, marked: true });
      }

      const pedRes = await fetch(
        `${supabaseUrl}/rest/v1/pedidos?id=eq.${encodeURIComponent(pedidoId)}&loja_id=eq.${encodeURIComponent(loja.id)}&select=*&limit=1`,
        { headers }
      );
      const pedRows = pedRes.ok ? await pedRes.json() : [];
      const pedido = Array.isArray(pedRows) ? pedRows[0] : null;
      if (!pedido) return res.status(404).json({ error: "Pedido não encontrado." });

      const result = await sendRepurchasePushForOrder({ supabaseUrl, serviceKey, loja, pedido });
      return res.status(200).json({ ok: true, ...result });
    }

    // ------------------------------------------------------------------------
    // GET: CRON DIÁRIO AUTOMÁTICO PARA TODAS AS LOJAS ENTERPRISE
    // ------------------------------------------------------------------------
    if (req.method !== "GET") {
      return res.status(405).json({ error: "Método não permitido." });
    }

    const cronSecret = String(process.env.CRON_SECRET || "").trim();
    if (cronSecret.length > 0) {
      const authHeader = String(req.headers?.authorization || "").trim();
      if (authHeader !== `Bearer ${cronSecret}`) {
        return res.status(401).json({ error: "Não autorizado." });
      }
    }

    if (!isWebPushConfigured()) {
      return res.status(200).json({ ok: true, skipped: "vapid_unconfigured" });
    }

    const headers = buildSupabaseHeaders(serviceKey, false);
    const today = getTodaySaoPauloIso();

    const dueRes = await fetch(
      `${supabaseUrl}/rest/v1/pedidos?proxima_recompra_em=lte.${encodeURIComponent(today)}&lembrete_recompra_enviado_em=is.null&status=neq.cancelado&select=*&limit=100`,
      { headers }
    );
    const dueOrders = dueRes.ok ? (await dueRes.json()) || [] : [];

    const lojaCache = new Map();
    let totalSent = 0;

    for (const pedido of dueOrders) {
      if (!lojaCache.has(pedido.loja_id)) {
        lojaCache.set(pedido.loja_id, await getLojaByIdServer(pedido.loja_id));
      }
      const loja = lojaCache.get(pedido.loja_id);
      if (!loja || !loja.plan_features?.permite_recompra_notif) continue;

      const r = await sendRepurchasePushForOrder({ supabaseUrl, serviceKey, loja, pedido });
      totalSent += r.sentCount || 0;
    }

    return res.status(200).json({
      ok: true,
      checked: dueOrders.length,
      notifications_sent: totalSent
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Erro no lembrete de recompra." });
  }
};
