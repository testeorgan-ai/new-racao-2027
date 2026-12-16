// ============================================================================
// SERVERLESS: CHECKOUT DE ASSINATURA SAAS (MERCADO PAGO CHECKOUT PRO)
// ============================================================================
// Utiliza exclusivamente SAAS_MP_ACCESS_TOKEN (conta Mercado Pago do SaaS)
// para cobrar a mensalidade do lojista e liberar a loja automaticamente.
// ============================================================================
const {
  isValidUuid,
  getCleanSaasMpToken,
  getSupabaseConfig,
  buildSupabaseHeaders,
  roundMoney,
  getRequestOrigin,
  getSafeBaseUrl,
  activateSaasInvoiceAndExtendStore
} = require("./_lib/utils");

async function authenticateMerchantStoreOwner(req, lojaId) {
  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) {
    return { ok: false, status: 500, error: "Supabase não configurado na Vercel." };
  }

  const authHeader = String(req.headers?.authorization || "").trim();
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return { ok: false, status: 401, error: "Sessão ausente. Faça login novamente." };
  }

  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: "GET",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${token}`
    }
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: "Sessão expirada ou inválida." };
  }

  const user = await userRes.json();
  if (!isValidUuid(lojaId)) {
    return { ok: false, status: 400, error: "Identificador loja_id inválido." };
  }

  const lojaRes = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(lojaId)}&select=*&limit=1`,
    { headers: buildSupabaseHeaders(serviceKey, false) }
  );
  const rows = lojaRes.ok ? await lojaRes.json() : [];
  const loja = Array.isArray(rows) ? rows[0] : null;

  if (!loja) {
    return { ok: false, status: 404, error: "Loja não encontrada." };
  }
  if (loja.owner_id !== user.id) {
    return { ok: false, status: 403, error: "Você não tem permissão sobre esta loja." };
  }

  return { ok: true, user, loja, supabaseUrl, serviceKey };
}

