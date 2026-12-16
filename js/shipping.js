// ============================================================================
// MÓDULO DE ENTREGA LOCAL (MOTOBOY PRÓPRIO + RETIRADA NA LOJA)
// ============================================================================
// Responsável por calcular a taxa de entrega fixa configurada pela loja no
// Supabase, aplicar frete grátis automático ao atingir `frete_gratis_acima_de`,
// validar `pedido_minimo` e auxiliar no preenchimento de endereço via ViaCEP.
// ============================================================================
(function () {
  function roundMoney(value) {
    return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
  }

  /**
   * Calcula frete local e regras de pedido mínimo de acordo com os dados da loja.
   */
  function calculateLocalShipping({ loja, subtotal = 0, tipoEntrega = "entrega" } = {}) {
    const sub = Math.max(0, roundMoney(subtotal));
    const pedidoMinimo = Math.max(0, roundMoney(loja?.pedido_minimo || 0));
    const taxaFixa = Math.max(0, roundMoney(loja?.taxa_entrega_fixa || 0));
    const rawFreeThreshold = loja?.frete_gratis_acima_de;
    const freteGratisAcima =
      rawFreeThreshold !== null && rawFreeThreshold !== undefined && rawFreeThreshold !== ""
        ? Math.max(0, roundMoney(rawFreeThreshold))
        : null;

    const permiteRetirada = Boolean(loja?.aceita_retirada);
    const modoEfetivo = tipoEntrega === "retirada" && permiteRetirada ? "retirada" : "entrega";

    let taxaEntrega = 0;
    let freteGratis = false;
    let motivo = "";
    let faltaFreteGratis = 0;

    if (modoEfetivo === "retirada") {
      taxaEntrega = 0;
      freteGratis = true;
      motivo = "Retirada grátis no balcão da loja";
    } else if (freteGratisAcima !== null && sub >= freteGratisAcima) {
      taxaEntrega = 0;
      freteGratis = true;
      motivo = `Frete grátis liberado para compras a partir de ${window.StoreUtils?.formatBRL(freteGratisAcima) || freteGratisAcima}`;
    } else {
      taxaEntrega = taxaFixa;
      freteGratis = taxaFixa === 0;
      motivo =
        taxaFixa === 0
          ? "Entrega grátis pela loja"
          : `Entrega local via motoboy (${loja?.tempo_estimado_entrega || "30 a 50 min"})`;

      if (freteGratisAcima !== null && sub < freteGratisAcima) {
        faltaFreteGratis = roundMoney(freteGratisAcima - sub);
      }
    }

    const faltaPedidoMinimo = pedidoMinimo > 0 && sub < pedidoMinimo ? roundMoney(pedidoMinimo - sub) : 0;
    const atingiuPedidoMinimo = faltaPedidoMinimo <= 0;
    const total = roundMoney(sub + taxaEntrega);

    return {
      tipoEntrega: modoEfetivo,
      subtotal: sub,
      taxaEntrega,
      total,
      freteGratis,
      motivo,
      pedidoMinimo,
      atingiuPedidoMinimo,
      faltaPedidoMinimo,
      freteGratisAcima,
      faltaFreteGratis,
      prazoTexto:
        modoEfetivo === "retirada"
          ? "Retirar após confirmação do preparo"
          : loja?.tempo_estimado_entrega || "30 a 50 min"
    };
  }

  /**
   * Busca endereço opcional pelo CEP (ViaCEP) apenas para agilizar o preenchimento
   * de Rua e Bairro pelo cliente no checkout local.
   */
  async function lookupAddressByCep(rawCep) {
    const cepDigits = String(rawCep || "").replace(/\D/g, "");
    if (cepDigits.length !== 8) return null;

    try {
      const data = await window.StoreUtils.fetchJSON(
        `https://viacep.com.br/ws/${cepDigits}/json/`,
        { method: "GET" },
        5000
      );
      if (!data || data.erro) return null;
      return {
        rua: String(data.logradouro || "").trim(),
        bairro: String(data.bairro || "").trim(),
        cidade: String(data.localidade || "").trim(),
        uf: String(data.uf || "").trim().toUpperCase()
      };
    } catch (_) {
      return null;
    }
  }

  window.StoreShipping = Object.freeze({
    calculateLocalShipping,
    lookupAddressByCep
  });
})();
