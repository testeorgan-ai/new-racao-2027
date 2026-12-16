// ============================================================================
// SERVERLESS: WEBHOOK MERCADO PAGO MULTI-LOJISTA (?loja_id=XXX)
// ============================================================================
const {
  isValidUuid,
  normalizeMpToken,
  getLojaByIdServer,
  getPedidoByProtocoloServer,
  getPedidoByMpPaymentIdServer,
  updatePedidoMpInfoServer,
  markTenantOrderPaidAndDecrementStock,
  verifyMpWebhookSignature
} = require("./_lib/utils");

module.exports = async (req, res) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Método não permitido." });
  }

  try {
    const body =
      req.method === "POST"
        ? typeof req.body === "string"
          ? JSON.parse(req.body || "{}")
          : req.body || {}
        : {};

    const lojaId = String(req.query?.loja_id || "").trim();
    if (!isValidUuid(lojaId)) {
      return res.status(400).json({ error: "Parâmetro loja_id ausente ou inválido na notification_url." });
    }

    const loja = await getLojaByIdServer(lojaId);
    if (!loja) {
      return res.status(404).json({ error: "Loja não encontrada." });
    }

    // Validação HMAC caso a loja ou plataforma possua webhook secret configurado
    const sigCheck = verifyMpWebhookSignature({
      req,
      webhookSecret: loja.mp_webhook_secret || process.env.MP_WEBHOOK_SECRET
    });
    if (sigCheck.checked && !sigCheck.valid) {
      return res.status(401).json({ error: "Assinatura x-signature inválida." });
    }

    const topic = String(body.type || req.query?.topic || req.query?.type || "").toLowerCase();
    const paymentId = String(
      body?.data?.id || req.query?.["data.id"] || req.query?.id || ""
    ).trim();

    if (!paymentId || (topic && topic !== "payment")) {
      return res.status(200).json({ received: true, ignored: true });
    }

    const mpToken = normalizeMpToken(loja.mp_access_token);
    if (!mpToken) {
      return res.status(400).json({ error: "Loja sem Access Token do Mercado Pago configurado." });
    }

    // Consulta o status real diretamente na API do Mercado Pago usando o token da loja
    const mpRes = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${mpToken}`
        }
      }
    );

    if (!mpRes.ok) {
      return res.status(200).json({ received: true, paymentLookupStatus: mpRes.status });
    }

    const mpData = await mpRes.json();
    const extParts = String(mpData.external_reference || "").split(":");
    const extLojaId = extParts[0];
    const extProtocolo = extParts[1] || "";

    if (extLojaId && isValidUuid(extLojaId) && extLojaId !== loja.id) {
      return res.status(403).json({ error: "Pagamento não pertence a esta loja." });
    }

    let pedido = null;
    if (extProtocolo) {
      pedido = await getPedidoByProtocoloServer({
        lojaId: loja.id,
        protocolo: extProtocolo
      });
    }
    if (!pedido) {
      pedido = await getPedidoByMpPaymentIdServer({
        lojaId: loja.id,
        mpPaymentId: mpData.id
      });
    }

    if (!pedido) {
      return res.status(200).json({ received: true, orderFound: false });
    }

    await updatePedidoMpInfoServer({
      lojaId: loja.id,
      pedidoId: pedido.id,
      mpPaymentId: mpData.id,
      mpStatus: mpData.status
    });

    if (mpData.status === "approved") {
      await markTenantOrderPaidAndDecrementStock({
        loja,
        pedido,
        mpStatus: mpData.status,
        mpPaymentId: mpData.id
      });
    }

    return res.status(200).json({
      received: true,
      loja_id: loja.id,
      protocolo: pedido.protocolo,
      mp_status: mpData.status
    });
  } catch (err) {
    console.error("Erro em /api/webhook-mp:", err);
    return res.status(500).json({ error: "Erro interno ao processar webhook." });
  }
};
