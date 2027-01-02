// ============================================================================
// FRONT-END DO PAINEL MASTER DEV / SUPER ADMIN (/superadmin)
// ============================================================================
(function () {
  const {
    formatBRL,
    escapeHTML,
    slugify,
    formatOrderStatusLabel,
    getOrderStatusBadgeClass,
    formatPaymentMethodLabel,
    fetchJSON
  } = window.StoreUtils;

  const showToast = window.storeToast;
  const showConfirm = window.storeConfirm;
  const showPrompt = window.storePrompt;

  let currentSession = null;
  let overviewData = { kpis: {}, lojas: [], recentOrders: [], saasConfig: {} };
  const dom = {};

  function cacheDOM() {
    const ids = [
      "saLoginSection",
      "saLoginForm",
      "saEmail",
      "saPassword",
      "saLoginError",
      "btnSaLogin",
      "saDashboard",
      "saDevEmail",
      "btnSaRefresh",
      "btnSaLogout",
      "saKpiGrid",
      "saTabLojas",
      "saTabPlanos",
      "saPlansEditorList",
      "saInvoicesList",
      "saTabPedidos",
      "saTabConfig",
      "saSearchStore",
      "saStatusFilter",
      "saPlanFilter",
      "btnOpenCreateTenant",
      "saStoresList",
      "saOrdersStoreFilter",
      "saOrdersList",
      "saConfigForm",
      "saPermitirCadastro",
      "saManutencaoGlobal",
      "saDiasTesteGratis",
      "saPlanoTesteGratis",
      "saMensagemManutencao",
      "saAvisoLojistas",
      "saWhatsappSuporte",
      "btnSaveSaConfig",
      "saEditStoreModal",
      "closeSaEditModal",
      "saEditStoreForm",
      "editLojaId",
      "editNome",
      "editSlug",
      "editDominio",
      "editPlano",
      "editValidade",
      "editAtivo",
      "editAberto",
      "editWhatsapp",
      "editCidade",
      "editTaxa",
      "editMinimo",
      "editFreteGratis",
      "editCorPrimaria",
      "editCorSecundaria",
      "editMpPublicKey",
      "editMpAccessToken",
      "editNtfyTopic",
      "editNotasInternas",
      "btnSaveEditStore",
      "saCreateTenantModal",
      "closeSaCreateModal",
      "saCreateTenantForm",
      "newOwnerEmail",
      "newOwnerPassword",
      "newStoreName",
      "newStoreSlug",
      "newStoreWhatsapp",
      "newStoreCidade",
      "newStorePlano",
      "newStoreValidade",
      "newStoreDominio",
      "newStoreTaxa",
      "newStoreMinimo",
      "btnSubmitCreateTenant"
    ];
    for (const id of ids) {
      dom[id] = document.getElementById(id);
    }
  }

  function showLoginScreen(errMsg = "") {
    dom.saLoginSection?.classList.remove("hidden");
    dom.saDashboard?.classList.add("hidden");
    if (dom.saLoginError) {
      dom.saLoginError.textContent = errMsg;
      dom.saLoginError.classList.toggle("hidden", !errMsg);
    }
  }

  function showDashboardScreen() {
    dom.saLoginSection?.classList.add("hidden");
    dom.saDashboard?.classList.remove("hidden");
    if (dom.saDevEmail) dom.saDevEmail.textContent = currentSession?.user?.email || "";
  }

  async function apiRequest(method, body = null) {
    const token = currentSession?.access_token;
    if (!token) throw new Error("Sessão inválida. Faça login novamente.");

    const opts = {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      }
    };
    if (body !== null) opts.body = JSON.stringify(body);
    return fetchJSON("/api/superadmin", opts, 20000);
  }

  async function loadOverview() {
    try {
      const data = await apiRequest("GET");
      overviewData = data;
      showDashboardScreen();
      renderKPIs();
      renderStoresList();
      renderPlansEditor();
      renderInvoicesList();
      populateOrdersFilter();
      renderGlobalOrders();
      populateSaasConfigForm();
    } catch (err) {
      if (err.status === 401 || err.status === 403 || err.status === 500) {
        showLoginScreen(err.message);
      } else {
        showToast("Erro ao carregar painel Dev", err.message, "error");
      }
    }
  }

  function renderKPIs() {
    if (!dom.saKpiGrid) return;
    const k = overviewData.kpis || {};
    const cards = [
      {
        label: "Lojas Cadastradas",
        value: String(k.totalLojas || 0),
        sub: `${k.lojasAtivas || 0} ativas • ${k.lojasSuspensas || 0} suspensas`
      },
      {
        label: "Abertas Agora",
        value: String(k.lojasAbertas || 0),
        sub: `${k.lojasDominioProprio || 0} com domínio próprio`
      },
      {
        label: "Mercado Pago Ativo",
        value: String(k.lojasMpOnline || 0),
        sub: `${k.totalProdutos || 0} produtos no SaaS`
      },
      {
        label: "Pedidos (30 dias)",
        value: String(k.pedidos30d || 0),
        sub: `${k.totalPedidos || 0} pedidos totais`
      },
      {
        label: "GMV (30 dias)",
        value: formatBRL(k.gmv30d || 0),
        sub: `Acumulado: ${formatBRL(k.gmvTotal || 0)}`
      },
      {
        label: "Receita SaaS (30 dias)",
        value: formatBRL(k.receitaSaas30d || 0),
        sub: `Total assinaturas: ${formatBRL(k.receitaSaasTotal || 0)}`
      },
      {
        label: "Vencidas",
        value: String(k.lojasVencidas || 0),
        sub: "Assinaturas expiradas"
      }
    ];

    dom.saKpiGrid.innerHTML = cards
      .map(
        (c) => `
        <div class="sa-kpi-card">
          <span class="sa-kpi-label">${escapeHTML(c.label)}</span>
          <strong class="sa-kpi-value">${escapeHTML(c.value)}</strong>
          <span class="sa-kpi-sub">${escapeHTML(c.sub)}</span>
        </div>`
      )
      .join("");
  }

  function renderStoresList() {
    if (!dom.saStoresList) return;
    const q = String(dom.saSearchStore?.value || "").trim().toLowerCase();
    const stFilter = String(dom.saStatusFilter?.value || "todos");
    const planFilter = String(dom.saPlanFilter?.value || "todos");
    const todayIso = new Date().toISOString().slice(0, 10);

    const list = (overviewData.lojas || []).filter((l) => {
      if (stFilter === "ativas" && !l.ativo) return false;
      if (stFilter === "suspensas" && l.ativo) return false;
      if (stFilter === "vencidas" && !(l.assinatura_valida_ate && l.assinatura_valida_ate < todayIso)) {
        return false;
      }
      if (stFilter === "dominio" && !l.dominio_customizado) return false;
      if (planFilter !== "todos" && l.plano !== planFilter) return false;
      if (!q) return true;

      return [l.nome, l.slug, l.dominio_customizado, l.owner_email, l.cidade, l.whatsapp]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

    if (list.length === 0) {
      dom.saStoresList.innerHTML = `<p class="results-subtitle">Nenhuma loja encontrada com os filtros atuais.</p>`;
      return;
    }

    dom.saStoresList.innerHTML = list
      .map((l) => {
        const isExpired = l.assinatura_valida_ate && l.assinatura_valida_ate < todayIso;
        const storeUrl = l.dominio_customizado
          ? `https://${l.dominio_customizado}`
          : `${window.location.origin}/?loja=${encodeURIComponent(l.slug)}`;

        return `
          <div class="sa-store-card ${l.ativo ? "" : "is-suspended"}">
            <div class="sa-store-top">
              <div>
                <div class="sa-store-title-row">
                  <h3>${escapeHTML(l.nome)}</h3>
                  <span class="badge ${l.ativo ? "badge-pago" : "badge-cancelado"}">${l.ativo ? "Ativa" : "Suspensa"}</span>
                  <span class="badge ${l.aberto ? "badge-aguardando_preparo" : "badge-pendente"}">${l.aberto ? "Aberta" : "Fechada"}</span>
                  ${l.status_assinatura === "trial" ? `<span class="badge badge-aguardando_preparo">🎁 TRIAL</span>` : ""}
                  <span class="badge badge-em_preparo">Plano: ${escapeHTML(String(l.plano || "basico").toUpperCase())}</span>
                  ${isExpired ? `<span class="badge badge-cancelado">Assinatura Vencida</span>` : ""}
                </div>
                <div style="font-size:0.8rem;color:var(--text-muted);margin-top:4px;">
                  Dono: <strong>${escapeHTML(l.owner_email || l.owner_id)}</strong> • Slug: <code>${escapeHTML(l.slug)}</code>
                </div>
              </div>
              <a href="${escapeHTML(storeUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Abrir Vitrine ↗</a>
            </div>

            <div class="sa-store-meta-grid">
              <div><span>Domínio próprio:</span> <strong>${escapeHTML(l.dominio_customizado || "Não configurado")}</strong></div>
              <div><span>Cidade:</span> <strong>${escapeHTML(l.cidade || "-")}</strong></div>
              <div><span>WhatsApp:</span> <strong>${escapeHTML(l.whatsapp || "-")}</strong></div>
              <div><span>Mercado Pago:</span> <strong>${l.mp_token_configurado && l.mp_public_key ? "Configurado ✓" : "Pendente"}</strong></div>
              <div><span>Produtos / Pedidos:</span> <strong>${l.produtos_count} prod. / ${l.pedidos_count} ped.</strong></div>
              <div><span>GMV / Validade:</span> <strong>${formatBRL(l.gmv_total)} • ${escapeHTML(l.assinatura_valida_ate || "Sem vencimento")}</strong></div>
            </div>

            ${
              l.notas_internas_saas
                ? `<div class="order-notes-box"><strong>Notas Dev:</strong> ${escapeHTML(l.notas_internas_saas)}</div>`
                : ""
            }

            <div class="sa-store-actions">
              <button type="button" class="btn btn-outline btn-sm" data-sa-edit="${escapeHTML(l.id)}">✏️ Editar Tudo</button>
              <button type="button" class="btn btn-primary btn-sm" data-sa-extend="${escapeHTML(l.id)}" data-sa-extend-days="30">✅ +30 dias</button>
              <button type="button" class="btn btn-outline btn-sm" data-sa-extend="${escapeHTML(l.id)}" data-sa-extend-days="365">🎁 +1 ano (365d)</button>
              <button type="button" class="btn ${l.ativo ? "btn-danger" : "btn-primary"} btn-sm" data-sa-toggle="ativo" data-sa-id="${escapeHTML(l.id)}" data-sa-next="${!l.ativo}">
                ${l.ativo ? "⏸ Suspender Loja" : "▶ Reativar Loja"}
              </button>
              <button type="button" class="btn btn-ghost btn-sm" data-sa-toggle="aberto" data-sa-id="${escapeHTML(l.id)}" data-sa-next="${!l.aberto}">
                ${l.aberto ? "🔒 Fechar Expediente" : "🔓 Abrir Expediente"}
              </button>
              <button type="button" class="btn btn-danger btn-sm" data-sa-delete="${escapeHTML(l.id)}" data-sa-slug="${escapeHTML(l.slug)}">
                🗑 Excluir
              </button>
            </div>
          </div>`;
      })
      .join("");
  }

  function renderPlansEditor() {
    if (!dom.saPlansEditorList) return;
    const planos = overviewData.planos || [];
    if (planos.length === 0) {
      dom.saPlansEditorList.innerHTML = `<p class="results-subtitle">Execute <code>supabase/migration-saas-billing.sql</code> no Supabase para gerenciar os planos.</p>`;
      return;
    }

    dom.saPlansEditorList.innerHTML = planos
      .map(
        (p) => `
        <form class="sa-store-card" data-plan-form="${escapeHTML(p.codigo)}">
          <div class="sa-store-top">
            <div class="sa-store-title-row">
              <h3>${escapeHTML(p.nome)}</h3>
              <span class="badge badge-em_preparo">Código: ${escapeHTML(p.codigo)}</span>
            </div>
            <label class="checkbox-row">
              <input type="checkbox" name="ativo" ${p.ativo ? "checked" : ""} />
              <span>Plano visível</span>
            </label>
          </div>
          <div class="form-grid-3">
            <div class="form-group">
              <label>Nome do Plano</label>
              <input type="text" name="nome" value="${escapeHTML(p.nome)}" required />
            </div>
            <div class="form-group">
              <label>Preço Mensal (R$)</label>
              <input type="number" step="0.01" min="1" name="preco_mensal" value="${p.preco_mensal}" required />
              <small class="field-hint" data-annual-preview>Anual (10x — 2 meses grátis): ${formatBRL(Number(p.preco_mensal || 0) * 10)} (365 dias)</small>
            </div>
            <div class="form-group">
              <label>Ciclo (dias)</label>
              <input type="number" min="1" name="dias_ciclo" value="${p.dias_ciclo || 30}" required />
            </div>
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label>Limite de Produtos (vazio = ilimitado)</label>
              <input type="number" min="1" name="limite_produtos" value="${p.limite_produtos ?? ""}" placeholder="Ilimitado" />
            </div>
            <div class="form-group">
              <label>Descrição</label>
              <input type="text" name="descricao" value="${escapeHTML(p.descricao || "")}" />
            </div>
          </div>
          <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
            <div style="display:flex;gap:16px;flex-wrap:wrap;">
              <label class="checkbox-row">
                <input type="checkbox" name="permite_dominio_proprio" ${p.permite_dominio_proprio ? "checked" : ""} />
                <span>Permite Domínio Próprio</span>
              </label>
              <label class="checkbox-row">
                <input type="checkbox" name="permite_mp_online" ${p.permite_mp_online ? "checked" : ""} />
                <span>Permite Mercado Pago Online</span>
              </label>
              <label class="checkbox-row">
                <input type="checkbox" name="permite_ntfy" ${p.permite_ntfy ? "checked" : ""} />
                <span>Permite App Notificações (ntfy)</span>
              </label>
              <label class="checkbox-row">
                <input type="checkbox" name="permite_cupons" ${p.permite_cupons ? "checked" : ""} />
                <span>Permite Cupons</span>
              </label>
              <label class="checkbox-row">
                <input type="checkbox" name="permite_recompra_notif" ${p.permite_recompra_notif ? "checked" : ""} />
                <span>Permite Recompra (Push + Radar)</span>
              </label>
              <label class="checkbox-row">
                <input type="checkbox" name="suporte_24h_prioritario" ${p.suporte_24h_prioritario ? "checked" : ""} />
                <span>Suporte 24h Prioritário</span>
              </label>
              <label class="checkbox-row">
                <input type="checkbox" name="permite_taxa_bairros" ${p.permite_taxa_bairros ? "checked" : ""} />
                <span>Permite Taxa por Bairro</span>
              </label>
              <label class="checkbox-row">
                <input type="checkbox" name="permite_funcionarios" ${p.permite_funcionarios ? "checked" : ""} />
                <span>Permite Funcionários &amp; Caixa/Turno</span>
              </label>
              <label class="checkbox-row">
                <input type="checkbox" name="destaque" ${p.destaque ? "checked" : ""} />
                <span>Plano Recomendado</span>
              </label>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">💾 Salvar Plano</button>
          </div>
        </form>`
      )
      .join("");
  }

  function renderInvoicesList() {
    if (!dom.saInvoicesList) return;
    const faturas = overviewData.faturas || [];
    if (faturas.length === 0) {
      dom.saInvoicesList.innerHTML = `<p class="results-subtitle">Nenhuma fatura de assinatura gerada ainda.</p>`;
      return;
    }

    dom.saInvoicesList.innerHTML = faturas
      .map((f) => {
        const isAnnualInv = f.periodo === "anual" || Number(f.dias_ciclo || 30) >= 360;
        return `
        <div class="admin-order-card">
          <div class="order-top">
            <div>
              <strong>${escapeHTML(f.loja_nome)}</strong> • ${escapeHTML(f.plano_nome)}
              <span class="badge ${isAnnualInv ? "badge-pago" : "badge-em_preparo"}" style="margin-left:6px;">
                ${isAnnualInv ? "ANUAL" : "MENSAL"} • ${f.dias_ciclo} dias
              </span>
              <div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px;">
                Criada em ${new Date(f.created_at).toLocaleString("pt-BR")}
                ${f.mp_payment_id ? ` • MP #${escapeHTML(f.mp_payment_id)}` : ""}
              </div>
            </div>
            <div style="text-align:right;">
              <span class="badge ${f.status === "pago" ? "badge-pago" : f.status === "pendente" ? "badge-pendente" : "badge-cancelado"}">${escapeHTML(String(f.status || "").toUpperCase())}</span>
              <div style="font-weight:800;margin-top:4px;">${formatBRL(f.valor)}</div>
            </div>
          </div>
        </div>`;
      })
      .join("");
  }

  function populateOrdersFilter() {
    if (!dom.saOrdersStoreFilter) return;
    const prev = dom.saOrdersStoreFilter.value || "todas";
    const options = [
      `<option value="todas">Todas as lojas</option>`,
      ...(overviewData.lojas || []).map(
        (l) => `<option value="${escapeHTML(l.id)}">${escapeHTML(l.nome)}</option>`
      )
    ];
    dom.saOrdersStoreFilter.innerHTML = options.join("");
    dom.saOrdersStoreFilter.value = prev;
  }

  function renderGlobalOrders() {
    if (!dom.saOrdersList) return;
    const lojaFilter = String(dom.saOrdersStoreFilter?.value || "todas");
    const list = (overviewData.recentOrders || []).filter(
      (o) => lojaFilter === "todas" || o.loja_id === lojaFilter
    );

    if (list.length === 0) {
      dom.saOrdersList.innerHTML = `<p class="results-subtitle">Nenhum pedido encontrado.</p>`;
      return;
    }

    dom.saOrdersList.innerHTML = list
      .map(
        (o) => `
        <div class="admin-order-card">
          <div class="order-top">
            <div>
              <strong>${escapeHTML(o.loja_nome)}</strong> • #${escapeHTML(o.protocolo)} • ${escapeHTML(o.cliente_nome)}
              <div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px;">
                ${new Date(o.created_at).toLocaleString("pt-BR")} • ${escapeHTML(o.tipo_entrega === "retirada" ? "Retirada" : "Motoboy")} • ${escapeHTML(formatPaymentMethodLabel(o.forma_pagamento))}
              </div>
            </div>
            <div style="text-align:right;">
              <span class="badge ${getOrderStatusBadgeClass(o.status)}">${escapeHTML(formatOrderStatusLabel(o.status))}</span>
              <div style="font-weight:800;margin-top:4px;">${formatBRL(o.total)}</div>
            </div>
          </div>
        </div>`
      )
      .join("");
  }

  function populateSaasConfigForm() {
    const cfg = overviewData.saasConfig || {};
    if (dom.saPermitirCadastro) dom.saPermitirCadastro.checked = cfg.permitir_auto_cadastro !== false;
    if (dom.saManutencaoGlobal) dom.saManutencaoGlobal.checked = Boolean(cfg.manutencao_global);
    if (dom.saDiasTesteGratis) dom.saDiasTesteGratis.value = cfg.dias_teste_gratis ?? 7;
    if (dom.saPlanoTesteGratis) dom.saPlanoTesteGratis.value = cfg.plano_teste_gratis || "pro";
    if (dom.saMensagemManutencao) dom.saMensagemManutencao.value = cfg.mensagem_manutencao || "";
    if (dom.saAvisoLojistas) dom.saAvisoLojistas.value = cfg.aviso_global_lojistas || "";
    if (dom.saWhatsappSuporte) dom.saWhatsappSuporte.value = cfg.whatsapp_suporte_saas || "";
  }

  function openEditModal(lojaId) {
    const l = (overviewData.lojas || []).find((item) => item.id === lojaId);
    if (!l || !dom.saEditStoreModal) return;

    dom.editLojaId.value = l.id;
    dom.editNome.value = l.nome || "";
    dom.editSlug.value = l.slug || "";
    dom.editDominio.value = l.dominio_customizado || "";
    dom.editPlano.value = l.plano || "basico";
    dom.editValidade.value = l.assinatura_valida_ate || "";
    dom.editAtivo.checked = l.ativo !== false;
    dom.editAberto.checked = l.aberto !== false;
    dom.editWhatsapp.value = l.whatsapp || "";
    dom.editCidade.value = l.cidade || "";
    dom.editTaxa.value = l.taxa_entrega_fixa ?? 0;
    dom.editMinimo.value = l.pedido_minimo ?? 0;
    dom.editFreteGratis.value = l.frete_gratis_acima_de ?? "";
    dom.editCorPrimaria.value = l.cor_primaria || "#16a34a";
    dom.editCorSecundaria.value = l.cor_secundaria || "#f59e0b";
    dom.editMpPublicKey.value = l.mp_public_key || "";
    dom.editMpAccessToken.value = "";
    dom.editNtfyTopic.value = l.ntfy_topic || "";
    dom.editNotasInternas.value = l.notas_internas_saas || "";

    dom.saEditStoreModal.classList.add("active");
  }

  function bindEvents() {
    dom.saLoginForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const client = window.supabaseClient;
      if (!client) return;
      if (dom.btnSaLogin) dom.btnSaLogin.disabled = true;

      try {
        const { data, error } = await client.auth.signInWithPassword({
          email: String(dom.saEmail?.value || "").trim(),
          password: String(dom.saPassword?.value || "")
        });
        if (error) throw error;
        currentSession = data.session;
        await loadOverview();
      } catch (err) {
        showLoginScreen(err.message || "Falha ao autenticar.");
      } finally {
        if (dom.btnSaLogin) dom.btnSaLogin.disabled = false;
      }
    });

    dom.btnSaLogout?.addEventListener("click", async () => {
      await window.supabaseClient?.auth.signOut();
      currentSession = null;
      showLoginScreen();
    });

    dom.btnSaRefresh?.addEventListener("click", loadOverview);

    document.querySelectorAll("[data-sa-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-sa-tab");
        document.querySelectorAll("[data-sa-tab]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        dom.saTabLojas?.classList.toggle("hidden", target !== "lojas");
        dom.saTabPlanos?.classList.toggle("hidden", target !== "planos");
        dom.saTabPedidos?.classList.toggle("hidden", target !== "pedidos");
        dom.saTabConfig?.classList.toggle("hidden", target !== "config");
      });
    });

    dom.saSearchStore?.addEventListener("input", renderStoresList);
    dom.saStatusFilter?.addEventListener("change", renderStoresList);
    dom.saPlanFilter?.addEventListener("change", renderStoresList);
    dom.saOrdersStoreFilter?.addEventListener("change", renderGlobalOrders);

    dom.saStoresList?.addEventListener("click", async (e) => {
      const extendBtn = e.target.closest("[data-sa-extend]");
      if (extendBtn) {
        const lojaId = extendBtn.getAttribute("data-sa-extend");
        const dias = Math.max(1, parseInt(extendBtn.getAttribute("data-sa-extend-days") || "30", 10) || 30);
        try {
          const r = await apiRequest("POST", { action: "manual_extend_subscription", loja_id: lojaId, dias });
          showToast("Assinatura estendida!", `+${dias} dias — ativa até ${r.assinatura_valida_ate}`, "success");
          await loadOverview();
        } catch (err) {
          showToast("Erro ao estender", err.message, "error");
        }
        return;
      }

      const editBtn = e.target.closest("[data-sa-edit]");
      if (editBtn) {
        openEditModal(editBtn.getAttribute("data-sa-edit"));
        return;
      }

      const toggleBtn = e.target.closest("[data-sa-toggle]");
      if (toggleBtn) {
        const lojaId = toggleBtn.getAttribute("data-sa-id");
        const field = toggleBtn.getAttribute("data-sa-toggle");
        const nextVal = toggleBtn.getAttribute("data-sa-next") === "true";

        if (field === "ativo" && !nextVal) {
          const ok = await showConfirm({
            title: "Suspender loja",
            message: "A vitrine ficará inacessível para clientes até ser reativada. Continuar?",
            confirmText: "Suspender",
            danger: true
          });
          if (!ok) return;
        }

        try {
          await apiRequest("POST", { action: "toggle_store_flag", loja_id: lojaId, field, value: nextVal });
          showToast("Loja atualizada!", "", "success");
          await loadOverview();
        } catch (err) {
          showToast("Erro ao atualizar", err.message, "error");
        }
        return;
      }

      const delBtn = e.target.closest("[data-sa-delete]");
      if (delBtn) {
        const lojaId = delBtn.getAttribute("data-sa-delete");
        const slug = delBtn.getAttribute("data-sa-slug");
        const typed = await showPrompt({
          title: "Excluir loja permanentemente",
          message: `Esta ação apaga produtos e pedidos desta loja. Digite "${slug}" para confirmar:`,
          placeholder: slug,
          confirmText: "Excluir definitivamente"
        });
        if (!typed) return;

        try {
          await apiRequest("POST", { action: "delete_store", loja_id: lojaId, confirm_slug: typed });
          showToast("Loja excluída!", slug, "success");
          await loadOverview();
        } catch (err) {
          showToast("Erro ao excluir", err.message, "error");
        }
      }
    });

    // Modal Editar Loja
    dom.closeSaEditModal?.addEventListener("click", () => dom.saEditStoreModal?.classList.remove("active"));
    dom.saEditStoreForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (dom.btnSaveEditStore) dom.btnSaveEditStore.disabled = true;
      try {
        await apiRequest("POST", {
          action: "update_store",
          loja_id: dom.editLojaId.value,
          nome: dom.editNome.value,
          slug: dom.editSlug.value,
          dominio_customizado: dom.editDominio.value,
          plano: dom.editPlano.value,
          assinatura_valida_ate: dom.editValidade.value,
          ativo: dom.editAtivo.checked,
          aberto: dom.editAberto.checked,
          whatsapp: dom.editWhatsapp.value,
          cidade: dom.editCidade.value,
          taxa_entrega_fixa: dom.editTaxa.value,
          pedido_minimo: dom.editMinimo.value,
          frete_gratis_acima_de: dom.editFreteGratis.value,
          cor_primaria: dom.editCorPrimaria.value,
          cor_secundaria: dom.editCorSecundaria.value,
          mp_public_key: dom.editMpPublicKey.value,
          mp_access_token: dom.editMpAccessToken.value,
          ntfy_topic: dom.editNtfyTopic.value,
          notas_internas_saas: dom.editNotasInternas.value
        });
        dom.saEditStoreModal?.classList.remove("active");
        showToast("Loja salva!", "", "success");
        await loadOverview();
      } catch (err) {
        showToast("Erro ao salvar loja", err.message, "error");
      } finally {
        if (dom.btnSaveEditStore) dom.btnSaveEditStore.disabled = false;
      }
    });

    // Modal Criar Novo Lojista + Loja
    dom.btnOpenCreateTenant?.addEventListener("click", () => {
      dom.saCreateTenantForm?.reset();
      dom.saCreateTenantModal?.classList.add("active");
    });
    dom.closeSaCreateModal?.addEventListener("click", () => dom.saCreateTenantModal?.classList.remove("active"));
    dom.newStoreName?.addEventListener("input", () => {
      if (dom.newStoreSlug && !dom.newStoreSlug.dataset.manual) {
        dom.newStoreSlug.value = slugify(dom.newStoreName.value);
      }
    });
    dom.newStoreSlug?.addEventListener("input", () => {
      dom.newStoreSlug.dataset.manual = "1";
    });
    dom.saCreateTenantForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (dom.btnSubmitCreateTenant) dom.btnSubmitCreateTenant.disabled = true;
      try {
        await apiRequest("POST", {
          action: "create_tenant",
          email: dom.newOwnerEmail.value,
          password: dom.newOwnerPassword.value,
          nome: dom.newStoreName.value,
          slug: dom.newStoreSlug.value,
          whatsapp: dom.newStoreWhatsapp.value,
          cidade: dom.newStoreCidade.value,
          plano: dom.newStorePlano.value,
          assinatura_valida_ate: dom.newStoreValidade.value,
          dominio_customizado: dom.newStoreDominio.value,
          taxa_entrega_fixa: dom.newStoreTaxa.value,
          pedido_minimo: dom.newStoreMinimo.value
        });
        dom.saCreateTenantModal?.classList.remove("active");
        showToast("Lojista e loja criados!", dom.newStoreName.value, "success");
        await loadOverview();
      } catch (err) {
        showToast("Erro ao provisionar loja", err.message, "error");
      } finally {
        if (dom.btnSubmitCreateTenant) dom.btnSubmitCreateTenant.disabled = false;
      }
    });

    // Configuração Global do SaaS
    dom.saConfigForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (dom.btnSaveSaConfig) dom.btnSaveSaConfig.disabled = true;
      try {
        await apiRequest("POST", {
          action: "update_saas_config",
          permitir_auto_cadastro: dom.saPermitirCadastro.checked,
          manutencao_global: dom.saManutencaoGlobal.checked,
          dias_teste_gratis: dom.saDiasTesteGratis?.value ?? 7,
          plano_teste_gratis: dom.saPlanoTesteGratis?.value || "pro",
          mensagem_manutencao: dom.saMensagemManutencao.value,
          aviso_global_lojistas: dom.saAvisoLojistas.value,
          whatsapp_suporte_saas: dom.saWhatsappSuporte.value
        });
        showToast("Configurações globais salvas!", "", "success");
        await loadOverview();
      } catch (err) {
        showToast("Erro ao salvar configuração", err.message, "error");
      } finally {
        if (dom.btnSaveSaConfig) dom.btnSaveSaConfig.disabled = false;
      }
    });

    dom.saPlansEditorList?.addEventListener("input", (e) => {
      if (e.target.name !== "preco_mensal") return;
      const form = e.target.closest("[data-plan-form]");
      const preview = form?.querySelector("[data-annual-preview]");
      if (!preview) return;
      const monthly = Math.max(0, Number(e.target.value || 0));
      preview.textContent = `Anual (10x — 2 meses grátis): ${formatBRL(monthly * 10)} (365 dias)`;
    });

    dom.saPlansEditorList?.addEventListener("submit", async (e) => {
      const form = e.target.closest("[data-plan-form]");
      if (!form) return;
      e.preventDefault();
      const codigo = form.getAttribute("data-plan-form");
      const fd = new FormData(form);
      try {
        await apiRequest("POST", {
          action: "update_plan",
          codigo,
          nome: fd.get("nome"),
          descricao: fd.get("descricao"),
          preco_mensal: fd.get("preco_mensal"),
          dias_ciclo: fd.get("dias_ciclo"),
          limite_produtos: fd.get("limite_produtos"),
          permite_dominio_proprio: form.querySelector('[name="permite_dominio_proprio"]')?.checked,
          permite_mp_online: form.querySelector('[name="permite_mp_online"]')?.checked,
          permite_ntfy: form.querySelector('[name="permite_ntfy"]')?.checked,
          permite_cupons: form.querySelector('[name="permite_cupons"]')?.checked,
          permite_recompra_notif: form.querySelector('[name="permite_recompra_notif"]')?.checked,
          suporte_24h_prioritario: form.querySelector('[name="suporte_24h_prioritario"]')?.checked,
          permite_taxa_bairros: form.querySelector('[name="permite_taxa_bairros"]')?.checked,
          permite_funcionarios: form.querySelector('[name="permite_funcionarios"]')?.checked,
          destaque: form.querySelector('[name="destaque"]')?.checked,
          ativo: form.querySelector('[name="ativo"]')?.checked
        });
        showToast("Plano atualizado!", codigo.toUpperCase(), "success");
        await loadOverview();
      } catch (err) {
        showToast("Erro ao atualizar plano", err.message, "error");
      }
    });
  }

  async function init() {
    cacheDOM();
    bindEvents();

    const client = window.supabaseClient;
    if (!client) {
      showLoginScreen("Credenciais do Supabase não configuradas em js/config.js.");
      return;
    }

    const { data } = await client.auth.getSession();
    if (data?.session) {
      currentSession = data.session;
      await loadOverview();
    } else {
      showLoginScreen();
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