module.exports = async (req, res) => {
  try {
    const saasMpToken = getCleanSaasMpToken();
    if (saasMpToken.length < 10) {
      return res.status(500).json({
        error: "SAAS_MP_ACCESS_TOKEN não configurado nas Environment Variables da Vercel."
      });
    }

    // ------------------------------------------------------------------------
    // GET: VERIFICAR STATUS DA FATURA NO MERCADO PAGO E LIBERAR LOJA
    // ------------------------------------------------------------------------
    if (req.method === "GET") {
      const lojaId = String(req.query?.loja_id || "").trim();
      const faturaId = String(req.query?.fatura_id || "").trim();
      const paymentId = String(req.query?.payment_id || req.query?.collection_id || "").trim();

      if (!isValidUuid(lojaId) || !isValidUuid(faturaId)) {
        return res.status(400).json({ error: "Parâmetros loja_id e fatura_id são obrigatórios." });
      }

      const auth = await authenticateMerchantStoreOwner(req, lojaId);
      if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

      const fatRes = await fetch(
        `${auth.supabaseUrl}/rest/v1/assinaturas_pagamentos?id=eq.${encodeURIComponent(faturaId)}&loja_id=eq.${encodeURIComponent(lojaId)}&select=*&limit=1`,
        { headers: buildSupabaseHeaders(auth.serviceKey, false) }
      );
      const fatRows = fatRes.ok ? await fatRes.json() : [];
      const fatura = Array.isArray(fatRows) ? fatRows[0] : null;
      if (!fatura) {
        return res.status(404).json({ error: "Fatura não encontrada." });
      }

      if (fatura.status === "pago") {
        return res.status(200).json({ ok: true, status: "pago", alreadyPaid: true });
      }

      const expectedRef = `saas:${fatura.id}`;
      let matchedPayment = null;

      if (paymentId && /^\d+$/.test(paymentId)) {
        const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
          headers: { Authorization: `Bearer ${saasMpToken}` }
        });
        if (mpRes.ok) {
          const pay = await mpRes.json();
          if (pay.external_reference === expectedRef) matchedPayment = pay;
        }
      }

      if (!matchedPayment) {
        const searchRes = await fetch(
          `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(expectedRef)}&sort=date_created&criteria=desc&limit=5`,
          { headers: { Authorization: `Bearer ${saasMpToken}` } }
        );
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          const results = Array.isArray(searchData?.results) ? searchData.results : [];
          matchedPayment = results.find((p) => p.status === "approved") || results[0] || null;
        }
      }

      if (matchedPayment && matchedPayment.status === "approved") {
        const activation = await activateSaasInvoiceAndExtendStore({
          faturaId: fatura.id,
          mpPaymentId: matchedPayment.id,
          mpStatus: matchedPayment.status
        });
        return res.status(200).json({
          ok: true,
          status: "pago",
          activated: activation.activated,
          assinatura_valida_ate: activation.assinatura_valida_ate
        });
      }

      return res.status(200).json({
        ok: true,
        status: fatura.status,
        mp_status: matchedPayment?.status || fatura.mp_status || "pending"
      });
    }

    // ------------------------------------------------------------------------
    // POST: CRIAR FATURA E PREFERENCE CHECKOUT PRO NO MERCADO PAGO DO SAAS
    // ------------------------------------------------------------------------
    if (req.method !== "POST") {
      return res.status(405).json({ error: "Método não permitido." });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const lojaId = String(body.loja_id || "").trim();
    const planoCodigo = String(body.plano_codigo || "").trim().toLowerCase();
    const periodo = String(body.periodo || "mensal").trim().toLowerCase() === "anual" ? "anual" : "mensal";

    const auth = await authenticateMerchantStoreOwner(req, lojaId);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

    if (!["basico", "pro", "enterprise"].includes(planoCodigo)) {
      return res.status(400).json({ error: "Plano inválido." });
    }

    const planRes = await fetch(
      `${auth.supabaseUrl}/rest/v1/planos_saas?codigo=eq.${encodeURIComponent(planoCodigo)}&ativo=eq.true&select=*&limit=1`,
      { headers: buildSupabaseHeaders(auth.serviceKey, false) }
    );
    const planRows = planRes.ok ? await planRes.json() : [];
    const plano = Array.isArray(planRows) ? planRows[0] : null;
    if (!plano) {
      return res.status(404).json({ error: "Plano não encontrado ou inativo." });
    }

    const isAnual = periodo === "anual";
    const valor = isAnual
      ? roundMoney(Number(plano.preco_mensal) * 10)
      : roundMoney(plano.preco_mensal);
    const diasCiclo = isAnual ? 365 : (plano.dias_ciclo || 30);
    const planoNomeFatura = isAnual ? `${plano.nome} (Anual — 2 meses grátis)` : plano.nome;

    const invoicePayload = {
      loja_id: auth.loja.id,
      plano_codigo: plano.codigo,
      plano_nome: planoNomeFatura,
      valor,
      dias_ciclo: diasCiclo,
      periodo,
      status: "pendente"
    };

    let insertRes = await fetch(`${auth.supabaseUrl}/rest/v1/assinaturas_pagamentos`, {
      method: "POST",
      headers: buildSupabaseHeaders(auth.serviceKey, true),
      body: JSON.stringify(invoicePayload)
    });

    if (!insertRes.ok) {
      const errTxt = await insertRes.text().catch(() => "");
      const missingPeriodoColumn =
        /periodo|PGRST204|42703/i.test(errTxt);
      if (missingPeriodoColumn) {
        const legacyPayload = { ...invoicePayload };
        delete legacyPayload.periodo;
        insertRes = await fetch(`${auth.supabaseUrl}/rest/v1/assinaturas_pagamentos`, {
          method: "POST",
          headers: buildSupabaseHeaders(auth.serviceKey, true),
          body: JSON.stringify(legacyPayload)
        });
      } else {
        throw new Error(`Erro ao registrar fatura (${insertRes.status}): ${errTxt}`);
      }
    }

    if (!insertRes.ok) {
      const txt = await insertRes.text().catch(() => "");
      throw new Error(`Erro ao registrar fatura (${insertRes.status}): ${txt}`);
    }

    const fatRows = await insertRes.json();
    const fatura = Array.isArray(fatRows) ? fatRows[0] : null;
    if (!fatura) throw new Error("Fatura não retornou registro após criação.");

    const origin = getRequestOrigin(req) || getSafeBaseUrl(req) || "https://localhost";
    const webhookBase = getSafeBaseUrl(req) || origin;
    const isHttps = origin.startsWith("https://");

    const backBase = `${origin}/admin?fatura=${encodeURIComponent(fatura.id)}&loja=${encodeURIComponent(auth.loja.slug)}`;
    const prefPayload = {
      items: [
        {
          id: `${plano.codigo}-${periodo}`,
          title: `${planoNomeFatura} — ${auth.loja.nome} (${diasCiclo} dias)`,
          quantity: 1,
          currency_id: "BRL",
          unit_price: valor
        }
      ],
      payer: {
        email: auth.user.email
      },
      external_reference: `saas:${fatura.id}`,
      statement_descriptor: "PETDELIVERY SAAS",
      notification_url: `${webhookBase}/api/webhook-saas-mp`,
      back_urls: {
        success: `${backBase}&assinatura=sucesso`,
        pending: `${backBase}&assinatura=pendente`,
        failure: `${backBase}&assinatura=erro`
      }
    };

    if (isHttps) {
      prefPayload.auto_return = "approved";
    }

    const mpPrefRes = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${saasMpToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(prefPayload)
    });

    const prefData = await mpPrefRes.json();
    if (!mpPrefRes.ok || !prefData?.init_point) {
      console.error("Erro MP Checkout Pro SaaS:", prefData);
      return res.status(mpPrefRes.status || 400).json({
        error: prefData?.message || "Não foi possível gerar o link de pagamento no Mercado Pago."
      });
    }

    await fetch(
      `${auth.supabaseUrl}/rest/v1/assinaturas_pagamentos?id=eq.${encodeURIComponent(fatura.id)}`,
      {
        method: "PATCH",
        headers: buildSupabaseHeaders(auth.serviceKey, false),
        body: JSON.stringify({
          mp_preference_id: String(prefData.id || ""),
          checkout_url: prefData.init_point
        })
      }
    );

    return res.status(201).json({
      ok: true,
      fatura_id: fatura.id,
      checkout_url: prefData.init_point,
      valor,
      periodo,
      dias_ciclo: diasCiclo
    });
  } catch (err) {
    console.error("Erro em /api/saas-checkout:", err);
    return res.status(500).json({ error: err?.message || "Erro interno ao iniciar assinatura." });
  }
};
