// ============================================================================
// PAINEL ADMINISTRATIVO MULTI-USUÁRIO (MULTI-TENANT SAAS — CASAS DE RAÇÃO)
// ============================================================================
(function () {
  const {
    DEFAULT_PET_CATEGORIES,
    formatBRL,
    escapeHTML,
    isSafeImageUrl,
    slugify,
    maskPhone,
    normalizeHexColor,
    normalizeProductVariations,
    normalizePetAttributes,
    formatOrderStatusLabel,
    getOrderStatusBadgeClass,
    formatPaymentMethodLabel,
    buildWhatsAppUrl,
    copyToClipboard,
    fetchJSON
  } = window.StoreUtils;

  const showToast = window.storeToast;
  const showConfirm = window.storeConfirm;
  const showPrompt = window.storePrompt;

  // Colunas seguras da tabela lojas (NUNCA seleciona mp_access_token nem mp_webhook_secret)
  const LOJA_SAFE_COLUMNS =
    "id,owner_id,slug,dominio_customizado,nome,slogan,whatsapp,instagram,endereco_texto,cidade,horario_funcionamento,logo_url,cor_primaria,cor_secundaria,taxa_entrega_fixa,pedido_minimo,frete_gratis_acima_de,tempo_estimado_entrega,aceita_retirada,aceita_pagamento_na_entrega,modo_taxa_entrega,mp_public_key,ntfy_topic,aberto,mensagem_fechado,ativo,plano,status_assinatura,assinatura_valida_ate,created_at,updated_at";

  // Estado da sessão e da loja do usuário autenticado
  let currentSession = null;
  let ownerLojas = [];
  let currentLoja = null;
  let products = [];
  let categories = [];
  let orders = [];
  let saasPlans = [];
  let storeInvoices = [];
  let storeCoupons = [];
  let storeBairros = [];
  let storeMembers = [];
  let caixaHistory = [];
  let caixaOrders = [];
  let caixaShiftStartIso = "";
  let editorVariations = [];
  let isRegisterMode = false;
  let isPasswordRecoveryMode = false;
  let pendingOnboardingRedirect = false;
  let knownOrderIds = new Set();
  let ordersInitialLoaded = false;
  let ordersPollingTimer = null;
  let orderSoundEnabled = true;
  let saasSupportPhoneRaw = "";
  let selectedBillingPeriod = "anual";
  let dashboardOrders = [];
  let dashPeriod = "mes";
  let dashCustomStart = "";
  let dashCustomEnd = "";
  let dashCalYear = 0;
  let dashCalMonth = 0;
  let dashSelectedDay = "";
  let activeAdminTab = "produtos";

  const dom = {};

  function cacheDOM() {
    const ids = [
      "loginSection",
      "authCardTitle",
      "authCardSubtitle",
      "loginForm",
      "adminEmailGroup",
      "adminEmail",
      "adminPasswordLabel",
      "adminPassword",
      "loginError",
      "btnAuthSubmit",
      "forgotPasswordWrap",
      "btnForgotPassword",
      "btnToggleAuthMode",
      "onboardingLojaSection",
      "onboardingLojaForm",
      "onbNome",
      "onbSlug",
      "onbWhatsapp",
      "onbCidade",
      "onbTaxaEntrega",
      "onbPedidoMinimo",
      "btnCreateFirstStore",
      "btnOnboardingLogout",
      "adminDashboard",
      "adminActiveStoreName",
      "adminRoleBadge",
      "adminUserEmail",
      "storeSwitcherWrap",
      "adminStoreSwitcher",
      "btnStoreOpenToggle",
      "storeOpenSwitchLabel",
      "btnViewStore",
      "btnSaasSupport",
      "btnLogout",
      "saasGlobalNoticeBanner",
      "saasGlobalNoticeText",
      "subscriptionAlertBanner",
      "subscriptionAlertText",
      "btnGoToPlansTab",
      "storePublicUrlPreview",
      "btnCopyStoreUrl",
      "tabAssinatura",
      "btnTabProdutos",
      "btnTabDashboard",
      "btnTabCategorias",
      "btnTabPedidos",
      "btnTabCaixa",
      "btnTabBairros",
      "btnTabCupons",
      "btnTabRecompra",
      "btnTabEquipe",
      "btnTabLojaConfig",
      "btnTabAssinatura",
      "tabDashboard",
      "btnRefreshDashboard",
      "btnDashExportCsv",
      "dashPeriodGroup",
      "dashCustomDatesWrap",
      "dashDateStart",
      "dashDateEnd",
      "btnApplyDashCustom",
      "dashQuickStrip",
      "dashKpisGrid",
      "dashChartSubtitle",
      "dashRevenueChart",
      "dashCashBreakdown",
      "btnCalPrevMonth",
      "dashCalMonthLabel",
      "btnCalNextMonth",
      "btnCalTodayMonth",
      "dashCalendarGrid",
      "dashDayDetailBox",
      "dashDayDetailTitle",
      "dashDayDetailSummary",
      "dashDayDetailOrders",
      "dashAdvancedLockedBox",
      "dashAdvancedWrap",
      "dashTopProducts",
      "dashTopBairros",
      "dashLowStockList",
      "adminBillingToggle",
      "currentPlanSummaryCard",
      "plansGridContainer",
      "invoicesHistoryList",
      "domainPlanHint",
      "mpPlanHint",
      "ntfyPlanHint",
      "btnCopyStoreUrl",
      "formTitle",
      "productForm",
      "prodId",
      "prodName",
      "prodCategory",
      "prodStock",
      "prodPrice",
      "prodPromoPrice",
      "prodDiasRecompra",
      "prodAttrMarca",
      "prodAttrEspecie",
      "prodAttrIdade",
      "prodAttrPorte",
      "prodAttrSabor",
      "btnAddVariation",
      "variationEditorList",
      "prodDesc",
      "prodImageFile",
      "prodImageUrl",
      "imagePreviewBox",
      "imagePreviewImg",
      "prodDestaque",
      "prodActive",
      "btnSaveProduct",
      "btnCancelEdit",
      "adminProdCount",
      "btnImportStarterCatalog",
      "adminSearchProd",
      "adminProductsList",
      "categoryForm",
      "catNome",
      "catOrdem",
      "btnSeedPetCategories",
      "adminCatCount",
      "adminCategoriesList",
      "adminOrdersAlertBadge",
      "adminOrderStatusFilter",
      "btnToggleOrderSound",
      "btnRefreshOrders",
      "adminOrdersList",
      "couponsLockedBox",
      "couponsContentWrap",
      "couponForm",
      "cupomCodigo",
      "cupomTipo",
      "cupomValor",
      "cupomMinimo",
      "cupomLimite",
      "cupomValidade",
      "btnSaveCoupon",
      "adminCouponsList",
      "bairrosLockedBox",
      "bairrosContentWrap",
      "cfgModoTaxaEntrega",
      "btnSaveModoTaxaEntrega",
      "bairroFormTitle",
      "bairroForm",
      "bairroEditId",
      "bairroNome",
      "bairroTaxa",
      "bairroFreteGratis",
      "bairroTempo",
      "btnSaveBairro",
      "btnCancelBairroEdit",
      "adminBairrosCount",
      "adminBairrosList",
      "recompraLockedBox",
      "recompraContentWrap",
      "btnRefreshRecompra",
      "adminRecompraList",
      "lojaSettingsForm",
      "cfgLojaNome",
      "cfgLojaSlug",
      "cfgDominioCustomizado",
      "cfgLojaSlogan",
      "cfgLojaWhatsapp",
      "cfgLojaInstagram",
      "cfgLojaCidade",
      "cfgLojaTempoEntrega",
      "cfgLojaEndereco",
      "cfgLojaHorario",
      "cfgLogoFile",
      "cfgLogoUrl",
      "cfgCorPrimariaPicker",
      "cfgCorPrimaria",
      "cfgCorSecundariaPicker",
      "cfgCorSecundaria",
      "storeLivePreview",
      "prevStoreLogoImg",
      "prevStoreLogoFallback",
      "prevStoreName",
      "prevStoreCity",
      "prevStoreHours",
      "prevStoreDeliveryChip",
      "prevStoreBtn",
      "prevStoreBadge",
      "cfgTaxaEntrega",
      "cfgPedidoMinimo",
      "cfgFreteGratisAcima",
      "cfgAceitaRetirada",
      "cfgMensagemFechado",
      "cfgAceitaEntregaPag",
      "lojaCredentialsForm",
      "cfgMpPublicKey",
      "cfgMpAccessToken",
      "cfgTokenStatusBadge",
      "chkClearMpToken",
      "cfgMpWebhookSecret",
      "cfgWebhookStatusBadge",
      "chkClearMpWebhook",
      "cfgNtfyTopic",
      "cfgCredOwnerPassword",
      "btnSaveCredentials",
      "btnSaveLojaSettings",
      "caixaLockedBox",
      "caixaContentWrap",
      "caixaShiftSinceLabel",
      "caixaOperatorLabel",
      "btnRefreshCaixa",
      "caixaSysDinheiro",
      "caixaSysCartao",
      "caixaSysMp",
      "caixaSysTaxas",
      "caixaSysTotal",
      "caixaSysQtd",
      "closeShiftForm",
      "caixaDinheiroInformado",
      "caixaCartaoInformado",
      "caixaDiffDinheiro",
      "caixaDiffCartao",
      "caixaObservacoes",
      "btnCloseShift",
      "caixaHistorySubtitle",
      "caixaHistoryList",
      "equipeLockedBox",
      "equipeContentWrap",
      "createMemberForm",
      "memberNome",
      "memberEmail",
      "memberPassword",
      "memberPapel",
      "memberEditProdWrap",
      "memberPodeEditarProdutos",
      "btnCreateMember",
      "adminMembersCount",
      "btnRefreshMembers",
      "adminMembersList"
    ];
    for (const id of ids) {
      dom[id] = document.getElementById(id);
    }
  }

  // --------------------------------------------------------------------------
  // AUTENTICAÇÃO E IDENTIFICAÇÃO AUTOMÁTICA DA LOJA DO USUÁRIO
  // --------------------------------------------------------------------------

  function showAuthScreen() {
    dom.loginSection?.classList.remove("hidden");
    dom.onboardingLojaSection?.classList.add("hidden");
    dom.adminDashboard?.classList.add("hidden");
  }

  function showOnboardingScreen() {
    dom.loginSection?.classList.add("hidden");
    dom.onboardingLojaSection?.classList.remove("hidden");
    dom.adminDashboard?.classList.add("hidden");
  }

  function showDashboardScreen() {
    dom.loginSection?.classList.add("hidden");
    dom.onboardingLojaSection?.classList.add("hidden");
    dom.adminDashboard?.classList.remove("hidden");
  }

  function enterAdminRecoveryMode() {
    isPasswordRecoveryMode = true;
    showAuthScreen();
    dom.adminEmailGroup?.classList.add("hidden");
    dom.forgotPasswordWrap?.classList.add("hidden");
    dom.btnToggleAuthMode?.classList.add("hidden");
    if (dom.adminEmail) dom.adminEmail.required = false;
    if (dom.adminPassword) dom.adminPassword.value = "";
    if (dom.authCardTitle) dom.authCardTitle.textContent = "Definir Nova Senha";
    if (dom.authCardSubtitle) {
      dom.authCardSubtitle.textContent = "Digite sua nova senha abaixo (mínimo 6 caracteres) para acessar sua loja.";
    }
    if (dom.adminPasswordLabel) dom.adminPasswordLabel.textContent = "Nova Senha";
    if (dom.btnAuthSubmit) dom.btnAuthSubmit.textContent = "Salvar Nova Senha e Entrar";
    dom.loginError?.classList.add("hidden");
  }

  function exitAdminRecoveryMode() {
    isPasswordRecoveryMode = false;
    dom.adminEmailGroup?.classList.remove("hidden");
    dom.forgotPasswordWrap?.classList.toggle("hidden", isRegisterMode);
    if (dom.btnToggleAuthMode && dom.btnToggleAuthMode.dataset.disabledBySaas !== "1") {
      dom.btnToggleAuthMode.classList.remove("hidden");
    }
    if (dom.adminEmail) dom.adminEmail.required = true;
    if (dom.adminPasswordLabel) dom.adminPasswordLabel.textContent = "Senha";
    if (dom.authCardTitle) {
      dom.authCardTitle.textContent = isRegisterMode ? "Criar Conta de Lojista" : "Acesso do Lojista";
    }
    if (dom.authCardSubtitle) {
      dom.authCardSubtitle.textContent = isRegisterMode
        ? "Cadastre seu e-mail e senha para criar e gerenciar sua própria casa de ração."
        : "Entre com sua conta Supabase para gerenciar sua loja, produtos e pedidos.";
    }
    if (dom.btnAuthSubmit) {
      dom.btnAuthSubmit.textContent = isRegisterMode ? "Criar Conta" : "Entrar no Painel";
    }
    dom.loginError?.classList.add("hidden");
  }

  function toggleAuthMode() {
    if (isPasswordRecoveryMode) exitAdminRecoveryMode();
    isRegisterMode = !isRegisterMode;
    if (dom.authCardTitle) {
      dom.authCardTitle.textContent = isRegisterMode ? "Criar Conta de Lojista" : "Acesso do Lojista";
    }
    if (dom.authCardSubtitle) {
      dom.authCardSubtitle.textContent = isRegisterMode
        ? "Cadastre seu e-mail e senha para criar e gerenciar sua própria casa de ração."
        : "Entre com sua conta Supabase para gerenciar sua loja, produtos e pedidos.";
    }
    if (dom.btnAuthSubmit) {
      dom.btnAuthSubmit.textContent = isRegisterMode ? "Criar Conta" : "Entrar no Painel";
    }
    if (dom.btnToggleAuthMode) {
      dom.btnToggleAuthMode.textContent = isRegisterMode
        ? "Já possui conta? Fazer login"
        : "Não tem conta? Criar cadastro de lojista";
    }
    dom.forgotPasswordWrap?.classList.toggle("hidden", isRegisterMode);
    dom.loginError?.classList.add("hidden");
  }

  async function handleForgotPassword() {
    const client = window.supabaseClient;
    if (!client) {
      showToast("Configuração ausente", "Preencha supabaseUrl e supabaseAnonKey em js/config.js.", "error");
      return;
    }

    const email = String(dom.adminEmail?.value || "").trim();
    if (!email || !email.includes("@")) {
      if (dom.loginError) {
        dom.loginError.textContent = "Digite seu e-mail no campo acima e clique novamente em Esqueci minha senha.";
        dom.loginError.classList.remove("hidden");
      }
      dom.adminEmail?.focus();
      return;
    }

    dom.loginError?.classList.add("hidden");
    if (dom.btnForgotPassword) dom.btnForgotPassword.disabled = true;

    try {
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/admin?recuperar_senha=1`
      });
      if (error) throw error;
      showToast(
        "Link de recuperação enviado!",
        "Verifique sua caixa de entrada e spam para criar uma nova senha.",
        "success",
        7500
      );
    } catch (err) {
      if (dom.loginError) {
        dom.loginError.textContent = err.message || "Não foi possível enviar o link de recuperação.";
        dom.loginError.classList.remove("hidden");
      }
    } finally {
      if (dom.btnForgotPassword) dom.btnForgotPassword.disabled = false;
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    const client = window.supabaseClient;
    if (!client) {
      showToast("Configuração ausente", "Preencha supabaseUrl e supabaseAnonKey em js/config.js.", "error");
      return;
    }

    const email = String(dom.adminEmail?.value || "").trim();
    const password = String(dom.adminPassword?.value || "");
    dom.loginError?.classList.add("hidden");

    if (dom.btnAuthSubmit) dom.btnAuthSubmit.disabled = true;

    try {
      if (isPasswordRecoveryMode) {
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

        const { data: sessionData } = await client.auth.getSession();
        currentSession = sessionData?.session || currentSession;
        exitAdminRecoveryMode();
        showToast("Senha atualizada com sucesso!", "Bem-vindo de volta ao painel.", "success");
        await loadOwnerStoresAndEnter();
      } else if (isRegisterMode) {
        const { data, error } = await client.auth.signUp({ email, password });
        if (error) throw error;
        if (data?.session) {
          currentSession = data.session;
          await loadOwnerStoresAndEnter();
        } else {
          showToast(
            "Cadastro realizado!",
            "Confirme seu e-mail (se exigido no Supabase) e faça login.",
            "success"
          );
          toggleAuthMode();
        }
      } else {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        currentSession = data.session;
        await loadOwnerStoresAndEnter();
      }
    } catch (err) {
      if (dom.loginError) {
        dom.loginError.textContent = err.message || "Falha na autenticação.";
        dom.loginError.classList.remove("hidden");
      }
    } finally {
      if (dom.btnAuthSubmit) dom.btnAuthSubmit.disabled = false;
    }
  }

  async function handleLogout() {
    stopOrdersAutoPolling();
    knownOrderIds.clear();
    ordersInitialLoaded = false;
    document.title = "Painel do Lojista — PAR Pets";
    await window.supabaseClient?.auth.signOut();
    currentSession = null;
    ownerLojas = [];
    currentLoja = null;
    showAuthScreen();
  }

  // --------------------------------------------------------------------------
  // PERFIS DE ACESSO (RBAC: owner | gerente | operador)
  // --------------------------------------------------------------------------

  function getCurrentRole() {
    if (!currentLoja) return "owner";
    if (currentLoja.owner_id && currentSession?.user?.id) {
      if (String(currentLoja.owner_id) === String(currentSession.user.id)) return "owner";
    }
    const papel = String(currentLoja.meu_papel || "owner").trim().toLowerCase();
    return papel === "operador" || papel === "gerente" ? papel : "owner";
  }

  function isStoreOwner() {
    return getCurrentRole() === "owner";
  }

  function isStoreGerente() {
    return getCurrentRole() === "gerente";
  }

  function canEditStoreProducts() {
    if (isStoreOwner() || isStoreGerente()) return true;
    return Boolean(currentLoja?.pode_editar_produtos);
  }

  function getCurrentOperatorName() {
    const memberName = String(currentLoja?.meu_nome_membro || "").trim();
    if (memberName) return memberName;
    const email = String(currentSession?.user?.email || "").trim();
    return isStoreOwner() ? `Proprietário (${email || "dono"})` : email || "Operador";
  }

  function getAllowedTabsForRole() {
    if (isStoreOwner()) {
      return [
        "produtos",
        "dashboard",
        "categorias",
        "pedidos",
        "caixa",
        "bairros",
        "cupons",
        "recompra",
        "equipe",
        "lojaConfig",
        "assinatura"
      ];
    }
    if (isStoreGerente()) {
      return ["pedidos", "caixa", "produtos", "categorias"];
    }
    const tabs = ["pedidos", "caixa"];
    if (canEditStoreProducts()) tabs.push("produtos");
    return tabs;
  }

  function applyRoleRestrictionsUI() {
    const owner = isStoreOwner();
    const role = getCurrentRole();
    const allowed = getAllowedTabsForRole();

    if (dom.adminRoleBadge) {
      if (owner) {
        dom.adminRoleBadge.classList.add("hidden");
      } else {
        dom.adminRoleBadge.textContent = role === "gerente" ? "Gerente" : "Operador / Caixa";
        dom.adminRoleBadge.className = `badge role-badge ${role === "gerente" ? "badge-aguardando_preparo" : "badge-pago"}`;
      }
    }

    const tabBtnMap = {
      produtos: dom.btnTabProdutos,
      dashboard: dom.btnTabDashboard,
      categorias: dom.btnTabCategorias,
      pedidos: dom.btnTabPedidos,
      caixa: dom.btnTabCaixa,
      bairros: dom.btnTabBairros,
      cupons: dom.btnTabCupons,
      recompra: dom.btnTabRecompra,
      equipe: dom.btnTabEquipe,
      lojaConfig: dom.btnTabLojaConfig,
      assinatura: dom.btnTabAssinatura
    };
    Object.entries(tabBtnMap).forEach(([tabName, btn]) => {
      btn?.classList.toggle("hidden", !allowed.includes(tabName));
    });

    if (dom.btnStoreOpenToggle) {
      dom.btnStoreOpenToggle.disabled = !owner;
      dom.btnStoreOpenToggle.title = owner ? "" : "Apenas o proprietário altera o status da loja";
    }
    if (!owner) {
      dom.subscriptionAlertBanner?.classList.add("hidden");
      dom.btnSaasSupport?.classList.add("hidden");
    }
    if (dom.btnSeedPetCategories) {
      dom.btnSeedPetCategories.classList.toggle("hidden", !owner && !isStoreGerente());
    }
  }

  function mergeLojaPreservingMeta(updatedRow, prevLoja) {
    return {
      ...(prevLoja || {}),
      ...updatedRow,
      mp_token_configurado:
        updatedRow.mp_token_configurado !== undefined
          ? Boolean(updatedRow.mp_token_configurado)
          : Boolean(prevLoja?.mp_token_configurado),
      mp_token_final:
        updatedRow.mp_token_final !== undefined
          ? String(updatedRow.mp_token_final || "")
          : String(prevLoja?.mp_token_final || ""),
      mp_webhook_configurado:
        updatedRow.mp_webhook_configurado !== undefined
          ? Boolean(updatedRow.mp_webhook_configurado)
          : Boolean(prevLoja?.mp_webhook_configurado),
      meu_papel: updatedRow.meu_papel || prevLoja?.meu_papel || "owner",
      pode_editar_produtos:
        updatedRow.pode_editar_produtos !== undefined
          ? Boolean(updatedRow.pode_editar_produtos)
          : prevLoja?.pode_editar_produtos !== false,
      meu_nome_membro:
        updatedRow.meu_nome_membro !== undefined
          ? String(updatedRow.meu_nome_membro || "")
          : String(prevLoja?.meu_nome_membro || "")
    };
  }

  async function loadOwnerStoresAndEnter() {
    const client = window.supabaseClient;
    if (!client || !currentSession?.user) {
      showAuthScreen();
      return;
    }

    let data = null;
    let error = null;

    const painelRes = await client
      .from("lojas_painel")
      .select("*")
      .order("created_at", { ascending: true });

    if (!painelRes.error) {
      data = painelRes.data;
    } else if (/lojas_painel|PGRST205|42P01|does not exist/i.test(painelRes.error.message || "")) {
      const legacyRes = await client
        .from("lojas")
        .select(LOJA_SAFE_COLUMNS)
        .eq("owner_id", currentSession.user.id)
        .order("created_at", { ascending: true });
      data = legacyRes.data;
      error = legacyRes.error;
    } else {
      error = painelRes.error;
    }

    if (error) {
      showToast("Erro ao buscar sua loja", error.message, "error");
      return;
    }

    ownerLojas = Array.isArray(data)
      ? data.map((row) => mergeLojaPreservingMeta(row, null))
      : [];
    if (ownerLojas.length === 0) {
      showOnboardingScreen();
      return;
    }

    // Seleciona pela query ?loja=slug se pertencer ao usuário, ou a primeira loja
    let selected = ownerLojas[0];
    try {
      const slugParam = new URLSearchParams(window.location.search).get("loja");
      const matched = slugParam && ownerLojas.find((l) => l.slug === slugParam);
      if (matched) selected = matched;
    } catch (_) {}

    await selectActiveStore(selected.id);
    showDashboardScreen();
  }

  async function selectActiveStore(lojaId) {
    currentLoja = ownerLojas.find((l) => l.id === lojaId) || ownerLojas[0];
    if (!currentLoja) return;

    if (dom.adminActiveStoreName) dom.adminActiveStoreName.textContent = currentLoja.nome;
    if (dom.adminUserEmail) dom.adminUserEmail.textContent = currentSession?.user?.email || "";

    const publicUrl = currentLoja.dominio_customizado
      ? `https://${currentLoja.dominio_customizado}`
      : `${window.location.origin}/?loja=${encodeURIComponent(currentLoja.slug)}`;
    if (dom.storePublicUrlPreview) dom.storePublicUrlPreview.textContent = publicUrl;
    if (dom.btnViewStore) dom.btnViewStore.href = `/?loja=${encodeURIComponent(currentLoja.slug)}`;

    if (dom.storeSwitcherWrap && dom.adminStoreSwitcher) {
      dom.storeSwitcherWrap.classList.toggle("hidden", ownerLojas.length <= 1);
      dom.adminStoreSwitcher.innerHTML = ownerLojas
        .map((l) => `<option value="${escapeHTML(l.id)}" ${l.id === currentLoja.id ? "selected" : ""}>${escapeHTML(l.nome)}</option>`)
        .join("");
    }

    applyRoleRestrictionsUI();
    updateStoreOpenSwitchUI();
    populateLojaSettingsForm();
    resetProductForm();

    const todayIso = getTodaySaoPauloIsoClient();
    const [curY, curM] = todayIso.split("-").map(Number);
    dashCalYear = curY;
    dashCalMonth = curM;
    dashSelectedDay = todayIso;
    dashCustomStart = `${todayIso.slice(0, 7)}-01`;
    dashCustomEnd = todayIso;
    if (dom.dashDateStart) dom.dashDateStart.value = dashCustomStart;
    if (dom.dashDateEnd) dom.dashDateEnd.value = dashCustomEnd;

    knownOrderIds.clear();
    ordersInitialLoaded = false;

    const owner = isStoreOwner();
    await Promise.all([
      loadCategories(),
      loadProducts(),
      loadOrders(),
      loadSubscriptionData()
    ]);

    const secondaryLoads = [loadCaixaData()];
    if (owner) {
      secondaryLoads.push(
        loadCoupons(),
        loadBairros(),
        loadDashboardOrders({ silent: true }),
        loadStaffMembers()
      );
    }
    await Promise.all(secondaryLoads);

    let hasMpReturn = false;
    try {
      const sp = new URLSearchParams(window.location.search);
      hasMpReturn = Boolean(sp.get("assinatura") && sp.get("fatura"));
    } catch (_) {}

    if (!pendingOnboardingRedirect && !hasMpReturn) {
      const defaultTab = !owner
        ? "pedidos"
        : hasProOrEnterprisePlan()
          ? "dashboard"
          : "produtos";
      switchAdminTab(defaultTab);
    }

    startOrdersAutoPolling();
  }

  async function handleOnboardingSubmit(e) {
    e.preventDefault();
    const client = window.supabaseClient;
    if (!client || !currentSession?.user) return;

    const nome = String(dom.onbNome?.value || "").trim();
    const slug = slugify(dom.onbSlug?.value || nome);
    const whatsapp = String(dom.onbWhatsapp?.value || "").trim();
    const cidade = String(dom.onbCidade?.value || "").trim();
    const taxa = Math.max(0, Number(dom.onbTaxaEntrega?.value || 0));
    const pedidoMinimo = Math.max(0, Number(dom.onbPedidoMinimo?.value || 0));

    if (!nome || !slug || whatsapp.replace(/\D/g, "").length < 10) {
      showToast("Dados obrigatórios", "Informe Nome, Slug válido e WhatsApp.", "warning");
      return;
    }

    if (dom.btnCreateFirstStore) dom.btnCreateFirstStore.disabled = true;

    try {
      const { data: createdLoja, error } = await client
        .from("lojas")
        .insert({
          owner_id: currentSession.user.id,
          nome,
          slug,
          whatsapp,
          cidade,
          taxa_entrega_fixa: taxa,
          pedido_minimo: pedidoMinimo
        })
        .select(LOJA_SAFE_COLUMNS)
        .single();

      if (error) throw error;

      // Cria categorias iniciais de Casa de Ração para o novo lojista
      await client.from("categorias").insert(
        DEFAULT_PET_CATEGORIES.map((catName, idx) => ({
          loja_id: createdLoja.id,
          nome: catName,
          slug: slugify(catName),
          ordem: idx
        }))
      );

      pendingOnboardingRedirect = true;
      await loadOwnerStoresAndEnter();
      if (isStoreSubscriptionUnlocked()) {
        pendingOnboardingRedirect = false;
        showToast(
          "🎁 Teste Grátis Ativado!",
          `Sua loja já está no ar (${String(currentLoja?.plano || "pro").toUpperCase()}) até ${String(currentLoja?.assinatura_valida_ate || "").slice(0, 10)}.`,
          "success",
          7500
        );
        switchAdminTab(hasProOrEnterprisePlan() ? "dashboard" : "produtos");
      } else {
        showToast(
          "Loja cadastrada!",
          "Agora escolha um plano abaixo para liberar sua vitrine ao público.",
          "info",
          6500
        );
        switchAdminTab("assinatura");
      }
    } catch (err) {
      showToast("Erro ao criar loja", err.message || "Verifique se o slug já está em uso.", "error");
    } finally {
      if (dom.btnCreateFirstStore) dom.btnCreateFirstStore.disabled = false;
    }
  }

  // --------------------------------------------------------------------------
  // SWITCH LOJA ABERTA / FECHADA
  // --------------------------------------------------------------------------

  function updateStoreOpenSwitchUI() {
    if (!dom.btnStoreOpenToggle || !dom.storeOpenSwitchLabel || !currentLoja) return;
    const isOpen = currentLoja.aberto !== false;
    dom.btnStoreOpenToggle.classList.toggle("is-open", isOpen);
    dom.btnStoreOpenToggle.classList.toggle("is-closed", !isOpen);
    dom.storeOpenSwitchLabel.textContent = isOpen ? "Loja Aberta" : "Loja Fechada";
  }

  async function toggleStoreOpenStatus() {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const nextOpen = !(currentLoja.aberto !== false);
    dom.btnStoreOpenToggle.classList.add("is-loading");

    try {
      const { data, error } = await client
        .from("lojas")
        .update({ aberto: nextOpen })
        .eq("id", currentLoja.id)
        .eq("owner_id", currentSession.user.id)
        .select(LOJA_SAFE_COLUMNS)
        .single();

      if (error) throw error;
      const merged = mergeLojaPreservingMeta(data, currentLoja);
      currentLoja = merged;
      ownerLojas = ownerLojas.map((l) => (l.id === merged.id ? merged : l));
      updateStoreOpenSwitchUI();
      showToast(
        nextOpen ? "Loja aberta!" : "Loja fechada!",
        nextOpen ? "Clientes já podem finalizar novos pedidos." : "Novos pedidos foram pausados temporariamente.",
        nextOpen ? "success" : "warning"
      );
    } catch (err) {
      showToast("Erro ao alterar expediente", err.message, "error");
    } finally {
      dom.btnStoreOpenToggle.classList.remove("is-loading");
    }
  }

  // --------------------------------------------------------------------------
  // CONVERSÃO AUTOMÁTICA PARA WEBP + UPLOAD ISOLADO POR <loja_id>/
  // --------------------------------------------------------------------------

  async function convertImageToWebP(file, { maxDimension = 1000, quality = 0.82 } = {}) {
    if (!file || file.type === "image/svg+xml") {
      const fallbackExt = (file?.name?.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      return { blob: file, ext: fallbackExt, contentType: file?.type || "application/octet-stream" };
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Não foi possível ler a imagem selecionada."));
        image.src = objectUrl;
      });

      const origW = img.naturalWidth || img.width || maxDimension;
      const origH = img.naturalHeight || img.height || maxDimension;
      const scale = Math.min(1, maxDimension / Math.max(origW, origH));
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const webpBlob = await new Promise((resolve) =>
        canvas.toBlob((blob) => resolve(blob), "image/webp", quality)
      );

      if (webpBlob && webpBlob.size > 0) {
        return { blob: webpBlob, ext: "webp", contentType: "image/webp" };
      }

      const fallbackExt = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      return { blob: file, ext: fallbackExt, contentType: file.type || "image/jpeg" };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function uploadImageToTenantBucket(file, folder = "products") {
    const client = window.supabaseClient;
    if (!client || !currentLoja || !file) return "";

    const maxDimension = folder === "logo" ? 512 : 1000;
    const converted = await convertImageToWebP(file, { maxDimension, quality: 0.82 });
    const filePath = `${currentLoja.id}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${converted.ext}`;

    const { error } = await client.storage
      .from("product-images")
      .upload(filePath, converted.blob, {
        contentType: converted.contentType,
        cacheControl: "31536000",
        upsert: true
      });

    if (error) throw error;

    const { data } = client.storage.from("product-images").getPublicUrl(filePath);
    return data?.publicUrl || "";
  }

  // --------------------------------------------------------------------------
  // CRUD DE CATEGORIAS
  // --------------------------------------------------------------------------

  async function loadCategories() {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const { data, error } = await client
      .from("categorias")
      .select("*")
      .eq("loja_id", currentLoja.id)
      .order("ordem", { ascending: true })
      .order("nome", { ascending: true });

    if (error) {
      showToast("Erro ao carregar categorias", error.message, "error");
      return;
    }

    categories = Array.isArray(data) ? data : [];
    renderCategoriesList();
    renderProductCategorySelect();
  }

  function renderProductCategorySelect(selectedValue = "") {
    if (!dom.prodCategory) return;
    const names = [...new Set([...categories.map((c) => c.nome), ...DEFAULT_PET_CATEGORIES])];
    dom.prodCategory.innerHTML = names
      .map((n) => `<option value="${escapeHTML(n)}" ${n === selectedValue ? "selected" : ""}>${escapeHTML(n)}</option>`)
      .join("");
  }

  function renderCategoriesList() {
    if (dom.adminCatCount) dom.adminCatCount.textContent = `${categories.length} categorias`;
    if (!dom.adminCategoriesList) return;

    if (categories.length === 0) {
      dom.adminCategoriesList.innerHTML = `<p class="results-subtitle">Nenhuma categoria cadastrada ainda.</p>`;
      return;
    }

    dom.adminCategoriesList.innerHTML = categories
      .map(
        (c) => `
        <div class="admin-prod-item">
          <div class="admin-prod-meta">
            <h4>${escapeHTML(c.nome)}</h4>
            <span>Ordem: ${c.ordem} • Slug: ${escapeHTML(c.slug)}</span>
          </div>
          ${isStoreOwner() ? `<button type="button" class="btn btn-danger btn-sm" data-del-cat="${escapeHTML(c.id)}">Excluir</button>` : ""}
        </div>`
      )
      .join("");
  }

  async function handleSaveCategory(e) {
    e.preventDefault();
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const nome = String(dom.catNome?.value || "").trim();
    const ordem = parseInt(dom.catOrdem?.value || "0", 10) || 0;
    const slug = slugify(nome);
    if (!nome || !slug) return;

    const { error } = await client.from("categorias").insert({
      loja_id: currentLoja.id,
      nome,
      slug,
      ordem,
      ativo: true
    });

    if (error) {
      showToast("Erro ao salvar categoria", error.message, "error");
      return;
    }

    if (dom.catNome) dom.catNome.value = "";
    showToast("Categoria criada!", nome, "success");
    await loadCategories();
  }

  async function seedDefaultPetCategories() {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const existingSlugs = new Set(categories.map((c) => c.slug));
    const toInsert = DEFAULT_PET_CATEGORIES.map((nome, idx) => ({
      loja_id: currentLoja.id,
      nome,
      slug: slugify(nome),
      ordem: idx,
      ativo: true
    })).filter((c) => !existingSlugs.has(c.slug));

    if (toInsert.length === 0) {
      showToast("Categorias já existem", "Todas as categorias padrão já estão cadastradas.", "info");
      return;
    }

    const { error } = await client.from("categorias").insert(toInsert);
    if (error) {
      showToast("Erro ao gerar categorias", error.message, "error");
      return;
    }
    showToast("Categorias adicionadas!", `${toInsert.length} categorias criadas.`, "success");
    await loadCategories();
  }

  // --------------------------------------------------------------------------
  // CRUD DE PRODUTOS (COM VARIAÇÕES DE PESO/GRANEL & ATRIBUTOS PET)
  // --------------------------------------------------------------------------

  function renderVariationEditor() {
    if (!dom.variationEditorList) return;
    dom.variationEditorList.innerHTML = editorVariations
      .map(
        (v, idx) => `
        <div class="variation-editor-row" data-var-row="${idx}">
          <input type="text" placeholder="Ex: 1kg, 15kg, Granel (kg)" value="${escapeHTML(v.label)}" data-var-field="label" data-var-idx="${idx}" />
          <input type="number" step="0.01" min="0" placeholder="Preço R$" value="${v.preco ?? ""}" data-var-field="preco" data-var-idx="${idx}" />
          <input type="number" min="0" placeholder="Estoque" value="${v.estoque ?? 0}" data-var-field="estoque" data-var-idx="${idx}" />
          <button type="button" class="variation-remove-btn" data-var-remove="${idx}" aria-label="Remover variação">✕</button>
        </div>`
      )
      .join("");
  }

  function addVariationRow(presetLabel = "") {
    editorVariations.push({ label: presetLabel, preco: "", estoque: 10 });
    renderVariationEditor();
  }

  async function loadProducts() {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const { data, error } = await client
      .from("produtos")
      .select("*")
      .eq("loja_id", currentLoja.id)
      .order("created_at", { ascending: false });

    if (error) {
      showToast("Erro ao carregar produtos", error.message, "error");
      return;
    }

    products = Array.isArray(data) ? data : [];
    renderProductsList();
  }

  // Catálogo base Pet Shop para onboarding rápido (inserido como rascunho/oculto)
  const STARTER_PET_CATALOG = [
    {
      categoria: "Rações Cães",
      nome: "Ração Cães Adultos Carne e Arroz",
      descricao: "Alimento completo e balanceado para cães adultos. Ajuste o preço e adicione a foto antes de ativar.",
      preco: 159.9,
      estoque: 40,
      dias_recompra: 30,
      atributos: { marca: "Modelo", especie: "Cães", idade_pet: "Adulto", porte: "Todos os portes", sabor: "Carne e Arroz" },
      variacoes: [
        { label: "1kg", preco: 16.9, estoque: 10 },
        { label: "10,1kg", preco: 119.9, estoque: 10 },
        { label: "15kg", preco: 159.9, estoque: 10 },
        { label: "Granel (kg)", preco: 14.9, estoque: 10 }
      ]
    },
    {
      categoria: "Rações Cães",
      nome: "Ração Cães Filhotes Frango e Arroz",
      descricao: "Ração rica em proteínas e cálcio para o crescimento saudável de filhotes. Revise preço e foto.",
      preco: 179.9,
      estoque: 30,
      dias_recompra: 30,
      atributos: { marca: "Modelo", especie: "Cães", idade_pet: "Filhote", porte: "Todos os portes", sabor: "Frango e Arroz" },
      variacoes: [
        { label: "1kg", preco: 18.9, estoque: 10 },
        { label: "10,1kg", preco: 134.9, estoque: 10 },
        { label: "15kg", preco: 179.9, estoque: 10 }
      ]
    },
    {
      categoria: "Rações Cães",
      nome: "Ração Cães Raças Pequenas Frango",
      descricao: "Grãos adaptados para cães de pequeno porte e mini. Revise preço e foto.",
      preco: 139.9,
      estoque: 30,
      dias_recompra: 30,
      atributos: { marca: "Modelo", especie: "Cães", idade_pet: "Adulto", porte: "Pequeno / Mini", sabor: "Frango" },
      variacoes: [
        { label: "1kg", preco: 17.9, estoque: 10 },
        { label: "3kg", preco: 49.9, estoque: 10 },
        { label: "10,1kg", preco: 139.9, estoque: 10 }
      ]
    },
    {
      categoria: "Rações Gatos",
      nome: "Ração Gatos Castrados Carne",
      descricao: "Controle urinário e peso ideal para gatos castrados. Ajuste preço, marca e foto.",
      preco: 149.9,
      estoque: 40,
      dias_recompra: 30,
      atributos: { marca: "Modelo", especie: "Gatos", idade_pet: "Adulto", porte: "Todos os portes", sabor: "Carne" },
      variacoes: [
        { label: "1kg", preco: 21.9, estoque: 10 },
        { label: "3kg", preco: 58.9, estoque: 10 },
        { label: "10,1kg", preco: 149.9, estoque: 10 },
        { label: "Granel (kg)", preco: 18.9, estoque: 10 }
      ]
    },
    {
      categoria: "Rações Gatos",
      nome: "Ração Gatos Adultos Frango",
      descricao: "Nutrição diária completa para gatos adultos com sabor irresistível.",
      preco: 139.9,
      estoque: 30,
      dias_recompra: 30,
      atributos: { marca: "Modelo", especie: "Gatos", idade_pet: "Adulto", porte: "Todos os portes", sabor: "Frango" },
      variacoes: [
        { label: "1kg", preco: 19.9, estoque: 10 },
        { label: "10,1kg", preco: 139.9, estoque: 10 },
        { label: "Granel (kg)", preco: 16.9, estoque: 10 }
      ]
    },
    {
      categoria: "Petiscos",
      nome: "Sachê Gatos Adultos Carne 85g",
      descricao: "Alimento úmido saboroso para complementar a hidratação diária do gato.",
      preco: 3.49,
      estoque: 50,
      dias_recompra: null,
      atributos: { marca: "Modelo", especie: "Gatos", idade_pet: "Adulto", porte: "Todos os portes", sabor: "Carne" },
      variacoes: []
    },
    {
      categoria: "Petiscos",
      nome: "Sachê Cães Adultos Frango 100g",
      descricao: "Alimento úmido nutritivo para cães de todos os portes.",
      preco: 3.9,
      estoque: 50,
      dias_recompra: null,
      atributos: { marca: "Modelo", especie: "Cães", idade_pet: "Adulto", porte: "Todos os portes", sabor: "Frango" },
      variacoes: []
    },
    {
      categoria: "Petiscos",
      nome: "Petisco Dental para Cães (7 un.)",
      descricao: "Ajuda a reduzir o tártaro e manter o hálito fresco.",
      preco: 29.9,
      estoque: 20,
      dias_recompra: null,
      atributos: { marca: "Modelo", especie: "Cães", idade_pet: "Adulto", porte: "Todos os portes", sabor: "Original" },
      variacoes: []
    },
    {
      categoria: "Higiene & Banho",
      nome: "Areia Higiênica para Gatos",
      descricao: "Alta absorção e controle de odores para caixa de areia.",
      preco: 14.9,
      estoque: 30,
      dias_recompra: 20,
      atributos: { marca: "Modelo", especie: "Gatos", idade_pet: "Todas as idades", porte: "Todos os portes", sabor: "" },
      variacoes: [
        { label: "4kg", preco: 14.9, estoque: 15 },
        { label: "12kg", preco: 38.9, estoque: 15 }
      ]
    },
    {
      categoria: "Higiene & Banho",
      nome: "Tapete Higiênico para Cães 30 unidades",
      descricao: "Camada absorvente com abas adesivas e atrativo canino.",
      preco: 54.9,
      estoque: 20,
      dias_recompra: 30,
      atributos: { marca: "Modelo", especie: "Cães", idade_pet: "Todas as idades", porte: "Todos os portes", sabor: "" },
      variacoes: []
    },
    {
      categoria: "Higiene & Banho",
      nome: "Shampoo Neutro Cães e Gatos 500ml",
      descricao: "Fórmula suave para banho frequente sem agredir a pele do pet.",
      preco: 19.9,
      estoque: 15,
      dias_recompra: null,
      atributos: { marca: "Modelo", especie: "Cães e Gatos", idade_pet: "Todas as idades", porte: "Todos os portes", sabor: "" },
      variacoes: []
    },
    {
      categoria: "Farmácia Pet",
      nome: "Antipulgas e Carrapatos (Uso Oral)",
      descricao: "Proteção eficaz contra pulgas e carrapatos. Defina marca, peso e preço antes de publicar.",
      preco: 69.9,
      estoque: 10,
      dias_recompra: 30,
      atributos: { marca: "Modelo", especie: "Cães", idade_pet: "Adulto", porte: "Pequeno / Mini", sabor: "" },
      variacoes: []
    }
  ];

  async function handleImportStarterCatalog() {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const existingNames = new Set(
      products.map((p) => String(p.nome || "").trim().toLowerCase())
    );
    let toInsert = STARTER_PET_CATALOG.filter(
      (item) => !existingNames.has(item.nome.trim().toLowerCase())
    );

    if (toInsert.length === 0) {
      showToast(
        "Base já importada",
        "Todos os produtos do catálogo base já existem nesta loja.",
        "info"
      );
      return;
    }

    const activePlan = getActivePlanInfo();
    if (activePlan?.limite_produtos) {
      const remaining = Math.max(0, Number(activePlan.limite_produtos) - products.length);
      if (remaining <= 0) {
        showToast(
          "Limite do plano atingido",
          `Seu plano atual permite até ${activePlan.limite_produtos} produtos. Faça upgrade para importar mais itens.`,
          "warning"
        );
        switchAdminTab("assinatura");
        return;
      }
      if (toInsert.length > remaining) {
        toInsert = toInsert.slice(0, remaining);
      }
    }

    const ok = await showConfirm({
      title: "Importar Catálogo Base Pet Shop",
      message: `Serão criados ${toInsert.length} produtos essenciais (rações com pesos e granel, sachês, areia, tapete, shampoo e antipulgas) como RASCUNHO (Ocultos na vitrine) para você ajustar marca, preço e foto antes de ativar.`,
      confirmText: "Importar Rascunhos"
    });
    if (!ok) return;

    if (dom.btnImportStarterCatalog) dom.btnImportStarterCatalog.disabled = true;

    try {
      const existingCatSlugs = new Set(categories.map((c) => c.slug));
      const missingCats = [...new Set(toInsert.map((i) => i.categoria))]
        .filter((name) => !existingCatSlugs.has(slugify(name)))
        .map((name, idx) => ({
          loja_id: currentLoja.id,
          nome: name,
          slug: slugify(name),
          ordem: categories.length + idx,
          ativo: true
        }));

      if (missingCats.length > 0) {
        await client.from("categorias").insert(missingCats);
        await loadCategories();
      }

      const catByName = new Map(categories.map((c) => [c.nome.toLowerCase(), c.id]));
      const rows = toInsert.map((item) => ({
        loja_id: currentLoja.id,
        categoria_id: catByName.get(item.categoria.toLowerCase()) || null,
        categoria: item.categoria,
        nome: item.nome,
        descricao: item.descricao,
        preco: item.preco,
        preco_promocional: null,
        dias_recompra: item.dias_recompra,
        estoque: item.estoque,
        imagem_url: "",
        variacoes: item.variacoes,
        atributos: normalizePetAttributes(item.atributos),
        destaque: false,
        ativo: false
      }));

      const { error } = await client.from("produtos").insert(rows);
      if (error) throw error;

      await loadProducts();
      showToast(
        `${rows.length} produtos base importados!`,
        "Eles estão marcados como (Oculto). Clique em Editar para ajustar preço/foto e marcar como Ativo.",
        "success",
        7500
      );
    } catch (err) {
      showToast("Erro ao importar base Pet", err.message, "error");
    } finally {
      if (dom.btnImportStarterCatalog) dom.btnImportStarterCatalog.disabled = false;
    }
  }

  function didOrderDeductStock(order) {
    if (!order) return false;
    if (["pago", "em_preparo", "saiu_entrega", "entregue"].includes(order.status)) {
      return true;
    }
    return order.status === "aguardando_preparo" && order.forma_pagamento !== "mp_online";
  }

  async function restoreCancelledOrderStock(order) {
    const client = window.supabaseClient;
    if (!client || !currentLoja || !order) return { restoredItems: 0, failedCount: 0 };

    const itens = Array.isArray(order.itens_resumo) ? order.itens_resumo : [];
    const byProd = new Map();
    for (const item of itens) {
      const pid = String(item?.produto_id || item?.id || "").trim();
      if (!pid) continue;
      const qty = Math.max(1, parseInt(item.quantidade || 1, 10));
      const varLabel = String(item.variacao_label || "").trim();
      if (!byProd.has(pid)) byProd.set(pid, []);
      byProd.get(pid).push({ varLabel, qty });
    }

    let restoredItems = 0;
    let failedCount = 0;
    for (const [prodId, additions] of byProd.entries()) {
      const { data: prod, error } = await client
        .from("produtos")
        .select("id, estoque, variacoes")
        .eq("id", prodId)
        .eq("loja_id", currentLoja.id)
        .maybeSingle();
      if (error || !prod) {
        failedCount += 1;
        continue;
      }

      const vars = normalizeProductVariations(prod.variacoes);
      let nextEstoque = Math.max(0, Number(prod.estoque || 0));
      let prodQtyToRestore = 0;

      if (vars.length > 0) {
        for (const add of additions) {
          const idx = vars.findIndex((v) => v.label.toLowerCase() === add.varLabel.toLowerCase());
          if (idx >= 0) {
            vars[idx].estoque = Math.max(0, Number(vars[idx].estoque || 0) + add.qty);
          } else {
            nextEstoque += add.qty;
          }
          prodQtyToRestore += add.qty;
        }
        nextEstoque = vars.reduce((s, v) => s + Number(v.estoque || 0), 0);
      } else {
        const totalQty = additions.reduce((s, a) => s + a.qty, 0);
        nextEstoque += totalQty;
        prodQtyToRestore += totalQty;
      }

      const { error: updateErr } = await client
        .from("produtos")
        .update({ estoque: nextEstoque, variacoes: vars })
        .eq("id", prodId)
        .eq("loja_id", currentLoja.id);

      if (updateErr) {
        failedCount += 1;
        continue;
      }

      restoredItems += prodQtyToRestore;
    }

    return { restoredItems, failedCount };
  }

  function renderProductsList() {
    if (!dom.adminProductsList) return;
    const q = String(dom.adminSearchProd?.value || "").trim().toLowerCase();

    const filtered = products.filter((p) => {
      if (!q) return true;
      const attrs = normalizePetAttributes(p.atributos);
      return `${p.nome} ${p.categoria} ${attrs.marca} ${attrs.especie}`.toLowerCase().includes(q);
    });

    if (dom.adminProdCount) dom.adminProdCount.textContent = `${filtered.length} itens`;

    if (filtered.length === 0) {
      dom.adminProductsList.innerHTML = `<p class="results-subtitle">Nenhum produto encontrado nesta loja.</p>`;
      return;
    }

    dom.adminProductsList.innerHTML = filtered
      .map((p) => {
        const vars = normalizeProductVariations(p.variacoes);
        const priceTxt =
          vars.length > 0
            ? `${vars.length} variações (a partir de ${formatBRL(Math.min(...vars.map((v) => v.preco)))})`
            : formatBRL(p.preco);

        return `
          <div class="admin-prod-item">
            <div class="admin-prod-left">
              ${
                isSafeImageUrl(p.imagem_url)
                  ? `<img src="${escapeHTML(p.imagem_url)}" alt="${escapeHTML(p.nome)}" class="admin-prod-thumb" />`
                  : `<div class="admin-prod-thumb">🐾</div>`
              }
              <div class="admin-prod-meta">
                <h4>${escapeHTML(p.nome)} ${p.ativo ? "" : "(Oculto)"}</h4>
                <span>${escapeHTML(p.categoria)} • ${escapeHTML(priceTxt)} • Estoque: ${p.estoque}</span>
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-sm" data-edit-prod="${escapeHTML(p.id)}">Editar</button>
              ${isStoreOwner() ? `<button type="button" class="btn btn-danger btn-sm" data-del-prod="${escapeHTML(p.id)}">Excluir</button>` : ""}
            </div>
          </div>`;
      })
      .join("");
  }

  function resetProductForm() {
    if (dom.formTitle) dom.formTitle.textContent = "Novo Produto";
    if (dom.prodId) dom.prodId.value = "";
    dom.productForm?.reset();
    if (dom.prodActive) dom.prodActive.checked = true;
    editorVariations = [];
    renderVariationEditor();
    dom.imagePreviewBox?.classList.add("hidden");
    dom.btnCancelEdit?.classList.add("hidden");
    renderProductCategorySelect();
  }

  function populateProductForm(prodId) {
    const p = products.find((item) => item.id === prodId);
    if (!p) return;

    const attrs = normalizePetAttributes(p.atributos);
    if (dom.formTitle) dom.formTitle.textContent = "Editar Produto";
    if (dom.prodId) dom.prodId.value = p.id;
    if (dom.prodName) dom.prodName.value = p.nome || "";
    renderProductCategorySelect(p.categoria || "");
    if (dom.prodStock) dom.prodStock.value = p.estoque ?? 0;
    if (dom.prodPrice) dom.prodPrice.value = p.preco ?? 0;
    if (dom.prodPromoPrice) dom.prodPromoPrice.value = p.preco_promocional ?? "";
    if (dom.prodDiasRecompra) dom.prodDiasRecompra.value = p.dias_recompra ?? "";

    if (dom.prodAttrMarca) dom.prodAttrMarca.value = attrs.marca;
    if (dom.prodAttrEspecie) dom.prodAttrEspecie.value = attrs.especie;
    if (dom.prodAttrIdade) dom.prodAttrIdade.value = attrs.idade_pet;
    if (dom.prodAttrPorte) dom.prodAttrPorte.value = attrs.porte;
    if (dom.prodAttrSabor) dom.prodAttrSabor.value = attrs.sabor;

    editorVariations = normalizeProductVariations(p.variacoes);
    renderVariationEditor();

    if (dom.prodDesc) dom.prodDesc.value = p.descricao || "";
    if (dom.prodImageUrl) dom.prodImageUrl.value = p.imagem_url || "";
    if (isSafeImageUrl(p.imagem_url) && dom.imagePreviewImg && dom.imagePreviewBox) {
      dom.imagePreviewImg.src = p.imagem_url;
      dom.imagePreviewBox.classList.remove("hidden");
    } else {
      dom.imagePreviewBox?.classList.add("hidden");
    }

    if (dom.prodDestaque) dom.prodDestaque.checked = Boolean(p.destaque);
    if (dom.prodActive) dom.prodActive.checked = p.ativo !== false;
    dom.btnCancelEdit?.classList.remove("hidden");
    dom.productForm?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    if (dom.btnSaveProduct) dom.btnSaveProduct.disabled = true;

    try {
      const editIdCheck = String(dom.prodId?.value || "").trim();
      const activePlan = getActivePlanInfo();
      if (!editIdCheck && activePlan?.limite_produtos && products.length >= activePlan.limite_produtos) {
        showToast(
          "Limite do plano atingido",
          `Seu plano atual permite até ${activePlan.limite_produtos} produtos. Faça upgrade para o Plano Pro.`,
          "warning"
        );
        switchAdminTab("assinatura");
        return;
      }

      let imageUrl = String(dom.prodImageUrl?.value || "").trim();
      const file = dom.prodImageFile?.files?.[0];
      if (file) {
        imageUrl = await uploadImageToTenantBucket(file, "products");
      }

      const validVars = normalizeProductVariations(editorVariations);
      const baseStock = Math.max(0, parseInt(dom.prodStock?.value || "0", 10) || 0);
      const totalStock =
        validVars.length > 0
          ? validVars.reduce((sum, v) => sum + Number(v.estoque || 0), 0)
          : baseStock;

      const selectedCatName = String(dom.prodCategory?.value || "Geral").trim();
      const matchedCat = categories.find((c) => c.nome === selectedCatName);

      const promoRaw = String(dom.prodPromoPrice?.value || "").trim();
      const promoPrice = promoRaw ? Math.max(0, Number(promoRaw)) : null;
      const repDaysRaw = String(dom.prodDiasRecompra?.value || "").trim();
      const diasRecompra = repDaysRaw ? Math.max(1, parseInt(repDaysRaw, 10)) : null;

      const payload = {
        loja_id: currentLoja.id,
        categoria_id: matchedCat?.id || null,
        categoria: selectedCatName,
        nome: String(dom.prodName?.value || "").trim(),
        descricao: String(dom.prodDesc?.value || "").trim(),
        preco: Math.max(0, Number(dom.prodPrice?.value || 0)),
        preco_promocional: promoPrice,
        dias_recompra: diasRecompra,
        estoque: totalStock,
        imagem_url: imageUrl,
        variacoes: validVars,
        atributos: normalizePetAttributes({
          marca: dom.prodAttrMarca?.value,
          especie: dom.prodAttrEspecie?.value,
          idade_pet: dom.prodAttrIdade?.value,
          porte: dom.prodAttrPorte?.value,
          sabor: dom.prodAttrSabor?.value
        }),
        destaque: Boolean(dom.prodDestaque?.checked),
        ativo: Boolean(dom.prodActive?.checked)
      };

      const editId = String(dom.prodId?.value || "").trim();
      if (editId) {
        const { error } = await client
          .from("produtos")
          .update(payload)
          .eq("id", editId)
          .eq("loja_id", currentLoja.id);
        if (error) throw error;
        showToast("Produto atualizado!", payload.nome, "success");
      } else {
        const { error } = await client.from("produtos").insert(payload);
        if (error) throw error;
        showToast("Produto cadastrado!", payload.nome, "success");
      }

      resetProductForm();
      await loadProducts();
    } catch (err) {
      showToast("Erro ao salvar produto", err.message, "error");
    } finally {
      if (dom.btnSaveProduct) dom.btnSaveProduct.disabled = false;
    }
  }

  // --------------------------------------------------------------------------
  // PEDIDOS DA LOJA + SINALIZADOR AUTOMÁTICO A CADA 12 SEGUNDOS
  // --------------------------------------------------------------------------

  function playNewOrderChime() {
    if (!orderSoundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const notes = [587.33, 880];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.16);
        gain.gain.setValueAtTime(0.001, now + idx * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.16 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.16);
        osc.stop(now + idx * 0.16 + 0.3);
      });
    } catch (_) {}
  }

  function updateOrderAlertSignal() {
    const pendingActionCount = orders.filter(
      (o) => o.status === "aguardando_preparo" || o.status === "pago"
    ).length;

    if (dom.adminOrdersAlertBadge) {
      dom.adminOrdersAlertBadge.textContent = String(pendingActionCount);
      dom.adminOrdersAlertBadge.classList.toggle("hidden", pendingActionCount === 0);
      dom.adminOrdersAlertBadge.classList.toggle("is-pulsing", pendingActionCount > 0);
    }

    document.title =
      pendingActionCount > 0
        ? `(${pendingActionCount}) Novo Pedido! — ${currentLoja?.nome || "Painel"}`
        : `${currentLoja?.nome || "Painel do Lojista"} — PAR Pets`;
  }

  function stopOrdersAutoPolling() {
    if (ordersPollingTimer) {
      clearInterval(ordersPollingTimer);
      ordersPollingTimer = null;
    }
  }

  function startOrdersAutoPolling() {
    stopOrdersAutoPolling();
    ordersPollingTimer = setInterval(() => {
      if (currentLoja && currentSession?.user && !document.hidden) {
        loadOrders({ silent: true });
      }
    }, 12000);
  }

  async function loadOrders({ silent = false } = {}) {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const { data, error } = await client
      .from("pedidos")
      .select("*")
      .eq("loja_id", currentLoja.id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      if (!silent) showToast("Erro ao carregar pedidos", error.message, "error");
      return;
    }

    const fetched = Array.isArray(data) ? data : [];
    const newlyArrived = [];

    if (ordersInitialLoaded) {
      for (const ord of fetched) {
        if (!knownOrderIds.has(ord.id) && ord.status !== "cancelado") {
          newlyArrived.push(ord);
        }
      }
    }

    knownOrderIds = new Set(fetched.map((o) => o.id));
    ordersInitialLoaded = true;
    orders = fetched;

    if (newlyArrived.length > 0) {
      playNewOrderChime();
      showToast(
        `🔔 ${newlyArrived.length === 1 ? "Novo Pedido Recebido!" : `${newlyArrived.length} Novos Pedidos!`}`,
        `#${newlyArrived[0].protocolo} — ${newlyArrived[0].cliente_nome} (${formatBRL(newlyArrived[0].total)})`,
        "success",
        8000
      );
    }

    updateOrderAlertSignal();
    renderOrdersList();
    renderRecompraRadar();
    if (newlyArrived.length > 0) {
      loadDashboardOrders({ silent: true });
    }
  }

  function renderOrdersList() {
    if (!dom.adminOrdersList) return;
    const filter = String(dom.adminOrderStatusFilter?.value || "todos");
    const filtered = orders.filter((o) => filter === "todos" || o.status === filter);

    if (filtered.length === 0) {
      dom.adminOrdersList.innerHTML = `<p class="results-subtitle">Nenhum pedido encontrado com este filtro.</p>`;
      return;
    }

    const statuses = [
      "aguardando_preparo",
      "pendente",
      "pago",
      "em_preparo",
      "saiu_entrega",
      "entregue",
      "cancelado"
    ];

    dom.adminOrdersList.innerHTML = filtered
      .map((order) => {
        const isPickup = order.tipo_entrega === "retirada";
        const addr = order.endereco_entrega || {};
        const addrLine = isPickup
          ? "Retirada presencial na loja"
          : [addr.rua, addr.numero, addr.bairro, addr.complemento, addr.referencia ? `Ref: ${addr.referencia}` : ""]
              .filter(Boolean)
              .join(", ");

        const itens = Array.isArray(order.itens_resumo) ? order.itens_resumo : [];
        const itensHtml = itens
          .map(
            (i) =>
              `<li>${i.quantidade}x <strong>${escapeHTML(i.produto_nome)}</strong>${
                i.variacao_label ? ` (${escapeHTML(i.variacao_label)})` : ""
              } — ${formatBRL(i.subtotal)}</li>`
          )
          .join("");

        const trocoNum = Number(order.troco_para || 0);
        const trocoChange = trocoNum > Number(order.total || 0) ? trocoNum - Number(order.total || 0) : 0;

        const waCustomerUrl = buildWhatsAppUrl(
          order.cliente_whatsapp,
          `Olá ${order.cliente_nome}! Sobre seu pedido ${order.protocolo} na ${currentLoja.nome}:`
        );

        return `
          <div class="admin-order-card">
            <div class="order-top">
              <div>
                <strong>#${escapeHTML(order.protocolo)}</strong> • ${escapeHTML(order.cliente_nome)}
                <div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px;">
                  ${new Date(order.created_at).toLocaleString("pt-BR")} • WhatsApp: ${escapeHTML(order.cliente_whatsapp)}
                </div>
              </div>
              <span class="badge ${getOrderStatusBadgeClass(order.status)}">${escapeHTML(formatOrderStatusLabel(order.status))}</span>
            </div>

            <div class="order-badges-row">
              <span class="order-modality-pill ${isPickup ? "is-pickup" : "is-motoboy"}">
                ${isPickup ? "🏪 RETIRADA" : "🛵 MOTOBOY"}
              </span>
              <span class="order-payment-pill ${order.forma_pagamento !== "mp_online" ? "is-delivery-pay" : ""}">
                ${escapeHTML(formatPaymentMethodLabel(order.forma_pagamento))}
              </span>
            </div>

            <div style="font-size:0.84rem;margin-bottom:8px;">
              <strong>Endereço:</strong> ${escapeHTML(addrLine)}
            </div>

            ${
              order.forma_pagamento === "dinheiro_entrega"
                ? `<div class="order-change-alert">
                    ${
                      trocoNum > 0
                        ? `💵 Troco para ${formatBRL(trocoNum)} (Levar ${formatBRL(trocoChange)} de troco)`
                        : "💵 Dinheiro exato (Não precisa de troco)"
                    }
                  </div>`
                : ""
            }

            ${
              order.observacoes
                ? `<div class="order-notes-box"><strong>Obs:</strong> ${escapeHTML(order.observacoes)}</div>`
                : ""
            }

            <ul style="margin:10px 0;padding-left:18px;font-size:0.84rem;">${itensHtml}</ul>

            <div class="order-bottom">
              <div>
                <strong>Total: ${formatBRL(order.total)}</strong>
                <small style="color:var(--text-muted);display:block;">
                  Subtotal ${formatBRL(order.subtotal)} + Entrega ${Number(order.taxa_entrega) > 0 ? formatBRL(order.taxa_entrega) : "Grátis"}
                </small>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <select class="store-switcher-select" data-order-status="${escapeHTML(order.id)}" ${order.status === "cancelado" ? "disabled title=\"Pedido cancelado (estoque já estornado)\"" : ""}>
                  ${statuses
                    .map(
                      (st) =>
                        `<option value="${st}" ${order.status === st ? "selected" : ""}>${escapeHTML(formatOrderStatusLabel(st))}</option>`
                    )
                    .join("")}
                </select>
                ${
                  order.mp_payment_id
                    ? `<button type="button" class="btn btn-outline btn-sm" data-sync-mp="${escapeHTML(order.mp_payment_id)}" data-sync-proto="${escapeHTML(order.protocolo)}">↻ Sincronizar MP</button>`
                    : ""
                }
                <button type="button" class="btn btn-outline btn-sm" data-print-order="${escapeHTML(order.id)}">🖨️ Imprimir Comanda</button>
                <a href="${escapeHTML(waCustomerUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">WhatsApp</a>
              </div>
            </div>
          </div>`;
      })
      .join("");
  }

  // --------------------------------------------------------------------------
  // CONFIGURAÇÕES DA LOJA & CREDENCIAIS MERCADO PAGO DO LOJISTA
  // --------------------------------------------------------------------------

  function populateLojaSettingsForm() {
    if (!currentLoja) return;
    const l = currentLoja;

    if (dom.cfgLojaNome) dom.cfgLojaNome.value = l.nome || "";
    if (dom.cfgLojaSlug) dom.cfgLojaSlug.value = l.slug || "";
    if (dom.cfgDominioCustomizado) dom.cfgDominioCustomizado.value = l.dominio_customizado || "";
    if (dom.cfgLojaSlogan) dom.cfgLojaSlogan.value = l.slogan || "";
    if (dom.cfgLojaWhatsapp) dom.cfgLojaWhatsapp.value = l.whatsapp || "";
    if (dom.cfgLojaInstagram) dom.cfgLojaInstagram.value = l.instagram || "";
    if (dom.cfgLojaCidade) dom.cfgLojaCidade.value = l.cidade || "";
    if (dom.cfgLojaTempoEntrega) dom.cfgLojaTempoEntrega.value = l.tempo_estimado_entrega || "30 a 50 min";
    if (dom.cfgLojaEndereco) dom.cfgLojaEndereco.value = l.endereco_texto || "";
    if (dom.cfgLojaHorario) dom.cfgLojaHorario.value = l.horario_funcionamento || "";
    if (dom.cfgLogoUrl) dom.cfgLogoUrl.value = l.logo_url || "";

    const pColor = normalizeHexColor(l.cor_primaria, "#16a34a");
    const sColor = normalizeHexColor(l.cor_secundaria, "#f59e0b");
    if (dom.cfgCorPrimaria) dom.cfgCorPrimaria.value = pColor;
    if (dom.cfgCorPrimariaPicker) dom.cfgCorPrimariaPicker.value = pColor;
    if (dom.cfgCorSecundaria) dom.cfgCorSecundaria.value = sColor;
    if (dom.cfgCorSecundariaPicker) dom.cfgCorSecundariaPicker.value = sColor;
    updateStoreLivePreview();

    if (dom.cfgTaxaEntrega) dom.cfgTaxaEntrega.value = l.taxa_entrega_fixa ?? 0;
    if (dom.cfgPedidoMinimo) dom.cfgPedidoMinimo.value = l.pedido_minimo ?? 0;
    if (dom.cfgFreteGratisAcima) {
      dom.cfgFreteGratisAcima.value = l.frete_gratis_acima_de ?? "";
    }
    if (dom.cfgAceitaRetirada) dom.cfgAceitaRetirada.checked = l.aceita_retirada !== false;
    if (dom.cfgMensagemFechado) dom.cfgMensagemFechado.value = l.mensagem_fechado || "";
    if (dom.cfgAceitaEntregaPag) dom.cfgAceitaEntregaPag.checked = l.aceita_pagamento_na_entrega !== false;

    if (dom.cfgMpPublicKey) dom.cfgMpPublicKey.value = l.mp_public_key || "";
    if (dom.cfgMpAccessToken) dom.cfgMpAccessToken.value = "";
    if (dom.chkClearMpToken) dom.chkClearMpToken.checked = false;
    if (dom.cfgMpWebhookSecret) dom.cfgMpWebhookSecret.value = "";
    if (dom.chkClearMpWebhook) dom.chkClearMpWebhook.checked = false;
    if (dom.cfgCredOwnerPassword) dom.cfgCredOwnerPassword.value = "";
    if (dom.cfgNtfyTopic) dom.cfgNtfyTopic.value = l.ntfy_topic || "";

    if (dom.cfgTokenStatusBadge) {
      const configured = Boolean(l.mp_token_configurado);
      const tail = String(l.mp_token_final || "").trim();
      dom.cfgTokenStatusBadge.textContent = configured
        ? `Configurado${tail ? ` ••••${tail}` : ""}`
        : "Não configurado";
      dom.cfgTokenStatusBadge.className = `badge ${configured ? "badge-pago" : "badge-pendente"}`;
    }

    if (dom.cfgWebhookStatusBadge) {
      const whConfigured = Boolean(l.mp_webhook_configurado);
      dom.cfgWebhookStatusBadge.textContent = whConfigured ? "Configurado" : "Opcional / não configurado";
      dom.cfgWebhookStatusBadge.className = `badge ${whConfigured ? "badge-pago" : "badge-pendente"}`;
    }
  }

  function updateStoreLivePreview() {
    if (!dom.storeLivePreview) return;
    const pColor = normalizeHexColor(dom.cfgCorPrimaria?.value, "#16a34a");
    const sColor = normalizeHexColor(dom.cfgCorSecundaria?.value, "#f59e0b");
    dom.storeLivePreview.style.setProperty("--preview-primary", pColor);
    dom.storeLivePreview.style.setProperty("--preview-accent", sColor);

    const nome = String(dom.cfgLojaNome?.value || currentLoja?.nome || "Minha Loja").trim();
    const cidade = String(dom.cfgLojaCidade?.value || currentLoja?.cidade || "").trim();
    const horario = String(dom.cfgLojaHorario?.value || "").trim();
    const taxa = Math.max(0, Number(dom.cfgTaxaEntrega?.value || 0));
    const logoUrl = String(dom.cfgLogoUrl?.value || "").trim();

    if (dom.prevStoreName) dom.prevStoreName.textContent = nome;
    if (dom.prevStoreCity) dom.prevStoreCity.textContent = cidade || "Entrega local";
    if (dom.prevStoreDeliveryChip) {
      dom.prevStoreDeliveryChip.textContent =
        taxa > 0 ? `🛵 Entrega: ${formatBRL(taxa)}` : "🛵 Entrega Grátis";
    }
    if (dom.prevStoreHours) {
      if (horario) {
        const isOpen = currentLoja?.aberto !== false;
        dom.prevStoreHours.textContent = `${isOpen ? "● Aberta" : "● Fechada"} • ${horario}`;
        dom.prevStoreHours.classList.remove("hidden");
      } else {
        dom.prevStoreHours.classList.add("hidden");
      }
    }
    if (dom.prevStoreLogoImg && dom.prevStoreLogoFallback) {
      if (isSafeImageUrl(logoUrl)) {
        dom.prevStoreLogoImg.src = logoUrl;
        dom.prevStoreLogoImg.classList.remove("hidden");
        dom.prevStoreLogoFallback.classList.add("hidden");
      } else {
        dom.prevStoreLogoImg.classList.add("hidden");
        dom.prevStoreLogoFallback.classList.remove("hidden");
      }
    }
  }

  async function handleSaveLojaSettings(e) {
    e.preventDefault();
    const client = window.supabaseClient;
    if (!client || !currentLoja || !currentSession?.user) return;

    if (dom.btnSaveLojaSettings) dom.btnSaveLojaSettings.disabled = true;

    try {
      let logoUrl = String(dom.cfgLogoUrl?.value || "").trim();
      const logoFile = dom.cfgLogoFile?.files?.[0];
      if (logoFile) {
        logoUrl = await uploadImageToTenantBucket(logoFile, "logo");
      }

      const freeThresholdRaw = String(dom.cfgFreteGratisAcima?.value || "").trim();
      const nextSlug = slugify(dom.cfgLojaSlug?.value || currentLoja.slug);
      if (!nextSlug) {
        throw new Error("O slug da URL não pode ficar vazio.");
      }

      const rawDomain = String(dom.cfgDominioCustomizado?.value || "")
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//i, "")
        .split("/")[0]
        .split(":")[0]
        .replace(/^www\./i, "");

      const activePlan = getActivePlanInfo();
      const canDomain = !activePlan || activePlan.permite_dominio_proprio === true;
      const canMpOnline = !activePlan || activePlan.permite_mp_online === true;
      const canNtfy = !activePlan || activePlan.permite_ntfy === true;

      if (rawDomain && !canDomain) {
        throw new Error("Domínio próprio está disponível a partir do Plano Pro.");
      }

      if (rawDomain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(rawDomain)) {
        throw new Error("Informe um domínio próprio válido (ex: sualoja.com.br).");
      }

      const payload = {
        nome: String(dom.cfgLojaNome?.value || "").trim(),
        slug: nextSlug,
        dominio_customizado: canDomain ? (rawDomain || null) : currentLoja.dominio_customizado || null,
        slogan: String(dom.cfgLojaSlogan?.value || "").trim(),
        whatsapp: String(dom.cfgLojaWhatsapp?.value || "").trim(),
        instagram: String(dom.cfgLojaInstagram?.value || "").trim(),
        cidade: String(dom.cfgLojaCidade?.value || "").trim(),
        tempo_estimado_entrega: String(dom.cfgLojaTempoEntrega?.value || "30 a 50 min").trim(),
        endereco_texto: String(dom.cfgLojaEndereco?.value || "").trim(),
        horario_funcionamento: String(dom.cfgLojaHorario?.value || "").trim(),
        logo_url: logoUrl,
        cor_primaria: normalizeHexColor(dom.cfgCorPrimaria?.value, "#16a34a"),
        cor_secundaria: normalizeHexColor(dom.cfgCorSecundaria?.value, "#f59e0b"),
        taxa_entrega_fixa: Math.max(0, Number(dom.cfgTaxaEntrega?.value || 0)),
        pedido_minimo: Math.max(0, Number(dom.cfgPedidoMinimo?.value || 0)),
        frete_gratis_acima_de: freeThresholdRaw ? Math.max(0, Number(freeThresholdRaw)) : null,
        aceita_retirada: Boolean(dom.cfgAceitaRetirada?.checked),
        mensagem_fechado: String(dom.cfgMensagemFechado?.value || "").trim(),
        aceita_pagamento_na_entrega: canMpOnline ? Boolean(dom.cfgAceitaEntregaPag?.checked) : true
      };

      let { data, error } = await client
        .from("lojas")
        .update(payload)
        .eq("id", currentLoja.id)
        .eq("owner_id", currentSession.user.id)
        .select(LOJA_SAFE_COLUMNS)
        .single();

      if (error && /horario_funcionamento|PGRST204|42703/i.test(error.message || "")) {
        const legacyPayload = { ...payload };
        delete legacyPayload.horario_funcionamento;
        const retryRes = await client
          .from("lojas")
          .update(legacyPayload)
          .eq("id", currentLoja.id)
          .eq("owner_id", currentSession.user.id)
          .select(LOJA_SAFE_COLUMNS)
          .single();
        data = retryRes.data;
        error = retryRes.error;
      }

      if (error) throw error;

      const merged = mergeLojaPreservingMeta(data, currentLoja);
      ownerLojas = ownerLojas.map((l) => (l.id === merged.id ? merged : l));
      currentLoja = merged;
      populateLojaSettingsForm();
      updateStoreOpenSwitchUI();
      showToast("Configurações salvas!", "As informações gerais foram atualizadas sem alterar suas chaves.", "success");
    } catch (err) {
      showToast("Erro ao salvar configurações", err.message, "error");
    } finally {
      if (dom.btnSaveLojaSettings) dom.btnSaveLojaSettings.disabled = false;
    }
  }

  async function callStoreSecurityApi(payload) {
    if (!currentSession?.access_token) {
      throw new Error("Sessão expirada. Faça login novamente.");
    }
    const res = await fetch("/api/store-security", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${currentSession.access_token}`
      },
      body: JSON.stringify({
        lojaId: currentLoja?.id,
        ...payload
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Erro na operação (${res.status}).`);
    }
    return data;
  }

  async function handleSaveCredentials(e) {
    e.preventDefault();
    if (!currentLoja || !isStoreOwner()) return;

    const currentPassword = String(dom.cfgCredOwnerPassword?.value || "");
    if (!currentPassword) {
      showToast("Senha obrigatória", "Digite sua senha atual para alterar as credenciais.", "warning");
      return;
    }

    if (dom.btnSaveCredentials) dom.btnSaveCredentials.disabled = true;
    try {
      const result = await callStoreSecurityApi({
        action: "update_credentials",
        currentPassword,
        mp_public_key: String(dom.cfgMpPublicKey?.value || "").trim(),
        mp_access_token: String(dom.cfgMpAccessToken?.value || "").trim(),
        clear_mp_access_token: Boolean(dom.chkClearMpToken?.checked),
        mp_webhook_secret: String(dom.cfgMpWebhookSecret?.value || "").trim(),
        clear_mp_webhook_secret: Boolean(dom.chkClearMpWebhook?.checked),
        ntfy_topic: String(dom.cfgNtfyTopic?.value || "").trim()
      });

      const updated = mergeLojaPreservingMeta(
        {
          mp_public_key: result.mp_public_key,
          mp_token_configurado: result.mp_token_configurado,
          mp_token_final: result.mp_token_final,
          mp_webhook_configurado: result.mp_webhook_configurado,
          ntfy_topic: result.ntfy_topic
        },
        currentLoja
      );
      currentLoja = updated;
      ownerLojas = ownerLojas.map((l) => (l.id === updated.id ? updated : l));
      populateLojaSettingsForm();

      const msg =
        Array.isArray(result.changed) && result.changed.length > 0
          ? `Atualizado: ${result.changed.join(", ")}.`
          : "Nenhuma alteração detectada nas credenciais.";
      showToast("Credenciais protegidas!", msg, "success");
    } catch (err) {
      showToast("Não foi possível atualizar credenciais", err.message, "error");
    } finally {
      if (dom.btnSaveCredentials) dom.btnSaveCredentials.disabled = false;
    }
  }

  // --------------------------------------------------------------------------
  // EVENTOS DO PAINEL
  // --------------------------------------------------------------------------

  function bindEvents() {
    dom.btnToggleAuthMode?.addEventListener("click", toggleAuthMode);
    dom.btnForgotPassword?.addEventListener("click", handleForgotPassword);
    dom.loginForm?.addEventListener("submit", handleAuthSubmit);
    dom.btnLogout?.addEventListener("click", handleLogout);
    dom.btnOnboardingLogout?.addEventListener("click", handleLogout);

    // Onboarding slug automático
    dom.onbNome?.addEventListener("input", () => {
      if (dom.onbSlug && !dom.onbSlug.dataset.manual) {
        dom.onbSlug.value = slugify(dom.onbNome.value);
      }
    });
    dom.onbSlug?.addEventListener("input", () => {
      dom.onbSlug.dataset.manual = "1";
    });
    dom.onbWhatsapp?.addEventListener("input", (e) => {
      e.target.value = maskPhone(e.target.value);
    });
    dom.onboardingLojaForm?.addEventListener("submit", handleOnboardingSubmit);

    // Troca de loja (multi-lojas por dono)
    dom.adminStoreSwitcher?.addEventListener("change", (e) => {
      selectActiveStore(e.target.value);
    });

    dom.btnStoreOpenToggle?.addEventListener("click", toggleStoreOpenStatus);

    dom.btnCopyStoreUrl?.addEventListener("click", async () => {
      const url = dom.storePublicUrlPreview?.textContent || "";
      if (await copyToClipboard(url)) {
        showToast("Link copiado!", "Envie este endereço para os clientes da sua loja.", "success");
      }
    });

    // Abas
    document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchAdminTab(btn.getAttribute("data-tab") || "produtos");
      });
    });

    dom.btnGoToPlansTab?.addEventListener("click", () => switchAdminTab("assinatura"));

    // Dashboard Financeiro & Calendário
    dom.dashPeriodGroup?.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-dash-period]");
      if (!btn) return;
      const period = btn.getAttribute("data-dash-period");
      if (!period) return;
      dashPeriod = period;
      dom.dashPeriodGroup.querySelectorAll("[data-dash-period]").forEach((b) => {
        b.classList.toggle("is-active", b.getAttribute("data-dash-period") === dashPeriod);
      });
      dom.dashCustomDatesWrap?.classList.toggle("hidden", dashPeriod !== "personalizado");
      if (dashPeriod !== "personalizado") {
        await loadDashboardOrders({ silent: true });
      }
    });

    dom.btnApplyDashCustom?.addEventListener("click", async () => {
      const startVal = String(dom.dashDateStart?.value || "").trim();
      const endVal = String(dom.dashDateEnd?.value || "").trim();
      if (!startVal || !endVal) {
        showToast("Datas obrigatórias", "Selecione a data inicial e a data final.", "warning");
        return;
      }
      if (startVal > endVal) {
        showToast("Período inválido", "A data inicial não pode ser maior que a final.", "warning");
        return;
      }
      dashCustomStart = startVal;
      dashCustomEnd = endVal;
      await loadDashboardOrders();
    });

    dom.btnRefreshDashboard?.addEventListener("click", () => loadDashboardOrders({ silent: false }));
    dom.btnDashExportCsv?.addEventListener("click", exportDashboardCsv);

    dom.btnCalPrevMonth?.addEventListener("click", async () => {
      dashCalMonth -= 1;
      if (dashCalMonth < 1) {
        dashCalMonth = 12;
        dashCalYear -= 1;
      }
      dashSelectedDay = `${dashCalYear}-${String(dashCalMonth).padStart(2, "0")}-01`;
      await loadDashboardOrders({ silent: true });
    });

    dom.btnCalNextMonth?.addEventListener("click", async () => {
      dashCalMonth += 1;
      if (dashCalMonth > 12) {
        dashCalMonth = 1;
        dashCalYear += 1;
      }
      dashSelectedDay = `${dashCalYear}-${String(dashCalMonth).padStart(2, "0")}-01`;
      await loadDashboardOrders({ silent: true });
    });

    dom.btnCalTodayMonth?.addEventListener("click", async () => {
      const todayIso = getTodaySaoPauloIsoClient();
      const [curY, curM] = todayIso.split("-").map(Number);
      dashCalYear = curY;
      dashCalMonth = curM;
      dashSelectedDay = todayIso;
      await loadDashboardOrders({ silent: true });
    });

    dom.dashCalendarGrid?.addEventListener("click", (e) => {
      const cell = e.target.closest("[data-cal-day]");
      if (!cell) return;
      const dayIso = cell.getAttribute("data-cal-day");
      if (!dayIso) return;
      dashSelectedDay = dayIso;
      renderDashboardCalendar();
    });

    dom.adminBillingToggle?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-admin-billing]");
      if (!btn) return;
      const period = btn.getAttribute("data-admin-billing");
      if (period !== "mensal" && period !== "anual") return;
      selectedBillingPeriod = period;
      try {
        sessionStorage.setItem("petdelivery_selected_periodo", period);
      } catch (_) {}
      renderSubscriptionBannerAndPlans();
    });

    dom.plansGridContainer?.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-subscribe-plan]");
      if (!btn || !currentLoja) return;
      await startSaasPlanCheckout(btn.getAttribute("data-subscribe-plan"), btn);
    });

    dom.invoicesHistoryList?.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-verify-invoice]");
      if (!btn || !currentLoja) return;
      await verifyInvoicePayment(btn.getAttribute("data-verify-invoice"), "", btn);
    });

    // Produtos e Variações
    dom.btnAddVariation?.addEventListener("click", () => addVariationRow(""));
    document.querySelectorAll("[data-preset-var]").forEach((btn) => {
      btn.addEventListener("click", () => addVariationRow(btn.getAttribute("data-preset-var") || ""));
    });

    dom.variationEditorList?.addEventListener("input", (e) => {
      const idx = Number(e.target.getAttribute("data-var-idx"));
      const field = e.target.getAttribute("data-var-field");
      if (!Number.isInteger(idx) || !field || !editorVariations[idx]) return;
      editorVariations[idx][field] = e.target.value;
    });

    dom.variationEditorList?.addEventListener("click", (e) => {
      const rmBtn = e.target.closest("[data-var-remove]");
      if (!rmBtn) return;
      const idx = Number(rmBtn.getAttribute("data-var-remove"));
      editorVariations.splice(idx, 1);
      renderVariationEditor();
    });

    dom.prodImageUrl?.addEventListener("input", () => {
      const url = dom.prodImageUrl.value.trim();
      if (isSafeImageUrl(url) && dom.imagePreviewImg && dom.imagePreviewBox) {
        dom.imagePreviewImg.src = url;
        dom.imagePreviewBox.classList.remove("hidden");
      } else {
        dom.imagePreviewBox?.classList.add("hidden");
      }
    });

    dom.productForm?.addEventListener("submit", handleSaveProduct);
    dom.btnCancelEdit?.addEventListener("click", resetProductForm);
    dom.btnImportStarterCatalog?.addEventListener("click", handleImportStarterCatalog);
    dom.adminSearchProd?.addEventListener("input", renderProductsList);

    dom.adminProductsList?.addEventListener("click", async (e) => {
      const editBtn = e.target.closest("[data-edit-prod]");
      if (editBtn) {
        populateProductForm(editBtn.getAttribute("data-edit-prod"));
        return;
      }

      const delBtn = e.target.closest("[data-del-prod]");
      if (delBtn) {
        const pid = delBtn.getAttribute("data-del-prod");
        const ok = await showConfirm({
          title: "Excluir produto",
          message: "Tem certeza que deseja remover este produto permanentemente?",
          confirmText: "Excluir",
          danger: true
        });
        if (!ok) return;

        const { error } = await window.supabaseClient
          .from("produtos")
          .delete()
          .eq("id", pid)
          .eq("loja_id", currentLoja.id);

        if (error) {
          showToast("Erro ao excluir", error.message, "error");
        } else {
          showToast("Produto excluído", "", "success");
          await loadProducts();
        }
      }
    });

    // Categorias
    dom.categoryForm?.addEventListener("submit", handleSaveCategory);
    dom.btnSeedPetCategories?.addEventListener("click", seedDefaultPetCategories);
    dom.adminCategoriesList?.addEventListener("click", async (e) => {
      const delBtn = e.target.closest("[data-del-cat]");
      if (!delBtn) return;
      const cid = delBtn.getAttribute("data-del-cat");
      const { error } = await window.supabaseClient
        .from("categorias")
        .delete()
        .eq("id", cid)
        .eq("loja_id", currentLoja.id);

      if (error) showToast("Erro ao excluir categoria", error.message, "error");
      else await loadCategories();
    });

    // Pedidos & Som do Sinalizador
    dom.adminOrderStatusFilter?.addEventListener("change", renderOrdersList);
    dom.btnRefreshOrders?.addEventListener("click", () => loadOrders({ silent: false }));
    dom.btnToggleOrderSound?.addEventListener("click", () => {
      orderSoundEnabled = !orderSoundEnabled;
      try {
        localStorage.setItem("petdelivery_order_sound", orderSoundEnabled ? "1" : "0");
      } catch (_) {}
      dom.btnToggleOrderSound.textContent = orderSoundEnabled ? "🔊 Som: Ligado" : "🔇 Som: Mudo";
      if (orderSoundEnabled) playNewOrderChime();
    });

    // Cupons, Bairros & Radar de Recompra
    dom.couponForm?.addEventListener("submit", handleSaveCoupon);
    dom.adminCouponsList?.addEventListener("click", handleCouponListAction);
    dom.btnSaveModoTaxaEntrega?.addEventListener("click", handleSaveModoTaxaEntrega);
    dom.bairroForm?.addEventListener("submit", handleSaveBairro);
    dom.btnCancelBairroEdit?.addEventListener("click", resetBairroForm);
    dom.adminBairrosList?.addEventListener("click", handleBairroListAction);
    dom.btnRefreshRecompra?.addEventListener("click", () => loadOrders({ silent: false }));
    dom.adminRecompraList?.addEventListener("click", handleRecompraListAction);
    dom.dashDayDetailOrders?.addEventListener("click", (e) => {
      const printBtn = e.target.closest("[data-print-order]");
      if (!printBtn) return;
      printThermalOrderReceipt(printBtn.getAttribute("data-print-order"));
    });
    document.querySelectorAll("[data-jump-plans]").forEach((btn) => {
      btn.addEventListener("click", () => switchAdminTab("assinatura"));
    });

    dom.adminOrdersList?.addEventListener("change", async (e) => {
      const sel = e.target.closest("[data-order-status]");
      if (!sel) return;
      const orderId = sel.getAttribute("data-order-status");
      const nextStatus = sel.value;
      const prevOrder = orders.find((o) => o.id === orderId);
      if (!prevOrder) return;

      if (prevOrder.status === "cancelado") {
        sel.value = "cancelado";
        showToast("Pedido já cancelado", "Não é possível reabrir um pedido cancelado.", "warning");
        return;
      }

      const shouldRestoreStock = nextStatus === "cancelado" && didOrderDeductStock(prevOrder);
      if (nextStatus === "cancelado") {
        const confirmed = await showConfirm({
          title: `Cancelar Pedido #${prevOrder.protocolo}`,
          message: shouldRestoreStock
            ? "Cancelar este pedido? As quantidades compradas serão devolvidas automaticamente ao estoque dos produtos."
            : "Confirmar cancelamento deste pedido?",
          confirmText: "Confirmar Cancelamento",
          danger: true
        });
        if (!confirmed) {
          sel.value = prevOrder.status;
          return;
        }
      }

      const { error } = await window.supabaseClient
        .from("pedidos")
        .update({ status: nextStatus })
        .eq("id", orderId)
        .eq("loja_id", currentLoja.id);

      if (error) {
        sel.value = prevOrder.status;
        showToast("Erro ao atualizar pedido", error.message, "error");
        return;
      }

      if (shouldRestoreStock) {
        try {
          const { restoredItems, failedCount } = await restoreCancelledOrderStock(prevOrder);
          await loadProducts();
          if (failedCount > 0) {
            showToast(
              "Pedido cancelado (verifique estoque)",
              `${restoredItems} unidade(s) estornada(s), mas ${failedCount} produto(s) falharam ao atualizar. Confira o estoque manualmente.`,
              "warning"
            );
          } else {
            showToast(
              "Pedido cancelado e estoque estornado!",
              `${restoredItems} unidade(s) devolvida(s) ao estoque da loja.`,
              "success"
            );
          }
        } catch (restoreErr) {
          showToast(
            "Pedido cancelado (verifique estoque)",
            restoreErr.message || "Não foi possível estornar todos os itens automaticamente.",
            "warning"
          );
        }
      } else {
        showToast("Status atualizado!", formatOrderStatusLabel(nextStatus), "success");
      }

      await loadOrders();
      await loadDashboardOrders({ silent: true });
    });

    dom.adminOrdersList?.addEventListener("click", async (e) => {
      const printBtn = e.target.closest("[data-print-order]");
      if (printBtn) {
        printThermalOrderReceipt(printBtn.getAttribute("data-print-order"));
        return;
      }

      const syncBtn = e.target.closest("[data-sync-mp]");
      if (!syncBtn || !currentLoja) return;
      const paymentId = syncBtn.getAttribute("data-sync-mp");
      const protocolo = syncBtn.getAttribute("data-sync-proto");
      syncBtn.disabled = true;

      try {
        const res = await fetchJSON(
          `/api/create-payment?loja_id=${encodeURIComponent(currentLoja.id)}&paymentId=${encodeURIComponent(paymentId)}&protocolo=${encodeURIComponent(protocolo)}`
        );
        showToast("Mercado Pago consultado", `Status atual: ${res.status}`, "info");
        await loadOrders();
      } catch (err) {
        showToast("Erro ao sincronizar", err.message, "error");
      } finally {
        syncBtn.disabled = false;
      }
    });

    // Configurações da Loja & Cores & Token & Prévia ao vivo
    dom.cfgCorPrimariaPicker?.addEventListener("input", () => {
      if (dom.cfgCorPrimaria) dom.cfgCorPrimaria.value = dom.cfgCorPrimariaPicker.value;
      updateStoreLivePreview();
    });
    dom.cfgCorPrimaria?.addEventListener("input", () => {
      const norm = normalizeHexColor(dom.cfgCorPrimaria.value, "#16a34a");
      if (dom.cfgCorPrimariaPicker) dom.cfgCorPrimariaPicker.value = norm;
      updateStoreLivePreview();
    });

    dom.cfgCorSecundariaPicker?.addEventListener("input", () => {
      if (dom.cfgCorSecundaria) dom.cfgCorSecundaria.value = dom.cfgCorSecundariaPicker.value;
      updateStoreLivePreview();
    });
    dom.cfgCorSecundaria?.addEventListener("input", () => {
      const norm = normalizeHexColor(dom.cfgCorSecundaria.value, "#f59e0b");
      if (dom.cfgCorSecundariaPicker) dom.cfgCorSecundariaPicker.value = norm;
      updateStoreLivePreview();
    });

    [dom.cfgLojaNome, dom.cfgLojaCidade, dom.cfgLojaHorario, dom.cfgTaxaEntrega, dom.cfgLogoUrl].forEach((el) => {
      el?.addEventListener("input", updateStoreLivePreview);
    });

    dom.lojaSettingsForm?.addEventListener("submit", handleSaveLojaSettings);
    dom.lojaCredentialsForm?.addEventListener("submit", handleSaveCredentials);

    // Caixa / Fechamento de Turno
    dom.btnRefreshCaixa?.addEventListener("click", loadCaixaData);
    dom.caixaDinheiroInformado?.addEventListener("input", updateCaixaDiffPreview);
    dom.caixaCartaoInformado?.addEventListener("input", updateCaixaDiffPreview);
    dom.closeShiftForm?.addEventListener("submit", handleCloseShift);
    dom.caixaHistoryList?.addEventListener("click", (e) => {
      const printBtn = e.target.closest("[data-print-shift]");
      if (printBtn) {
        printThermalShiftReceipt(printBtn.getAttribute("data-print-shift"));
      }
    });

    // Equipe & Funcionários
    dom.memberPapel?.addEventListener("change", () => {
      const isGerente = dom.memberPapel.value === "gerente";
      if (dom.memberPodeEditarProdutos) {
        dom.memberPodeEditarProdutos.checked = isGerente;
        dom.memberPodeEditarProdutos.disabled = isGerente;
      }
    });
    dom.createMemberForm?.addEventListener("submit", handleCreateMember);
    dom.btnRefreshMembers?.addEventListener("click", loadStaffMembers);
    dom.adminMembersList?.addEventListener("click", handleMemberListClick);
  }

  // --------------------------------------------------------------------------
  // PLANOS DE ASSINATURA, LIMITES E CHECKOUT SAAS (MERCADO PAGO)
  // --------------------------------------------------------------------------

  function switchAdminTab(target) {
    const allowed = getAllowedTabsForRole();
    const safeTarget = allowed.includes(target) ? target : allowed[0] || "pedidos";
    activeAdminTab = safeTarget;
    document.querySelectorAll(".admin-tab-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-tab") === safeTarget);
    });
    document.getElementById("tabDashboard")?.classList.toggle("hidden", safeTarget !== "dashboard");
    document.getElementById("tabProdutos")?.classList.toggle("hidden", safeTarget !== "produtos");
    document.getElementById("tabCategorias")?.classList.toggle("hidden", safeTarget !== "categorias");
    document.getElementById("tabPedidos")?.classList.toggle("hidden", safeTarget !== "pedidos");
    document.getElementById("tabCaixa")?.classList.toggle("hidden", safeTarget !== "caixa");
    document.getElementById("tabBairros")?.classList.toggle("hidden", safeTarget !== "bairros");
    document.getElementById("tabCupons")?.classList.toggle("hidden", safeTarget !== "cupons");
    document.getElementById("tabRecompra")?.classList.toggle("hidden", safeTarget !== "recompra");
    document.getElementById("tabEquipe")?.classList.toggle("hidden", safeTarget !== "equipe");
    document.getElementById("tabLojaConfig")?.classList.toggle("hidden", safeTarget !== "lojaConfig");
    document.getElementById("tabAssinatura")?.classList.toggle("hidden", safeTarget !== "assinatura");
    if (safeTarget === "dashboard") {
      renderDashboard();
    } else if (safeTarget === "caixa") {
      loadCaixaData();
    } else if (safeTarget === "equipe" && isStoreOwner()) {
      loadStaffMembers();
    }
  }

  function hasProOrEnterprisePlan() {
    const code = String(currentLoja?.plano || "basico").trim().toLowerCase();
    return code === "pro" || code === "enterprise";
  }

  function getTodaySaoPauloIsoClient() {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).format(new Date());
    } catch (_) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function getActivePlanInfo() {
    const code = currentLoja?.plano || "basico";
    return saasPlans.find((p) => p.codigo === code) || null;
  }

  function isStoreSubscriptionUnlocked() {
    if (!currentLoja) return false;
    if (currentLoja.ativo !== true) return false;
    if (!currentLoja.assinatura_valida_ate) return true;
    return String(currentLoja.assinatura_valida_ate).slice(0, 10) >= getTodaySaoPauloIsoClient();
  }

  async function loadSubscriptionData() {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    try {
      const [plansRes, invRes] = await Promise.all([
        client.from("planos_saas").select("*").eq("ativo", true).order("ordem", { ascending: true }),
        client
          .from("assinaturas_pagamentos")
          .select("*")
          .eq("loja_id", currentLoja.id)
          .order("created_at", { ascending: false })
          .limit(20)
      ]);

      saasPlans = Array.isArray(plansRes.data) ? plansRes.data : [];
      storeInvoices = Array.isArray(invRes.data) ? invRes.data : [];
    } catch (_) {
      saasPlans = [];
      storeInvoices = [];
    }

    renderSubscriptionBannerAndPlans();
    applyPlanFeatureLocks();
  }

  function applyPlanFeatureLocks() {
    const activePlan = getActivePlanInfo();
    const canDomain = !activePlan || activePlan.permite_dominio_proprio === true;
    const canMpOnline = !activePlan || activePlan.permite_mp_online === true;
    const canNtfy = !activePlan || activePlan.permite_ntfy === true;

    if (dom.cfgDominioCustomizado) {
      dom.cfgDominioCustomizado.disabled = !canDomain;
    }
    if (dom.domainPlanHint) {
      dom.domainPlanHint.textContent = canDomain
        ? "Opcional. Após adicionar o domínio na Vercel e apontar o DNS, a vitrine abrirá direto neste endereço sem precisar de ?loja=."
        : "🔒 Domínio próprio exclusivo dos planos Pro e Enterprise. Faça upgrade na aba Meu Plano & Assinatura.";
    }

    if (dom.cfgMpPublicKey) dom.cfgMpPublicKey.disabled = !canMpOnline;
    if (dom.cfgMpAccessToken) dom.cfgMpAccessToken.disabled = !canMpOnline;
    if (dom.chkClearMpToken) dom.chkClearMpToken.disabled = !canMpOnline;
    if (dom.cfgMpWebhookSecret) dom.cfgMpWebhookSecret.disabled = !canMpOnline;
    if (dom.chkClearMpWebhook) dom.chkClearMpWebhook.disabled = !canMpOnline;
    if (dom.mpPlanHint) {
      dom.mpPlanHint.textContent = canMpOnline
        ? "Usada no navegador para carregar o Checkout Bricks da sua loja."
        : "🔒 Recebimento online via Mercado Pago exclusivo dos planos Pro e Enterprise. No Plano Básico, os clientes pagam na entrega.";
    }

    if (dom.cfgNtfyTopic) dom.cfgNtfyTopic.disabled = !canNtfy;
    if (dom.ntfyPlanHint) {
      dom.ntfyPlanHint.textContent = canNtfy
        ? "Instale o app ntfy no celular e assine este tópico para receber alertas de novos pedidos em tempo real."
        : "🔒 Notificações push no App (ntfy) exclusivas do Plano Enterprise. Faça upgrade na aba Meu Plano & Assinatura.";
    }

    const canCoupons = !activePlan || activePlan.permite_cupons === true;
    const canBairros = activePlan ? activePlan.permite_taxa_bairros === true : hasProOrEnterprisePlan();
    const canRecompra = !activePlan || activePlan.permite_recompra_notif === true;
    const canFuncionarios = activePlan
      ? activePlan.permite_funcionarios !== undefined
        ? activePlan.permite_funcionarios === true
        : hasProOrEnterprisePlan()
      : hasProOrEnterprisePlan();
    const canAdvDash = hasProOrEnterprisePlan();

    if (dom.caixaLockedBox) dom.caixaLockedBox.classList.toggle("hidden", canFuncionarios);
    if (dom.caixaContentWrap) dom.caixaContentWrap.classList.toggle("hidden", !canFuncionarios);
    if (dom.equipeLockedBox) dom.equipeLockedBox.classList.toggle("hidden", canFuncionarios);
    if (dom.equipeContentWrap) dom.equipeContentWrap.classList.toggle("hidden", !canFuncionarios);

    dom.btnTabDashboard?.classList.toggle("is-first-tab", canAdvDash);
    dom.dashAdvancedLockedBox?.classList.toggle("hidden", canAdvDash);
    dom.dashAdvancedWrap?.classList.toggle("hidden", !canAdvDash);
    dom.btnDashExportCsv?.classList.toggle("hidden", !canAdvDash);

    if (dom.bairrosLockedBox) dom.bairrosLockedBox.classList.toggle("hidden", canBairros);
    if (dom.bairrosContentWrap) dom.bairrosContentWrap.classList.toggle("hidden", !canBairros);
    if (dom.cfgModoTaxaEntrega && currentLoja) {
      dom.cfgModoTaxaEntrega.value = canBairros && currentLoja.modo_taxa_entrega === "bairros" ? "bairros" : "fixa";
    }

    if (dom.couponsLockedBox) dom.couponsLockedBox.classList.toggle("hidden", canCoupons);
    if (dom.couponsContentWrap) dom.couponsContentWrap.classList.toggle("hidden", !canCoupons);
    if (dom.recompraLockedBox) dom.recompraLockedBox.classList.toggle("hidden", canRecompra);
    if (dom.recompraContentWrap) dom.recompraContentWrap.classList.toggle("hidden", !canRecompra);

    updateSupportButtonForPlan();
    renderRecompraRadar();
    renderDashboard();
  }

  // --------------------------------------------------------------------------
  // DASHBOARD FINANCEIRO, CALENDÁRIO INTERATIVO E RELATÓRIOS (PRO/ENTERPRISE)
  // --------------------------------------------------------------------------

  function getSaoPauloDateParts(dateInput = new Date()) {
    const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(dt.getTime())) {
      const today = getTodaySaoPauloIsoClient();
      return { iso: today, hour: 0, timeStr: "00:00" };
    }
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
      }).formatToParts(dt);
      const map = {};
      for (const p of parts) map[p.type] = p.value;
      const hr = Number(map.hour || 0) % 24;
      const min = String(map.minute || "00").padStart(2, "0");
      return {
        iso: `${map.year}-${map.month}-${map.day}`,
        hour: hr,
        timeStr: `${String(hr).padStart(2, "0")}:${min}`
      };
    } catch (_) {
      const iso = dt.toISOString();
      return { iso: iso.slice(0, 10), hour: dt.getHours(), timeStr: iso.slice(11, 16) };
    }
  }

  function shiftIsoDate(isoStr, deltaDays) {
    const [y, m, d] = String(isoStr || getTodaySaoPauloIsoClient()).split("-").map(Number);
    const utc = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + Number(deltaDays || 0)));
    return utc.toISOString().slice(0, 10);
  }

  function getMonthBounds(year, month1to12) {
    const startUtc = new Date(Date.UTC(year, month1to12 - 1, 1));
    const endUtc = new Date(Date.UTC(year, month1to12, 0));
    return {
      start: startUtc.toISOString().slice(0, 10),
      end: endUtc.toISOString().slice(0, 10),
      daysInMonth: endUtc.getUTCDate(),
      firstWeekday: startUtc.getUTCDay()
    };
  }

  function diffDaysInclusive(startIso, endIso) {
    const [sy, sm, sd] = String(startIso).split("-").map(Number);
    const [ey, em, ed] = String(endIso).split("-").map(Number);
    const a = Date.UTC(sy, (sm || 1) - 1, sd || 1);
    const b = Date.UTC(ey, (em || 1) - 1, ed || 1);
    return Math.max(1, Math.round((b - a) / 86400000) + 1);
  }

  function formatShortBrDate(isoStr) {
    const [y, m, d] = String(isoStr || "").split("-");
    if (!y || !m || !d) return isoStr || "";
    return `${d}/${m}`;
  }

  function formatFullBrDate(isoStr) {
    const [y, m, d] = String(isoStr || "").split("-");
    if (!y || !m || !d) return isoStr || "";
    return `${d}/${m}/${y}`;
  }

  function formatCompactBRL(value) {
    const num = Number(value || 0);
    if (num >= 1000) {
      return `R$ ${(num / 1000).toFixed(1).replace(".", ",")}k`;
    }
    return formatBRL(num);
  }

  function getDashboardDateRange() {
    const today = getTodaySaoPauloIsoClient();
    const [ty, tm, td] = today.split("-").map(Number);

    if (dashPeriod === "hoje") {
      const yesterday = shiftIsoDate(today, -1);
      return {
        start: today,
        end: today,
        prevStart: yesterday,
        prevEnd: yesterday,
        label: `Hoje (${formatFullBrDate(today)})`,
        compareLabel: "vs ontem"
      };
    }

    if (dashPeriod === "semana") {
      return {
        start: shiftIsoDate(today, -6),
        end: today,
        prevStart: shiftIsoDate(today, -13),
        prevEnd: shiftIsoDate(today, -7),
        label: "Últimos 7 dias",
        compareLabel: "vs 7 dias ant."
      };
    }

    if (dashPeriod === "mes_anterior") {
      const prevM = tm === 1 ? 12 : tm - 1;
      const prevY = tm === 1 ? ty - 1 : ty;
      const curBounds = getMonthBounds(prevY, prevM);

      const twoAgoM = prevM === 1 ? 12 : prevM - 1;
      const twoAgoY = prevM === 1 ? prevY - 1 : prevY;
      const twoAgoBounds = getMonthBounds(twoAgoY, twoAgoM);

      return {
        start: curBounds.start,
        end: curBounds.end,
        prevStart: twoAgoBounds.start,
        prevEnd: twoAgoBounds.end,
        label: `Mês Anterior (${String(prevM).padStart(2, "0")}/${prevY})`,
        compareLabel: "vs mês anterior"
      };
    }

    if (dashPeriod === "personalizado" && dashCustomStart && dashCustomEnd && dashCustomStart <= dashCustomEnd) {
      const span = diffDaysInclusive(dashCustomStart, dashCustomEnd);
      const prevEnd = shiftIsoDate(dashCustomStart, -1);
      const prevStart = shiftIsoDate(dashCustomStart, -span);
      return {
        start: dashCustomStart,
        end: dashCustomEnd,
        prevStart,
        prevEnd,
        label: `${formatFullBrDate(dashCustomStart)} a ${formatFullBrDate(dashCustomEnd)}`,
        compareLabel: "vs período ant."
      };
    }

    // Padrão: Mês Atual
    const curStart = `${ty}-${String(tm).padStart(2, "0")}-01`;
    const prevM = tm === 1 ? 12 : tm - 1;
    const prevY = tm === 1 ? ty - 1 : ty;
    const prevBounds = getMonthBounds(prevY, prevM);
    const prevEndDay = Math.min(prevBounds.daysInMonth, td || 1);
    const prevEnd = `${prevY}-${String(prevM).padStart(2, "0")}-${String(prevEndDay).padStart(2, "0")}`;

    return {
      start: curStart,
      end: today,
      prevStart: prevBounds.start,
      prevEnd,
      label: `Mês Atual (${String(tm).padStart(2, "0")}/${ty})`,
      compareLabel: "vs mês ant."
    };
  }

  async function loadDashboardOrders({ silent = false } = {}) {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const today = getTodaySaoPauloIsoClient();
    const curMonthStart = `${today.slice(0, 7)}-01`;
    const weekStart = shiftIsoDate(today, -6);
    const range = getDashboardDateRange();
    const calBounds = getMonthBounds(
      dashCalYear || Number(today.slice(0, 4)),
      dashCalMonth || Number(today.slice(5, 7))
    );

    const candidatesMin = [curMonthStart, weekStart, range.start, range.prevStart, calBounds.start].filter(Boolean);
    const candidatesMax = [today, range.end, range.prevEnd, calBounds.end].filter(Boolean);
    const minDate = candidatesMin.sort()[0];
    const maxDate = candidatesMax.sort().reverse()[0];

    const startUtc = `${shiftIsoDate(minDate, -1)}T00:00:00Z`;
    const endUtc = `${shiftIsoDate(maxDate, 1)}T23:59:59Z`;

    if (!silent && dom.btnRefreshDashboard) {
      dom.btnRefreshDashboard.disabled = true;
    }

    try {
      const { data, error } = await client
        .from("pedidos")
        .select(
          "id,protocolo,cliente_nome,cliente_whatsapp,tipo_entrega,endereco_entrega,taxa_entrega,cupom_codigo,desconto,subtotal,total,forma_pagamento,status,itens_resumo,proxima_recompra_em,created_at"
        )
        .eq("loja_id", currentLoja.id)
        .gte("created_at", startUtc)
        .lte("created_at", endUtc)
        .order("created_at", { ascending: false })
        .limit(2000);

      if (error) {
        if (!silent) showToast("Erro ao carregar dashboard", error.message, "error");
        return;
      }

      dashboardOrders = (Array.isArray(data) ? data : []).map((ord) => {
        const sp = getSaoPauloDateParts(ord.created_at);
        return {
          ...ord,
          _spDate: sp.iso,
          _spHour: sp.hour,
          _spTime: sp.timeStr
        };
      });

      renderDashboard();
    } finally {
      if (dom.btnRefreshDashboard) {
        dom.btnRefreshDashboard.disabled = false;
      }
    }
  }

  function sumValidOrdersMetrics(list) {
    let revenue = 0;
    let deliveryFees = 0;
    let discounts = 0;
    let validCount = 0;
    let cancelledCount = 0;

    for (const o of list) {
      if (o.status === "cancelado") {
        cancelledCount += 1;
        continue;
      }
      validCount += 1;
      revenue += Number(o.total || 0);
      if (o.tipo_entrega !== "retirada") {
        deliveryFees += Number(o.taxa_entrega || 0);
      }
      discounts += Number(o.desconto || 0);
    }

    return {
      revenue,
      deliveryFees,
      discounts,
      validCount,
      cancelledCount,
      ticketMedio: validCount > 0 ? revenue / validCount : 0
    };
  }

  function renderDashboard() {
    if (!currentLoja || !dom.tabDashboard) return;

    const today = getTodaySaoPauloIsoClient();
    const weekStart = shiftIsoDate(today, -6);
    const curMonthStart = `${today.slice(0, 7)}-01`;

    // 1. Faixa Rápida Fixa (Hoje / Últimos 7 dias / Mês Atual)
    if (dom.dashQuickStrip) {
      const mHoje = sumValidOrdersMetrics(dashboardOrders.filter((o) => o._spDate === today));
      const mSemana = sumValidOrdersMetrics(
        dashboardOrders.filter((o) => o._spDate >= weekStart && o._spDate <= today)
      );
      const mMes = sumValidOrdersMetrics(
        dashboardOrders.filter((o) => o._spDate >= curMonthStart && o._spDate <= today)
      );

      dom.dashQuickStrip.innerHTML = [
        { title: "Faturamento Hoje", data: mHoje },
        { title: "Últimos 7 dias", data: mSemana },
        { title: "Mês Atual", data: mMes }
      ]
        .map(
          (box) => `
          <div class="dash-quick-card">
            <div>
              <span>${escapeHTML(box.title)}</span>
              <strong>${formatBRL(box.data.revenue)}</strong>
            </div>
            <small>${box.data.validCount} pedido(s)</small>
          </div>`
        )
        .join("");
    }

    // 2. KPIs do Período Selecionado
    const range = getDashboardDateRange();
    const periodAll = dashboardOrders.filter((o) => o._spDate >= range.start && o._spDate <= range.end);
    const periodValid = periodAll.filter((o) => o.status !== "cancelado");
    const prevValid = dashboardOrders.filter(
      (o) => o._spDate >= range.prevStart && o._spDate <= range.prevEnd && o.status !== "cancelado"
    );

    const curMetrics = sumValidOrdersMetrics(periodAll);
    const prevMetrics = sumValidOrdersMetrics(prevValid);

    let deltaHtml = `<span class="dash-kpi-delta is-flat">Sem base anterior</span>`;
    if (prevMetrics.revenue > 0) {
      const pct = ((curMetrics.revenue - prevMetrics.revenue) / prevMetrics.revenue) * 100;
      const cls = pct > 0.5 ? "is-up" : pct < -0.5 ? "is-down" : "is-flat";
      const sign = pct > 0 ? "+" : "";
      deltaHtml = `<span class="dash-kpi-delta ${cls}">${sign}${pct.toFixed(1)}% ${escapeHTML(range.compareLabel)}</span>`;
    } else if (curMetrics.revenue > 0) {
      deltaHtml = `<span class="dash-kpi-delta is-up">Novo movimento</span>`;
    }

    if (dom.dashKpisGrid) {
      dom.dashKpisGrid.innerHTML = `
        <div class="dash-kpi-card is-highlight">
          <div class="dash-kpi-label">Faturamento Bruto</div>
          <div class="dash-kpi-value">${formatBRL(curMetrics.revenue)}</div>
          <div class="dash-kpi-sub">${deltaHtml}</div>
        </div>
        <div class="dash-kpi-card">
          <div class="dash-kpi-label">Pedidos Válidos</div>
          <div class="dash-kpi-value">${curMetrics.validCount}</div>
          <div class="dash-kpi-sub">${curMetrics.cancelledCount > 0 ? `${curMetrics.cancelledCount} cancelado(s) fora da soma` : escapeHTML(range.label)}</div>
        </div>
        <div class="dash-kpi-card">
          <div class="dash-kpi-label">Ticket Médio</div>
          <div class="dash-kpi-value">${formatBRL(curMetrics.ticketMedio)}</div>
          <div class="dash-kpi-sub">Média por pedido</div>
        </div>
        <div class="dash-kpi-card">
          <div class="dash-kpi-label">Taxas de Entrega</div>
          <div class="dash-kpi-value">${formatBRL(curMetrics.deliveryFees)}</div>
          <div class="dash-kpi-sub">Repasse motoboy</div>
        </div>
        <div class="dash-kpi-card">
          <div class="dash-kpi-label">Descontos (Cupons)</div>
          <div class="dash-kpi-value">${formatBRL(curMetrics.discounts)}</div>
          <div class="dash-kpi-sub">Concedido no período</div>
        </div>`;
    }

    // 3. Gráfico de Evolução + Fechamento de Caixa
    renderDashboardChart(range, periodValid);
    renderDashboardBreakdown(periodValid);

    // 4. Calendário Financeiro Mensal
    renderDashboardCalendar();

    // 5. Relatórios Avançados (Pro & Enterprise)
    if (hasProOrEnterprisePlan()) {
      renderDashboardAdvancedReports(periodValid);
    }
  }

  function renderDashboardChart(range, validOrders) {
    if (!dom.dashRevenueChart) return;
    if (dom.dashChartSubtitle) dom.dashChartSubtitle.textContent = range.label;

    const buckets = [];
    if (range.start === range.end) {
      // Dia único: faixas de 2h para caber sem espremer no celular
      for (let h = 0; h < 24; h += 2) {
        const endH = h + 1;
        buckets.push({
          key: `${h}-${endH}`,
          label: `${String(h).padStart(2, "0")}h`,
          titlePrefix: `${String(h).padStart(2, "0")}h–${String(endH).padStart(2, "0")}h59`,
          total: 0,
          count: 0
        });
      }
      for (const o of validOrders) {
        const idx = Math.min(11, Math.max(0, Math.floor((o._spHour || 0) / 2)));
        buckets[idx].total += Number(o.total || 0);
        buckets[idx].count += 1;
      }
    } else {
      const totalDays = diffDaysInclusive(range.start, range.end);
      const mapByDay = new Map();
      for (const o of validOrders) {
        const cur = mapByDay.get(o._spDate) || { total: 0, count: 0 };
        cur.total += Number(o.total || 0);
        cur.count += 1;
        mapByDay.set(o._spDate, cur);
      }

      if (totalDays <= 31) {
        for (let i = 0; i < totalDays; i += 1) {
          const dIso = shiftIsoDate(range.start, i);
          const stat = mapByDay.get(dIso) || { total: 0, count: 0 };
          buckets.push({
            key: dIso,
            label: totalDays <= 10 ? formatShortBrDate(dIso) : dIso.slice(8, 10),
            titlePrefix: formatFullBrDate(dIso),
            total: stat.total,
            count: stat.count
          });
        }
      } else {
        // Períodos longos: agrupa em blocos semanais
        const step = Math.ceil(totalDays / 16);
        for (let i = 0; i < totalDays; i += step) {
          const bStart = shiftIsoDate(range.start, i);
          const bEnd = shiftIsoDate(range.start, Math.min(totalDays - 1, i + step - 1));
          let total = 0;
          let count = 0;
          for (const [dIso, stat] of mapByDay.entries()) {
            if (dIso >= bStart && dIso <= bEnd) {
              total += stat.total;
              count += stat.count;
            }
          }
          buckets.push({
            key: bStart,
            label: formatShortBrDate(bStart),
            titlePrefix: `${formatShortBrDate(bStart)}–${formatShortBrDate(bEnd)}`,
            total,
            count
          });
        }
      }
    }

    const maxTotal = Math.max(1, ...buckets.map((b) => b.total));
    const hasAnySale = buckets.some((b) => b.total > 0);
    if (!hasAnySale) {
      dom.dashRevenueChart.innerHTML = `<p class="results-subtitle" style="margin:auto 0;text-align:center;">Nenhuma venda registrada neste período.</p>`;
      return;
    }

    dom.dashRevenueChart.innerHTML = `
      <div class="dash-bars-container">
        ${buckets
          .map((b) => {
            const pct = b.total > 0 ? Math.max(6, Math.round((b.total / maxTotal) * 100)) : 0;
            const tooltip = `${b.titlePrefix}: ${formatBRL(b.total)} (${b.count} pedido(s))`;
            return `
              <div class="dash-bar-col" title="${escapeHTML(tooltip)}">
                <span class="dash-bar-value">${b.total > 0 ? escapeHTML(formatCompactBRL(b.total)) : ""}</span>
                <div class="dash-bar-track">
                  <div class="dash-bar-fill ${b.total === 0 ? "is-zero" : ""}" style="height:${pct}%;"></div>
                </div>
                <span class="dash-bar-label">${escapeHTML(b.label)}</span>
              </div>`;
          })
          .join("")}
      </div>`;
  }

  function renderDashboardBreakdown(validOrders) {
    if (!dom.dashCashBreakdown) return;

    if (validOrders.length === 0) {
      dom.dashCashBreakdown.innerHTML = `<p class="results-subtitle">Sem pedidos válidos neste período.</p>`;
      return;
    }

    const totalRevenue = Math.max(
      0.01,
      validOrders.reduce((s, o) => s + Number(o.total || 0), 0)
    );

    const payGroups = [
      { key: "mp_online", label: "Mercado Pago Online (Pix / Cartão)", total: 0, count: 0 },
      { key: "cartao_entrega", label: "Cartão na Entrega (Maquininha)", total: 0, count: 0 },
      { key: "dinheiro_entrega", label: "Dinheiro na Entrega", total: 0, count: 0 }
    ];

    let motoboyCount = 0;
    let motoboyFees = 0;
    let pickupCount = 0;

    for (const o of validOrders) {
      const grp = payGroups.find((g) => g.key === o.forma_pagamento) || payGroups[0];
      grp.total += Number(o.total || 0);
      grp.count += 1;

      if (o.tipo_entrega === "retirada") {
        pickupCount += 1;
      } else {
        motoboyCount += 1;
        motoboyFees += Number(o.taxa_entrega || 0);
      }
    }

    const payHtml = payGroups
      .map((g) => {
        const pct = Math.round((g.total / totalRevenue) * 100);
        return `
          <div class="dash-breakdown-row">
            <div class="dash-breakdown-top">
              <span>${escapeHTML(g.label)}</span>
              <strong>${formatBRL(g.total)}</strong>
            </div>
            <div class="dash-breakdown-bar">
              <div class="dash-breakdown-fill" style="width:${pct}%;"></div>
            </div>
            <div class="dash-breakdown-meta">${g.count} pedido(s) • ${pct}% do faturamento</div>
          </div>`;
      })
      .join("");

    const deliveryHtml = `
      <div class="dash-breakdown-row">
        <div class="dash-breakdown-top">
          <span>🛵 Motoboy vs 🏪 Retirada na Loja</span>
          <strong>${motoboyCount} / ${pickupCount}</strong>
        </div>
        <div class="dash-breakdown-meta">
          Entregas: ${motoboyCount} pedido(s) (Taxas: ${formatBRL(motoboyFees)}) • Retiradas grátis: ${pickupCount} pedido(s)
        </div>
      </div>`;

    dom.dashCashBreakdown.innerHTML = payHtml + deliveryHtml;
  }

  function renderDashboardCalendar() {
    if (!dom.dashCalendarGrid || !currentLoja) return;

    const today = getTodaySaoPauloIsoClient();
    const year = dashCalYear || Number(today.slice(0, 4));
    const month = dashCalMonth || Number(today.slice(5, 7));
    const bounds = getMonthBounds(year, month);

    if (dom.dashCalMonthLabel) {
      try {
        const label = new Intl.DateTimeFormat("pt-BR", {
          month: "long",
          year: "numeric",
          timeZone: "UTC"
        }).format(new Date(Date.UTC(year, month - 1, 15)));
        dom.dashCalMonthLabel.textContent = label;
      } catch (_) {
        dom.dashCalMonthLabel.textContent = `${String(month).padStart(2, "0")}/${year}`;
      }
    }

    const byDay = new Map();
    const recompraCountByDay = new Map();

    for (const o of dashboardOrders) {
      if (o._spDate >= bounds.start && o._spDate <= bounds.end && o.status !== "cancelado") {
        const cur = byDay.get(o._spDate) || { total: 0, count: 0, orders: [] };
        cur.total += Number(o.total || 0);
        cur.count += 1;
        cur.orders.push(o);
        byDay.set(o._spDate, cur);
      }
      if (o.proxima_recompra_em && o.status !== "cancelado") {
        const rIso = String(o.proxima_recompra_em).slice(0, 10);
        if (rIso >= bounds.start && rIso <= bounds.end) {
          recompraCountByDay.set(rIso, (recompraCountByDay.get(rIso) || 0) + 1);
        }
      }
    }

    const activePlan = getActivePlanInfo();
    const showRecompraDot = Boolean(activePlan?.permite_recompra_notif);
    const maxDayTotal = Math.max(1, ...Array.from(byDay.values()).map((d) => d.total));

    if (!dashSelectedDay || dashSelectedDay < bounds.start || dashSelectedDay > bounds.end) {
      dashSelectedDay = today >= bounds.start && today <= bounds.end ? today : bounds.start;
    }

    const cells = [];
    for (let empty = 0; empty < bounds.firstWeekday; empty += 1) {
      cells.push(`<div class="dash-cal-cell is-empty" aria-hidden="true"></div>`);
    }

    for (let day = 1; day <= bounds.daysInMonth; day += 1) {
      const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const stat = byDay.get(iso);
      const recompraCount = showRecompraDot ? recompraCountByDay.get(iso) || 0 : 0;

      let heatCls = "";
      if (stat && stat.total > 0) {
        const ratio = stat.total / maxDayTotal;
        heatCls = ratio >= 0.66 ? "heat-3" : ratio >= 0.28 ? "heat-2" : "heat-1";
      }

      const classes = [
        "dash-cal-cell",
        heatCls,
        iso === today ? "is-today" : "",
        iso === dashSelectedDay ? "is-selected" : ""
      ]
        .filter(Boolean)
        .join(" ");

      cells.push(`
        <button type="button" class="${classes}" data-cal-day="${iso}">
          <div class="dash-cal-cell-top">
            <span class="dash-cal-day-num">${day}</span>
            ${
              recompraCount > 0
                ? `<span class="dash-cal-recompra-dot" title="${recompraCount} recompra(s) prevista(s)">🔔${recompraCount}</span>`
                : ""
            }
          </div>
          <div class="dash-cal-cell-metrics">
            <span class="dash-cal-cell-count">${stat ? `${stat.count} ped.` : "—"}</span>
            <span class="dash-cal-cell-total">${stat ? escapeHTML(formatCompactBRL(stat.total)) : ""}</span>
          </div>
        </button>`);
    }

    dom.dashCalendarGrid.innerHTML = cells.join("");

    // Extrato do Dia Selecionado
    const selectedOrders = dashboardOrders.filter((o) => o._spDate === dashSelectedDay);
    const validSelected = selectedOrders.filter((o) => o.status !== "cancelado");
    const dayMetrics = sumValidOrdersMetrics(selectedOrders);

    if (dom.dashDayDetailTitle) {
      dom.dashDayDetailTitle.textContent = `Extrato de ${formatFullBrDate(dashSelectedDay)}`;
    }
    if (dom.dashDayDetailSummary) {
      const mpSum = validSelected
        .filter((o) => o.forma_pagamento === "mp_online")
        .reduce((s, o) => s + Number(o.total || 0), 0);
      const cardSum = validSelected
        .filter((o) => o.forma_pagamento === "cartao_entrega")
        .reduce((s, o) => s + Number(o.total || 0), 0);
      const cashSum = validSelected
        .filter((o) => o.forma_pagamento === "dinheiro_entrega")
        .reduce((s, o) => s + Number(o.total || 0), 0);

      dom.dashDayDetailSummary.innerHTML =
        validSelected.length > 0
          ? `<strong>${validSelected.length} pedido(s) válido(s)</strong> • Total: <strong>${formatBRL(dayMetrics.revenue)}</strong> (MP Online: ${formatBRL(mpSum)} • Cartão Entrega: ${formatBRL(cardSum)} • Dinheiro: ${formatBRL(cashSum)} • Taxas Motoboy: ${formatBRL(dayMetrics.deliveryFees)})`
          : "Nenhum pedido válido registrado nesta data.";
    }

    if (dom.dashDayDetailOrders) {
      if (selectedOrders.length === 0) {
        dom.dashDayDetailOrders.innerHTML = `<p class="results-subtitle">Sem movimentação neste dia.</p>`;
      } else {
        dom.dashDayDetailOrders.innerHTML = selectedOrders
          .map((o) => {
            const modalLabel = o.tipo_entrega === "retirada" ? "Retirada" : "Motoboy";
            return `
              <div class="dash-day-order-row">
                <div>
                  <strong>#${escapeHTML(o.protocolo)}</strong> • ${escapeHTML(o._spTime || "")} • ${escapeHTML(o.cliente_nome)}
                  <div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px;">
                    ${escapeHTML(modalLabel)} • ${escapeHTML(formatPaymentMethodLabel(o.forma_pagamento))}
                    ${o.cupom_codigo ? ` • Cupom: ${escapeHTML(o.cupom_codigo)}` : ""}
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                  <span class="badge ${getOrderStatusBadgeClass(o.status)}">${escapeHTML(formatOrderStatusLabel(o.status))}</span>
                  <strong>${formatBRL(o.total)}</strong>
                  <button type="button" class="btn btn-outline btn-sm" data-print-order="${escapeHTML(o.id)}">🖨️ Comanda</button>
                </div>
              </div>`;
          })
          .join("");
      }
    }
  }

  function renderDashboardAdvancedReports(validOrders) {
    // 1. Top 5 Produtos / Pesos
    if (dom.dashTopProducts) {
      const prodMap = new Map();
      for (const o of validOrders) {
        const items = Array.isArray(o.itens_resumo) ? o.itens_resumo : [];
        for (const it of items) {
          const varLabel = it.variacao_label ? ` (${it.variacao_label})` : "";
          const label = `${it.produto_nome || "Produto"}${varLabel}`;
          const qty = Math.max(1, Number(it.quantidade || 1));
          const sub = Number(it.subtotal || Number(it.preco_unitario || 0) * qty);
          const cur = prodMap.get(label) || { label, qty: 0, total: 0 };
          cur.qty += qty;
          cur.total += sub;
          prodMap.set(label, cur);
        }
      }

      const topProds = Array.from(prodMap.values())
        .sort((a, b) => b.total - a.total || b.qty - a.qty)
        .slice(0, 5);

      dom.dashTopProducts.innerHTML =
        topProds.length === 0
          ? `<p class="results-subtitle">Sem vendas de produtos neste período.</p>`
          : topProds
              .map(
                (p, idx) => `
              <div class="dash-rank-item">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                  <span class="dash-rank-pos">${idx + 1}</span>
                  <div style="min-width:0;">
                    <strong style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHTML(p.label)}</strong>
                    <small style="color:var(--text-muted);">${p.qty} unidade(s)</small>
                  </div>
                </div>
                <strong style="white-space:nowrap;">${formatBRL(p.total)}</strong>
              </div>`
              )
              .join("");
    }

    // 2. Top 5 Bairros
    if (dom.dashTopBairros) {
      const bairroMap = new Map();
      for (const o of validOrders) {
        if (o.tipo_entrega === "retirada") continue;
        const rawBairro = String(o.endereco_entrega?.bairro || "").trim();
        const label = rawBairro || "Bairro não informado";
        const key = label.toLowerCase();
        const cur = bairroMap.get(key) || { label, count: 0, total: 0 };
        cur.count += 1;
        cur.total += Number(o.total || 0);
        bairroMap.set(key, cur);
      }

      const topBairros = Array.from(bairroMap.values())
        .sort((a, b) => b.count - a.count || b.total - a.total)
        .slice(0, 5);

      dom.dashTopBairros.innerHTML =
        topBairros.length === 0
          ? `<p class="results-subtitle">Nenhuma entrega motoboy neste período.</p>`
          : topBairros
              .map(
                (b, idx) => `
              <div class="dash-rank-item">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                  <span class="dash-rank-pos">${idx + 1}</span>
                  <div>
                    <strong>${escapeHTML(b.label)}</strong>
                    <small style="display:block;color:var(--text-muted);">${b.count} entrega(s)</small>
                  </div>
                </div>
                <strong style="white-space:nowrap;">${formatBRL(b.total)}</strong>
              </div>`
              )
              .join("");
    }

    // 3. Alerta de Estoque Baixo (<= 5 unidades em produto ou variação)
    if (dom.dashLowStockList) {
      const alerts = [];
      for (const prod of products) {
        if (prod.ativo === false) continue;
        const vars = normalizeProductVariations(prod.variacoes);
        if (vars.length > 0) {
          for (const v of vars) {
            const st = Number(v.estoque || 0);
            if (st <= 5) {
              alerts.push({ name: `${prod.nome} (${v.label})`, stock: st });
            }
          }
        } else {
          const st = Number(prod.estoque || 0);
          if (st <= 5) {
            alerts.push({ name: prod.nome, stock: st });
          }
        }
      }

      alerts.sort((a, b) => a.stock - b.stock);

      dom.dashLowStockList.innerHTML =
        alerts.length === 0
          ? `<p class="results-subtitle">Tudo em dia! Nenhum item ativo com estoque ≤ 5.</p>`
          : alerts
              .slice(0, 10)
              .map(
                (item) => `
              <div class="dash-stock-alert-item ${item.stock > 0 ? "is-low" : ""}">
                <span>${escapeHTML(item.name)}</span>
                <strong>${item.stock <= 0 ? "ESGOTADO" : `${item.stock} un.`}</strong>
              </div>`
              )
              .join("");
    }
  }

  function exportDashboardCsv() {
    if (!currentLoja || !hasProOrEnterprisePlan()) {
      showToast("Recurso Pro / Enterprise", "Faça upgrade para exportar relatórios CSV.", "warning");
      return;
    }

    const range = getDashboardDateRange();
    const list = dashboardOrders.filter((o) => o._spDate >= range.start && o._spDate <= range.end);
    if (list.length === 0) {
      showToast("Sem dados para exportar", "Não há pedidos no período selecionado.", "info");
      return;
    }

    const csvCell = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const headers = [
      "Protocolo",
      "Data",
      "Hora",
      "Cliente",
      "WhatsApp",
      "Modalidade",
      "Bairro",
      "Pagamento",
      "Cupom",
      "Subtotal",
      "Taxa Entrega",
      "Desconto",
      "Total",
      "Status"
    ];

    const rows = list.map((o) => [
      o.protocolo,
      formatFullBrDate(o._spDate),
      o._spTime || "",
      o.cliente_nome,
      o.cliente_whatsapp,
      o.tipo_entrega === "retirada" ? "Retirada na loja" : "Motoboy",
      o.tipo_entrega === "retirada" ? "-" : o.endereco_entrega?.bairro || "",
      formatPaymentMethodLabel(o.forma_pagamento),
      o.cupom_codigo || "",
      Number(o.subtotal || 0).toFixed(2).replace(".", ","),
      Number(o.taxa_entrega || 0).toFixed(2).replace(".", ","),
      Number(o.desconto || 0).toFixed(2).replace(".", ","),
      Number(o.total || 0).toFixed(2).replace(".", ","),
      formatOrderStatusLabel(o.status)
    ]);

    const csvContent =
      "\uFEFF" +
      [headers, ...rows].map((cols) => cols.map(csvCell).join(";")).join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `relatorio-${currentLoja.slug}-${range.start}-a-${range.end}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("CSV exportado!", `${list.length} pedido(s) exportado(s).`, "success");
  }

  function updateSupportButtonForPlan() {
    if (!dom.btnSaasSupport) return;
    if (!saasSupportPhoneRaw) {
      dom.btnSaasSupport.classList.add("hidden");
      return;
    }
    const activePlan = getActivePlanInfo();
    const isPriority = Boolean(activePlan?.suporte_24h_prioritario);
    const msg = isPriority
      ? `[PRIORIDADE 24H ENTERPRISE] Olá! Loja ${currentLoja?.nome || ""} (${currentLoja?.slug || ""}) precisa de suporte.`
      : `Olá! Preciso de suporte no meu painel PAR Pets (${currentLoja?.nome || ""}).`;
    dom.btnSaasSupport.href = buildWhatsAppUrl(saasSupportPhoneRaw, msg);
    dom.btnSaasSupport.textContent = isPriority ? "⚡ Suporte 24h Prioritário" : "Suporte SaaS";
    dom.btnSaasSupport.classList.remove("hidden");
  }

  // --------------------------------------------------------------------------
  // CRUD DE CUPONS DE DESCONTO (PRO E ENTERPRISE)
  // --------------------------------------------------------------------------

  async function loadCoupons() {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;
    try {
      const { data, error } = await client
        .from("cupons_desconto")
        .select("*")
        .eq("loja_id", currentLoja.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      storeCoupons = Array.isArray(data) ? data : [];
    } catch (_) {
      storeCoupons = [];
    }
    renderCouponsList();
  }

  function renderCouponsList() {
    if (!dom.adminCouponsList) return;
    if (storeCoupons.length === 0) {
      dom.adminCouponsList.innerHTML = `<p class="results-subtitle">Nenhum cupom cadastrado ainda.</p>`;
      return;
    }

    dom.adminCouponsList.innerHTML = storeCoupons
      .map((c) => {
        const valTxt = c.tipo === "percentual" ? `${c.valor}% OFF` : `${formatBRL(c.valor)} OFF`;
        const usesTxt = c.limite_usos ? `${c.usos_atuais}/${c.limite_usos} usos` : `${c.usos_atuais} usos`;
        return `
          <div class="admin-prod-item">
            <div class="admin-prod-meta">
              <h4><code>${escapeHTML(c.codigo)}</code> • ${escapeHTML(valTxt)} ${c.ativo ? "" : "(Pausado)"}</h4>
              <span>Mínimo: ${formatBRL(c.valor_minimo)} • ${escapeHTML(usesTxt)}${c.valido_ate ? ` • Até ${escapeHTML(c.valido_ate)}` : ""}</span>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-sm" data-toggle-coupon="${escapeHTML(c.id)}" data-next-active="${!c.ativo}">
                ${c.ativo ? "Pausar" : "Ativar"}
              </button>
              <button type="button" class="btn btn-danger btn-sm" data-del-coupon="${escapeHTML(c.id)}">Excluir</button>
            </div>
          </div>`;
      })
      .join("");
  }

  async function handleSaveCoupon(e) {
    e.preventDefault();
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;
    if (dom.btnSaveCoupon) dom.btnSaveCoupon.disabled = true;

    try {
      const codigo = String(dom.cupomCodigo?.value || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
      const tipo = dom.cupomTipo?.value === "valor_fixo" ? "valor_fixo" : "percentual";
      const valor = Number(dom.cupomValor?.value || 0);
      const valorMinimo = Math.max(0, Number(dom.cupomMinimo?.value || 0));
      const limiteRaw = String(dom.cupomLimite?.value || "").trim();
      const validadeRaw = String(dom.cupomValidade?.value || "").trim();

      if (!codigo || valor <= 0) {
        throw new Error("Informe código válido e valor de desconto.");
      }

      const { error } = await client.from("cupons_desconto").insert({
        loja_id: currentLoja.id,
        codigo,
        tipo,
        valor,
        valor_minimo: valorMinimo,
        limite_usos: limiteRaw ? parseInt(limiteRaw, 10) : null,
        valido_ate: validadeRaw || null,
        ativo: true
      });

      if (error) throw error;
      dom.couponForm?.reset();
      showToast("Cupom criado!", codigo, "success");
      await loadCoupons();
    } catch (err) {
      showToast("Erro ao salvar cupom", err.message, "error");
    } finally {
      if (dom.btnSaveCoupon) dom.btnSaveCoupon.disabled = false;
    }
  }

  async function handleCouponListAction(e) {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const toggleBtn = e.target.closest("[data-toggle-coupon]");
    if (toggleBtn) {
      const cid = toggleBtn.getAttribute("data-toggle-coupon");
      const nextActive = toggleBtn.getAttribute("data-next-active") === "true";
      const { error } = await client
        .from("cupons_desconto")
        .update({ ativo: nextActive })
        .eq("id", cid)
        .eq("loja_id", currentLoja.id);
      if (error) showToast("Erro ao atualizar cupom", error.message, "error");
      else await loadCoupons();
      return;
    }

    const delBtn = e.target.closest("[data-del-coupon]");
    if (delBtn) {
      const cid = delBtn.getAttribute("data-del-coupon");
      const { error } = await client
        .from("cupons_desconto")
        .delete()
        .eq("id", cid)
        .eq("loja_id", currentLoja.id);
      if (error) showToast("Erro ao excluir cupom", error.message, "error");
      else await loadCoupons();
    }
  }

  // --------------------------------------------------------------------------
  // RADAR E DISPARO DE RECOMPRA (PLANO ENTERPRISE)
  // --------------------------------------------------------------------------

  function renderRecompraRadar() {
    if (!dom.adminRecompraList || !currentLoja) return;
    const dueOrders = orders
      .filter((o) => o.proxima_recompra_em && o.status !== "cancelado")
      .sort((a, b) => String(a.proxima_recompra_em).localeCompare(String(b.proxima_recompra_em)));

    if (dueOrders.length === 0) {
      dom.adminRecompraList.innerHTML = `<p class="results-subtitle">Nenhum pedido com ciclo de recompra cadastrado. Defina "Duração média (dias)" nos produtos de ração.</p>`;
      return;
    }

    const today = getTodaySaoPauloIsoClient();
    dom.adminRecompraList.innerHTML = dueOrders
      .map((o) => {
        const dueDate = String(o.proxima_recompra_em).slice(0, 10);
        const isDue = dueDate <= today;
        const firstProd = Array.isArray(o.itens_resumo) && o.itens_resumo[0]
          ? o.itens_resumo[0].produto_nome
          : "ração";
        const storeLink = currentLoja.dominio_customizado
          ? `https://${currentLoja.dominio_customizado}`
          : `${window.location.origin}/?loja=${encodeURIComponent(currentLoja.slug)}`;
        const waMsg = `Olá ${o.cliente_nome}! Aqui é da ${currentLoja.nome}. Vimos que ${firstProd} do seu último pedido já deve estar acabando. Quer pedir de novo com entrega rápida? Acesse: ${storeLink}`;
        const waHref = buildWhatsAppUrl(o.cliente_whatsapp, waMsg);

        return `
          <div class="recompra-card ${isDue && !o.lembrete_recompra_enviado_em ? "is-due" : ""}">
            <div>
              <strong>${escapeHTML(o.cliente_nome)}</strong> • Pedido #${escapeHTML(o.protocolo)}
              <div style="font-size:0.8rem;color:var(--text-muted);margin-top:3px;">
                Item: <strong>${escapeHTML(firstProd)}</strong> • Previsão recompra: <strong>${escapeHTML(dueDate)}</strong>
                ${isDue ? `<span class="badge badge-aguardando_preparo" style="margin-left:6px;">No ponto de recompra!</span>` : ""}
                ${o.lembrete_recompra_enviado_em ? `<span class="badge badge-pago" style="margin-left:6px;">Já avisado ✓</span>` : ""}
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <a href="${escapeHTML(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">
                📲 Lembrar no WhatsApp
              </a>
              <button type="button" class="btn btn-outline btn-sm" data-send-push="${escapeHTML(o.id)}">
                🔔 Enviar Push
              </button>
              <button type="button" class="btn btn-ghost btn-sm" data-mark-reminded="${escapeHTML(o.id)}">
                ✓ Marcar Avisado
              </button>
            </div>
          </div>`;
      })
      .join("");
  }

  async function handleRecompraListAction(e) {
    if (!currentLoja || !currentSession?.access_token) return;
    const pushBtn = e.target.closest("[data-send-push]");
    const markBtn = e.target.closest("[data-mark-reminded]");
    if (!pushBtn && !markBtn) return;

    const action = pushBtn ? "send_single" : "mark_sent";
    const pedidoId = (pushBtn || markBtn).getAttribute(pushBtn ? "data-send-push" : "data-mark-reminded");
    const targetBtn = pushBtn || markBtn;
    targetBtn.disabled = true;

    try {
      const res = await fetchJSON(
        "/api/recompra-cron",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${currentSession.access_token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ action, loja_id: currentLoja.id, pedido_id: pedidoId })
        },
        15000
      );

      if (action === "mark_sent") {
        showToast("Marcado como avisado!", "", "success");
      } else if (res.sentCount > 0) {
        showToast("Push enviado ao cliente!", `${res.sentCount} dispositivo(s) notificado(s).`, "success");
      } else {
        showToast("Sem Push ativo no aparelho", "Use o botão Lembrar no WhatsApp ao lado para falar direto com o cliente.", "info");
      }
      await loadOrders({ silent: true });
    } catch (err) {
      showToast("Erro na notificação", err.message, "error");
    } finally {
      targetBtn.disabled = false;
    }
  }

  // --------------------------------------------------------------------------
  // TAXAS DE ENTREGA POR BAIRRO (PRO / ENTERPRISE) & COMANDA TÉRMICA 80MM
  // --------------------------------------------------------------------------

  function resetBairroForm() {
    if (dom.bairroEditId) dom.bairroEditId.value = "";
    dom.bairroForm?.reset();
    if (dom.bairroFormTitle) dom.bairroFormTitle.textContent = "Adicionar Bairro Atendido";
    if (dom.btnSaveBairro) dom.btnSaveBairro.textContent = "Salvar Bairro";
    dom.btnCancelBairroEdit?.classList.add("hidden");
  }

  async function loadBairros() {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const { data, error } = await client
      .from("bairros_entrega")
      .select("*")
      .eq("loja_id", currentLoja.id)
      .order("nome", { ascending: true });

    if (error) {
      storeBairros = [];
    } else {
      storeBairros = Array.isArray(data) ? data : [];
    }
    renderBairrosList();
  }

  function renderBairrosList() {
    if (dom.adminBairrosCount) dom.adminBairrosCount.textContent = String(storeBairros.length);
    if (!dom.adminBairrosList) return;

    if (storeBairros.length === 0) {
      dom.adminBairrosList.innerHTML = `<p class="results-subtitle">Nenhum bairro cadastrado. Enquanto estiver vazio, a vitrine usa a taxa fixa da loja.</p>`;
      return;
    }

    dom.adminBairrosList.innerHTML = storeBairros
      .map((b) => {
        const freeTxt =
          b.frete_gratis_acima !== null && b.frete_gratis_acima !== undefined
            ? ` • Grátis ≥ ${formatBRL(b.frete_gratis_acima)}`
            : "";
        const timeTxt = b.tempo_estimado ? ` • ${escapeHTML(b.tempo_estimado)}` : "";
        return `
          <div class="bairro-card-row ${b.ativo ? "" : "is-inactive"}">
            <div>
              <strong>${escapeHTML(b.nome)}</strong> — <strong>${Number(b.taxa || 0) > 0 ? formatBRL(b.taxa) : "Grátis"}</strong>
              <span class="badge ${b.ativo ? "badge-pago" : "badge-cancelado"}" style="margin-left:6px;">
                ${b.ativo ? "Ativo" : "Pausado"}
              </span>
              <div style="font-size:0.78rem;color:var(--text-muted);margin-top:3px;">
                Entrega no bairro${freeTxt}${timeTxt}
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-sm" data-edit-bairro="${escapeHTML(b.id)}">Editar</button>
              <button type="button" class="btn btn-ghost btn-sm" data-toggle-bairro="${escapeHTML(b.id)}" data-next-active="${!b.ativo}">
                ${b.ativo ? "Pausar" : "Ativar"}
              </button>
              <button type="button" class="btn btn-danger btn-sm" data-del-bairro="${escapeHTML(b.id)}">Excluir</button>
            </div>
          </div>`;
      })
      .join("");
  }

  async function handleSaveModoTaxaEntrega() {
    const client = window.supabaseClient;
    if (!client || !currentLoja || !dom.cfgModoTaxaEntrega) return;
    if (!hasProOrEnterprisePlan()) {
      showToast("Exclusivo Pro / Enterprise", "Faça upgrade para cobrar taxas por bairro.", "warning");
      return;
    }

    const nextMode = dom.cfgModoTaxaEntrega.value === "bairros" ? "bairros" : "fixa";
    const activeBairrosCount = storeBairros.filter((b) => b.ativo).length;
    if (nextMode === "bairros" && activeBairrosCount === 0) {
      showToast(
        "Cadastre ao menos 1 bairro",
        "Adicione e mantenha ao menos 1 bairro ativo antes de ativar o modo por bairro.",
        "warning"
      );
      dom.cfgModoTaxaEntrega.value = "fixa";
      return;
    }

    if (dom.btnSaveModoTaxaEntrega) dom.btnSaveModoTaxaEntrega.disabled = true;
    try {
      const { data, error } = await client
        .from("lojas")
        .update({ modo_taxa_entrega: nextMode })
        .eq("id", currentLoja.id)
        .eq("owner_id", currentSession.user.id)
        .select(LOJA_SAFE_COLUMNS)
        .single();

      if (error) throw error;
      const merged = mergeLojaPreservingMeta(data, currentLoja);
      currentLoja = merged;
      ownerLojas = ownerLojas.map((l) => (l.id === merged.id ? merged : l));
      showToast(
        "Modo de entrega atualizado!",
        nextMode === "bairros" ? "Vitrine agora cobra de acordo com o bairro." : "Vitrine usando taxa fixa única.",
        "success"
      );
    } catch (err) {
      showToast("Erro ao salvar modo", err.message, "error");
    } finally {
      if (dom.btnSaveModoTaxaEntrega) dom.btnSaveModoTaxaEntrega.disabled = false;
    }
  }

  async function handleSaveBairro(e) {
    e.preventDefault();
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const editId = String(dom.bairroEditId?.value || "").trim();
    const nome = String(dom.bairroNome?.value || "").trim();
    const taxa = Math.max(0, Number(dom.bairroTaxa?.value || 0));
    const freeRaw = String(dom.bairroFreteGratis?.value || "").trim();
    const freteGratisAcima = freeRaw ? Math.max(0, Number(freeRaw)) : null;
    const tempo = String(dom.bairroTempo?.value || "").trim();

    if (!nome || !Number.isFinite(taxa) || taxa < 0) {
      showToast("Dados inválidos", "Informe o nome do bairro e uma taxa válida.", "warning");
      return;
    }

    if (dom.btnSaveBairro) dom.btnSaveBairro.disabled = true;
    try {
      const payload = {
        loja_id: currentLoja.id,
        nome,
        taxa,
        frete_gratis_acima: freteGratisAcima,
        tempo_estimado: tempo
      };

      if (editId) {
        const { error } = await client
          .from("bairros_entrega")
          .update(payload)
          .eq("id", editId)
          .eq("loja_id", currentLoja.id);
        if (error) throw error;
        showToast("Bairro atualizado!", nome, "success");
      } else {
        const hadActiveBairros = storeBairros.some((b) => b.ativo);
        const { error } = await client.from("bairros_entrega").insert(payload);
        if (error) throw error;

        if (!hadActiveBairros && hasProOrEnterprisePlan() && currentLoja.modo_taxa_entrega !== "bairros") {
          const { data: updatedLoja, error: modeErr } = await client
            .from("lojas")
            .update({ modo_taxa_entrega: "bairros" })
            .eq("id", currentLoja.id)
            .eq("owner_id", currentSession.user.id)
            .select(LOJA_SAFE_COLUMNS)
            .single();
          if (!modeErr && updatedLoja) {
            const merged = mergeLojaPreservingMeta(updatedLoja, currentLoja);
            currentLoja = merged;
            ownerLojas = ownerLojas.map((l) => (l.id === merged.id ? merged : l));
            if (dom.cfgModoTaxaEntrega) dom.cfgModoTaxaEntrega.value = "bairros";
            showToast(
              "Bairro adicionado!",
              `${nome} — Modo "Taxa por Bairro" ativado automaticamente.`,
              "success"
            );
          } else {
            showToast("Bairro adicionado!", nome, "success");
          }
        } else {
          showToast("Bairro adicionado!", nome, "success");
        }
      }

      resetBairroForm();
      await loadBairros();
    } catch (err) {
      showToast("Erro ao salvar bairro", err.message, "error");
    } finally {
      if (dom.btnSaveBairro) dom.btnSaveBairro.disabled = false;
    }
  }

  async function handleBairroListAction(e) {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const editBtn = e.target.closest("[data-edit-bairro]");
    if (editBtn) {
      const bid = editBtn.getAttribute("data-edit-bairro");
      const b = storeBairros.find((item) => item.id === bid);
      if (!b) return;
      if (dom.bairroEditId) dom.bairroEditId.value = b.id;
      if (dom.bairroNome) dom.bairroNome.value = b.nome || "";
      if (dom.bairroTaxa) dom.bairroTaxa.value = b.taxa ?? 0;
      if (dom.bairroFreteGratis) dom.bairroFreteGratis.value = b.frete_gratis_acima ?? "";
      if (dom.bairroTempo) dom.bairroTempo.value = b.tempo_estimado || "";
      if (dom.bairroFormTitle) dom.bairroFormTitle.textContent = `Editando: ${b.nome}`;
      if (dom.btnSaveBairro) dom.btnSaveBairro.textContent = "Atualizar Bairro";
      dom.btnCancelBairroEdit?.classList.remove("hidden");
      return;
    }

    const toggleBtn = e.target.closest("[data-toggle-bairro]");
    if (toggleBtn) {
      const bid = toggleBtn.getAttribute("data-toggle-bairro");
      const nextActive = toggleBtn.getAttribute("data-next-active") === "true";
      const { error } = await client
        .from("bairros_entrega")
        .update({ ativo: nextActive })
        .eq("id", bid)
        .eq("loja_id", currentLoja.id);
      if (error) showToast("Erro ao atualizar bairro", error.message, "error");
      else await loadBairros();
      return;
    }

    const delBtn = e.target.closest("[data-del-bairro]");
    if (delBtn) {
      const bid = delBtn.getAttribute("data-del-bairro");
      const { error } = await client
        .from("bairros_entrega")
        .delete()
        .eq("id", bid)
        .eq("loja_id", currentLoja.id);
      if (error) showToast("Erro ao excluir bairro", error.message, "error");
      else await loadBairros();
    }
  }

  function printThermalOrderReceipt(orderId) {
    const order =
      orders.find((o) => o.id === orderId) ||
      dashboardOrders.find((o) => o.id === orderId);
    if (!order || !currentLoja) {
      showToast("Pedido não encontrado", "Atualize a lista antes de imprimir.", "warning");
      return;
    }

    const win = window.open("", "_blank", "width=380,height=640");
    if (!win) {
      showToast(
        "Pop-up bloqueado",
        "Autorize pop-ups neste site para abrir a comanda de impressão 80mm.",
        "warning"
      );
      return;
    }

    const isPickup = order.tipo_entrega === "retirada";
    const addr = order.endereco_entrega || {};
    const trocoNum = Number(order.troco_para || 0);
    const totalNum = Number(order.total || 0);
    const trocoChange = trocoNum > totalNum ? trocoNum - totalNum : 0;

    let payInstruction = "COBRAR NA ENTREGA";
    if (order.forma_pagamento === "mp_online") {
      payInstruction =
        order.status === "pago" || order.status === "em_preparo" || order.status === "saiu_entrega" || order.status === "entregue"
          ? "NAO COBRAR — PAGO ONLINE (MERCADO PAGO)"
          : "AGUARDANDO CONFIRMACAO MERCADO PAGO";
    } else if (order.forma_pagamento === "cartao_entrega") {
      payInstruction = `COBRAR NA MAQUININHA: ${formatBRL(totalNum)}`;
    } else if (order.forma_pagamento === "dinheiro_entrega") {
      payInstruction =
        trocoNum > 0
          ? `DINHEIRO: RECEBER ${formatBRL(trocoNum)} (LEVAR ${formatBRL(trocoChange)} TROCO)`
          : `DINHEIRO EXATO: RECEBER ${formatBRL(totalNum)}`;
    }

    const itens = Array.isArray(order.itens_resumo) ? order.itens_resumo : [];
    const itensRowsHtml = itens
      .map((i) => {
        const varLabel = i.variacao_label ? ` [${escapeHTML(i.variacao_label)}]` : "";
        return `
          <tr>
            <td style="padding:3px 0;vertical-align:top;"><strong>${Number(i.quantidade || 1)}x</strong> ${escapeHTML(i.produto_nome)}${varLabel}</td>
            <td style="padding:3px 0;text-align:right;white-space:nowrap;vertical-align:top;">${escapeHTML(formatBRL(i.subtotal))}</td>
          </tr>`;
      })
      .join("");

    const addrHtml = isPickup
      ? "<strong>RETIRADA NO BALCAO DA LOJA</strong>"
      : [
          `${escapeHTML(addr.rua || "")}, ${escapeHTML(addr.numero || "")}`,
          addr.bairro ? `Bairro: ${escapeHTML(addr.bairro)}` : "",
          addr.complemento ? `Compl.: ${escapeHTML(addr.complemento)}` : "",
          addr.referencia ? `Ref.: ${escapeHTML(addr.referencia)}` : ""
        ]
          .filter(Boolean)
          .join("<br/>");

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Comanda #${escapeHTML(order.protocolo)}</title>
  <style>
    @page { size: 80mm auto; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "Courier New", Courier, monospace;
      width: 76mm;
      max-width: 100%;
      margin: 0 auto;
      padding: 6px;
      color: #000;
      font-size: 12px;
      line-height: 1.35;
    }
    .center { text-align: center; }
    .sep { border-top: 1px dashed #000; margin: 7px 0; }
    .box { border: 1px solid #000; padding: 5px; margin: 6px 0; font-weight: bold; text-align: center; }
    table { width: 100%; border-collapse: collapse; }
    .tot-row { display: flex; justify-content: space-between; margin: 2px 0; }
    .big { font-size: 14px; font-weight: bold; }
    .no-print { margin-top: 12px; text-align: center; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="center">
    <div class="big">${escapeHTML(currentLoja.nome)}</div>
    ${currentLoja.whatsapp ? `<div>WhatsApp: ${escapeHTML(currentLoja.whatsapp)}</div>` : ""}
    <div>COMANDA #${escapeHTML(order.protocolo)}</div>
    <div>${escapeHTML(new Date(order.created_at).toLocaleString("pt-BR"))}</div>
  </div>

  <div class="box">${isPickup ? "RETIRADA NA LOJA" : "ENTREGA MOTOBOY"}</div>

  <div><strong>Cliente:</strong> ${escapeHTML(order.cliente_nome)}</div>
  <div><strong>WhatsApp:</strong> ${escapeHTML(order.cliente_whatsapp)}</div>
  <div class="sep"></div>
  <div><strong>Endereco:</strong><br/>${addrHtml}</div>
  ${order.observacoes ? `<div class="sep"></div><div><strong>OBS:</strong> ${escapeHTML(order.observacoes)}</div>` : ""}

  <div class="sep"></div>
  <table>
    <tbody>
      ${itensRowsHtml}
    </tbody>
  </table>
  <div class="sep"></div>

  <div class="tot-row"><span>Subtotal:</span><span>${escapeHTML(formatBRL(order.subtotal))}</span></div>
  ${Number(order.desconto || 0) > 0 ? `<div class="tot-row"><span>Desconto${order.cupom_codigo ? ` (${escapeHTML(order.cupom_codigo)})` : ""}:</span><span>-${escapeHTML(formatBRL(order.desconto))}</span></div>` : ""}
  <div class="tot-row"><span>Entrega:</span><span>${Number(order.taxa_entrega || 0) > 0 ? escapeHTML(formatBRL(order.taxa_entrega)) : "Gratis"}</span></div>
  <div class="tot-row big" style="margin-top:4px;"><span>TOTAL:</span><span>${escapeHTML(formatBRL(totalNum))}</span></div>

  <div class="box" style="margin-top:8px;">${escapeHTML(payInstruction)}</div>

  <div class="center" style="margin-top:8px;font-size:11px;">Obrigado pela preferencia!</div>
  <div class="no-print">
    <button type="button" onclick="window.print()" style="padding:8px 14px;font-weight:bold;cursor:pointer;">Imprimir Comanda</button>
  </div>
  <script>setTimeout(function(){ window.focus(); window.print(); }, 250);</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  // --------------------------------------------------------------------------
  // CAIXA / FECHAMENTO DE TURNO (PRO & ENTERPRISE)
  // --------------------------------------------------------------------------

  function roundMoneyClient(val) {
    return Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;
  }

  function getSaoPauloStartOfTodayIso() {
    const today = getTodaySaoPauloIsoClient();
    return `${today}T00:00:00-03:00`;
  }

  function computeCurrentShiftSummary() {
    const validOrders = caixaOrders.filter((o) => o.status !== "cancelado");
    const canceledOrders = caixaOrders.filter((o) => o.status === "cancelado");

    const sumBy = (arr, fn) => roundMoneyClient(arr.reduce((acc, o) => acc + Number(fn(o) || 0), 0));
    const dinheiro = sumBy(
      validOrders.filter((o) => o.forma_pagamento === "dinheiro_entrega"),
      (o) => o.total
    );
    const cartao = sumBy(
      validOrders.filter((o) => o.forma_pagamento === "cartao_entrega"),
      (o) => o.total
    );
    const mp = sumBy(
      validOrders.filter((o) => o.forma_pagamento === "mp_online"),
      (o) => o.total
    );
    const taxas = sumBy(validOrders, (o) => o.taxa_entrega);
    const total = sumBy(validOrders, (o) => o.total);

    return {
      qtdPedidos: validOrders.length,
      qtdCancelados: canceledOrders.length,
      dinheiro,
      cartao,
      mp,
      taxas,
      total
    };
  }

  function updateCaixaDiffPreview() {
    const summary = computeCurrentShiftSummary();

    const applyDiff = (el, inputEl, expected) => {
      if (!el) return;
      const raw = String(inputEl?.value ?? "").trim();
      if (raw === "") {
        el.textContent = "Aguardando contagem";
        el.className = "caixa-diff-badge";
        return;
      }
      const val = Number(raw);
      if (!Number.isFinite(val) || val < 0) {
        el.textContent = "Valor inválido";
        el.className = "caixa-diff-badge is-negative";
        return;
      }
      const diff = roundMoneyClient(val - expected);
      if (Math.abs(diff) < 0.009) {
        el.textContent = "✓ Confere exatamente com o sistema";
        el.className = "caixa-diff-badge is-ok";
      } else if (diff < 0) {
        el.textContent = `⚠ Falta de ${formatBRL(Math.abs(diff))}`;
        el.className = "caixa-diff-badge is-negative";
      } else {
        el.textContent = `▲ Sobra de ${formatBRL(diff)}`;
        el.className = "caixa-diff-badge is-positive";
      }
    };

    applyDiff(dom.caixaDiffDinheiro, dom.caixaDinheiroInformado, summary.dinheiro);
    applyDiff(dom.caixaDiffCartao, dom.caixaCartaoInformado, summary.cartao);
  }

  function renderCaixaTab() {
    const summary = computeCurrentShiftSummary();
    if (dom.caixaShiftSinceLabel) {
      dom.caixaShiftSinceLabel.textContent = caixaShiftStartIso
        ? new Date(caixaShiftStartIso).toLocaleString("pt-BR")
        : "Hoje 00:00";
    }
    if (dom.caixaOperatorLabel) {
      dom.caixaOperatorLabel.textContent = getCurrentOperatorName();
    }
    if (dom.caixaSysDinheiro) dom.caixaSysDinheiro.textContent = formatBRL(summary.dinheiro);
    if (dom.caixaSysCartao) dom.caixaSysCartao.textContent = formatBRL(summary.cartao);
    if (dom.caixaSysMp) dom.caixaSysMp.textContent = formatBRL(summary.mp);
    if (dom.caixaSysTaxas) dom.caixaSysTaxas.textContent = formatBRL(summary.taxas);
    if (dom.caixaSysTotal) dom.caixaSysTotal.textContent = formatBRL(summary.total);
    if (dom.caixaSysQtd) dom.caixaSysQtd.textContent = `${summary.qtdPedidos} / ${summary.qtdCancelados}`;

    updateCaixaDiffPreview();

    if (dom.caixaHistorySubtitle) {
      dom.caixaHistorySubtitle.textContent = isStoreOwner()
        ? "Histórico completo de turnos fechados (registros imutáveis)."
        : "Turnos fechados hoje.";
    }

    if (!dom.caixaHistoryList) return;
    if (caixaHistory.length === 0) {
      dom.caixaHistoryList.innerHTML = `<p class="results-subtitle">Nenhum turno fechado ainda.</p>`;
      return;
    }

    dom.caixaHistoryList.innerHTML = caixaHistory
      .map((f) => {
        const difDin = Number(f.diferenca_dinheiro || 0);
        const difCard = Number(f.diferenca_cartao || 0);
        const badgeCls =
          Math.abs(difDin) < 0.01 && Math.abs(difCard) < 0.01 ? "badge-pago" : "badge-pendente";
        const badgeTxt =
          Math.abs(difDin) < 0.01 && Math.abs(difCard) < 0.01 ? "Caixa OK" : "Com diferença";

        return `
          <div class="caixa-shift-card">
            <div class="caixa-shift-head">
              <div>
                <strong>${escapeHTML(f.operador_nome)}</strong>
                <div class="caixa-shift-meta">
                  ${escapeHTML(new Date(f.aberto_em).toLocaleString("pt-BR"))} → ${escapeHTML(new Date(f.fechado_em).toLocaleString("pt-BR"))}
                </div>
              </div>
              <span class="badge ${badgeCls}">${badgeTxt}</span>
            </div>
            <div class="caixa-shift-meta">
              Pedidos: <strong>${Number(f.qtd_pedidos || 0)}</strong> (canc.: ${Number(f.qtd_cancelados || 0)}) •
              Total sistema: <strong>${formatBRL(f.total_sistema)}</strong> •
              Dinheiro: ${formatBRL(f.dinheiro_informado)} (dif. ${formatBRL(difDin)}) •
              Maquininha: ${formatBRL(f.cartao_informado)} (dif. ${formatBRL(difCard)}) •
              MP Online: ${formatBRL(f.total_mp_online_sistema)}
            </div>
            ${f.observacoes ? `<div class="caixa-shift-meta"><strong>Obs.:</strong> ${escapeHTML(f.observacoes)}</div>` : ""}
            <div>
              <button type="button" class="btn btn-outline btn-sm" data-print-shift="${escapeHTML(f.id)}">🖨️ Imprimir Fechamento 80mm</button>
            </div>
          </div>`;
      })
      .join("");
  }

  async function loadCaixaData() {
    const client = window.supabaseClient;
    if (!client || !currentLoja) return;

    const activePlan = getActivePlanInfo();
    const canFunc = activePlan
      ? activePlan.permite_funcionarios !== undefined
        ? activePlan.permite_funcionarios === true
        : hasProOrEnterprisePlan()
      : hasProOrEnterprisePlan();
    if (!canFunc) return;

    try {
      const limit = isStoreOwner() ? 50 : 20;
      const histRes = await client
        .from("fechamentos_caixa")
        .select("*")
        .eq("loja_id", currentLoja.id)
        .order("fechado_em", { ascending: false })
        .limit(limit);

      if (histRes.error) {
        if (/fechamentos_caixa|PGRST205|42P01|does not exist/i.test(histRes.error.message || "")) {
          caixaHistory = [];
          caixaShiftStartIso = getSaoPauloStartOfTodayIso();
          caixaOrders = [];
          renderCaixaTab();
          return;
        }
        throw histRes.error;
      }

      caixaHistory = Array.isArray(histRes.data) ? histRes.data : [];
      caixaShiftStartIso = caixaHistory[0]?.fechado_em || getSaoPauloStartOfTodayIso();

      const ordRes = await client
        .from("pedidos")
        .select("id,status,forma_pagamento,total,taxa_entrega,created_at")
        .eq("loja_id", currentLoja.id)
        .gt("created_at", caixaShiftStartIso)
        .order("created_at", { ascending: false })
        .limit(500);

      caixaOrders = !ordRes.error && Array.isArray(ordRes.data) ? ordRes.data : [];
      renderCaixaTab();
    } catch (err) {
      showToast("Erro ao carregar caixa", err.message, "error");
    }
  }

  async function handleCloseShift(e) {
    e.preventDefault();
    const client = window.supabaseClient;
    if (!client || !currentLoja || !currentSession?.user) return;

    const rawDin = String(dom.caixaDinheiroInformado?.value ?? "").trim();
    const rawCard = String(dom.caixaCartaoInformado?.value ?? "").trim();
    if (rawDin === "" || rawCard === "") {
      showToast("Informe os valores", "Preencha o dinheiro na gaveta e o total da maquininha.", "warning");
      return;
    }

    const dinheiroInformado = Math.max(0, roundMoneyClient(Number(rawDin)));
    const cartaoInformado = Math.max(0, roundMoneyClient(Number(rawCard)));
    const obs = String(dom.caixaObservacoes?.value || "").trim().slice(0, 500);
    const summary = computeCurrentShiftSummary();

    const ok = await showConfirm({
      title: "Fechar turno e registrar caixa?",
      message: `Total sistema: ${formatBRL(summary.total)} • Dinheiro contado: ${formatBRL(dinheiroInformado)} • Maquininha: ${formatBRL(cartaoInformado)}. Este registro é imutável.`,
      confirmText: "Fechar Turno"
    });
    if (!ok) return;

    if (dom.btnCloseShift) dom.btnCloseShift.disabled = true;
    try {
      const insertPayload = {
        loja_id: currentLoja.id,
        operador_user_id: currentSession.user.id,
        operador_nome: getCurrentOperatorName(),
        aberto_em: caixaShiftStartIso || getSaoPauloStartOfTodayIso(),
        qtd_pedidos: summary.qtdPedidos,
        qtd_cancelados: summary.qtdCancelados,
        total_dinheiro_sistema: summary.dinheiro,
        total_cartao_entrega_sistema: summary.cartao,
        total_mp_online_sistema: summary.mp,
        total_taxas_entrega: summary.taxas,
        total_sistema: summary.total,
        dinheiro_informado: dinheiroInformado,
        cartao_informado: cartaoInformado,
        diferenca_dinheiro: roundMoneyClient(dinheiroInformado - summary.dinheiro),
        diferenca_cartao: roundMoneyClient(cartaoInformado - summary.cartao),
        observacoes: obs
      };

      const { data: inserted, error } = await client
        .from("fechamentos_caixa")
        .insert(insertPayload)
        .select("*")
        .single();
      if (error) throw error;

      // Notifica dono via ntfy (se Enterprise e com topico configurado)
      if (inserted?.id) {
        callStoreSecurityApi({
          action: "notify_shift_closed",
          fechamentoId: inserted.id
        }).catch(() => {});
      }

      if (dom.closeShiftForm) dom.closeShiftForm.reset();
      await loadCaixaData();
      showToast("Turno fechado!", "Fechamento de caixa registrado com sucesso.", "success");
    } catch (err) {
      showToast("Erro ao fechar turno", err.message, "error");
    } finally {
      if (dom.btnCloseShift) dom.btnCloseShift.disabled = false;
    }
  }

  function printThermalShiftReceipt(shiftId) {
    const f = caixaHistory.find((item) => item.id === shiftId);
    if (!f || !currentLoja) {
      showToast("Fechamento não encontrado", "Atualize a aba Caixa / Turno.", "warning");
      return;
    }
    const win = window.open("", "_blank", "width=380,height=640");
    if (!win) {
      showToast("Pop-up bloqueado", "Autorize pop-ups para imprimir o fechamento 80mm.", "warning");
      return;
    }

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Fechamento de Turno</title>
  <style>
    @page { size: 80mm auto; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Courier New", Courier, monospace; width: 76mm; margin: 0 auto; padding: 6px; color: #000; font-size: 12px; line-height: 1.35; }
    .center { text-align: center; }
    .sep { border-top: 1px dashed #000; margin: 7px 0; }
    .box { border: 1px solid #000; padding: 5px; margin: 6px 0; font-weight: bold; text-align: center; }
    .tot-row { display: flex; justify-content: space-between; margin: 2px 0; }
    .big { font-size: 14px; font-weight: bold; }
    .no-print { margin-top: 12px; text-align: center; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="center">
    <div class="big">${escapeHTML(currentLoja.nome)}</div>
    <div>FECHAMENTO DE TURNO</div>
  </div>
  <div class="sep"></div>
  <div><strong>Operador:</strong> ${escapeHTML(f.operador_nome)}</div>
  <div><strong>Inicio:</strong> ${escapeHTML(new Date(f.aberto_em).toLocaleString("pt-BR"))}</div>
  <div><strong>Fech.:</strong> ${escapeHTML(new Date(f.fechado_em).toLocaleString("pt-BR"))}</div>
  <div class="sep"></div>
  <div class="tot-row"><span>Pedidos validos:</span><span>${Number(f.qtd_pedidos || 0)}</span></div>
  <div class="tot-row"><span>Cancelados:</span><span>${Number(f.qtd_cancelados || 0)}</span></div>
  <div class="tot-row"><span>Dinheiro (sist.):</span><span>${escapeHTML(formatBRL(f.total_dinheiro_sistema))}</span></div>
  <div class="tot-row"><span>Maquininha (sist.):</span><span>${escapeHTML(formatBRL(f.total_cartao_entrega_sistema))}</span></div>
  <div class="tot-row"><span>MP Online:</span><span>${escapeHTML(formatBRL(f.total_mp_online_sistema))}</span></div>
  <div class="tot-row"><span>Taxas Motoboy:</span><span>${escapeHTML(formatBRL(f.total_taxas_entrega))}</span></div>
  <div class="tot-row big" style="margin-top:4px;"><span>TOTAL SIST.:</span><span>${escapeHTML(formatBRL(f.total_sistema))}</span></div>
  <div class="sep"></div>
  <div class="tot-row"><span>Dinheiro contado:</span><span>${escapeHTML(formatBRL(f.dinheiro_informado))}</span></div>
  <div class="tot-row"><span>Diferenca din.:</span><span>${escapeHTML(formatBRL(f.diferenca_dinheiro))}</span></div>
  <div class="tot-row"><span>Maquininha cont.:</span><span>${escapeHTML(formatBRL(f.cartao_informado))}</span></div>
  <div class="tot-row"><span>Diferenca maq.:</span><span>${escapeHTML(formatBRL(f.diferenca_cartao))}</span></div>
  ${f.observacoes ? `<div class="sep"></div><div><strong>OBS:</strong> ${escapeHTML(f.observacoes)}</div>` : ""}
  <div class="box" style="margin-top:10px;">Assinatura: ______________________</div>
  <div class="no-print">
    <button type="button" onclick="window.print()" style="padding:8px 14px;font-weight:bold;cursor:pointer;">Imprimir</button>
  </div>
  <script>setTimeout(function(){ window.focus(); window.print(); }, 250);</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  // --------------------------------------------------------------------------
  // EQUIPE & FUNCIONÁRIOS (PRO & ENTERPRISE — APENAS DONO)
  // --------------------------------------------------------------------------

  async function loadStaffMembers() {
    if (!currentLoja || !isStoreOwner()) return;
    const activePlan = getActivePlanInfo();
    const canFunc = activePlan
      ? activePlan.permite_funcionarios !== undefined
        ? activePlan.permite_funcionarios === true
        : hasProOrEnterprisePlan()
      : hasProOrEnterprisePlan();
    if (!canFunc) return;

    try {
      const res = await callStoreSecurityApi({ action: "list_members" });
      storeMembers = Array.isArray(res.members) ? res.members : [];
      renderStaffMembers();
    } catch (err) {
      if (dom.adminMembersList) {
        dom.adminMembersList.innerHTML = `<p class="results-subtitle">${escapeHTML(err.message)}</p>`;
      }
    }
  }

  function renderStaffMembers() {
    if (dom.adminMembersCount) dom.adminMembersCount.textContent = String(storeMembers.length);
    if (!dom.adminMembersList) return;

    if (storeMembers.length === 0) {
      dom.adminMembersList.innerHTML = `<p class="results-subtitle">Nenhum funcionário cadastrado ainda.</p>`;
      return;
    }

    dom.adminMembersList.innerHTML = storeMembers
      .map((m) => {
        const isGerente = m.papel === "gerente";
        const permTxt = isGerente
          ? "Gerente (Pedidos + Caixa + Produtos/Categorias)"
          : m.pode_editar_produtos
            ? "Operador + Editar Produtos/Estoque"
            : "Operador (Pedidos + Caixa/Turno)";
        return `
          <div class="member-card">
            <div class="member-card-head">
              <div>
                <strong>${escapeHTML(m.nome)}</strong>
                <div class="member-card-meta">${escapeHTML(m.email)}</div>
                <div class="member-card-meta">${escapeHTML(permTxt)}</div>
              </div>
              <span class="badge ${m.ativo ? "badge-pago" : "badge-cancelado"}">${m.ativo ? "Ativo" : "Desativado"}</span>
            </div>
            <div class="member-card-actions">
              <button type="button" class="btn btn-outline btn-sm" data-member-toggle="${escapeHTML(m.id)}" data-member-active="${m.ativo ? "1" : "0"}">
                ${m.ativo ? "Desativar" : "Reativar"}
              </button>
              <button type="button" class="btn btn-outline btn-sm" data-member-role="${escapeHTML(m.id)}" data-member-cur-role="${escapeHTML(m.papel)}">
                ${isGerente ? "Tornar Operador" : "Tornar Gerente"}
              </button>
              <button type="button" class="btn btn-outline btn-sm" data-member-reset="${escapeHTML(m.id)}">
                Redefinir Senha
              </button>
              <button type="button" class="btn btn-danger btn-sm" data-member-remove="${escapeHTML(m.id)}">
                Remover
              </button>
            </div>
          </div>`;
      })
      .join("");
  }

  async function handleCreateMember(e) {
    e.preventDefault();
    if (!currentLoja || !isStoreOwner()) return;

    if (dom.btnCreateMember) dom.btnCreateMember.disabled = true;
    try {
      const res = await callStoreSecurityApi({
        action: "create_member",
        nome: String(dom.memberNome?.value || "").trim(),
        email: String(dom.memberEmail?.value || "").trim().toLowerCase(),
        password: String(dom.memberPassword?.value || ""),
        papel: dom.memberPapel?.value === "gerente" ? "gerente" : "operador",
        pode_editar_produtos: Boolean(dom.memberPodeEditarProdutos?.checked)
      });

      dom.createMemberForm?.reset();
      if (dom.memberPodeEditarProdutos) dom.memberPodeEditarProdutos.disabled = false;
      await loadStaffMembers();
      showToast(
        res.existingAccountLinked ? "Conta existente vinculada!" : "Funcionário cadastrado!",
        res.existingAccountLinked
          ? "Este e-mail já possuía conta e a senha atual dele foi mantida."
          : "O funcionário já pode entrar em /admin com e-mail e senha.",
        "success",
        6000
      );
    } catch (err) {
      showToast("Erro ao cadastrar funcionário", err.message, "error");
    } finally {
      if (dom.btnCreateMember) dom.btnCreateMember.disabled = false;
    }
  }

  async function handleMemberListClick(e) {
    const toggleBtn = e.target.closest("[data-member-toggle]");
    if (toggleBtn) {
      const memberId = toggleBtn.getAttribute("data-member-toggle");
      const currentlyActive = toggleBtn.getAttribute("data-member-active") === "1";
      try {
        await callStoreSecurityApi({
          action: "update_member",
          memberId,
          ativo: !currentlyActive
        });
        await loadStaffMembers();
        showToast(
          currentlyActive ? "Funcionário desativado" : "Funcionário reativado",
          "",
          currentlyActive ? "warning" : "success"
        );
      } catch (err) {
        showToast("Erro ao atualizar status", err.message, "error");
      }
      return;
    }

    const roleBtn = e.target.closest("[data-member-role]");
    if (roleBtn) {
      const memberId = roleBtn.getAttribute("data-member-role");
      const curRole = roleBtn.getAttribute("data-member-cur-role");
      const nextRole = curRole === "gerente" ? "operador" : "gerente";
      try {
        await callStoreSecurityApi({
          action: "update_member",
          memberId,
          papel: nextRole,
          pode_editar_produtos: nextRole === "gerente"
        });
        await loadStaffMembers();
        showToast("Função atualizada", `Novo papel: ${nextRole === "gerente" ? "Gerente" : "Operador"}.`, "success");
      } catch (err) {
        showToast("Erro ao alterar função", err.message, "error");
      }
      return;
    }

    const resetBtn = e.target.closest("[data-member-reset]");
    if (resetBtn) {
      const memberId = resetBtn.getAttribute("data-member-reset");
      const newPassword = await showPrompt({
        title: "Redefinir senha do funcionário",
        message: "Digite a nova senha (mínimo 6 caracteres):",
        placeholder: "Nova senha",
        confirmText: "Redefinir",
        inputType: "password"
      });
      if (!newPassword) return;
      try {
        await callStoreSecurityApi({
          action: "reset_member_password",
          memberId,
          newPassword
        });
        showToast("Senha redefinida!", "Passe a nova senha ao funcionário.", "success");
      } catch (err) {
        showToast("Erro ao redefinir senha", err.message, "error");
      }
      return;
    }

    const removeBtn = e.target.closest("[data-member-remove]");
    if (removeBtn) {
      const memberId = removeBtn.getAttribute("data-member-remove");
      const ok = await showConfirm({
        title: "Remover funcionário",
        message: "O acesso deste funcionário à loja será removido imediatamente.",
        confirmText: "Remover",
        danger: true
      });
      if (!ok) return;
      try {
        await callStoreSecurityApi({ action: "remove_member", memberId });
        await loadStaffMembers();
        showToast("Funcionário removido", "", "success");
      } catch (err) {
        showToast("Erro ao remover", err.message, "error");
      }
    }
  }

  function renderSubscriptionBannerAndPlans() {
    if (!currentLoja) return;
    const unlocked = isStoreSubscriptionUnlocked();
    const today = getTodaySaoPauloIsoClient();
    const validUntil = currentLoja.assinatura_valida_ate
      ? String(currentLoja.assinatura_valida_ate).slice(0, 10)
      : "";
    const isExpired = Boolean(validUntil && validUntil < today);

    if (dom.subscriptionAlertBanner && dom.subscriptionAlertText && dom.btnGoToPlansTab) {
      if (!isStoreOwner()) {
        dom.subscriptionAlertBanner.classList.add("hidden");
        return;
      }
      dom.subscriptionAlertBanner.classList.remove("hidden", "is-warning", "is-danger", "is-active");
      if (!currentLoja.ativo && currentLoja.status_assinatura === "suspensa") {
        dom.subscriptionAlertBanner.classList.add("is-danger");
        dom.subscriptionAlertText.textContent =
          "Loja suspensa pelo administrador da plataforma. Renove um plano ou contate o suporte.";
        dom.btnGoToPlansTab.classList.remove("hidden");
      } else if (!unlocked || isExpired) {
        dom.subscriptionAlertBanner.classList.add("is-warning");
        dom.subscriptionAlertText.textContent = isExpired
          ? `Sua assinatura venceu em ${validUntil}. Renove agora para reativar sua vitrine para clientes.`
          : "Sua loja ainda aguarda a primeira assinatura. Escolha um plano e pague via Pix ou Cartão para liberar sua vitrine na hora!";
        dom.btnGoToPlansTab.classList.remove("hidden");
      } else {
        dom.subscriptionAlertBanner.classList.add("is-active");
        if (currentLoja.status_assinatura === "trial") {
          dom.subscriptionAlertText.textContent = validUntil
            ? `🎁 Teste Grátis (${String(currentLoja.plano || "pro").toUpperCase()}) ativo • Vitrine liberada até ${validUntil}.`
            : `🎁 Teste Grátis ativo (${String(currentLoja.plano || "pro").toUpperCase()}) • Vitrine liberada.`;
          dom.btnGoToPlansTab.textContent = "💳 Assinar Plano Definitivo";
          dom.btnGoToPlansTab.classList.remove("hidden");
        } else {
          dom.subscriptionAlertText.textContent = validUntil
            ? `Assinatura ativa (${String(currentLoja.plano || "basico").toUpperCase()}) • Vitrine liberada até ${validUntil}.`
            : `Loja ativa (${String(currentLoja.plano || "basico").toUpperCase()}) • Vitrine liberada.`;
          dom.btnGoToPlansTab.textContent = "💳 Liberar / Renovar Plano";
          dom.btnGoToPlansTab.classList.add("hidden");
        }
      }
    }

    if (dom.currentPlanSummaryCard) {
      const planInfo = getActivePlanInfo();
      const limitTxt = planInfo?.limite_produtos ? `${planInfo.limite_produtos} produtos` : "Produtos ilimitados";
      dom.currentPlanSummaryCard.innerHTML = `
        <div class="sa-store-card" style="margin-bottom:12px;">
          <div class="sa-store-top">
            <div>
              <strong>Plano atual:</strong> ${escapeHTML(planInfo?.nome || String(currentLoja.plano || "basico").toUpperCase())}
              <div style="font-size:0.84rem;color:var(--text-muted);margin-top:4px;">
                Status: <strong>${unlocked ? "Vitrine Liberada ✓" : "Aguardando Pagamento / Renovação"}</strong>
                ${validUntil ? ` • Válido até: <strong>${escapeHTML(validUntil)}</strong>` : ""}
                • Limite: <strong>${escapeHTML(limitTxt)}</strong>
              </div>
            </div>
            <span class="badge ${unlocked ? "badge-pago" : "badge-pendente"}">${unlocked ? "ATIVO" : "PENDENTE"}</span>
          </div>
        </div>`;
    }

    if (dom.adminBillingToggle) {
      dom.adminBillingToggle.querySelectorAll("[data-admin-billing]").forEach((btn) => {
        const active = btn.getAttribute("data-admin-billing") === selectedBillingPeriod;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
      });
    }

    if (dom.plansGridContainer) {
      const isAnual = selectedBillingPeriod === "anual";
      if (saasPlans.length === 0) {
        dom.plansGridContainer.innerHTML = `<p class="results-subtitle">Nenhum plano disponível no momento.</p>`;
      } else {
        dom.plansGridContainer.innerHTML = saasPlans
          .map((p) => {
            const beneficios = Array.isArray(p.beneficios) ? p.beneficios : [];
            const isCurrent = unlocked && currentLoja.plano === p.codigo;
            const monthly = Number(p.preco_mensal || 0);
            const annualTotal = monthly * 10;
            const regularAnnual = monthly * 12;
            const savings = monthly * 2;
            const monthlyEq = annualTotal / 12;

            const priceHtml = isAnual
              ? `
                <div class="plan-price">
                  <div class="plan-price-strike">De ${formatBRL(regularAnnual)}/ano</div>
                  <div>${formatBRL(annualTotal)} <span>/ ano (365 dias)</span></div>
                  <div class="plan-price-sub">Equivale a ${formatBRL(monthlyEq)}/mês • 🎁 Economize ${formatBRL(savings)} (2 meses grátis)</div>
                </div>`
              : `
                <div class="plan-price">
                  <div>${formatBRL(monthly)} <span>/ ${p.dias_ciclo || 30} dias</span></div>
                  <div class="plan-price-sub">No anual: ${formatBRL(annualTotal)}/ano (2 meses grátis)</div>
                </div>`;

            const ctaLabel = isAnual
              ? isCurrent
                ? "Renovar +1 ano (2 meses grátis)"
                : "Assinar Anual — 2 meses grátis"
              : isCurrent
                ? "Renovar +30 dias (Pix / Cartão)"
                : "Assinar Mensal (Pix / Cartão)";

            return `
              <div class="plan-card ${p.destaque ? "is-featured" : ""}">
                <div>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <h3>${escapeHTML(p.nome)}</h3>
                    ${p.destaque ? `<span class="badge badge-pago">Recomendado</span>` : ""}
                  </div>
                  <p style="font-size:0.84rem;color:var(--text-muted);margin-top:4px;">${escapeHTML(p.descricao || "")}</p>
                </div>
                ${priceHtml}
                <ul class="plan-features-list">
                  ${beneficios.map((b) => `<li>${escapeHTML(b)}</li>`).join("")}
                </ul>
                <button type="button" class="btn btn-primary btn-full" data-subscribe-plan="${escapeHTML(p.codigo)}">
                  ${escapeHTML(ctaLabel)}
                </button>
              </div>`;
          })
          .join("");
      }
    }

    if (dom.invoicesHistoryList) {
      if (storeInvoices.length === 0) {
        dom.invoicesHistoryList.innerHTML = `<p class="results-subtitle">Nenhuma fatura gerada até o momento.</p>`;
      } else {
        dom.invoicesHistoryList.innerHTML = storeInvoices
          .map((f) => {
            const isAnnualInv = f.periodo === "anual" || Number(f.dias_ciclo || 30) >= 360;
            const periodBadge = isAnnualInv
              ? `<span class="badge badge-pago">ANUAL • ${f.dias_ciclo || 365} dias</span>`
              : `<span class="badge badge-em_preparo">MENSAL • ${f.dias_ciclo || 30} dias</span>`;
            return `
            <div class="invoice-row">
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <strong>${escapeHTML(f.plano_nome)}</strong>
                  ${periodBadge}
                </div>
                <div style="font-size:0.78rem;color:var(--text-muted);margin-top:4px;">
                  ${formatBRL(f.valor)} • ${new Date(f.created_at).toLocaleString("pt-BR")}
                </div>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <span class="badge ${f.status === "pago" ? "badge-pago" : f.status === "pendente" ? "badge-pendente" : "badge-cancelado"}">${escapeHTML(String(f.status || "").toUpperCase())}</span>
                ${
                  f.status === "pendente"
                    ? `<button type="button" class="btn btn-outline btn-sm" data-verify-invoice="${escapeHTML(f.id)}">↻ Verificar Pagamento</button>`
                    : ""
                }
                ${
                  f.status === "pendente" && f.checkout_url
                    ? `<a href="${escapeHTML(f.checkout_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Pagar</a>`
                    : ""
                }
              </div>
            </div>`;
          })
          .join("");
      }
    }
  }

  async function startSaasPlanCheckout(planoCodigo, btnEl) {
    if (!currentLoja || !currentSession?.access_token) return;
    const origText = btnEl?.textContent || "Assinar";
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "Abrindo Mercado Pago...";
    }

    try {
      const res = await fetchJSON(
        "/api/saas-checkout",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${currentSession.access_token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            loja_id: currentLoja.id,
            plano_codigo: planoCodigo,
            periodo: selectedBillingPeriod
          })
        },
        20000
      );

      if (res?.checkout_url) {
        window.location.href = res.checkout_url;
      } else {
        throw new Error("Mercado Pago não retornou o link de pagamento.");
      }
    } catch (err) {
      showToast("Erro ao iniciar assinatura", err.message, "error");
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = origText;
      }
    }
  }

  async function verifyInvoicePayment(faturaId, paymentId = "", btnEl = null) {
    if (!currentLoja || !currentSession?.access_token || !faturaId) return;
    if (btnEl) btnEl.disabled = true;

    try {
      const res = await fetchJSON(
        `/api/saas-checkout?loja_id=${encodeURIComponent(currentLoja.id)}&fatura_id=${encodeURIComponent(faturaId)}&payment_id=${encodeURIComponent(paymentId)}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${currentSession.access_token}` }
        },
        15000
      );

      if (res?.status === "pago") {
        showToast("Assinatura confirmada!", "Sua vitrine já está liberada para seus clientes.", "success");
        await loadOwnerStoresAndEnter();
      } else {
        showToast("Pagamento ainda pendente", "Assim que o Mercado Pago aprovar o Pix/Cartão, a loja libera automaticamente.", "info");
        await loadSubscriptionData();
      }
    } catch (err) {
      showToast("Erro ao verificar fatura", err.message, "error");
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  async function handleSubscriptionReturnFromMp() {
    try {
      const url = new URL(window.location.href);
      const statusParam = url.searchParams.get("assinatura");
      const faturaId = url.searchParams.get("fatura");
      const paymentId = url.searchParams.get("payment_id") || url.searchParams.get("collection_id") || "";

      if (!statusParam || !faturaId) return;

      switchAdminTab("assinatura");
      if (statusParam === "sucesso" || statusParam === "pendente") {
        await verifyInvoicePayment(faturaId, paymentId);
      } else {
        showToast("Pagamento não concluído", "Você pode tentar novamente escolhendo um plano abaixo.", "warning");
      }

      url.searchParams.delete("assinatura");
      url.searchParams.delete("fatura");
      url.searchParams.delete("payment_id");
      url.searchParams.delete("collection_id");
      url.searchParams.delete("collection_status");
      url.searchParams.delete("status");
      url.searchParams.delete("external_reference");
      url.searchParams.delete("payment_type");
      url.searchParams.delete("merchant_order_id");
      url.searchParams.delete("preference_id");
      url.searchParams.delete("site_id");
      url.searchParams.delete("processing_mode");
      url.searchParams.delete("merchant_account_id");
      window.history.replaceState({}, "", url.toString());
    } catch (_) {}
  }

  async function loadSaasGlobalConfig() {
    const client = window.supabaseClient;
    if (!client) return;
    try {
      const { data, error } = await client
        .from("saas_config")
        .select("permitir_auto_cadastro, manutencao_global, mensagem_manutencao, aviso_global_lojistas, whatsapp_suporte_saas")
        .eq("id", 1)
        .maybeSingle();

      if (error || !data) return;

      if (data.permitir_auto_cadastro === false && dom.btnToggleAuthMode) {
        dom.btnToggleAuthMode.dataset.disabledBySaas = "1";
        dom.btnToggleAuthMode.classList.add("hidden");
        if (isRegisterMode) toggleAuthMode();
      }

      const notice = String(data.aviso_global_lojistas || "").trim();
      const maintOn = data.manutencao_global === true;
      const maintMsg = String(data.mensagem_manutencao || "").trim() || "Plataforma em manutenção programada.";
      if (dom.saasGlobalNoticeBanner && dom.saasGlobalNoticeText) {
        if (maintOn) {
          dom.saasGlobalNoticeText.textContent = `Modo manutenção global ativo: "${maintMsg}" (vitrines e novos pedidos estão pausados até desativar em /superadmin).`;
          dom.saasGlobalNoticeBanner.classList.remove("hidden");
        } else if (notice) {
          dom.saasGlobalNoticeText.textContent = notice;
          dom.saasGlobalNoticeBanner.classList.remove("hidden");
        } else {
          dom.saasGlobalNoticeBanner.classList.add("hidden");
        }
      }

      const supPhone = String(data.whatsapp_suporte_saas || "").trim();
      saasSupportPhoneRaw = supPhone;
      updateSupportButtonForPlan();
    } catch (_) {}
  }

  async function init() {
    cacheDOM();

    try {
      const urlPeriodo = new URLSearchParams(window.location.search).get("periodo");
      if (urlPeriodo === "mensal" || urlPeriodo === "anual") {
        selectedBillingPeriod = urlPeriodo;
        sessionStorage.setItem("petdelivery_selected_periodo", urlPeriodo);
      } else {
        const savedPeriodo = sessionStorage.getItem("petdelivery_selected_periodo");
        if (savedPeriodo === "mensal" || savedPeriodo === "anual") {
          selectedBillingPeriod = savedPeriodo;
        }
      }
    } catch (_) {}

    bindEvents();

    try {
      const savedSound = localStorage.getItem("petdelivery_order_sound");
      if (savedSound === "0") orderSoundEnabled = false;
    } catch (_) {}
    if (dom.btnToggleOrderSound) {
      dom.btnToggleOrderSound.textContent = orderSoundEnabled ? "🔊 Som: Ligado" : "🔇 Som: Mudo";
    }

    const client = window.supabaseClient;
    if (!client) {
      showAuthScreen();
      return;
    }

    const isRecoveryUrl =
      window.location.hash.includes("type=recovery") ||
      new URLSearchParams(window.location.search).get("recuperar_senha") === "1";

    client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        currentSession = session;
        enterAdminRecoveryMode();
      }
    });

    const [, sessionRes] = await Promise.all([
      loadSaasGlobalConfig(),
      client.auth.getSession()
    ]);

    if (isRecoveryUrl && sessionRes?.data?.session) {
      currentSession = sessionRes.data.session;
      enterAdminRecoveryMode();
      return;
    }

    if (sessionRes?.data?.session) {
      currentSession = sessionRes.data.session;
      await loadOwnerStoresAndEnter();
      await handleSubscriptionReturnFromMp();
      if (pendingOnboardingRedirect) {
        pendingOnboardingRedirect = false;
        switchAdminTab("assinatura");
      }
    } else {
      showAuthScreen();
      try {
        const modo = new URLSearchParams(window.location.search).get("modo");
        if (
          modo === "cadastro" &&
          dom.btnToggleAuthMode &&
          !dom.btnToggleAuthMode.classList.contains("hidden") &&
          !isRegisterMode
        ) {
          toggleAuthMode();
        }
      } catch (_) {}
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
