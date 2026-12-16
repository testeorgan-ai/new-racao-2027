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
  function calculateLocalShipping({
    loja,
    subtotal = 0,
    tipoEntrega = "entrega",
    bairro = null,
    bairrosDisponiveis = []
  } = {}) {
    const sub = Math.max(0, roundMoney(subtotal));
    const pedidoMinimo = Math.max(0, roundMoney(loja?.pedido_minimo || 0));
    const taxaFixa = Math.max(0, roundMoney(loja?.taxa_entrega_fixa || 0));
    const rawFreeThreshold = loja?.frete_gratis_acima_de;
    const freteGratisLoja =
      rawFreeThreshold !== null && rawFreeThreshold !== undefined && rawFreeThreshold !== ""
        ? Math.max(0, roundMoney(rawFreeThreshold))
        : null;

    const usaBairros =
      Boolean(loja?.aceita_taxa_bairros) &&
      loja?.modo_taxa_entrega === "bairros" &&
      Array.isArray(bairrosDisponiveis) &&
      bairrosDisponiveis.length > 0;

    let freteGratisAcima = freteGratisLoja;
    let taxaBase = taxaFixa;
    let prazoEfetivo = loja?.tempo_estimado_entrega || "30 a 50 min";
    let pendingBairro = false;

    if (usaBairros) {
      if (bairro) {
        taxaBase = Math.max(0, roundMoney(bairro.taxa || 0));
        if (
          bairro.frete_gratis_acima !== null &&
          bairro.frete_gratis_acima !== undefined &&
          bairro.frete_gratis_acima !== ""
        ) {
          freteGratisAcima = Math.max(0, roundMoney(bairro.frete_gratis_acima));
        }
        if (String(bairro.tempo_estimado || "").trim()) {
          prazoEfetivo = String(bairro.tempo_estimado).trim();
        }
      } else {
        const minTaxa = Math.min(...bairrosDisponiveis.map((b) => Math.max(0, roundMoney(b.taxa || 0))));
        taxaBase = Number.isFinite(minTaxa) ? minTaxa : taxaFixa;
        pendingBairro = true;
      }
    }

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
    } else if (pendingBairro) {
      taxaEntrega = taxaBase;
      freteGratis = false;
      motivo = `Entrega por bairro (a partir de ${window.StoreUtils?.formatBRL(taxaBase) || taxaBase} — selecione no checkout)`;
    } else if (freteGratisAcima !== null && sub >= freteGratisAcima) {
      taxaEntrega = 0;
      freteGratis = true;
      motivo = `Frete grátis liberado para compras a partir de ${window.StoreUtils?.formatBRL(freteGratisAcima) || freteGratisAcima}`;
    } else {
      taxaEntrega = taxaBase;
      freteGratis = taxaBase === 0;
      motivo =
        taxaBase === 0
          ? bairro
            ? `Entrega grátis para ${bairro.nome}`
            : "Entrega grátis pela loja"
          : bairro
            ? `Motoboy (${bairro.nome} • ${prazoEfetivo})`
            : `Entrega local via motoboy (${prazoEfetivo})`;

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
      usaBairros,
      pendingBairro,
      bairroSelecionado: usaBairros ? bairro : null,
      prazoTexto:
        modoEfetivo === "retirada"
          ? "Retirar após confirmação do preparo"
          : prazoEfetivo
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
