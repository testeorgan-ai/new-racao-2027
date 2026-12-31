// ============================================================================
// VITRINE E CHECKOUT MULTI-TENANT — CASAS DE RAÇÃO & PET SHOPS (ZERO-BUILD)
// ============================================================================
(function () {
  const {
    DEFAULT_PET_CATEGORIES,
    formatBRL,
    escapeHTML,
    isSafeImageUrl,
    isValidCPF,
    maskCPF,
    maskPhone,
    maskCEP,
    formatWhatsAppDisplay,
    buildStoreWhatsAppUrl,
    debounce,
    copyToClipboard,
    fetchJSON,
    normalizeProductVariations,
    normalizePetAttributes,
    formatPetAttributeBadges
  } = window.StoreUtils;

  const { showToast } = { showToast: window.storeToast };
  const StoreContext = window.StoreContext;
  const StoreShipping = window.StoreShipping;

  // Estado da loja e da vitrine
  let currentLoja = null;
  let allProducts = [];
  let storeCategories = [];
  let filteredProducts = [];
  let activeCategory = "Todos";
  let activeSpecialFilter = "";
  let searchQuery = "";
  let sortMode = "featured";

  // Estado do carrinho & checkout
  const OUT_OF_AREA_VALUE = "__fora_area__";
  let cart = [];
  let deliveryMode = "entrega";
  let storeNeighborhoods = [];
  let selectedBairroId = "";
  let outOfAreaDetectedName = "";
  let checkoutPaymentMethod = "mp_online";
  let activeProtocolo = null;
  let appliedCoupon = null;
  let customerSession = null;
  let customerRegisterMode = false;
  let customerRecoveryMode = false;
  let lastCreatedCustomerWhatsapp = "";
  let paymentBrickController = null;
  let pixPollingTimer = null;
  let isProcessingOrder = false;

  // Referências DOM principais
  const dom = {};

  function cacheDOM() {
    const ids = [
      "storeMainApp",
      "storeNotFoundView",
      "storeSlugFinderForm",
      "storeSlugFinderInput",
      "topTrustBar",
      "trustBarText1",
      "trustBarText2",
      "trustBarText3",
      "storeClosedBanner",
      "storeClosedBannerText",
      "brandLogoLink",
      "brandLogoImg",
      "logoFallback",
      "logoFallbackIcon",
      "logoFallbackTitle",
      "logoFallbackSub",
      "searchInput",
      "openCartBtn",
      "cartBadge",
      "categoryNav",
      "heroPill",
      "storeHoursStatusBadge",
      "heroTitle",
      "heroSubtitle",
      "heroDeliveryRule",
      "heroMinOrderRule",
      "heroPaymentRule",
      "storeConcreteInfoStrip",
      "storeTrustSeals",
      "visualCategoriesWrap",
      "visualCategoriesRow",
      "storeCarouselsSection",
      "storeCarouselsContainer",
      "repeatOrderBar",
      "repeatOrderSummary",
      "btnRepeatOrderTop",
      "repeatOrderCartWrap",
      "btnRepeatOrderCart",
      "catalogHeading",
      "resultsCount",
      "sortSelect",
      "productsGrid",
      "emptyState",
      "btnResetFilters",
      "benefitsGrid",
      "footerBrand",
      "footerTagline",
      "footerAboutText",
      "footerAddressText",
      "footerHoursText",
      "footerWhatsappRow",
      "footerWhatsappLink",
      "footerInstagramRow",
      "footerInstagramLink",
      "footerPaymentText",
      "footerCopyright",
      "productModal",
      "closeProductModal",
      "productModalBody",
      "cartOverlay",
      "cartDrawer",
      "closeCartBtn",
      "cartItemsContainer",
      "deliveryModeToggle",
      "pickupToggleLabel",
      "localDeliveryFeedback",
      "pickupInfoBox",
      "pickupAddressText",
      "minOrderWarningBox",
      "subtotalValue",
      "shippingValue",
      "totalValue",
      "btnGoCheckout",
      "checkoutModal",
      "closeCheckoutModal",
      "checkoutStep1",
      "checkoutStep1Title",
      "checkoutStep1Desc",
      "checkoutForm",
      "custName",
      "custCpfLabel",
      "custCpf",
      "custWhatsapp",
      "custEmailLabel",
      "custEmail",
      "checkoutPickupNotice",
      "checkoutPickupSubtext",
      "checkoutAddressFields",
      "checkoutCep",
      "checkoutStreet",
      "checkoutNumber",
      "checkoutNeighborhoodInputWrap",
      "checkoutNeighborhood",
      "checkoutNeighborhoodSelectWrap",
      "checkoutNeighborhoodSelect",
      "checkoutOutOfAreaBox",
      "checkoutOutOfAreaText",
      "btnSwitchToPickupCheckout",
      "checkoutComp",
      "checkoutReference",
      "checkoutNotes",
      "checkoutPaymentSection",
      "checkoutPaymentOptions",
      "cashChangeBox",
      "changeForInput",
      "noChangeNeeded",
      "changePreviewText",
      "checkoutCouponBox",
      "checkoutCouponInput",
      "btnApplyCheckoutCoupon",
      "btnRemoveCheckoutCoupon",
      "checkoutCouponFeedback",
      "checkoutSummaryItems",
      "checkoutFinalTotal",
      "btnSubmitOrder",
      "checkoutStep2",
      "checkoutStep2Title",
      "paymentProtocolLabel",
      "checkoutStep2Extra",
      "paymentBrick_container",
      "pixQrView",
      "pixQrImage",
      "pixCopyPasteCode",
      "btnCopyPix",
      "checkoutSuccessView",
      "checkoutSuccessTitle",
      "orderProtocol",
      "checkoutSuccessNote",
      "btnFinishOrder",
      "whatsappFloatBtn",
      "lgpdBanner",
      "btnAcceptLgpd",
      "openCustomerAuthBtn",
      "customerAuthBtnLabel",
      "couponBox",
      "couponInput",
      "btnApplyCoupon",
      "couponFeedback",
      "couponDiscountRow",
      "couponDiscountValue",
      "btnEnableRepurchasePush",
      "customerAuthModal",
      "closeCustomerAuthModal",
      "custAuthTitle",
      "custAuthSubtitle",
      "customerAuthForm",
      "custEmailGroup",
      "custAuthEmail",
      "custPasswordLabel",
      "custAuthPassword",
      "custAuthError",
      "btnCustAuthSubmit",
      "custForgotWrap",
      "btnCustForgotPassword",
      "btnToggleCustAuthMode",
      "customerOrdersModal",
      "closeCustomerOrdersModal",
      "customerOrdersEmail",
      "btnOrdersEnablePush",
      "btnCustomerLogout",
      "customerOrdersList"
    ];
    for (const id of ids) {
      dom[id] = document.getElementById(id);
    }
  }

  // --------------------------------------------------------------------------
  // UTILITÁRIOS DE PREÇO, ESTOQUE E CHAVES POR LOJA
  // --------------------------------------------------------------------------

  function getCartKey() {
    return StoreContext.getScopedStorageKey("cart", currentLoja?.id);
  }

  function getLastOrderKey() {
    return StoreContext.getScopedStorageKey("last_order", currentLoja?.id);
  }

  function getBaseUnitPrice(product) {
    const promo = Number(product?.preco_promocional);
    const regular = Number(product?.preco || 0);
    return Number.isFinite(promo) && promo > 0 && promo < regular ? promo : regular;
  }

  function getProductVariants(product) {
    return normalizeProductVariations(product?.variacoes);
  }

  function getDefaultVariant(product) {
    const vars = getProductVariants(product);
    if (!vars.length) return null;
    return vars.find((v) => v.estoque > 0) || vars[0];
  }

  function getDisplayPriceAndStock(product, variantLabel) {
    const vars = getProductVariants(product);
    if (vars.length > 0) {
      const selected =
        (variantLabel && vars.find((v) => v.label === variantLabel)) ||
        getDefaultVariant(product);
      const totalVarStock = vars.reduce((sum, v) => sum + Number(v.estoque || 0), 0);
      return {
        price: selected.preco,
        stock: selected.estoque,
        totalStock: totalVarStock,
        variant: selected,
        hasVariants: true
      };
    }

    const basePrice = getBaseUnitPrice(product);
    const stock = Math.max(0, Number(product?.estoque || 0));
    return {
      price: basePrice,
      stock,
      totalStock: stock,
      variant: null,
      hasVariants: false
    };
  }

  function getCartItemKey(productId, variantLabel) {
    return `${String(productId)}::${String(variantLabel || "")}`;
  }

  function getCartSubtotal() {
    return cart.reduce((sum, item) => sum + Number(item.preco || 0) * Number(item.quantidade || 1), 0);
  }

  // --------------------------------------------------------------------------
  // RENDERIZAÇÃO DA IDENTIDADE DA LOJA ATIVA
  // --------------------------------------------------------------------------

  function renderStoreBranding() {
    if (!currentLoja) return;
    const loja = currentLoja;

    // Logo no cabeçalho
    if (dom.brandLogoImg && dom.logoFallback) {
      if (isSafeImageUrl(loja.logo_url)) {
        dom.brandLogoImg.src = loja.logo_url;
        dom.brandLogoImg.alt = loja.nome;
        dom.brandLogoImg.classList.remove("hidden");
        dom.brandLogoImg.style.display = "block";
        dom.brandLogoImg.onerror = () => {
          dom.brandLogoImg.style.display = "none";
          dom.logoFallback.style.display = "flex";
        };
        dom.logoFallback.style.display = "none";
      } else {
        dom.brandLogoImg.style.display = "none";
        dom.logoFallback.style.display = "flex";
      }
    }

    if (dom.logoFallbackTitle) dom.logoFallbackTitle.textContent = loja.nome;
    if (dom.logoFallbackSub) {
      dom.logoFallbackSub.textContent = loja.cidade
        ? `CASA DE RAÇÃO • ${loja.cidade.toUpperCase()}`
        : "CASA DE RAÇÃO & DELIVERY";
    }
    if (dom.brandLogoLink) {
      dom.brandLogoLink.href = StoreContext.appendLojaParam("index.html");
    }

    // Barra de confiança superior
    if (dom.trustBarText1) {
      dom.trustBarText1.textContent =
        loja.taxa_entrega_fixa > 0
          ? `Entrega Motoboy (${formatBRL(loja.taxa_entrega_fixa)} • ${loja.tempo_estimado_entrega})`
          : `Entrega Rápida (${loja.tempo_estimado_entrega})`;
    }
    if (dom.trustBarText2) {
      dom.trustBarText2.textContent = loja.frete_gratis_acima_de
        ? `Frete Grátis acima de ${formatBRL(loja.frete_gratis_acima_de)}`
        : loja.aceita_retirada
          ? "Retire Grátis na Loja"
          : "Entrega Direto no Seu Endereço";
    }
    if (dom.trustBarText3) {
      if (loja.aceita_pagamento_online && loja.aceita_pagamento_na_entrega) {
        dom.trustBarText3.textContent = "Pix, Cartão Online ou na Entrega";
      } else if (loja.aceita_pagamento_online) {
        dom.trustBarText3.textContent = "Pix e Cartão Online";
      } else if (loja.aceita_pagamento_na_entrega) {
        dom.trustBarText3.textContent = "Cartão ou Dinheiro na Entrega";
      } else {
        dom.trustBarText3.textContent = "Pagamento a Combinar";
      }
    }

    // Hero
    if (dom.heroPill) {
      dom.heroPill.textContent = loja.cidade
        ? `DELIVERY EM ${loja.cidade.toUpperCase()}`
        : "DELIVERY LOCAL";
    }
    if (dom.storeHoursStatusBadge) {
      const horario = String(loja.horario_funcionamento || "").trim();
      if (horario) {
        dom.storeHoursStatusBadge.textContent = `${loja.aberto ? "● Aberta agora" : "● Fechada"} • ${horario}`;
        dom.storeHoursStatusBadge.classList.remove("hidden", "is-open", "is-closed");
        dom.storeHoursStatusBadge.classList.add(loja.aberto ? "is-open" : "is-closed");
      } else {
        dom.storeHoursStatusBadge.classList.add("hidden");
      }
    }
    if (dom.heroTitle) {
      dom.heroTitle.textContent = loja.nome;
    }
    if (dom.heroSubtitle) {
      dom.heroSubtitle.textContent =
        loja.slogan || "Rações, petiscos, areias higiênicas e cuidados para o seu pet com entrega local.";
    }
    if (dom.heroDeliveryRule) {
      const freteGratisTxt = loja.frete_gratis_acima_de
        ? ` (grátis acima de ${formatBRL(loja.frete_gratis_acima_de)})`
        : "";
      dom.heroDeliveryRule.innerHTML =
        `<strong>Entrega Motoboy:</strong> ${
          loja.taxa_entrega_fixa > 0 ? formatBRL(loja.taxa_entrega_fixa) : "Grátis"
        }${escapeHTML(freteGratisTxt)} • ${escapeHTML(loja.tempo_estimado_entrega)}.`;
    }
    if (dom.heroMinOrderRule) {
      dom.heroMinOrderRule.innerHTML =
        loja.pedido_minimo > 0
          ? `<strong>Pedido mínimo:</strong> ${formatBRL(loja.pedido_minimo)}.`
          : `<strong>Pedido mínimo:</strong> sem pedido mínimo.`;
    }
    if (dom.heroPaymentRule) {
      const pText = [];
      if (loja.aceita_pagamento_online) pText.push("Pix / Cartão Online");
      if (loja.aceita_pagamento_na_entrega) pText.push("Cartão na maquininha ou Dinheiro na entrega");
      dom.heroPaymentRule.innerHTML = `<strong>Pagamento:</strong> ${escapeHTML(pText.join(" ou ") || "A combinar")}.`;
    }

    renderStoreConcreteInfoAndSeals();

    // Banner loja fechada
    if (dom.storeClosedBanner && dom.storeClosedBannerText) {
      if (loja.aberto) {
        dom.storeClosedBanner.classList.add("hidden");
      } else {
        dom.storeClosedBannerText.textContent =
          loja.mensagem_fechado || "Estamos fechados no momento. Voltamos em breve!";
        dom.storeClosedBanner.classList.remove("hidden");
      }
    }

    // Benefícios
    if (dom.benefitsGrid) {
      const paymentBenefitText =
        loja.aceita_pagamento_online && loja.aceita_pagamento_na_entrega
          ? "Pague via Pix ou Cartão online (Mercado Pago) ou direto para o entregador se preferir."
          : loja.aceita_pagamento_online
            ? "Pague com segurança via Pix ou Cartão online pelo Mercado Pago."
            : loja.aceita_pagamento_na_entrega
              ? "Pague na entrega com cartão na maquininha (crédito/débito) ou em dinheiro."
              : "Combine a forma de pagamento diretamente com a nossa equipe.";

      const benefits = [
        {
          icon: "🛵",
          title: "Motoboy Próprio",
          text: `Receba sem sair de casa em ${loja.tempo_estimado_entrega} com taxa local transparente.`
        },
        {
          icon: "🐾",
          title: "Pesos e Granel",
          text: "Escolha o tamanho ideal para seu pet: pacotes fechados, 1kg, 10kg, 15kg ou granel."
        },
        {
          icon: "🏪",
          title: loja.aceita_retirada ? "Retirada Grátis no Balcão" : "Atendimento Próximo",
          text: loja.aceita_retirada
            ? "Prefere passar na loja? Faça o pedido online e retire sem pagar frete."
            : "Pedido acompanhado diretamente pelo WhatsApp da nossa equipe."
        },
        {
          icon: "💳",
          title: "Pagamento Facilitado",
          text: paymentBenefitText
        }
      ];
      dom.benefitsGrid.innerHTML = benefits
        .map(
          (b) => `
          <div class="benefit-card">
            <div class="benefit-icon">${escapeHTML(b.icon)}</div>
            <h3>${escapeHTML(b.title)}</h3>
            <p>${escapeHTML(b.text)}</p>
          </div>`
        )
        .join("");
    }

    // Rodapé & WhatsApp
    if (dom.footerBrand) dom.footerBrand.textContent = loja.nome;
    if (dom.footerTagline) dom.footerTagline.textContent = loja.slogan || "Casa de Ração & Pet Shop";
    if (dom.footerAddressText) {
      const addrParts = [loja.endereco_texto, loja.cidade].filter(Boolean);
      dom.footerAddressText.textContent = addrParts.length ? `Endereço: ${addrParts.join(" — ")}` : "";
    }
    if (dom.footerHoursText) {
      const horario = String(loja.horario_funcionamento || "").trim();
      if (horario) {
        dom.footerHoursText.textContent = `Horário: ${horario}`;
        dom.footerHoursText.classList.remove("hidden");
      } else {
        dom.footerHoursText.classList.add("hidden");
      }
    }
    if (dom.footerPaymentText) {
      if (loja.aceita_pagamento_online && loja.aceita_pagamento_na_entrega) {
        dom.footerPaymentText.textContent =
          "Pague online via Mercado Pago (Pix ou Cartão) ou na entrega (maquininha/dinheiro).";
      } else if (loja.aceita_pagamento_online) {
        dom.footerPaymentText.textContent =
          "Pague online com segurança via Mercado Pago (Pix ou Cartão).";
      } else if (loja.aceita_pagamento_na_entrega) {
        dom.footerPaymentText.textContent =
          "Pague na entrega com cartão na maquininha (crédito/débito) ou em dinheiro.";
      } else {
        dom.footerPaymentText.textContent =
          "Combine a forma de pagamento diretamente com a loja.";
      }
    }
    if (dom.footerCopyright) {
      dom.footerCopyright.textContent = `© ${new Date().getFullYear()} ${loja.nome} — Todos os direitos reservados.`;
    }
    if (dom.pickupAddressText) {
      dom.pickupAddressText.textContent = loja.endereco_texto
        ? `Retire em: ${loja.endereco_texto}${loja.cidade ? ` (${loja.cidade})` : ""}`
        : "Você poderá retirar diretamente no balcão após a confirmação.";
    }

    const waUrl = buildStoreWhatsAppUrl();
    if (dom.whatsappFloatBtn) {
      if (waUrl && waUrl !== "#") {
        dom.whatsappFloatBtn.href = waUrl;
        dom.whatsappFloatBtn.classList.remove("hidden");
      } else {
        dom.whatsappFloatBtn.classList.add("hidden");
      }
    }
    if (dom.footerWhatsappRow && dom.footerWhatsappLink) {
      if (loja.whatsapp) {
        dom.footerWhatsappRow.classList.remove("hidden");
        dom.footerWhatsappLink.href = waUrl;
        dom.footerWhatsappLink.textContent = formatWhatsAppDisplay(loja.whatsapp);
      } else {
        dom.footerWhatsappRow.classList.add("hidden");
      }
    }
    if (dom.footerInstagramRow && dom.footerInstagramLink) {
      if (loja.instagram) {
        dom.footerInstagramRow.classList.remove("hidden");
        const igClean = loja.instagram.replace(/^@/, "");
        dom.footerInstagramLink.href = /^https?:\/\//i.test(loja.instagram)
          ? loja.instagram
          : `https://instagram.com/${encodeURIComponent(igClean)}`;
        dom.footerInstagramLink.textContent = loja.instagram.startsWith("@")
          ? loja.instagram
          : `@${igClean.replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "")}`;
      } else {
        dom.footerInstagramRow.classList.add("hidden");
      }
    }

    // Opção Retirada no Carrinho
    if (dom.pickupToggleLabel) {
      dom.pickupToggleLabel.style.display = loja.aceita_retirada ? "" : "none";
    }
    if (!loja.aceita_retirada) {
      deliveryMode = "entrega";
      const radioEnt = document.querySelector('input[name="deliveryMode"][value="entrega"]');
      if (radioEnt) radioEnt.checked = true;
    }

    // Cupom (Pro / Enterprise) e Notificação Recompra (Enterprise)
    if (dom.couponBox) {
      dom.couponBox.classList.toggle("hidden", !loja.aceita_cupons);
    }
    if (dom.checkoutCouponBox) {
      dom.checkoutCouponBox.classList.toggle("hidden", !loja.aceita_cupons);
    }
    if (dom.btnOrdersEnablePush) {
      dom.btnOrdersEnablePush.classList.toggle("hidden", !loja.aceita_notificacao_recompra);
    }
  }

  // --------------------------------------------------------------------------
  // CARREGAMENTO DE CATEGORIAS E PRODUTOS ISOLADOS POR loja_id
  // --------------------------------------------------------------------------

  async function loadCatalogFromSupabase() {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    try {
      const [catRes, prodRes] = await Promise.all([
        client
          .from("categorias")
          .select("id, nome, slug, ordem")
          .eq("loja_id", currentLoja.id)
          .eq("ativo", true)
          .order("ordem", { ascending: true }),
        client
          .from("produtos")
          .select("*")
          .eq("loja_id", currentLoja.id)
          .eq("ativo", true)
          .order("destaque", { ascending: false })
          .order("created_at", { ascending: false })
      ]);

      if (prodRes.error) throw prodRes.error;

      allProducts = Array.isArray(prodRes.data) ? prodRes.data : [];
      const dbCats = Array.isArray(catRes.data) ? catRes.data.map((c) => c.nome).filter(Boolean) : [];
      const productCats = [...new Set(allProducts.map((p) => String(p.categoria || "").trim()).filter(Boolean))];
      storeCategories = [...new Set([...dbCats, ...productCats])];

      renderCategoryNav();
      renderVisualCategories();
      renderStoreCarousels();
      applyFiltersAndRender();
      refreshCartFromProducts();
      renderRepeatOrderShortcut();
    } catch (err) {
      showToast("Erro ao carregar catálogo", err.message || "Tente atualizar a página.", "error");
      if (dom.resultsCount) dom.resultsCount.textContent = "Não foi possível carregar os produtos.";
    }
  }

  function renderStoreConcreteInfoAndSeals() {
    if (!currentLoja) return;
    const loja = currentLoja;

    if (dom.storeConcreteInfoStrip) {
      const chips = [];
      if (isStoreUsingNeighborhoods()) {
        const minTaxa = Math.min(...storeNeighborhoods.map((b) => Math.max(0, Number(b.taxa || 0))));
        chips.push(
          minTaxa > 0
            ? `🛵 Entrega por bairro a partir de ${formatBRL(minTaxa)}`
            : "🛵 Entrega grátis em bairros atendidos"
        );
      } else {
        chips.push(
          loja.taxa_entrega_fixa > 0
            ? `🛵 Taxa de entrega: ${formatBRL(loja.taxa_entrega_fixa)} (${loja.tempo_estimado_entrega})`
            : `🛵 Entrega Grátis (${loja.tempo_estimado_entrega})`
        );
      }

      chips.push(
        loja.pedido_minimo > 0
          ? `📦 Pedido mínimo: ${formatBRL(loja.pedido_minimo)}`
          : "📦 Sem pedido mínimo"
      );

      if (loja.aceita_retirada) {
        chips.push("🏪 Retirada Grátis na Loja");
      }
      if (loja.frete_gratis_acima_de) {
        chips.push(`🎁 Frete grátis acima de ${formatBRL(loja.frete_gratis_acima_de)}`);
      }

      dom.storeConcreteInfoStrip.innerHTML = chips
        .map((txt) => `<span class="concrete-info-chip">${escapeHTML(txt)}</span>`)
        .join("");
    }

    if (dom.storeTrustSeals) {
      const seals = [
        loja.cidade
          ? `🛵 Entrega rápida em ${loja.cidade} via motoboy`
          : "🛵 Entrega no bairro por motoboy"
      ];

      if (loja.aceita_pagamento_online && loja.aceita_pagamento_na_entrega) {
        seals.push("💳 Pix, Cartão Online ou na Entrega");
      } else if (loja.aceita_pagamento_online) {
        seals.push("💳 Pix e Cartão Online");
      } else if (loja.aceita_pagamento_na_entrega) {
        seals.push("💳 Cartão e Dinheiro na entrega");
      }

      if (loja.endereco_texto || loja.cidade) {
        const addr = [loja.endereco_texto, loja.cidade].filter(Boolean).join(" — ");
        seals.push(`📍 Loja física: ${addr}`);
      }

      dom.storeTrustSeals.innerHTML = seals
        .map((txt) => `<span class="trust-seal-pill">${escapeHTML(txt)}</span>`)
        .join("");
    }
  }

  function getCategoryVisualMeta(catName) {
    const norm = normalizeTextCompare(catName);
    if (norm.includes("cao") || norm.includes("caes") || norm.includes("cachorro")) {
      return { icon: "🐶", shortLabel: "Cachorro" };
    }
    if (norm.includes("gato")) {
      return { icon: "🐱", shortLabel: "Gato" };
    }
    if (norm.includes("granel")) {
      return { icon: "⚖️", shortLabel: "Ração a granel" };
    }
    if (norm.includes("petisco") || norm.includes("sache")) {
      return { icon: "🦴", shortLabel: "Petiscos" };
    }
    if (norm.includes("higiene") || norm.includes("banho") || norm.includes("areia")) {
      return { icon: "🧼", shortLabel: "Higiene" };
    }
    if (norm.includes("acessorio") || norm.includes("brinquedo")) {
      return { icon: "🎾", shortLabel: "Acessórios" };
    }
    if (norm.includes("farmacia") || norm.includes("medicamento")) {
      return { icon: "💊", shortLabel: "Farmácia" };
    }
    if (norm.includes("ave") || norm.includes("roedor")) {
      return { icon: "🐦", shortLabel: "Aves & Roedores" };
    }
    return { icon: "🐾", shortLabel: catName };
  }

  function hasGranelVariation(product) {
    return getProductVariants(product).some((v) =>
      normalizeTextCompare(v.label).includes("granel")
    );
  }

  function renderVisualCategories() {
    if (!dom.visualCategoriesWrap || !dom.visualCategoriesRow) return;
    const cats = storeCategories.length ? storeCategories : [];
    const cards = cats.map((cat) => {
      const meta = getCategoryVisualMeta(cat);
      return {
        icon: meta.icon,
        label: meta.shortLabel,
        category: cat,
        special: ""
      };
    });

    if (allProducts.some(hasGranelVariation) && !cards.some((c) => normalizeTextCompare(c.label).includes("granel"))) {
      cards.splice(Math.min(2, cards.length), 0, {
        icon: "⚖️",
        label: "Ração a granel",
        category: "Todos",
        special: "granel"
      });
    }

    if (cards.length === 0) {
      dom.visualCategoriesWrap.classList.add("hidden");
      return;
    }

    dom.visualCategoriesWrap.classList.remove("hidden");
    dom.visualCategoriesRow.innerHTML = cards
      .map(
        (c) => `
        <button
          type="button"
          class="visual-cat-card"
          data-visual-cat="${escapeHTML(c.category)}"
          data-visual-special="${escapeHTML(c.special)}"
        >
          <span class="visual-cat-icon">${escapeHTML(c.icon)}</span>
          <span class="visual-cat-name">${escapeHTML(c.label)}</span>
        </button>`
      )
      .join("");
  }

  function buildStoreCarouselSections() {
    if (!allProducts.length) return [];
    const sections = [];

    const offers = allProducts.filter((p) => {
      const promo = Number(p.preco_promocional);
      const reg = Number(p.preco || 0);
      return (Number.isFinite(promo) && promo > 0 && promo < reg) || Boolean(p.destaque);
    });
    if (offers.length > 0) {
      sections.push({
        id: "ofertas",
        title: "Ofertas da semana",
        items: offers.slice(0, 12),
        targetCategory: "Todos",
        targetSpecial: "ofertas"
      });
    }

    const dogCat = storeCategories.find((c) => {
      const n = normalizeTextCompare(c);
      return n.includes("cao") || n.includes("caes") || n.includes("cachorro");
    });
    const dogItems = allProducts.filter((p) => {
      const hay = normalizeTextCompare(`${p.categoria} ${p.nome} ${p.atributos?.especie || ""}`);
      return hay.includes("caes") || hay.includes("cao") || hay.includes("cachorro");
    });
    if (dogItems.length > 0) {
      sections.push({
        id: "cachorro",
        title: "Pra cachorro",
        items: dogItems.slice(0, 12),
        targetCategory: dogCat || "Todos",
        targetSpecial: dogCat ? "" : "cachorro"
      });
    }

    const catCat = storeCategories.find((c) => normalizeTextCompare(c).includes("gato"));
    const catItems = allProducts.filter((p) => {
      const hay = normalizeTextCompare(`${p.categoria} ${p.nome} ${p.atributos?.especie || ""}`);
      return hay.includes("gato") || hay.includes("areia");
    });
    if (catItems.length > 0) {
      sections.push({
        id: "gato",
        title: "Pra gato",
        items: catItems.slice(0, 12),
        targetCategory: catCat || "Todos",
        targetSpecial: catCat ? "" : "gato"
      });
    }

    const granelItems = allProducts.filter(hasGranelVariation);
    if (granelItems.length > 0) {
      sections.push({
        id: "granel",
        title: "Ração a granel",
        items: granelItems.slice(0, 12),
        targetCategory: "Todos",
        targetSpecial: "granel"
      });
    } else {
      const careCat = storeCategories.find((c) => {
        const n = normalizeTextCompare(c);
        return n.includes("higiene") || n.includes("petisco") || n.includes("acessorio");
      });
      const careItems = allProducts.filter((p) => {
        const n = normalizeTextCompare(p.categoria);
        return n.includes("higiene") || n.includes("petisco") || n.includes("acessorio");
      });
      if (careItems.length > 0) {
        sections.push({
          id: "cuidados",
          title: "Petiscos, Higiene & Acessórios",
          items: careItems.slice(0, 12),
          targetCategory: careCat || "Todos",
          targetSpecial: ""
        });
      }
    }

    return sections;
  }

  function updateCarouselProgressBar(track) {
    if (!track) return;
    const section = track.closest(".carousel-block");
    const fill = section?.querySelector(".carousel-progress-fill");
    if (!fill) return;
    const maxScroll = Math.max(1, track.scrollWidth - track.clientWidth);
    if (track.scrollWidth <= track.clientWidth + 2) {
      fill.style.width = "100%";
      return;
    }
    const visibleRatio = Math.min(1, track.clientWidth / track.scrollWidth);
    const pct = visibleRatio * 100 + (track.scrollLeft / maxScroll) * ((1 - visibleRatio) * 100);
    fill.style.width = `${Math.min(100, Math.max(18, pct)).toFixed(1)}%`;
  }

  function renderStoreCarousels() {
    if (!dom.storeCarouselsSection || !dom.storeCarouselsContainer) return;
    const sections = buildStoreCarouselSections();
    if (sections.length === 0) {
      dom.storeCarouselsSection.classList.add("hidden");
      dom.storeCarouselsContainer.innerHTML = "";
      return;
    }

    dom.storeCarouselsContainer.innerHTML = sections
      .map(
        (sec) => `
        <div class="carousel-block" data-carousel-id="${escapeHTML(sec.id)}">
          <div class="carousel-head">
            <h2>${escapeHTML(sec.title)}</h2>
            <button
              type="button"
              class="carousel-see-all-btn"
              data-carousel-see-all="${escapeHTML(sec.targetCategory)}"
              data-carousel-special="${escapeHTML(sec.targetSpecial)}"
            >
              Ver todos →
            </button>
          </div>

          <div class="carousel-track-wrap">
            <button type="button" class="carousel-arrow-btn is-prev" data-carousel-arrow="-1" aria-label="Anterior">‹</button>
            <div class="carousel-track">
              ${sec.items.map((p) => buildProductCardHTML(p, { compact: true })).join("")}
            </div>
            <button type="button" class="carousel-arrow-btn is-next" data-carousel-arrow="1" aria-label="Próximo">›</button>
          </div>

          <div class="carousel-progress-track" aria-hidden="true">
            <div class="carousel-progress-fill"></div>
          </div>
        </div>`
      )
      .join("");

    dom.storeCarouselsContainer.querySelectorAll(".carousel-track").forEach((track) => {
      updateCarouselProgressBar(track);
      track.addEventListener("scroll", () => updateCarouselProgressBar(track), { passive: true });
    });

    updateCarouselsVisibility();
  }

  function updateCarouselsVisibility() {
    if (!dom.storeCarouselsSection) return;
    const hasSearch = searchQuery.trim().length > 0;
    const hasFilter = activeCategory !== "Todos" || Boolean(activeSpecialFilter);
    const hasContent = Boolean(dom.storeCarouselsContainer?.children.length);
    const hide = !hasContent || hasSearch || hasFilter;
    dom.storeCarouselsSection.classList.toggle("hidden", hide);
    if (!hide) {
      requestAnimationFrame(() => {
        dom.storeCarouselsContainer?.querySelectorAll(".carousel-track").forEach(updateCarouselProgressBar);
      });
    }
  }

  function renderCategoryNav() {
    if (!dom.categoryNav) return;
    const list = storeCategories.length ? storeCategories : DEFAULT_PET_CATEGORIES;
    const buttons = [
      `<li><button type="button" class="cat-btn ${activeCategory === "Todos" ? "active" : ""}" data-category="Todos">Todos os Produtos</button></li>`,
      ...list.map(
        (cat) =>
          `<li><button type="button" class="cat-btn ${activeCategory === cat ? "active" : ""}" data-category="${escapeHTML(cat)}">${escapeHTML(cat)}</button></li>`
      )
    ];
    dom.categoryNav.innerHTML = buttons.join("");
  }

  function applyFiltersAndRender() {
    const query = searchQuery.trim().toLowerCase();

    filteredProducts = allProducts.filter((p) => {
      const catMatch = activeCategory === "Todos" || String(p.categoria || "").trim() === activeCategory;
      if (!catMatch) return false;

      if (activeSpecialFilter === "ofertas") {
        const promo = Number(p.preco_promocional);
        const reg = Number(p.preco || 0);
        if (!((Number.isFinite(promo) && promo > 0 && promo < reg) || Boolean(p.destaque))) return false;
      } else if (activeSpecialFilter === "granel") {
        if (!hasGranelVariation(p)) return false;
      } else if (activeSpecialFilter === "cachorro") {
        const hay = normalizeTextCompare(`${p.categoria} ${p.nome} ${p.atributos?.especie || ""}`);
        if (!(hay.includes("caes") || hay.includes("cao") || hay.includes("cachorro"))) return false;
      } else if (activeSpecialFilter === "gato") {
        const hay = normalizeTextCompare(`${p.categoria} ${p.nome} ${p.atributos?.especie || ""}`);
        if (!(hay.includes("gato") || hay.includes("areia"))) return false;
      }

      if (!query) return true;

      const attrs = normalizePetAttributes(p.atributos);
      const haystack = [
        p.nome,
        p.descricao,
        p.categoria,
        attrs.marca,
        attrs.especie,
        attrs.idade_pet,
        attrs.porte,
        attrs.sabor
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(query);
    });

    if (sortMode === "price-asc") {
      filteredProducts.sort((a, b) => getDisplayPriceAndStock(a).price - getDisplayPriceAndStock(b).price);
    } else if (sortMode === "price-desc") {
      filteredProducts.sort((a, b) => getDisplayPriceAndStock(b).price - getDisplayPriceAndStock(a).price);
    }

    updateCarouselsVisibility();
    renderProductsGrid();
  }

  function buildProductCardHTML(product, { compact = false } = {}) {
    const info = getDisplayPriceAndStock(product);
    const variants = getProductVariants(product);
    const attrs = normalizePetAttributes(product.atributos);
    const isOut = info.totalStock <= 0;
    const safeImg = isSafeImageUrl(product.imagem_url) ? product.imagem_url : "";
    const regPrice = Number(product.preco || 0);
    const promoPrice = Number(product.preco_promocional);
    const promoActive = !info.hasVariants && Number.isFinite(promoPrice) && promoPrice > 0 && promoPrice < regPrice;
    const discountPct = promoActive && regPrice > 0 ? Math.round(((regPrice - promoPrice) / regPrice) * 100) : 0;

    const attrTags = [attrs.marca, attrs.especie, attrs.idade_pet].filter(Boolean).slice(0, compact ? 2 : 3);

    const variantsHtml = variants.length
      ? `<div class="product-variants-row">
          ${variants
            .map((v) => {
              const selected = info.variant && v.label === info.variant.label;
              return `<button type="button"
                class="variant-chip ${selected ? "active" : ""}"
                data-variant-btn="${escapeHTML(product.id)}"
                data-variant-label="${escapeHTML(v.label)}"
                data-variant-price="${v.preco}"
                data-variant-stock="${v.estoque}"
                ${v.estoque <= 0 ? "disabled" : ""}
                >${escapeHTML(v.label)}</button>`;
            })
            .join("")}
        </div>`
      : "";

    let badgeHtml = "";
    if (isOut) {
      badgeHtml = `<span class="product-tag product-tag--out">Esgotado</span>`;
    } else if (promoActive && discountPct >= 5) {
      badgeHtml = `<span class="product-tag product-tag--crimson">-${discountPct}% OFF</span>`;
    } else if (product.destaque) {
      badgeHtml = `<span class="product-tag product-tag--amber">Destaque</span>`;
    }

    return `
      <article class="product-card ${compact ? "is-compact" : ""}" data-product-card="${escapeHTML(product.id)}">
        <div class="product-img-wrap" data-open-product="${escapeHTML(product.id)}">
          ${
            safeImg
              ? `<img src="${escapeHTML(safeImg)}" alt="${escapeHTML(product.nome)}" loading="lazy" />`
              : `<div class="product-img-placeholder">🐾</div>`
          }
          ${badgeHtml}
        </div>

        <div class="product-body">
          <div class="product-category-label">${escapeHTML(product.categoria || "Pet Shop")}</div>
          <h3 class="product-title" data-open-product="${escapeHTML(product.id)}">${escapeHTML(product.nome)}</h3>

          ${
            attrTags.length
              ? `<div class="pet-attrs-row">${attrTags
                  .map((t) => `<span class="pet-attr-chip">${escapeHTML(t)}</span>`)
                  .join("")}</div>`
              : ""
          }

          ${variantsHtml}

          <div class="product-price-block">
            ${promoActive ? `<span class="price-old">${formatBRL(product.preco)}</span>` : ""}
            <div class="price-main" data-card-price="${escapeHTML(product.id)}">${formatBRL(info.price)}</div>
          </div>

          <div class="product-actions">
            <button
              type="button"
              class="btn btn-primary btn-sm btn-full"
              data-add-cart="${escapeHTML(product.id)}"
              data-selected-variant="${escapeHTML(info.variant ? info.variant.label : "")}"
              ${isOut ? "disabled" : ""}
            >
              ${isOut ? "Indisponível" : "Adicionar ao Carrinho"}
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function renderProductsGrid() {
    if (!dom.productsGrid) return;

    if (dom.catalogHeading) {
      if (activeSpecialFilter === "ofertas") dom.catalogHeading.textContent = "Ofertas da semana";
      else if (activeSpecialFilter === "granel") dom.catalogHeading.textContent = "Ração a granel";
      else if (activeCategory === "Todos") dom.catalogHeading.textContent = "Todos os produtos";
      else dom.catalogHeading.textContent = activeCategory;
    }
    if (dom.resultsCount) {
      const count = filteredProducts.length;
      dom.resultsCount.textContent = `${count} ${count === 1 ? "produto disponível" : "produtos disponíveis"}`;
    }

    if (filteredProducts.length === 0) {
      dom.productsGrid.innerHTML = "";
      if (dom.emptyState) dom.emptyState.classList.remove("hidden");
      return;
    }
    if (dom.emptyState) dom.emptyState.classList.add("hidden");

    dom.productsGrid.innerHTML = filteredProducts
      .map((product) => buildProductCardHTML(product, { compact: true }))
      .join("");
  }

  function openProductModal(productId, initialVariantLabel = "") {
    const product = allProducts.find((p) => String(p.id) === String(productId));
    if (!product || !dom.productModal || !dom.productModalBody) return;

    const variants = getProductVariants(product);
    let selectedVariant =
      (initialVariantLabel && variants.find((v) => v.label === initialVariantLabel)) ||
      getDefaultVariant(product);

    const safeImg = isSafeImageUrl(product.imagem_url) ? product.imagem_url : "";
    const attrsList = formatPetAttributeBadges(product.atributos);
    const info = getDisplayPriceAndStock(product, selectedVariant?.label);

    const renderModalContent = () => {
      const currentInfo = getDisplayPriceAndStock(product, selectedVariant?.label);
      const isOut = currentInfo.stock <= 0;

      dom.productModalBody.innerHTML = `
        <div class="detail-grid">
          <div class="detail-img-wrap">
            ${
              safeImg
                ? `<img src="${escapeHTML(safeImg)}" alt="${escapeHTML(product.nome)}" />`
                : `<div class="product-img-placeholder" style="height:260px;font-size:3rem;">🐾</div>`
            }
          </div>
          <div class="detail-info">
            <span class="product-category-label">${escapeHTML(product.categoria || "Pet Shop")}</span>
            <h2>${escapeHTML(product.nome)}</h2>

            ${
              attrsList.length
                ? `<div class="pet-attrs-row" style="margin:10px 0 14px;">
                    ${attrsList
                      .map(
                        (a) =>
                          `<span class="pet-attr-chip"><strong>${escapeHTML(a.key)}:</strong> ${escapeHTML(a.value)}</span>`
                      )
                      .join("")}
                  </div>`
                : ""
            }

            ${
              variants.length
                ? `<div style="margin:12px 0;">
                    <div style="font-size:0.82rem;color:var(--text-muted);margin-bottom:6px;">Escolha o peso / embalagem:</div>
                    <div class="product-variants-row">
                      ${variants
                        .map(
                          (v) => `<button type="button"
                            class="variant-chip ${selectedVariant?.label === v.label ? "active" : ""}"
                            data-modal-variant="${escapeHTML(v.label)}"
                            ${v.estoque <= 0 ? "disabled" : ""}
                            >${escapeHTML(v.label)} (${formatBRL(v.preco)})</button>`
                        )
                        .join("")}
                    </div>
                  </div>`
                : ""
            }

            <div class="detail-price-box">
              <div class="detail-price-main">${formatBRL(currentInfo.price)}</div>
              <small style="color:var(--text-muted);">${
                isOut
                  ? "Sem estoque no momento"
                  : `${currentInfo.stock} ${currentInfo.stock === 1 ? "unidade disponível" : "unidades disponíveis"}`
              }</small>
            </div>

            <p class="detail-desc">${escapeHTML(product.descricao || "Produto selecionado com qualidade para o seu pet.")}</p>

            <button
              type="button"
              id="modalAddToCartBtn"
              class="btn btn-primary btn-full"
              ${isOut ? "disabled" : ""}
            >
              ${isOut ? "Indisponível" : "Adicionar ao Carrinho"}
            </button>
          </div>
        </div>
      `;

      dom.productModalBody.querySelectorAll("[data-modal-variant]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const label = btn.getAttribute("data-modal-variant");
          selectedVariant = variants.find((v) => v.label === label) || selectedVariant;
          renderModalContent();
        });
      });

      const addBtn = document.getElementById("modalAddToCartBtn");
      if (addBtn) {
        addBtn.addEventListener("click", () => {
          addToCart(product.id, selectedVariant?.label || "", 1);
          closeProductModal();
        });
      }
    };

    renderModalContent();
    dom.productModal.classList.add("active");
  }

  function closeProductModal() {
    if (dom.productModal) dom.productModal.classList.remove("active");
  }

  // --------------------------------------------------------------------------
  // CARRINHO, ENTREGA LOCAL E RECOMPRA (SCOPED POR LOJA)
  // --------------------------------------------------------------------------

  function loadCartFromStorage() {
    try {
      const raw = localStorage.getItem(getCartKey());
      const parsed = raw ? JSON.parse(raw) : [];
      cart = Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      cart = [];
    }
  }

  function saveCartToStorage() {
    try {
      localStorage.setItem(getCartKey(), JSON.stringify(cart));
    } catch (_) {}
  }

  function refreshCartFromProducts() {
    if (!allProducts.length) return;
    let changed = false;
    const updated = [];

    for (const item of cart) {
      const prod = allProducts.find((p) => String(p.id) === String(item.id));
      if (!prod) {
        changed = true;
        continue;
      }
      const info = getDisplayPriceAndStock(prod, item.variacao_label);
      if (info.stock <= 0) {
        changed = true;
        continue;
      }
      const qty = Math.min(Math.max(1, Number(item.quantidade || 1)), info.stock);
      updated.push({
        id: prod.id,
        nome: prod.nome,
        variacao_label: info.variant ? info.variant.label : "",
        preco: info.price,
        imagem_url: isSafeImageUrl(prod.imagem_url) ? prod.imagem_url : "",
        quantidade: qty,
        estoque_max: info.stock
      });
    }

    cart = updated;
    if (changed) saveCartToStorage();
    renderCart();
  }

  function addToCart(productId, variantLabel = "", qtyToAdd = 1) {
    const product = allProducts.find((p) => String(p.id) === String(productId));
    if (!product) return;

    const info = getDisplayPriceAndStock(product, variantLabel);
    if (info.stock <= 0) {
      showToast("Produto esgotado", "Este item ou variação está sem estoque.", "warning");
      return;
    }

    const vLabel = info.variant ? info.variant.label : "";
    const key = getCartItemKey(product.id, vLabel);
    const existing = cart.find((item) => getCartItemKey(item.id, item.variacao_label) === key);

    if (existing) {
      if (existing.quantidade + qtyToAdd > info.stock) {
        showToast("Limite de estoque", `Temos apenas ${info.stock} unidade(s) disponíveis.`, "warning");
        return;
      }
      existing.quantidade += qtyToAdd;
      existing.preco = info.price;
      existing.estoque_max = info.stock;
    } else {
      cart.push({
        id: product.id,
        nome: product.nome,
        variacao_label: vLabel,
        preco: info.price,
        imagem_url: isSafeImageUrl(product.imagem_url) ? product.imagem_url : "",
        quantidade: Math.min(qtyToAdd, info.stock),
        estoque_max: info.stock
      });
    }

    saveCartToStorage();
    renderCart();
    openCartDrawer();
    showToast("Adicionado ao carrinho", `${product.nome}${vLabel ? ` (${vLabel})` : ""}`, "success", 2800);
  }

  function updateCartItemQty(productId, variantLabel, delta) {
    const key = getCartItemKey(productId, variantLabel);
    const idx = cart.findIndex((i) => getCartItemKey(i.id, i.variacao_label) === key);
    if (idx === -1) return;

    const item = cart[idx];
    const nextQty = item.quantidade + delta;
    if (nextQty <= 0) {
      cart.splice(idx, 1);
    } else if (nextQty > item.estoque_max) {
      showToast("Estoque máximo atingido", `Disponível: ${item.estoque_max} unidade(s).`, "warning");
      return;
    } else {
      item.quantidade = nextQty;
    }

    saveCartToStorage();
    renderCart();
  }

  function renderCart() {
    const totalCount = cart.reduce((sum, i) => sum + Number(i.quantidade || 1), 0);
    if (dom.cartBadge) dom.cartBadge.textContent = String(totalCount);

    if (dom.cartItemsContainer) {
      if (cart.length === 0) {
        dom.cartItemsContainer.innerHTML = `
          <div class="empty-cart-box">
            <p>Seu carrinho está vazio.</p>
            <small>Escolha produtos na vitrine para montar seu pedido.</small>
          </div>`;
      } else {
        dom.cartItemsContainer.innerHTML = cart
          .map((item) => {
            const imgHtml = isSafeImageUrl(item.imagem_url)
              ? `<img src="${escapeHTML(item.imagem_url)}" alt="${escapeHTML(item.nome)}" class="cart-item-img" />`
              : `<div class="cart-item-img" style="display:flex;align-items:center;justify-content:center;">🐾</div>`;
            return `
              <div class="cart-item">
                ${imgHtml}
                <div class="cart-item-info">
                  <div class="cart-item-title">${escapeHTML(item.nome)}</div>
                  ${
                    item.variacao_label
                      ? `<div class="cart-item-variant">Opção: ${escapeHTML(item.variacao_label)}</div>`
                      : ""
                  }
                  <div class="cart-item-price">${formatBRL(item.preco * item.quantidade)}</div>
                </div>
                <div class="cart-item-qty">
                  <button type="button" data-qty-minus="${escapeHTML(item.id)}" data-qty-var="${escapeHTML(item.variacao_label)}">-</button>
                  <span>${item.quantidade}</span>
                  <button type="button" data-qty-plus="${escapeHTML(item.id)}" data-qty-var="${escapeHTML(item.variacao_label)}">+</button>
                </div>
              </div>
            `;
          })
          .join("");
      }
    }

    updateCartTotalsUI();
  }

  function normalizeTextCompare(val) {
    return String(val || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  }

  function isStoreUsingNeighborhoods() {
    return (
      Boolean(currentLoja?.aceita_taxa_bairros) &&
      currentLoja?.modo_taxa_entrega === "bairros" &&
      storeNeighborhoods.length > 0
    );
  }

  function isOutOfAreaSelected() {
    return (
      isStoreUsingNeighborhoods() &&
      deliveryMode === "entrega" &&
      selectedBairroId === OUT_OF_AREA_VALUE
    );
  }

  function getSelectedBairroObj() {
    if (!isStoreUsingNeighborhoods() || !selectedBairroId || selectedBairroId === OUT_OF_AREA_VALUE) {
      return null;
    }
    return storeNeighborhoods.find((b) => b.id === selectedBairroId) || null;
  }

  async function loadStoreNeighborhoods() {
    storeNeighborhoods = [];
    selectedBairroId = "";
    outOfAreaDetectedName = "";
    const client = window.supabaseClient;
    if (!client || !currentLoja?.id || !currentLoja.aceita_taxa_bairros || currentLoja.modo_taxa_entrega !== "bairros") {
      populateNeighborhoodSelect();
      return;
    }

    try {
      const { data, error } = await client
        .from("bairros_entrega")
        .select("id, nome, taxa, frete_gratis_acima, tempo_estimado")
        .eq("loja_id", currentLoja.id)
        .eq("ativo", true)
        .order("nome", { ascending: true });

      if (!error && Array.isArray(data)) {
        storeNeighborhoods = data;
      }
    } catch (_) {}

    populateNeighborhoodSelect();

    if (isStoreUsingNeighborhoods()) {
      const minTaxa = Math.min(...storeNeighborhoods.map((b) => Math.max(0, Number(b.taxa || 0))));
      if (Number.isFinite(minTaxa)) {
        if (dom.trustBarText1) {
          dom.trustBarText1.textContent =
            minTaxa > 0
              ? `Entrega por bairro (a partir de ${formatBRL(minTaxa)})`
              : "Entrega grátis em bairros selecionados";
        }
        if (dom.heroDeliveryRule) {
          const freteGratisTxt = currentLoja.frete_gratis_acima_de
            ? ` (grátis acima de ${formatBRL(currentLoja.frete_gratis_acima_de)})`
            : "";
          dom.heroDeliveryRule.innerHTML = `<strong>Entrega Motoboy:</strong> por bairro a partir de ${
            minTaxa > 0 ? formatBRL(minTaxa) : "Grátis"
          }${escapeHTML(freteGratisTxt)} • ${escapeHTML(currentLoja.tempo_estimado_entrega)}.`;
        }
      }
    }

    renderStoreConcreteInfoAndSeals();
    syncCheckoutModeFields();
    refreshCheckoutSummaryUI();
  }

  function populateNeighborhoodSelect() {
    if (!dom.checkoutNeighborhoodSelect) return;
    const options = [`<option value="">Selecione seu bairro...</option>`];
    for (const b of storeNeighborhoods) {
      const taxaTxt = Number(b.taxa || 0) > 0 ? formatBRL(b.taxa) : "Grátis";
      const prazoTxt = b.tempo_estimado ? ` • ${escapeHTML(b.tempo_estimado)}` : "";
      options.push(
        `<option value="${escapeHTML(b.id)}">${escapeHTML(b.nome)} — ${taxaTxt}${prazoTxt}</option>`
      );
    }
    if (storeNeighborhoods.length > 0) {
      options.push(
        `<option value="${OUT_OF_AREA_VALUE}">Outro bairro (fora da área de entrega)</option>`
      );
    }
    dom.checkoutNeighborhoodSelect.innerHTML = options.join("");
    dom.checkoutNeighborhoodSelect.value = selectedBairroId || "";
  }

  function updateCartTotalsUI() {
    const subtotal = getCartSubtotal();
    const calc = StoreShipping.calculateLocalShipping({
      loja: currentLoja,
      subtotal,
      tipoEntrega: deliveryMode,
      bairro: getSelectedBairroObj(),
      bairrosDisponiveis: storeNeighborhoods
    });

    const isCartEmpty = cart.length === 0;
    const outOfArea = !isCartEmpty && isOutOfAreaSelected();

    let discountAmount = 0;
    if (isCartEmpty) {
      appliedCoupon = null;
      calc.taxaEntrega = 0;
      calc.freteGratis = false;
      calc.pendingBairro = false;
      calc.faltaFreteGratis = 0;
      syncCouponInputsAndFeedback();
    } else if (appliedCoupon && currentLoja?.aceita_cupons) {
      const minV = Number(appliedCoupon.valor_minimo || 0);
      if (subtotal > 0 && subtotal >= minV) {
        discountAmount =
          appliedCoupon.tipo === "percentual"
            ? Math.round((subtotal * (Number(appliedCoupon.valor || 0) / 100) + Number.EPSILON) * 100) / 100
            : Math.round((Number(appliedCoupon.valor || 0) + Number.EPSILON) * 100) / 100;
        discountAmount = Math.min(subtotal, Math.max(0, discountAmount));
      } else {
        discountAmount = 0;
      }
    }

    const finalTotal = isCartEmpty
      ? 0
      : Math.max(0, Math.round((calc.subtotal - discountAmount + calc.taxaEntrega + Number.EPSILON) * 100) / 100);
    calc.discountAmount = discountAmount;
    calc.total = finalTotal;
    calc.outOfArea = outOfArea;

    if (dom.subtotalValue) dom.subtotalValue.textContent = formatBRL(calc.subtotal);
    if (dom.couponDiscountRow && dom.couponDiscountValue) {
      if (discountAmount > 0 && appliedCoupon) {
        dom.couponDiscountRow.classList.remove("hidden");
        dom.couponDiscountValue.textContent = `- ${formatBRL(discountAmount)}`;
      } else {
        dom.couponDiscountRow.classList.add("hidden");
      }
    }
    if (dom.shippingValue) {
      dom.shippingValue.textContent = isCartEmpty
        ? formatBRL(0)
        : outOfArea
          ? "Fora da área"
          : calc.pendingBairro
            ? `A partir de ${formatBRL(calc.taxaEntrega)}`
            : calc.freteGratis
              ? "Grátis"
              : formatBRL(calc.taxaEntrega);
    }
    if (dom.totalValue) dom.totalValue.textContent = formatBRL(finalTotal);

    if (dom.pickupInfoBox) {
      dom.pickupInfoBox.classList.toggle("hidden", calc.tipoEntrega !== "retirada");
    }

    if (dom.localDeliveryFeedback) {
      if (calc.tipoEntrega === "retirada") {
        dom.localDeliveryFeedback.classList.add("hidden");
      } else {
        dom.localDeliveryFeedback.classList.remove("hidden");
        let msg = `🛵 <strong>${escapeHTML(calc.motivo)}</strong>`;
        if (!isCartEmpty && calc.freteGratis && calc.freteGratisAcima !== null && calc.subtotal >= calc.freteGratisAcima) {
          msg += `<br><span class="free-shipping-tag">🎉 Você ganhou frete grátis neste pedido!</span>`;
        } else if (!isCartEmpty && calc.faltaFreteGratis > 0) {
          msg += `<br><span class="free-shipping-hint">Faltam ${formatBRL(calc.faltaFreteGratis)} para ganhar frete grátis!</span>`;
        }
        dom.localDeliveryFeedback.innerHTML = msg;
      }
    }

    if (dom.minOrderWarningBox) {
      if (cart.length > 0 && !calc.atingiuPedidoMinimo) {
        dom.minOrderWarningBox.classList.remove("hidden");
        dom.minOrderWarningBox.textContent = `Pedido mínimo desta loja: ${formatBRL(calc.pedidoMinimo)} (faltam ${formatBRL(calc.faltaPedidoMinimo)}).`;
      } else {
        dom.minOrderWarningBox.classList.add("hidden");
      }
    }

    if (dom.btnGoCheckout) {
      const storeClosed = currentLoja && !currentLoja.aberto;
      const canCheckout = cart.length > 0 && calc.atingiuPedidoMinimo && !storeClosed;
      dom.btnGoCheckout.disabled = !canCheckout;
      if (storeClosed) {
        dom.btnGoCheckout.textContent = "Loja Fechada no Momento";
      } else if (cart.length > 0 && !calc.atingiuPedidoMinimo) {
        dom.btnGoCheckout.textContent = `Faltam ${formatBRL(calc.faltaPedidoMinimo)} (Mínimo)`;
      } else {
        dom.btnGoCheckout.textContent = "Finalizar Pedido";
      }
    }

    return calc;
  }

  function openCartDrawer() {
    if (dom.cartOverlay) dom.cartOverlay.classList.add("active");
    if (dom.cartDrawer) dom.cartDrawer.classList.add("active");
    updateCartTotalsUI();
  }

  function closeCartDrawer() {
    if (dom.cartOverlay) dom.cartOverlay.classList.remove("active");
    if (dom.cartDrawer) dom.cartDrawer.classList.remove("active");
  }

  // Recompra em 1 clique
  function saveLastOrderLocally(itemsSnapshot) {
    try {
      localStorage.setItem(
        getLastOrderKey(),
        JSON.stringify({ savedAt: Date.now(), items: itemsSnapshot })
      );
      renderRepeatOrderShortcut();
    } catch (_) {}
  }

  function renderRepeatOrderShortcut() {
    let saved = null;
    try {
      const raw = localStorage.getItem(getLastOrderKey());
      saved = raw ? JSON.parse(raw) : null;
    } catch (_) {}

    const hasItems = Array.isArray(saved?.items) && saved.items.length > 0;
    if (dom.repeatOrderBar) dom.repeatOrderBar.classList.toggle("hidden", !hasItems);
    if (dom.repeatOrderCartWrap) dom.repeatOrderCartWrap.classList.toggle("hidden", !hasItems);

    if (hasItems && dom.repeatOrderSummary) {
      const count = saved.items.reduce((s, i) => s + Number(i.quantidade || 1), 0);
      dom.repeatOrderSummary.textContent = `${count} ${count === 1 ? "item" : "itens"} do seu último pedido nesta loja.`;
    }
  }

  function repeatLastOrder() {
    let saved = null;
    try {
      const raw = localStorage.getItem(getLastOrderKey());
      saved = raw ? JSON.parse(raw) : null;
    } catch (_) {}

    if (!Array.isArray(saved?.items) || saved.items.length === 0) return;

    let added = 0;
    for (const prev of saved.items) {
      const prod = allProducts.find((p) => String(p.id) === String(prev.id));
      if (!prod) continue;
      const info = getDisplayPriceAndStock(prod, prev.variacao_label);
      if (info.stock <= 0) continue;
      const qty = Math.min(Math.max(1, Number(prev.quantidade || 1)), info.stock);
      const vLabel = info.variant ? info.variant.label : "";
      const key = getCartItemKey(prod.id, vLabel);
      const existing = cart.find((i) => getCartItemKey(i.id, i.variacao_label) === key);
      if (existing) {
        existing.quantidade = Math.min(existing.quantidade + qty, info.stock);
      } else {
        cart.push({
          id: prod.id,
          nome: prod.nome,
          variacao_label: vLabel,
          preco: info.price,
          imagem_url: isSafeImageUrl(prod.imagem_url) ? prod.imagem_url : "",
          quantidade: qty,
          estoque_max: info.stock
        });
      }
      added++;
    }

    if (added > 0) {
      saveCartToStorage();
      renderCart();
      openCartDrawer();
      showToast("Pedido recarregado!", `${added} item(ns) adicionados ao carrinho.`, "success");
    } else {
      showToast("Itens indisponíveis", "Os produtos do último pedido não estão mais em estoque.", "warning");
    }
  }

  // --------------------------------------------------------------------------
  // CHECKOUT MULTI-LOJISTA (MERCADO PAGO OU PAGAMENTO NA ENTREGA)
  // --------------------------------------------------------------------------

  function getAvailablePaymentOptions() {
    const opts = [];
    if (currentLoja?.aceita_pagamento_online) {
      opts.push({
        value: "mp_online",
        title: "Pagar Online (Pix ou Cartão)",
        sub: "Aprovação segura pelo Mercado Pago"
      });
    }
    if (currentLoja?.aceita_pagamento_na_entrega) {
      opts.push({
        value: "cartao_entrega",
        title: "Cartão na Entrega",
        sub: "Crédito ou Débito na maquininha do motoboy"
      });
      opts.push({
        value: "dinheiro_entrega",
        title: "Dinheiro na Entrega",
        sub: "Informe se precisa de troco"
      });
    }
    return opts;
  }

  function renderCheckoutPaymentOptions() {
    if (!dom.checkoutPaymentOptions) return;
    const opts = getAvailablePaymentOptions();

    if (opts.length === 0) {
      dom.checkoutPaymentOptions.innerHTML =
        `<p style="font-size:0.84rem;color:var(--color-danger-light);">Esta loja ainda não habilitou formas de pagamento.</p>`;
      checkoutPaymentMethod = "";
      updateCashChangeUI(0);
      return;
    }

    if (!opts.some((o) => o.value === checkoutPaymentMethod)) {
      checkoutPaymentMethod = opts[0].value;
    }

    dom.checkoutPaymentOptions.innerHTML = opts
      .map(
        (opt) => `
        <label class="checkout-pay-card ${checkoutPaymentMethod === opt.value ? "is-selected" : ""}">
          <input
            type="radio"
            name="checkoutPaymentMethod"
            value="${escapeHTML(opt.value)}"
            ${checkoutPaymentMethod === opt.value ? "checked" : ""}
          />
          <div>
            <span class="checkout-pay-card-title">${escapeHTML(opt.title)}</span>
            <span class="checkout-pay-card-sub">${escapeHTML(opt.sub)}</span>
          </div>
        </label>`
      )
      .join("");

    dom.checkoutPaymentOptions.querySelectorAll('input[name="checkoutPaymentMethod"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        checkoutPaymentMethod = radio.value;
        renderStoreConcreteInfoAndSeals();
    syncCheckoutModeFields();
      });
    });

    renderStoreConcreteInfoAndSeals();
    syncCheckoutModeFields();
  }

  function syncCheckoutModeFields() {
    const calc = updateCartTotalsUI();
    const isPickup = calc.tipoEntrega === "retirada";
    const isOnline = checkoutPaymentMethod === "mp_online";
    const isCash = checkoutPaymentMethod === "dinheiro_entrega";

    // Atualiza seleção visual dos cards de pagamento
    dom.checkoutPaymentOptions?.querySelectorAll(".checkout-pay-card").forEach((card) => {
      const input = card.querySelector("input");
      card.classList.toggle("is-selected", Boolean(input && input.value === checkoutPaymentMethod));
    });

    // Endereço vs Retirada e Modo Bairros
    const useBairros = isStoreUsingNeighborhoods();
    const outOfArea = !isPickup && isOutOfAreaSelected();
    if (dom.checkoutPickupNotice) dom.checkoutPickupNotice.classList.toggle("hidden", !isPickup);
    if (dom.checkoutAddressFields) dom.checkoutAddressFields.classList.toggle("hidden", isPickup);
    if (dom.checkoutNeighborhoodInputWrap) dom.checkoutNeighborhoodInputWrap.classList.toggle("hidden", useBairros);
    if (dom.checkoutNeighborhoodSelectWrap) dom.checkoutNeighborhoodSelectWrap.classList.toggle("hidden", !useBairros);

    if (dom.checkoutOutOfAreaBox) {
      dom.checkoutOutOfAreaBox.classList.toggle("hidden", !outOfArea);
      if (outOfArea && dom.checkoutOutOfAreaText) {
        const bairroTxt = outOfAreaDetectedName
          ? `O bairro "${outOfAreaDetectedName}"`
          : "O bairro informado";
        dom.checkoutOutOfAreaText.textContent = currentLoja?.aceita_retirada
          ? `${bairroTxt} está fora da área de entrega via motoboy desta loja. Escolha retirar na loja sem taxa de entrega.`
          : `${bairroTxt} está fora da área de entrega via motoboy desta loja.`;
      }
    }
    if (dom.btnSwitchToPickupCheckout) {
      dom.btnSwitchToPickupCheckout.classList.toggle("hidden", !currentLoja?.aceita_retirada);
    }

    const addressRequired = !isPickup;
    if (dom.checkoutStreet) dom.checkoutStreet.required = addressRequired;
    if (dom.checkoutNumber) dom.checkoutNumber.required = addressRequired;
    if (dom.checkoutNeighborhood) dom.checkoutNeighborhood.required = addressRequired && !useBairros;
    if (dom.checkoutNeighborhoodSelect) dom.checkoutNeighborhoodSelect.required = addressRequired && useBairros;

    // CPF & E-mail são obrigatórios no Mercado Pago online e opcionais na entrega
    if (dom.custCpf) dom.custCpf.required = isOnline;
    if (dom.custEmail) dom.custEmail.required = isOnline;
    if (dom.custCpfLabel) dom.custCpfLabel.textContent = isOnline ? "CPF *" : "CPF (opcional)";
    if (dom.custEmailLabel) dom.custEmailLabel.textContent = isOnline ? "E-mail *" : "E-mail (opcional)";

    if (dom.checkoutStep1Title) {
      dom.checkoutStep1Title.textContent = isPickup ? "Dados para Retirada na Loja" : "Dados para Entrega Local";
    }
    if (dom.checkoutStep1Desc) {
      dom.checkoutStep1Desc.textContent = isPickup
        ? "Preencha seus dados de contato para retirar seu pedido diretamente no balcão da loja."
        : "Preencha seus dados e o endereço completo para o motoboy entregar.";
    }

    // Troco para dinheiro
    if (dom.cashChangeBox) dom.cashChangeBox.classList.toggle("hidden", !isCash);
    updateCashChangeUI(calc.total);

    if (dom.btnSubmitOrder) {
      if (outOfArea) {
        dom.btnSubmitOrder.disabled = true;
        dom.btnSubmitOrder.textContent = "Bairro fora da área de entrega";
      } else {
        dom.btnSubmitOrder.disabled = false;
        dom.btnSubmitOrder.textContent = isOnline ? "Ir para Pagamento Online →" : "Confirmar Pedido →";
      }
    }
  }

  function updateCashChangeUI(totalOrder) {
    if (!dom.changeForInput || !dom.noChangeNeeded || !dom.changePreviewText) return;
    if (checkoutPaymentMethod !== "dinheiro_entrega") {
      dom.changePreviewText.classList.add("hidden");
      return;
    }

    const noChange = dom.noChangeNeeded.checked;
    dom.changeForInput.disabled = noChange;
    if (noChange) {
      dom.changeForInput.value = "";
      dom.changePreviewText.classList.remove("hidden", "is-warning");
      dom.changePreviewText.textContent = "Sem necessidade de troco.";
      return;
    }

    const rawVal = Number(dom.changeForInput.value);
    if (!dom.changeForInput.value || !Number.isFinite(rawVal) || rawVal <= 0) {
      dom.changePreviewText.classList.add("hidden");
      return;
    }

    dom.changePreviewText.classList.remove("hidden");
    if (rawVal < totalOrder) {
      dom.changePreviewText.classList.add("is-warning");
      dom.changePreviewText.textContent = `O valor informado (${formatBRL(rawVal)}) é menor que o total (${formatBRL(totalOrder)}).`;
    } else {
      dom.changePreviewText.classList.remove("is-warning");
      dom.changePreviewText.textContent = `Troco calculado para o motoboy: ${formatBRL(rawVal - totalOrder)}`;
    }
  }

  function refreshCheckoutSummaryUI(calcInput = null) {
    const calc = calcInput || updateCartTotalsUI();
    if (dom.checkoutSummaryItems) {
      const itemsRows = cart
        .map(
          (i) => `
          <div class="summary-item-line">
            <span>${i.quantidade}x ${escapeHTML(i.nome)}${i.variacao_label ? ` (${escapeHTML(i.variacao_label)})` : ""}</span>
            <strong>${formatBRL(i.preco * i.quantidade)}</strong>
          </div>`
        )
        .join("");
      const discountRow =
        calc.discountAmount > 0 && appliedCoupon
          ? `<div class="summary-item-line"><span>Cupom (${escapeHTML(appliedCoupon.codigo)})</span><strong>- ${formatBRL(calc.discountAmount)}</strong></div>`
          : "";
      const deliveryLabel =
        calc.tipoEntrega === "retirada"
          ? "Retirada na loja"
          : calc.outOfArea
            ? "Fora da área de entrega"
            : calc.bairroSelecionado
              ? `Motoboy (${escapeHTML(calc.bairroSelecionado.nome)})`
              : "Entrega Motoboy";
      const feeText = calc.outOfArea
        ? "Indisponível"
        : calc.pendingBairro
          ? "Selecione o bairro"
          : calc.freteGratis
            ? "Grátis"
            : formatBRL(calc.taxaEntrega);
      const feeRow = `<div class="summary-item-line"><span>${deliveryLabel}</span><strong>${feeText}</strong></div>`;
      dom.checkoutSummaryItems.innerHTML = itemsRows + discountRow + feeRow;
    }
    if (dom.checkoutFinalTotal) dom.checkoutFinalTotal.textContent = formatBRL(calc.total);
    updateCashChangeUI(calc.total);
  }

  function openCheckoutModal() {
    if (!currentLoja) return;
    if (!currentLoja.aberto) {
      showToast("Loja fechada", currentLoja.mensagem_fechado, "warning");
      return;
    }
    const calc = updateCartTotalsUI();
    if (cart.length === 0) return;
    if (!calc.atingiuPedidoMinimo) {
      showToast(
        "Pedido mínimo",
        `O pedido mínimo desta loja é ${formatBRL(calc.pedidoMinimo)}.`,
        "warning"
      );
      return;
    }

    closeCartDrawer();
    stopPixPolling();
    unmountPaymentBrick();

    dom.checkoutStep1?.classList.remove("hidden");
    dom.checkoutStep2?.classList.add("hidden");
    dom.checkoutSuccessView?.classList.add("hidden");
    dom.pixQrView?.classList.add("hidden");

    refreshCheckoutSummaryUI(calc);
    if (dom.custEmail && !dom.custEmail.value && customerSession?.user?.email) {
      dom.custEmail.value = customerSession.user.email;
    }

    renderCheckoutPaymentOptions();
    dom.checkoutModal?.classList.add("active");
  }

  function closeCheckoutModal() {
    stopPixPolling();
    unmountPaymentBrick();
    dom.checkoutModal?.classList.remove("active");
  }

  async function handleCheckoutSubmit(e) {
    e.preventDefault();
    if (isProcessingOrder || !currentLoja) return;

    if (!checkoutPaymentMethod) {
      showToast("Pagamento indisponível", "Nenhuma forma de pagamento configurada pela loja.", "error");
      return;
    }

    const calc = updateCartTotalsUI();
    if (!calc.atingiuPedidoMinimo) {
      showToast("Pedido mínimo", `Faltam ${formatBRL(calc.faltaPedidoMinimo)}.`, "warning");
      return;
    }

    const nome = String(dom.custName?.value || "").trim();
    const cpf = String(dom.custCpf?.value || "").trim();
    const whatsapp = String(dom.custWhatsapp?.value || "").trim();
    const email = String(dom.custEmail?.value || "").trim();

    if (nome.length < 3) {
      showToast("Nome inválido", "Informe seu nome completo.", "warning");
      return;
    }
    if (whatsapp.replace(/\D/g, "").length < 10) {
      showToast("WhatsApp inválido", "Informe um número de WhatsApp com DDD.", "warning");
      return;
    }
    if (checkoutPaymentMethod === "mp_online") {
      if (!isValidCPF(cpf)) {
        showToast("CPF inválido", "Informe um CPF válido para gerar o pagamento no Mercado Pago.", "warning");
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast("E-mail inválido", "Informe um e-mail válido para o comprovante.", "warning");
        return;
      }
    }

    let endereco = {};
    if (calc.tipoEntrega === "entrega") {
      const rua = String(dom.checkoutStreet?.value || "").trim();
      const numero = String(dom.checkoutNumber?.value || "").trim();
      const useBairros = isStoreUsingNeighborhoods();
      const bairroObj = useBairros ? getSelectedBairroObj() : null;
      const bairro = useBairros
        ? String(bairroObj?.nome || "").trim()
        : String(dom.checkoutNeighborhood?.value || "").trim();
      const complemento = String(dom.checkoutComp?.value || "").trim();
      const referencia = String(dom.checkoutReference?.value || "").trim();
      const cep = String(dom.checkoutCep?.value || "").trim();

      if (useBairros && selectedBairroId === OUT_OF_AREA_VALUE) {
        showToast(
          "Bairro fora da área de entrega",
          currentLoja?.aceita_retirada
            ? "Este bairro não é atendido pelo motoboy. Troque para Retirar na Loja (Grátis)."
            : "Este bairro não é atendido pelo motoboy desta loja.",
          "warning"
        );
        dom.checkoutNeighborhoodSelect?.focus();
        return;
      }
      if (useBairros && !bairroObj) {
        showToast("Selecione o bairro", "Escolha um dos bairros atendidos pela loja para entrega.", "warning");
        dom.checkoutNeighborhoodSelect?.focus();
        return;
      }
      if (!rua || !numero || !bairro) {
        showToast("Endereço incompleto", "Preencha Rua, Número e Bairro para a entrega.", "warning");
        return;
      }
      endereco = {
        cep,
        rua,
        numero,
        bairro,
        ...(bairroObj?.id ? { bairro_id: bairroObj.id } : {}),
        complemento,
        referencia
      };
    }

    let trocoPara = null;
    if (checkoutPaymentMethod === "dinheiro_entrega" && !dom.noChangeNeeded?.checked) {
      const rawChange = Number(dom.changeForInput?.value || 0);
      if (dom.changeForInput?.value) {
        if (!Number.isFinite(rawChange) || rawChange < calc.total) {
          showToast(
            "Troco inválido",
            `O valor para troco deve ser maior ou igual ao total (${formatBRL(calc.total)}).`,
            "warning"
          );
          return;
        }
        trocoPara = rawChange;
      }
    }

    isProcessingOrder = true;
    const originalBtnText = dom.btnSubmitOrder?.textContent || "Confirmar";
    if (dom.btnSubmitOrder) {
      dom.btnSubmitOrder.disabled = true;
      dom.btnSubmitOrder.textContent = "Processando pedido...";
    }

    try {
      const payload = {
        loja_id: currentLoja.id,
        cliente_nome: nome,
        cliente_cpf: cpf,
        cliente_whatsapp: whatsapp,
        cliente_email: email,
        tipo_entrega: calc.tipoEntrega,
        endereco_entrega: endereco,
        forma_pagamento: checkoutPaymentMethod,
        troco_para: trocoPara,
        cupom_codigo: appliedCoupon?.codigo || "",
        observacoes: String(dom.checkoutNotes?.value || "").trim(),
        itens: cart.map((i) => ({
          id: i.id,
          variacao_label: i.variacao_label || "",
          quantidade: i.quantidade
        }))
      };

      lastCreatedCustomerWhatsapp = whatsapp;
      const orderHeaders = { "Content-Type": "application/json" };
      if (customerSession?.access_token) {
        orderHeaders.Authorization = `Bearer ${customerSession.access_token}`;
      }

      const res = await fetchJSON(
        "/api/create-order",
        {
          method: "POST",
          headers: orderHeaders,
          body: JSON.stringify(payload)
        },
        20000
      );

      activeProtocolo = res.protocolo;

      if (res.pay_on_delivery) {
        completeOrderSuccess({
          protocolo: res.protocolo,
          title: "Pedido Confirmado!",
          note:
            checkoutPaymentMethod === "dinheiro_entrega"
              ? `Pedido recebido! Pagamento em dinheiro na entrega${trocoPara ? ` (troco para ${formatBRL(trocoPara)})` : ""}.`
              : "Pedido recebido! O entregador levará a maquininha até você."
        });
        return;
      }

      // Fluxo Mercado Pago Checkout Brick
      dom.checkoutStep1?.classList.add("hidden");
      dom.checkoutStep2?.classList.remove("hidden");
      if (dom.paymentProtocolLabel) dom.paymentProtocolLabel.textContent = `#${res.protocolo}`;
      if (dom.checkoutStep2Extra) {
        dom.checkoutStep2Extra.textContent = `• Total: ${formatBRL(res.total)}`;
      }

      await mountPaymentBrick({
        protocolo: res.protocolo,
        amount: res.total,
        payerEmail: email || "contato@loja.com.br",
        payerCpf: cpf,
        payerName: nome
      });
    } catch (err) {
      showToast("Não foi possível criar o pedido", err.message || "Tente novamente.", "error");
    } finally {
      isProcessingOrder = false;
      if (dom.btnSubmitOrder) {
        dom.btnSubmitOrder.disabled = false;
        dom.btnSubmitOrder.textContent = originalBtnText;
      }
    }
  }

  function unmountPaymentBrick() {
    if (paymentBrickController && typeof paymentBrickController.unmount === "function") {
      try {
        paymentBrickController.unmount();
      } catch (_) {}
    }
    paymentBrickController = null;
    if (dom.paymentBrick_container) dom.paymentBrick_container.innerHTML = "";
  }

  async function mountPaymentBrick({ protocolo, amount, payerEmail, payerCpf, payerName }) {
    const publicKey = String(currentLoja?.mp_public_key || window.MP_PUBLIC_KEY || "").trim();
    if (!publicKey || typeof window.MercadoPago !== "function") {
      showToast(
        "Mercado Pago não configurado",
        "Pagamento online indisponível no momento.",
        "error"
      );
      return;
    }

    unmountPaymentBrick();
    if (dom.pixQrView) dom.pixQrView.classList.add("hidden");

    const mp = new window.MercadoPago(publicKey, { locale: "pt-BR" });
    const bricksBuilder = mp.bricks();
    const { firstName, lastName } = window.StoreUtils.splitFullName(payerName);

    paymentBrickController = await bricksBuilder.create("payment", "paymentBrick_container", {
      initialization: {
        amount: Number(amount),
        payer: {
          firstName,
          lastName,
          email: payerEmail,
          identification: payerCpf
            ? { type: "CPF", number: payerCpf.replace(/\D/g, "") }
            : undefined
        }
      },
      customization: {
        paymentMethods: {
          bankTransfer: "all",
          creditCard: "all",
          debitCard: "all",
          maxInstallments: 6
        }
      },
      callbacks: {
        onReady: () => {},
        onSubmit: async ({ formData }) => {
          const deviceId = window.MP_DEVICE_SESSION_ID || "";
          const payRes = await fetchJSON(
            "/api/create-payment",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                loja_id: currentLoja.id,
                protocolo,
                formData,
                deviceId
              })
            },
            25000
          );

          if (payRes.status === "approved") {
            completeOrderSuccess({
              protocolo,
              title: "Pagamento Aprovado!",
              note: "Seu pagamento online foi aprovado e a loja já recebeu o pedido!"
            });
            return;
          }

          if (payRes.pix?.qr_code || payRes.pix?.qr_code_base64) {
            unmountPaymentBrick();
            if (dom.pixQrView) dom.pixQrView.classList.remove("hidden");
            if (dom.pixQrImage && payRes.pix.qr_code_base64) {
              dom.pixQrImage.src = `data:image/png;base64,${payRes.pix.qr_code_base64}`;
            }
            if (dom.pixCopyPasteCode) {
              dom.pixCopyPasteCode.value = payRes.pix.qr_code || "";
            }
            startPixPolling(protocolo, payRes.payment_id);
            return;
          }

          showToast(
            "Pagamento em processamento",
            payRes.status_detail || "Aguardando confirmação da operadora.",
            "info"
          );
          if (payRes.payment_id) {
            startPixPolling(protocolo, payRes.payment_id);
          }
        },
        onError: (err) => {
          showToast(
            "Erro no pagamento",
            err?.message || "Verifique os dados informados e tente novamente.",
            "error"
          );
        }
      }
    });
  }

  function stopPixPolling() {
    if (pixPollingTimer) {
      clearInterval(pixPollingTimer);
      pixPollingTimer = null;
    }
  }

  function startPixPolling(protocolo, paymentId) {
    stopPixPolling();
    let attempts = 0;
    pixPollingTimer = setInterval(async () => {
      attempts++;
      if (attempts > 120) {
        stopPixPolling();
        return;
      }
      try {
        const res = await fetchJSON(
          `/api/create-payment?loja_id=${encodeURIComponent(currentLoja.id)}&protocolo=${encodeURIComponent(protocolo)}&paymentId=${encodeURIComponent(paymentId)}`,
          { method: "GET" },
          10000
        );
        if (res.status === "approved") {
          stopPixPolling();
          completeOrderSuccess({
            protocolo,
            title: "Pix Confirmado!",
            note: "Pagamento aprovado com sucesso! A loja já começou a separar o seu pedido."
          });
        }
      } catch (_) {}
    }, 3500);
  }

  function completeOrderSuccess({ protocolo, title, note }) {
    stopPixPolling();
    unmountPaymentBrick();
    saveLastOrderLocally(cart.map((i) => ({ id: i.id, variacao_label: i.variacao_label, quantidade: i.quantidade })));
    cart = [];
    appliedCoupon = null;
    syncCouponInputsAndFeedback();
    saveCartToStorage();
    renderCart();

    dom.checkoutStep1?.classList.add("hidden");
    dom.checkoutStep2?.classList.add("hidden");
    dom.pixQrView?.classList.add("hidden");
    dom.checkoutSuccessView?.classList.remove("hidden");

    if (dom.btnEnableRepurchasePush) {
      dom.btnEnableRepurchasePush.classList.toggle("hidden", !currentLoja?.aceita_notificacao_recompra);
    }

    if (dom.checkoutSuccessTitle) dom.checkoutSuccessTitle.textContent = title || "Pedido Confirmado!";
    if (dom.orderProtocol) dom.orderProtocol.textContent = `#${protocolo}`;
    if (dom.checkoutSuccessNote && note) dom.checkoutSuccessNote.textContent = note;
  }

  // --------------------------------------------------------------------------
  // CUPONS DE DESCONTO, LOGIN DO CLIENTE, HISTÓRICO E WEB PUSH DE RECOMPRA
  // --------------------------------------------------------------------------

  function syncCouponInputsAndFeedback(message = "", isError = false) {
    const code = appliedCoupon?.codigo || "";
    if (dom.couponInput && !message) dom.couponInput.value = code;
    if (dom.checkoutCouponInput && !message) dom.checkoutCouponInput.value = code;
    if (dom.btnRemoveCheckoutCoupon) {
      dom.btnRemoveCheckoutCoupon.classList.toggle("hidden", !appliedCoupon);
    }

    const feedbackEls = [dom.couponFeedback, dom.checkoutCouponFeedback].filter(Boolean);
    for (const el of feedbackEls) {
      if (!message) {
        el.classList.add("hidden");
        el.classList.remove("is-error");
        el.textContent = "";
      } else {
        el.classList.remove("hidden");
        el.classList.toggle("is-error", isError);
        el.textContent = message;
      }
    }
  }

  function removeDiscountCoupon() {
    appliedCoupon = null;
    if (dom.couponInput) dom.couponInput.value = "";
    if (dom.checkoutCouponInput) dom.checkoutCouponInput.value = "";
    syncCouponInputsAndFeedback("", false);
    refreshCheckoutSummaryUI();
  }

  async function applyDiscountCoupon(source = "cart") {
    if (!currentLoja?.aceita_cupons) return;
    const activeInput = source === "checkout" ? dom.checkoutCouponInput : dom.couponInput;
    const rawCode = String(activeInput?.value || "").trim().toUpperCase();
    if (!rawCode) {
      removeDiscountCoupon();
      return;
    }

    if (dom.couponInput) dom.couponInput.value = rawCode;
    if (dom.checkoutCouponInput) dom.checkoutCouponInput.value = rawCode;

    try {
      if (dom.btnApplyCoupon) dom.btnApplyCoupon.disabled = true;
      if (dom.btnApplyCheckoutCoupon) dom.btnApplyCheckoutCoupon.disabled = true;
      const res = await fetchJSON(
        "/api/validate-coupon",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            loja_id: currentLoja.id,
            codigo: rawCode,
            subtotal: getCartSubtotal()
          })
        },
        10000
      );

      appliedCoupon = {
        codigo: res.codigo,
        tipo: res.tipo,
        valor: res.valor,
        valor_minimo: Number(res.valor_minimo || 0)
      };
      syncCouponInputsAndFeedback(
        `Cupom ${res.codigo} aplicado (-${formatBRL(res.desconto)})!`,
        false
      );
      refreshCheckoutSummaryUI();
      showToast("Cupom aplicado!", `Desconto de ${formatBRL(res.desconto)} no seu pedido.`, "success");
    } catch (err) {
      appliedCoupon = null;
      syncCouponInputsAndFeedback(err.message || "Cupom inválido.", true);
      refreshCheckoutSummaryUI();
    } finally {
      if (dom.btnApplyCoupon) dom.btnApplyCoupon.disabled = false;
      if (dom.btnApplyCheckoutCoupon) dom.btnApplyCheckoutCoupon.disabled = false;
    }
  }

  function updateCustomerAuthButtonUI() {
    if (!dom.customerAuthBtnLabel) return;
    dom.customerAuthBtnLabel.textContent = customerSession?.user ? "Meus Pedidos" : "Entrar";
  }

  function enterCustomerRecoveryMode() {
    customerRecoveryMode = true;
    customerRegisterMode = false;
    dom.custEmailGroup?.classList.add("hidden");
    dom.custForgotWrap?.classList.add("hidden");
    dom.btnToggleCustAuthMode?.classList.add("hidden");
    if (dom.custAuthEmail) dom.custAuthEmail.required = false;
    if (dom.custAuthPassword) dom.custAuthPassword.value = "";
    if (dom.custAuthTitle) dom.custAuthTitle.textContent = "Criar Nova Senha";
    if (dom.custAuthSubtitle) {
      dom.custAuthSubtitle.textContent = "Digite sua nova senha abaixo (mínimo 6 caracteres) para acessar seus pedidos.";
    }
    if (dom.custPasswordLabel) dom.custPasswordLabel.textContent = "Nova Senha *";
    if (dom.btnCustAuthSubmit) dom.btnCustAuthSubmit.textContent = "Salvar Nova Senha";
    dom.custAuthError?.classList.add("hidden");
    dom.customerAuthModal?.classList.add("active");
  }

  function exitCustomerRecoveryMode() {
    customerRecoveryMode = false;
    dom.custEmailGroup?.classList.remove("hidden");
    dom.custForgotWrap?.classList.toggle("hidden", customerRegisterMode);
    dom.btnToggleCustAuthMode?.classList.remove("hidden");
    if (dom.custAuthEmail) dom.custAuthEmail.required = true;
    if (dom.custPasswordLabel) dom.custPasswordLabel.textContent = "Senha *";
    if (dom.custAuthSubtitle) {
      dom.custAuthSubtitle.textContent = "Acesse seu histórico de pedidos e repita compras em 1 clique.";
    }
    if (dom.custAuthTitle) {
      dom.custAuthTitle.textContent = customerRegisterMode ? "Criar Conta de Cliente" : "Entrar na Minha Conta";
    }
    if (dom.btnCustAuthSubmit) {
      dom.btnCustAuthSubmit.textContent = customerRegisterMode
        ? "Criar Conta e Ver Pedidos"
        : "Entrar e Ver Meus Pedidos";
    }
    dom.custAuthError?.classList.add("hidden");
  }

  function toggleCustomerAuthMode() {
    if (customerRecoveryMode) exitCustomerRecoveryMode();
    customerRegisterMode = !customerRegisterMode;
    if (dom.custAuthTitle) {
      dom.custAuthTitle.textContent = customerRegisterMode ? "Criar Conta de Cliente" : "Entrar na Minha Conta";
    }
    if (dom.btnCustAuthSubmit) {
      dom.btnCustAuthSubmit.textContent = customerRegisterMode
        ? "Criar Conta e Ver Pedidos"
        : "Entrar e Ver Meus Pedidos";
    }
    if (dom.btnToggleCustAuthMode) {
      dom.btnToggleCustAuthMode.textContent = customerRegisterMode
        ? "Já tenho conta? Fazer login"
        : "Primeira vez? Criar conta rápida de cliente";
    }
    dom.custForgotWrap?.classList.toggle("hidden", customerRegisterMode);
    dom.custAuthError?.classList.add("hidden");
  }

  async function handleCustomerForgotPassword() {
    const client = window.supabaseClient;
    if (!client) return;

    const email = String(dom.custAuthEmail?.value || "").trim();
    if (!email || !email.includes("@")) {
      if (dom.custAuthError) {
        dom.custAuthError.textContent = "Digite seu e-mail acima e clique novamente em Esqueci minha senha.";
        dom.custAuthError.classList.remove("hidden");
      }
      dom.custAuthEmail?.focus();
      return;
    }

    dom.custAuthError?.classList.add("hidden");
    if (dom.btnCustForgotPassword) dom.btnCustForgotPassword.disabled = true;

    try {
      const redirectUrl = new URL(window.location.href);
      redirectUrl.searchParams.set("recuperar_senha", "1");
      redirectUrl.hash = "";

      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: redirectUrl.toString()
      });
      if (error) throw error;
      showToast(
        "Link de recuperação enviado!",
        "Verifique seu e-mail (e spam) para cadastrar uma nova senha.",
        "success",
        7500
      );
    } catch (err) {
      if (dom.custAuthError) {
        dom.custAuthError.textContent = err.message || "Erro ao enviar e-mail de recuperação.";
        dom.custAuthError.classList.remove("hidden");
      }
    } finally {
      if (dom.btnCustForgotPassword) dom.btnCustForgotPassword.disabled = false;
    }
  }

  async function openCustomerOrdersModal() {
    if (!customerSession?.user || !currentLoja || !dom.customerOrdersModal) return;
    if (dom.customerOrdersEmail) {
      dom.customerOrdersEmail.textContent = customerSession.user.email || "";
    }
    if (dom.btnOrdersEnablePush) {
      dom.btnOrdersEnablePush.classList.toggle("hidden", !currentLoja.aceita_notificacao_recompra);
    }

    dom.customerOrdersModal.classList.add("active");
    if (dom.customerOrdersList) {
      dom.customerOrdersList.innerHTML = `<p class="results-subtitle">Carregando seus pedidos...</p>`;
    }

    try {
      const { data, error } = await window.supabaseClient
        .from("pedidos")
        .select("*")
        .eq("loja_id", currentLoja.id)
        .eq("cliente_user_id", customerSession.user.id)
        .order("created_at", { ascending: false })
        .limit(30);

      if (error) throw error;
      const list = Array.isArray(data) ? data : [];

      if (list.length === 0) {
        dom.customerOrdersList.innerHTML = `
          <div class="empty-cart-box">
            <p>Você ainda não tem pedidos registrados nesta conta.</p>
            <small>Faça um pedido conectado para acompanhar o status e repetir compras em 1 clique.</small>
          </div>`;
        return;
      }

      const { formatOrderStatusLabel, getOrderStatusBadgeClass } = window.StoreUtils;
      dom.customerOrdersList.innerHTML = list
        .map((ord) => {
          const items = Array.isArray(ord.itens_resumo) ? ord.itens_resumo : [];
          const itemsSummary = items
            .map((i) => `${i.quantidade}x ${i.produto_nome}${i.variacao_label ? ` (${i.variacao_label})` : ""}`)
            .join(" • ");

          return `
            <div class="customer-order-card">
              <div class="customer-order-head">
                <div>
                  <strong>#${escapeHTML(ord.protocolo)}</strong>
                  <div style="font-size:0.78rem;color:var(--text-muted);">
                    ${new Date(ord.created_at).toLocaleString("pt-BR")} • Total: <strong>${formatBRL(ord.total)}</strong>
                  </div>
                </div>
                <span class="badge ${getOrderStatusBadgeClass(ord.status)}">${escapeHTML(formatOrderStatusLabel(ord.status))}</span>
              </div>
              <div class="customer-order-items">${escapeHTML(itemsSummary)}</div>
              <button type="button" class="btn btn-outline btn-sm" data-repeat-history-order="${escapeHTML(ord.id)}">
                🔁 Pedir Estes Itens Novamente
              </button>
            </div>`;
        })
        .join("");

      dom.customerOrdersList.querySelectorAll("[data-repeat-history-order]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const orderId = btn.getAttribute("data-repeat-history-order");
          const ord = list.find((o) => String(o.id) === String(orderId));
          if (!ord || !Array.isArray(ord.itens_resumo)) return;
          for (const it of ord.itens_resumo) {
            addToCart(it.produto_id, it.variacao_label || "", it.quantidade || 1);
          }
          dom.customerOrdersModal.classList.remove("active");
        });
      });
    } catch (err) {
      if (dom.customerOrdersList) {
        dom.customerOrdersList.innerHTML = `<p class="results-subtitle">Erro ao carregar pedidos: ${escapeHTML(err.message)}</p>`;
      }
    }
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  async function subscribeRepurchasePush() {
    if (!currentLoja?.aceita_notificacao_recompra) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      showToast("Navegador incompatível", "Seu navegador não suporta notificações push nativas.", "warning");
      return;
    }

    try {
      const cfg = await fetchJSON("/api/push-subscribe", { method: "GET" }, 8000);
      if (!cfg?.configured || !cfg?.vapid_public_key) {
        showToast(
          "Lembretes indisponíveis",
          "Lembretes de notificação ainda não estão disponíveis neste navegador.",
          "info"
        );
        return;
      }

      const perm = await window.Notification.requestPermission();
      if (perm !== "granted") {
        showToast("Permissão negada", "Autorize notificações no navegador para receber o lembrete.", "warning");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const existingSub = await reg.pushManager.getSubscription();
      const sub =
        existingSub ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(cfg.vapid_public_key)
        }));

      const headers = { "Content-Type": "application/json" };
      if (customerSession?.access_token) {
        headers.Authorization = `Bearer ${customerSession.access_token}`;
      }

      await fetchJSON(
        "/api/push-subscribe",
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            loja_id: currentLoja.id,
            cliente_whatsapp: lastCreatedCustomerWhatsapp || dom.custWhatsapp?.value || "",
            subscription: sub.toJSON()
          })
        },
        10000
      );

      showToast("Lembrete ativado! 🔔", "Vamos te avisar quando a ração do seu pet estiver acabando.", "success");
    } catch (err) {
      showToast("Não foi possível ativar o lembrete", err.message, "error");
    }
  }

  // --------------------------------------------------------------------------
  // EVENTOS E INICIALIZAÇÃO
  // --------------------------------------------------------------------------

  function bindEvents() {
    // Tela de Loja não encontrada — buscar por slug
    dom.storeSlugFinderForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      const raw = String(dom.storeSlugFinderInput?.value || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
      if (!raw) return;
      const url = new URL(window.location.href);
      url.searchParams.set("loja", raw);
      window.location.href = url.toString();
    });

    // Busca e Ordenação
    dom.searchInput?.addEventListener(
      "input",
      debounce((e) => {
        searchQuery = e.target.value || "";
        applyFiltersAndRender();
      }, 180)
    );
    dom.sortSelect?.addEventListener("change", (e) => {
      sortMode = e.target.value;
      applyFiltersAndRender();
    });
    dom.btnResetFilters?.addEventListener("click", () => {
      activeCategory = "Todos";
      activeSpecialFilter = "";
      searchQuery = "";
      if (dom.searchInput) dom.searchInput.value = "";
      renderCategoryNav();
      applyFiltersAndRender();
    });

    // Categorias
    dom.categoryNav?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-category]");
      if (!btn) return;
      activeCategory = btn.getAttribute("data-category") || "Todos";
      activeSpecialFilter = "";
      renderCategoryNav();
      applyFiltersAndRender();
    });

    dom.visualCategoriesRow?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-visual-cat]");
      if (!btn) return;
      activeCategory = btn.getAttribute("data-visual-cat") || "Todos";
      activeSpecialFilter = btn.getAttribute("data-visual-special") || "";
      renderCategoryNav();
      applyFiltersAndRender();
      document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    function handleCardContainerClick(e) {
      const varBtn = e.target.closest("[data-variant-btn]");
      if (varBtn) {
        const prodId = varBtn.getAttribute("data-variant-btn");
        const label = varBtn.getAttribute("data-variant-label");
        const price = Number(varBtn.getAttribute("data-variant-price"));
        const card = varBtn.closest("[data-product-card]");
        if (card) {
          card.querySelectorAll("[data-variant-btn]").forEach((b) => b.classList.remove("active"));
          varBtn.classList.add("active");
          const priceEl = card.querySelector(`[data-card-price="${prodId}"]`);
          if (priceEl) priceEl.textContent = formatBRL(price);
          const addBtn = card.querySelector(`[data-add-cart="${prodId}"]`);
          if (addBtn) addBtn.setAttribute("data-selected-variant", label || "");
        }
        return true;
      }

      const addBtn = e.target.closest("[data-add-cart]");
      if (addBtn) {
        const prodId = addBtn.getAttribute("data-add-cart");
        const variantLabel = addBtn.getAttribute("data-selected-variant") || "";
        addToCart(prodId, variantLabel, 1);
        return true;
      }

      const openTarget = e.target.closest("[data-open-product]");
      if (openTarget) {
        const prodId = openTarget.getAttribute("data-open-product");
        openProductModal(prodId);
        return true;
      }
      return false;
    }

    // Delegação no Grid de Produtos e nos Carrosséis (preserva scroll ao adicionar ao carrinho)
    dom.productsGrid?.addEventListener("click", handleCardContainerClick);
    dom.storeCarouselsContainer?.addEventListener("click", (e) => {
      const arrowBtn = e.target.closest("[data-carousel-arrow]");
      if (arrowBtn) {
        const dir = Number(arrowBtn.getAttribute("data-carousel-arrow") || 1);
        const track = arrowBtn.closest(".carousel-track-wrap")?.querySelector(".carousel-track");
        if (track) {
          const step = Math.max(240, Math.round(track.clientWidth * 0.72));
          track.scrollBy({ left: dir * step, behavior: "smooth" });
        }
        return;
      }

      const seeAllBtn = e.target.closest("[data-carousel-see-all]");
      if (seeAllBtn) {
        activeCategory = seeAllBtn.getAttribute("data-carousel-see-all") || "Todos";
        activeSpecialFilter = seeAllBtn.getAttribute("data-carousel-special") || "";
        renderCategoryNav();
        applyFiltersAndRender();
        document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }

      handleCardContainerClick(e);
    });

    // Carrinho & Modal de Produto
    dom.openCartBtn?.addEventListener("click", openCartDrawer);
    dom.closeCartBtn?.addEventListener("click", closeCartDrawer);
    dom.cartOverlay?.addEventListener("click", closeCartDrawer);
    dom.closeProductModal?.addEventListener("click", closeProductModal);
    dom.productModal?.addEventListener("click", (e) => {
      if (e.target === dom.productModal) closeProductModal();
    });

    dom.cartItemsContainer?.addEventListener("click", (e) => {
      const minus = e.target.closest("[data-qty-minus]");
      if (minus) {
        updateCartItemQty(
          minus.getAttribute("data-qty-minus"),
          minus.getAttribute("data-qty-var") || "",
          -1
        );
        return;
      }
      const plus = e.target.closest("[data-qty-plus]");
      if (plus) {
        updateCartItemQty(
          plus.getAttribute("data-qty-plus"),
          plus.getAttribute("data-qty-var") || "",
          1
        );
      }
    });

    // Toggle Entrega vs Retirada
    document.querySelectorAll('input[name="deliveryMode"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        deliveryMode = radio.value;
        updateCartTotalsUI();
      });
    });

    // Recompra
    dom.btnRepeatOrderTop?.addEventListener("click", repeatLastOrder);
    dom.btnRepeatOrderCart?.addEventListener("click", repeatLastOrder);

    // Checkout
    dom.btnGoCheckout?.addEventListener("click", openCheckoutModal);
    dom.closeCheckoutModal?.addEventListener("click", closeCheckoutModal);
    dom.btnFinishOrder?.addEventListener("click", closeCheckoutModal);
    dom.checkoutForm?.addEventListener("submit", handleCheckoutSubmit);

    // Máscaras e CEP auxiliar
    dom.custCpf?.addEventListener("input", (e) => {
      e.target.value = maskCPF(e.target.value);
    });
    dom.custWhatsapp?.addEventListener("input", (e) => {
      e.target.value = maskPhone(e.target.value);
    });
    dom.checkoutCep?.addEventListener("input", async (e) => {
      e.target.value = maskCEP(e.target.value);
      const digits = e.target.value.replace(/\D/g, "");
      if (digits.length === 8) {
        const addr = await StoreShipping.lookupAddressByCep(digits);
        if (addr) {
          if (dom.checkoutStreet && !dom.checkoutStreet.value) dom.checkoutStreet.value = addr.rua;
          if (isStoreUsingNeighborhoods() && addr.bairro) {
            const match = storeNeighborhoods.find(
              (b) => normalizeTextCompare(b.nome) === normalizeTextCompare(addr.bairro)
            );
            if (dom.checkoutNeighborhoodSelect) {
              if (match) {
                selectedBairroId = match.id;
                outOfAreaDetectedName = "";
                dom.checkoutNeighborhoodSelect.value = match.id;
              } else {
                selectedBairroId = OUT_OF_AREA_VALUE;
                outOfAreaDetectedName = addr.bairro;
                dom.checkoutNeighborhoodSelect.value = OUT_OF_AREA_VALUE;
              }
              renderStoreConcreteInfoAndSeals();
    syncCheckoutModeFields();
              refreshCheckoutSummaryUI();
            }
          } else if (dom.checkoutNeighborhood && !dom.checkoutNeighborhood.value) {
            dom.checkoutNeighborhood.value = addr.bairro;
          }
        }
      }
    });

    dom.checkoutNeighborhoodSelect?.addEventListener("change", () => {
      selectedBairroId = String(dom.checkoutNeighborhoodSelect.value || "").trim();
      if (selectedBairroId !== OUT_OF_AREA_VALUE) {
        outOfAreaDetectedName = "";
      }
      renderStoreConcreteInfoAndSeals();
    syncCheckoutModeFields();
      refreshCheckoutSummaryUI();
    });

    dom.btnSwitchToPickupCheckout?.addEventListener("click", () => {
      deliveryMode = "retirada";
      selectedBairroId = "";
      outOfAreaDetectedName = "";
      const radioRet = document.querySelector('input[name="deliveryMode"][value="retirada"]');
      if (radioRet) radioRet.checked = true;
      if (dom.checkoutNeighborhoodSelect) dom.checkoutNeighborhoodSelect.value = "";
      renderStoreConcreteInfoAndSeals();
    syncCheckoutModeFields();
      refreshCheckoutSummaryUI();
    });

    // Troco em dinheiro
    dom.changeForInput?.addEventListener("input", () => {
      const calc = updateCartTotalsUI();
      updateCashChangeUI(calc.total);
    });
    dom.noChangeNeeded?.addEventListener("change", () => {
      const calc = updateCartTotalsUI();
      updateCashChangeUI(calc.total);
    });

    // Copiar Pix
    dom.btnCopyPix?.addEventListener("click", async () => {
      const code = dom.pixCopyPasteCode?.value || "";
      const ok = await copyToClipboard(code);
      if (ok) showToast("Código Pix copiado!", "Cole no app do seu banco para concluir.", "success");
    });

    // LGPD
    try {
      if (!localStorage.getItem("petdelivery_lgpd_ok")) {
        dom.lgpdBanner?.classList.remove("hidden");
      }
    } catch (_) {}
    dom.btnAcceptLgpd?.addEventListener("click", () => {
      try {
        localStorage.setItem("petdelivery_lgpd_ok", "1");
      } catch (_) {}
      dom.lgpdBanner?.classList.add("hidden");
    });

    // Service Worker
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }

    // Cupom de desconto no carrinho e no checkout
    dom.btnApplyCoupon?.addEventListener("click", () => applyDiscountCoupon("cart"));
    dom.btnApplyCheckoutCoupon?.addEventListener("click", () => applyDiscountCoupon("checkout"));
    dom.btnRemoveCheckoutCoupon?.addEventListener("click", removeDiscountCoupon);
    dom.couponInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        applyDiscountCoupon("cart");
      }
    });
    dom.checkoutCouponInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        applyDiscountCoupon("checkout");
      }
    });

    // Login, Cadastro e Histórico do Cliente
    dom.openCustomerAuthBtn?.addEventListener("click", () => {
      if (customerSession?.user) {
        openCustomerOrdersModal();
      } else {
        dom.customerAuthModal?.classList.add("active");
      }
    });
    dom.closeCustomerAuthModal?.addEventListener("click", () => dom.customerAuthModal?.classList.remove("active"));
    dom.closeCustomerOrdersModal?.addEventListener("click", () => dom.customerOrdersModal?.classList.remove("active"));
    dom.btnToggleCustAuthMode?.addEventListener("click", toggleCustomerAuthMode);
    dom.btnCustForgotPassword?.addEventListener("click", handleCustomerForgotPassword);

    dom.customerAuthForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const client = window.supabaseClient;
      if (!client) return;
      const email = String(dom.custAuthEmail?.value || "").trim();
      const password = String(dom.custAuthPassword?.value || "");
      dom.custAuthError?.classList.add("hidden");
      if (dom.btnCustAuthSubmit) dom.btnCustAuthSubmit.disabled = true;

      try {
        if (customerRecoveryMode) {
          if (password.length < 6) {
            throw new Error("A nova senha deve ter no mínimo 6 caracteres.");
          }
          const { error } = await client.auth.updateUser({ password });
          if (error) throw error;

          try {
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete("recuperar_senha");
            cleanUrl.hash = "";
            window.history.replaceState({}, "", cleanUrl.toString());
          } catch (_) {}

          const { data: sessData } = await client.auth.getSession();
          customerSession = sessData?.session || customerSession;
          exitCustomerRecoveryMode();
          updateCustomerAuthButtonUI();
          dom.customerAuthModal?.classList.remove("active");
          showToast("Senha atualizada!", "Sua nova senha já está ativa.", "success");
          openCustomerOrdersModal();
        } else if (customerRegisterMode) {
          const { data, error } = await client.auth.signUp({ email, password });
          if (error) throw error;
          if (data?.session) {
            customerSession = data.session;
            updateCustomerAuthButtonUI();
            dom.customerAuthModal?.classList.remove("active");
            openCustomerOrdersModal();
          } else {
            showToast("Conta criada!", "Confirme seu e-mail (se solicitado) e faça login.", "success");
            toggleCustomerAuthMode();
          }
        } else {
          const { data, error } = await client.auth.signInWithPassword({ email, password });
          if (error) throw error;
          customerSession = data.session;
          updateCustomerAuthButtonUI();
          dom.customerAuthModal?.classList.remove("active");
          openCustomerOrdersModal();
        }
      } catch (err) {
        if (dom.custAuthError) {
          dom.custAuthError.textContent = err.message || "Falha ao entrar.";
          dom.custAuthError.classList.remove("hidden");
        }
      } finally {
        if (dom.btnCustAuthSubmit) dom.btnCustAuthSubmit.disabled = false;
      }
    });

    dom.btnCustomerLogout?.addEventListener("click", async () => {
      await window.supabaseClient?.auth.signOut();
      customerSession = null;
      updateCustomerAuthButtonUI();
      dom.customerOrdersModal?.classList.remove("active");
      showToast("Você saiu da conta", "", "info");
    });

    // Lembrete Push de Recompra (Enterprise)
    dom.btnEnableRepurchasePush?.addEventListener("click", subscribeRepurchasePush);
    dom.btnOrdersEnablePush?.addEventListener("click", subscribeRepurchasePush);
  }

  async function init() {
    cacheDOM();
    bindEvents();

    const storeRes = await StoreContext.loadActiveStore();
    if (!storeRes.ok) {
      if (storeRes.reason === "redirecting_landing") return;
      StoreContext.showStoreNotFoundScreen(storeRes);
      return;
    }

    currentLoja = storeRes.loja;
    StoreContext.showStoreAppScreen();
    renderStoreBranding();
    loadCartFromStorage();
    renderCart();

    // Restaura sessão do cliente se logado e trata retorno de redefinição de senha
    if (window.supabaseClient) {
      try {
        const isRecoveryUrl =
          window.location.hash.includes("type=recovery") ||
          new URLSearchParams(window.location.search).get("recuperar_senha") === "1";

        window.supabaseClient.auth.onAuthStateChange((event, session) => {
          if (event === "PASSWORD_RECOVERY") {
            customerSession = session;
            updateCustomerAuthButtonUI();
            enterCustomerRecoveryMode();
          }
        });

        const { data } = await window.supabaseClient.auth.getSession();
        if (data?.session) {
          customerSession = data.session;
          updateCustomerAuthButtonUI();
          if (isRecoveryUrl) {
            enterCustomerRecoveryMode();
          }
        }
      } catch (_) {}
    }

    await Promise.all([loadCatalogFromSupabase(), loadStoreNeighborhoods()]);

    // Se vier com ?p=produtoId na URL, abre o modal do produto diretamente
    try {
      const params = new URLSearchParams(window.location.search);
      const pid = params.get("p");
      if (pid) openProductModal(pid);
    } catch (_) {}
  }

  document.addEventListener("DOMContentLoaded", init);
})();
