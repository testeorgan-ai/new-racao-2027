// ============================================================================
// SERVERLESS: WEBHOOK MERCADO PAGO DAS ASSINATURAS DO SAAS
// ============================================================================
const {
  getCleanSaasMpToken,
  verifyMpWebhookSignature,
  activateSaasInvoiceAndExtendStore
} = require("./_lib/utils");

module.exports = async (req, res) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Método não permitido." });
  }

  try {
    const sigCheck = verifyMpWebhookSignature({
      req,
      webhookSecret: process.env.SAAS_MP_WEBHOOK_SECRET
    });
    if (sigCheck.checked && !sigCheck.valid) {
      return res.status(401).json({ error: "Assinatura x-signature inválida." });
    }

    const body =
      req.method === "POST"
        ? typeof req.body === "string"
          ? JSON.parse(req.body || "{}")
          : req.body || {}
        : {};

    const topic = String(body.type || req.query?.topic || req.query?.type || "").toLowerCase();
    const paymentId = String(
      body?.data?.id || req.query?.["data.id"] || req.query?.id || ""
    ).trim();

    if (!paymentId || (topic && topic !== "payment")) {
      return res.status(200).json({ received: true, ignored: true });
    }

    const saasMpToken = getCleanSaasMpToken();
    if (!saasMpToken) {
      return res.status(500).json({ error: "SAAS_MP_ACCESS_TOKEN não configurado." });
    }

    const mpRes = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${saasMpToken}`
        }
      }
    );

    if (!mpRes.ok) {
      return res.status(200).json({ received: true, paymentLookupStatus: mpRes.status });
    }

    const mpData = await mpRes.json();
    const extRef = String(mpData.external_reference || "");
    if (!extRef.startsWith("saas:")) {
      return res.status(200).json({ received: true, ignored: "non_saas_reference" });
    }

    const faturaId = extRef.slice(5).trim();
    if (mpData.status === "approved") {
      const result = await activateSaasInvoiceAndExtendStore({
        faturaId,
        mpPaymentId: mpData.id,
        mpStatus: mpData.status
      });
      return res.status(200).json({
        received: true,
        fatura_id: faturaId,
        mp_status: mpData.status,
        ...result
      });
    }

    return res.status(200).json({
      received: true,
      fatura_id: faturaId,
      mp_status: mpData.status
    });
  } catch (err) {
    console.error("Erro em /api/webhook-saas-mp:", err);
    return res.status(500).json({ error: "Erro interno ao processar webhook SaaS." });
  }
};
