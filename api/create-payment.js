// ============================================================================
// SERVERLESS: PAGAMENTO MERCADO PAGO MULTI-LOJISTA (PIX E CARTÃO)
// ============================================================================
const {
  isValidUuid,
  normalizeMpToken,
  roundMoney,
  splitFullName,
  getSafeBaseUrl,
  getLojaByIdServer,
  getPedidoByProtocoloServer,
  updatePedidoMpInfoServer,
  markTenantOrderPaidAndDecrementStock
} = require("./_lib/utils");

module.exports = async (req, res) => {
  try {
    // ------------------------------------------------------------------------
    // GET: CONSULTA STATUS DO PAGAMENTO (POLLING PIX OU SINCRONIZAÇÃO ADMIN)
    // ------------------------------------------------------------------------
    if (req.method === "GET") {
      const lojaId = String(req.query?.loja_id || "").trim();
      const paymentId = String(req.query?.paymentId || "").trim();
      const protocolo = String(req.query?.protocolo || "").trim();

      if (!isValidUuid(lojaId) || !paymentId) {
        return res.status(400).json({ error: "Parâmetros loja_id e paymentId são obrigatórios." });
      }

      const loja = await getLojaByIdServer(lojaId);
      if (!loja) {
        return res.status(404).json({ error: "Loja não encontrada." });
      }

      const mpToken = normalizeMpToken(loja.mp_access_token);
      if (!mpToken) {
        return res.status(400).json({ error: "Loja sem Access Token do Mercado Pago configurado." });
      }

      const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${mpToken}`
        }
      });

      const mpData = await mpRes.json();
      if (!mpRes.ok) {
        return res.status(mpRes.status).json({
          error: mpData?.message || "Erro ao consultar pagamento no Mercado Pago."
        });
      }

      const targetProtocolo =
        protocolo || String(mpData.external_reference || "").split(":")[1] || "";

      if (targetProtocolo) {
        const pedido = await getPedidoByProtocoloServer({
          lojaId: loja.id,
          protocolo: targetProtocolo
        });

        if (pedido) {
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
        }
      }

      return res.status(200).json({
        payment_id: mpData.id,
        status: mpData.status,
        status_detail: mpData.status_detail
      });
    }

    // ------------------------------------------------------------------------
    // POST: CRIA COBRANÇA NA CONTA MERCADO PAGO ESPECÍFICA DA LOJA
    // ------------------------------------------------------------------------
    if (req.method !== "POST") {
      return res.status(405).json({ error: "Método não permitido." });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const lojaId = String(body.loja_id || "").trim();
    const protocolo = String(body.protocolo || "").trim();
    const formData = body.formData || {};
    const deviceId = String(body.deviceId || "").trim();

    if (!isValidUuid(lojaId) || !protocolo) {
      return res.status(400).json({ error: "Informe loja_id e protocolo válidos." });
    }

    const loja = await getLojaByIdServer(lojaId);
    if (!loja) {
      return res.status(404).json({ error: "Loja não encontrada ou inativa." });
    }

    if (loja.plan_features && loja.plan_features.permite_mp_online === false) {
      return res.status(403).json({
        error: "Pagamento online via Mercado Pago está disponível apenas nos planos Pro e Enterprise."
      });
    }

    const mpToken = normalizeMpToken(loja.mp_access_token);
    if (mpToken.length < 10) {
      return res.status(400).json({
        error: "Esta loja não possui Access Token do Mercado Pago configurado."
      });
    }

    const pedido = await getPedidoByProtocoloServer({ lojaId: loja.id, protocolo });
    if (!pedido) {
      return res.status(404).json({ error: "Pedido não encontrado para esta loja." });
    }

    if (pedido.status === "pago") {
      return res.status(200).json({
        payment_id: pedido.mp_payment_id,
        status: "approved",
        status_detail: "accredited"
      });
    }

    const baseUrl = getSafeBaseUrl(req);
    const notificationUrl = baseUrl
      ? `${baseUrl}/api/webhook-mp?loja_id=${encodeURIComponent(loja.id)}`
      : undefined;

    const { firstName, lastName } = splitFullName(pedido.cliente_nome);
    const cpfDigits = String(pedido.cliente_cpf || formData?.payer?.identification?.number || "").replace(/\D/g, "");
    const paymentMethodId = String(formData.payment_method_id || formData.paymentMethodId || "pix").trim();
    const payerEmail = String(
      formData?.payer?.email || pedido.cliente_email || "cliente@petdelivery.com.br"
    ).trim();

    const mpPayload = {
      transaction_amount: roundMoney(pedido.total),
      description: `Pedido ${pedido.protocolo} — ${loja.nome}`,
      payment_method_id: paymentMethodId,
      external_reference: `${loja.id}:${pedido.protocolo}`,
      payer: {
        email: payerEmail,
        first_name: firstName,
        last_name: lastName
      }
    };

    if (cpfDigits.length === 11) {
      mpPayload.payer.identification = {
        type: "CPF",
        number: cpfDigits
      };
    }

    if (notificationUrl) {
      mpPayload.notification_url = notificationUrl;
    }

    if (formData.token) {
      mpPayload.token = formData.token;
      mpPayload.installments = Math.max(1, parseInt(formData.installments || 1, 10));
      if (formData.issuer_id) {
        mpPayload.issuer_id = String(formData.issuer_id);
      }
    }

    const headers = {
      Authorization: `Bearer ${mpToken}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": `${loja.id}-${pedido.protocolo}-${paymentMethodId}-${Date.now()}`
    };
    if (deviceId) {
      headers["X-meli-session-id"] = deviceId;
    }

    const mpRes = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers,
      body: JSON.stringify(mpPayload)
    });

    const mpData = await mpRes.json();
    if (!mpRes.ok) {
      console.error("Erro Mercado Pago create-payment:", mpData);
      return res.status(mpRes.status || 400).json({
        error:
          mpData?.message ||
          mpData?.cause?.[0]?.description ||
          "Falha ao processar pagamento no Mercado Pago."
      });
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

    const txData = mpData?.point_of_interaction?.transaction_data || {};

    return res.status(200).json({
      payment_id: mpData.id,
      status: mpData.status,
      status_detail: mpData.status_detail,
      pix: txData.qr_code
        ? {
            qr_code: txData.qr_code,
            qr_code_base64: txData.qr_code_base64 || "",
            ticket_url: txData.ticket_url || ""
          }
        : null
    });
  } catch (err) {
    console.error("Erro em /api/create-payment:", err);
    return res.status(500).json({
      error: err?.message || "Erro interno ao processar pagamento."
    });
  }
};
