// ============================================================================
// SERVERLESS: INSCRIÇÃO WEB PUSH PARA LEMBRETE DE RECOMPRA (PLANO ENTERPRISE)
// ============================================================================
const {
  isValidUuid,
  getSupabaseConfig,
  buildSupabaseHeaders,
  getLojaByIdServer
} = require("./_lib/utils");
const { isWebPushConfigured, getVapidPublicKey } = require("./_lib/webpush");

module.exports = async (req, res) => {
  try {
    if (req.method === "GET") {
      return res.status(200).json({
        configured: isWebPushConfigured(),
        vapid_public_key: isWebPushConfigured() ? getVapidPublicKey() : ""
      });
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Método não permitido." });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const lojaId = String(body.loja_id || "").trim();
    const subscription = body.subscription || {};
    const endpoint = String(subscription.endpoint || "").trim();
    const p256dh = String(subscription?.keys?.p256dh || "").trim();
    const auth = String(subscription?.keys?.auth || "").trim();
    const whatsapp = String(body.cliente_whatsapp || "").replace(/\D/g, "").slice(0, 20);

    if (!isValidUuid(lojaId) || !endpoint || !p256dh || !auth) {
      return res.status(400).json({ error: "Dados de inscrição Web Push inválidos." });
    }

    const loja = await getLojaByIdServer(lojaId);
    if (!loja) {
      return res.status(404).json({ error: "Loja não encontrada." });
    }

    if (loja.plan_features && loja.plan_features.permite_recompra_notif === false) {
      return res.status(403).json({
        error: "Lembretes de recompra estão disponíveis apenas para lojas do Plano Enterprise."
      });
    }

    const { supabaseUrl, serviceKey } = getSupabaseConfig();
    let clienteUserId = null;

    const authHeader = String(req.headers?.authorization || "").trim();
    const bearer = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (bearer && supabaseUrl && serviceKey) {
      try {
        const uRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
          headers: { apikey: serviceKey, Authorization: `Bearer ${bearer}` }
        });
        if (uRes.ok) {
          const u = await uRes.json();
          if (isValidUuid(u?.id)) clienteUserId = u.id;
        }
      } catch (_) {}
    }

    const saveRes = await fetch(
      `${supabaseUrl}/rest/v1/push_subscriptions?on_conflict=loja_id,endpoint`,
      {
        method: "POST",
        headers: {
          ...buildSupabaseHeaders(serviceKey, true),
          Prefer: "resolution=merge-duplicates,return=representation"
        },
        body: JSON.stringify({
          loja_id: loja.id,
          cliente_user_id: clienteUserId,
          cliente_whatsapp: whatsapp,
          endpoint,
          p256dh,
          auth,
          ativo: true
        })
      }
    );

    if (!saveRes.ok) {
      const txt = await saveRes.text().catch(() => "");
      throw new Error(`Falha ao salvar inscrição (${saveRes.status}): ${txt}`);
    }

    return res.status(201).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Erro interno ao registrar notificação." });
  }
};
