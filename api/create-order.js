// ============================================================================
// SERVERLESS: CRIAÇÃO DE PEDIDO MULTI-TENANT (ENTREGA MOTOBOY / RETIRADA)
// ============================================================================
const {
  isValidUuid,
  normalizeMpToken,
  getSupabaseConfig,
  buildSupabaseHeaders,
  roundMoney,
  formatBRL,
  isValidCPF,
  normalizeProductVariations,
  generateOrderProtocol,
  getTodaySaoPauloIso,
  addDaysToIsoDate,
  getLojaByIdServer,
  calculateTenantLocalShipping,
  validateTenantCouponServer,
  incrementCouponUsageServer,
  decrementTenantProductsStock,
  sendTenantNtfyPush
} = require("./_lib/utils");

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const lojaId = String(body.loja_id || "").trim();

    if (!isValidUuid(lojaId)) {
      return res.status(400).json({ error: "Identificador de loja (loja_id) inválido." });
    }

    const { supabaseUrl, serviceKey } = getSupabaseConfig();

    // Respeita modo de manutenção global configurado em /superadmin
    if (supabaseUrl && serviceKey) {
      try {
        const maintRes = await fetch(
          `${supabaseUrl}/rest/v1/saas_config?id=eq.1&select=manutencao_global,mensagem_manutencao&limit=1`,
          { method: "GET", headers: buildSupabaseHeaders(serviceKey, false) }
        );
        if (maintRes.ok) {
          const maintRows = await maintRes.json();
          const maint = Array.isArray(maintRows) ? maintRows[0] : null;
          if (maint?.manutencao_global === true) {
            return res.status(503).json({
              error:
                maint.mensagem_manutencao ||
                "Plataforma em manutenção programada. Voltamos em instantes!"
            });
          }
        }
      } catch (_) {}
    }

    const loja = await getLojaByIdServer(lojaId);
    if (!loja) {
      return res.status(404).json({ error: "Loja não encontrada ou inativa." });
    }

    if (!loja.aberto) {
      return res.status(400).json({
        error: loja.mensagem_fechado || "Esta loja está fechada no momento para novos pedidos."
      });
    }

    // Validação dos dados do cliente
    const clienteNome = String(body.cliente_nome || "").trim().slice(0, 120);
    const clienteWhatsapp = String(body.cliente_whatsapp || "").trim().slice(0, 30);
    const clienteCpf = String(body.cliente_cpf || "").trim().slice(0, 20);
    const clienteEmail = String(body.cliente_email || "").trim().slice(0, 120);
    const observacoes = String(body.observacoes || "").trim().slice(0, 500);

    if (clienteNome.length < 3) {
      return res.status(400).json({ error: "Informe o nome completo do cliente." });
    }
    if (clienteWhatsapp.replace(/\D/g, "").length < 10) {
      return res.status(400).json({ error: "Informe um WhatsApp válido com DDD." });
    }

    // Validação da forma de pagamento
    const formaPagamento = String(body.forma_pagamento || "mp_online").trim();
    const allowedPayments = new Set(["mp_online", "dinheiro_entrega", "cartao_entrega"]);
    if (!allowedPayments.has(formaPagamento)) {
      return res.status(400).json({ error: "Forma de pagamento inválida." });
    }

    const payOnDelivery = formaPagamento === "dinheiro_entrega" || formaPagamento === "cartao_entrega";
    if (payOnDelivery && !loja.aceita_pagamento_na_entrega) {
      return res.status(400).json({ error: "Esta loja não aceita pagamento na entrega." });
    }
    if (formaPagamento === "mp_online") {
      if (loja.plan_features && loja.plan_features.permite_mp_online === false) {
        return res.status(403).json({
          error: "Pagamento online via Mercado Pago está disponível apenas nos planos Pro e Enterprise."
        });
      }
      const hasMpCreds =
        normalizeMpToken(loja.mp_access_token).length > 10 &&
        String(loja.mp_public_key || "").trim().length > 10;
      if (!hasMpCreds) {
        return res.status(400).json({
          error: "Esta loja não configurou as credenciais do Mercado Pago para pagamento online."
        });
      }
      if (!isValidCPF(clienteCpf)) {
        return res.status(400).json({ error: "CPF inválido para pagamento online." });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clienteEmail)) {
        return res.status(400).json({ error: "E-mail inválido para pagamento online." });
      }
    }

    // Validação do tipo de entrega e endereço local
    const requestedDelivery = String(body.tipo_entrega || "entrega").trim();
    const tipoEntrega =
      requestedDelivery === "retirada" && loja.aceita_retirada ? "retirada" : "entrega";

    let enderecoEntrega = {};
    let matchedBairroRow = null;

    if (tipoEntrega === "entrega") {
      const rawAddr = body.endereco_entrega && typeof body.endereco_entrega === "object"
        ? body.endereco_entrega
        : {};
      const rua = String(rawAddr.rua || "").trim().slice(0, 140);
      const numero = String(rawAddr.numero || "").trim().slice(0, 30);
      let bairro = String(rawAddr.bairro || "").trim().slice(0, 100);
      let bairroId = String(rawAddr.bairro_id || body.bairro_id || "").trim();
      const complemento = String(rawAddr.complemento || "").trim().slice(0, 100);
      const referencia = String(rawAddr.referencia || "").trim().slice(0, 140);
      const cep = String(rawAddr.cep || "").trim().slice(0, 12);

      const useBairros =
        Boolean(loja.plan_features?.permite_taxa_bairros) &&
        loja.modo_taxa_entrega === "bairros";

      if (useBairros && supabaseUrl && serviceKey) {
        const bRes = await fetch(
          `${supabaseUrl}/rest/v1/bairros_entrega?loja_id=eq.${encodeURIComponent(loja.id)}&ativo=eq.true&select=id,nome,taxa,frete_gratis_acima,tempo_estimado`,
          {
            method: "GET",
            headers: buildSupabaseHeaders(serviceKey, false)
          }
        );
        if (bRes.ok) {
          const bairrosAtivos = await bRes.json();
          if (Array.isArray(bairrosAtivos) && bairrosAtivos.length > 0) {
            const norm = (s) =>
              String(s || "")
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .trim()
                .toLowerCase();

            matchedBairroRow =
              (isValidUuid(bairroId) && bairrosAtivos.find((b) => b.id === bairroId)) ||
              bairrosAtivos.find((b) => norm(b.nome) === norm(bairro)) ||
              null;

            if (!matchedBairroRow) {
              return res.status(400).json({
                error: "Selecione um bairro atendido por esta loja para entrega via motoboy."
              });
            }
            bairro = matchedBairroRow.nome;
            bairroId = matchedBairroRow.id;
          }
        }
      }

      if (!rua || !numero || !bairro) {
        return res.status(400).json({
          error: "Preencha Rua, Número e Bairro para entrega via motoboy."
        });
      }
      enderecoEntrega = {
        cep,
        rua,
        numero,
        bairro,
        ...(isValidUuid(bairroId) ? { bairro_id: bairroId } : {}),
        complemento,
        referencia
      };
    }

    // Validação dos itens consultando preço e estoque reais no Supabase
    const requestedItems = Array.isArray(body.itens) ? body.itens : [];
    if (requestedItems.length === 0) {
      return res.status(400).json({ error: "O carrinho está vazio." });
    }

    const productIds = [
      ...new Set(requestedItems.map((i) => String(i?.id || "").trim()).filter(isValidUuid))
    ];
    if (productIds.length === 0) {
      return res.status(400).json({ error: "Nenhum produto válido informado." });
    }

    // Identifica cliente autenticado (opcional) para alimentar seu histórico
    let clienteUserId = null;
    const authHeader = String(req.headers?.authorization || "").trim();
    const bearerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (bearerToken && supabaseUrl && serviceKey) {
      try {
        const uRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
          headers: { apikey: serviceKey, Authorization: `Bearer ${bearerToken}` }
        });
        if (uRes.ok) {
          const u = await uRes.json();
          if (isValidUuid(u?.id)) clienteUserId = u.id;
        }
      } catch (_) {}
    }

    const prodRes = await fetch(
      `${supabaseUrl}/rest/v1/produtos?loja_id=eq.${encodeURIComponent(loja.id)}&ativo=eq.true&id=in.(${productIds.join(",")})&select=id,nome,preco,preco_promocional,estoque,variacoes,dias_recompra`,
      {
        method: "GET",
        headers: buildSupabaseHeaders(serviceKey, false)
      }
    );

    if (!prodRes.ok) {
      throw new Error("Erro ao validar produtos no banco de dados.");
    }

    const dbProducts = await prodRes.json();
    const productMap = new Map((dbProducts || []).map((p) => [String(p.id), p]));

    let subtotal = 0;
    let maxRepurchaseDays = 0;
    const validatedItems = [];

    for (const reqItem of requestedItems) {
      const pid = String(reqItem?.id || "").trim();
      const prod = productMap.get(pid);
      if (!prod) {
        return res.status(400).json({ error: "Um dos produtos do carrinho não está mais disponível nesta loja." });
      }
      const prodRepDays = parseInt(prod.dias_recompra || 0, 10);
      if (Number.isInteger(prodRepDays) && prodRepDays > maxRepurchaseDays) {
        maxRepurchaseDays = prodRepDays;
      }

      const qty = parseInt(reqItem?.quantidade || 1, 10);
      if (!Number.isInteger(qty) || qty <= 0) {
        return res.status(400).json({ error: `Quantidade inválida para ${prod.nome}.` });
      }

      const vars = normalizeProductVariations(prod.variacoes);
      const varLabel = String(reqItem?.variacao_label || "").trim();

      let unitPrice = 0;
      let availableStock = 0;
      let resolvedVarLabel = "";

      if (vars.length > 0) {
        const selected = vars.find((v) => v.label.toLowerCase() === varLabel.toLowerCase()) || vars[0];
        unitPrice = selected.preco;
        availableStock = selected.estoque;
        resolvedVarLabel = selected.label;
      } else {
        const promo = Number(prod.preco_promocional);
        const regular = Number(prod.preco || 0);
        unitPrice = Number.isFinite(promo) && promo > 0 && promo < regular ? promo : regular;
        availableStock = Math.max(0, Number(prod.estoque || 0));
      }

      if (qty > availableStock) {
        return res.status(400).json({
          error: `Estoque insuficiente para "${prod.nome}"${resolvedVarLabel ? ` (${resolvedVarLabel})` : ""}. Disponível: ${availableStock}.`
        });
      }

      const itemSubtotal = roundMoney(unitPrice * qty);
      subtotal = roundMoney(subtotal + itemSubtotal);

      validatedItems.push({
        produto_id: prod.id,
        produto_nome: prod.nome,
        variacao_label: resolvedVarLabel,
        quantidade: qty,
        preco_unitario: roundMoney(unitPrice),
        subtotal: itemSubtotal
      });
    }

    // Validação de Pedido Mínimo no back-end
    const pedidoMinimo = Math.max(0, roundMoney(loja.pedido_minimo || 0));
    if (pedidoMinimo > 0 && subtotal < pedidoMinimo) {
      return res.status(400).json({
        error: `O pedido mínimo desta loja é ${formatBRL(pedidoMinimo)}.`
      });
    }

    // Cálculo de entrega local no back-end (fixa ou por bairro)
    const shippingCalc = calculateTenantLocalShipping({
      loja,
      subtotal,
      tipoEntrega,
      bairroRow: matchedBairroRow
    });

    // Validação e aplicação de cupom de desconto no back-end (Pro e Enterprise)
    let cupomAplicado = "";
    let cupomRow = null;
    let desconto = 0;
    const rawCoupon = String(body.cupom_codigo || "").trim();
    if (rawCoupon) {
      const couponCheck = await validateTenantCouponServer({
        loja,
        codigo: rawCoupon,
        subtotal
      });
      if (!couponCheck.valid) {
        return res.status(400).json({ error: couponCheck.error });
      }
      cupomAplicado = couponCheck.codigo;
      cupomRow = couponCheck.cupom;
      desconto = couponCheck.desconto;
    }

    const finalTotal = Math.max(0, roundMoney(subtotal - desconto + shippingCalc.taxaEntrega));
    const proximaRecompraEm =
      maxRepurchaseDays > 0
        ? addDaysToIsoDate(getTodaySaoPauloIso(), maxRepurchaseDays)
        : null;

    let trocoPara = null;
    if (formaPagamento === "dinheiro_entrega" && body.troco_para !== null && body.troco_para !== undefined && body.troco_para !== "") {
      const parsedChange = Number(body.troco_para);
      if (!Number.isFinite(parsedChange) || parsedChange < finalTotal) {
        return res.status(400).json({
          error: `O valor do troco deve ser maior ou igual ao total (${formatBRL(finalTotal)}).`
        });
      }
      trocoPara = roundMoney(parsedChange);
    }

    const protocolo = generateOrderProtocol();
    const initialStatus = payOnDelivery ? "aguardando_preparo" : "pendente";

    // Grava o pedido em public.pedidos vinculado ao loja_id
    const insertOrderRes = await fetch(`${supabaseUrl}/rest/v1/pedidos`, {
      method: "POST",
      headers: buildSupabaseHeaders(serviceKey, true),
      body: JSON.stringify({
        loja_id: loja.id,
        cliente_user_id: clienteUserId,
        protocolo,
        cliente_nome: clienteNome,
        cliente_cpf: clienteCpf,
        cliente_whatsapp: clienteWhatsapp,
        cliente_email: clienteEmail,
        tipo_entrega: shippingCalc.tipoEntrega,
        endereco_entrega: enderecoEntrega,
        taxa_entrega: shippingCalc.taxaEntrega,
        cupom_codigo: cupomAplicado,
        desconto,
        subtotal,
        total: finalTotal,
        forma_pagamento: formaPagamento,
        troco_para: trocoPara,
        observacoes,
        proxima_recompra_em: proximaRecompraEm,
        status: initialStatus,
        itens_resumo: validatedItems
      })
    });

    if (!insertOrderRes.ok) {
      const errTxt = await insertOrderRes.text().catch(() => "");
      throw new Error(`Falha ao gravar pedido (${insertOrderRes.status}): ${errTxt}`);
    }

    const createdRows = await insertOrderRes.json();
    const createdPedido = Array.isArray(createdRows) ? createdRows[0] : null;
    if (!createdPedido) {
      throw new Error("Pedido não retornou registro válido após inserção.");
    }

    // Grava os itens detalhados em public.itens_pedido
    await fetch(`${supabaseUrl}/rest/v1/itens_pedido`, {
      method: "POST",
      headers: buildSupabaseHeaders(serviceKey, false),
      body: JSON.stringify(
        validatedItems.map((it) => ({
          loja_id: loja.id,
          pedido_id: createdPedido.id,
          produto_id: it.produto_id,
          produto_nome: it.produto_nome,
          variacao_label: it.variacao_label,
          quantidade: it.quantidade,
          preco_unitario: it.preco_unitario,
          subtotal: it.subtotal
        }))
      )
    });

    // Incrementa uso do cupom se aplicado
    if (cupomRow) {
      await incrementCouponUsageServer({
        cupomId: cupomRow.id,
        currentUses: cupomRow.usos_atuais
      });
    }

    // Se pagamento na entrega: baixa estoque e envia push ntfy imediatamente
    if (payOnDelivery) {
      await decrementTenantProductsStock({
        lojaId: loja.id,
        itens: validatedItems
      });
      await sendTenantNtfyPush({
        loja,
        pedido: createdPedido,
        statusOverride: "Aguardando Preparo (Pagar na Entrega)"
      });
    }

    return res.status(201).json({
      ok: true,
      pedido_id: createdPedido.id,
      loja_id: loja.id,
      protocolo: createdPedido.protocolo,
      subtotal: createdPedido.subtotal,
      taxa_entrega: createdPedido.taxa_entrega,
      total: createdPedido.total,
      forma_pagamento: createdPedido.forma_pagamento,
      status: createdPedido.status,
      pay_on_delivery: payOnDelivery
    });
  } catch (err) {
    console.error("Erro em /api/create-order:", err);
    return res.status(500).json({
      error: err?.message || "Erro interno ao registrar pedido."
    });
  }
};
