// ============================================================================
// SERVERLESS: VALIDAÇÃO DE CUPOM DE DESCONTO POR LOJA (/api/validate-coupon)
// ============================================================================
const {
  isValidUuid,
  getLojaByIdServer,
  validateTenantCouponServer
} = require("./_lib/utils");

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const lojaId = String(body.loja_id || "").trim();
    const codigo = String(body.codigo || "").trim();
    const subtotal = Number(body.subtotal || 0);

    if (!isValidUuid(lojaId)) {
      return res.status(400).json({ error: "loja_id inválido." });
    }

    const loja = await getLojaByIdServer(lojaId);
    if (!loja) {
      return res.status(404).json({ error: "Loja não encontrada ou inativa." });
    }

    const check = await validateTenantCouponServer({ loja, codigo, subtotal });
    if (!check.valid) {
      return res.status(400).json({ valid: false, error: check.error });
    }

    return res.status(200).json({
      valid: true,
      codigo: check.codigo,
      tipo: check.tipo,
      valor: check.valor,
      valor_minimo: Number(check.cupom?.valor_minimo || 0),
      desconto: check.desconto
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Erro ao validar cupom." });
  }
};
