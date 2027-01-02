// ============================================================================
// PÁGINA DE CAPTAÇÃO COMERCIAL (/vender e /planos) — PAR PETS
// ============================================================================
(function () {
  const { formatBRL, escapeHTML, buildWhatsAppUrl } = window.StoreUtils;

  const FALLBACK_PLANS = [
    {
      codigo: "basico",
      nome: "Plano Básico",
      descricao: "Ideal para começar sua casa de ração com vitrine online e motoboy.",
      preco_mensal: 49.9,
      dias_ciclo: 30,
      destaque: false,
      beneficios: [
        "Até 50 produtos cadastrados",
        "Login do cliente + Histórico de pedidos",
        "Sinalizador de pedidos ao vivo no painel",
        "Pagamento na Entrega (Dinheiro / Maquininha)"
      ]
    },
    {
      codigo: "pro",
      nome: "Plano Pro",
      descricao: "Produtos ilimitados, domínio próprio, MP Online, taxas por bairro e cupons.",
      preco_mensal: 89.9,
      dias_ciclo: 30,
      destaque: true,
      beneficios: [
        "Produtos ilimitados",
        "Domínio próprio (sualoja.com.br)",
        "Pagamento online via Mercado Pago (cartão; Pix conforme conta do lojista)",
        "Taxa de entrega configurável e cupons",
        "Login de funcionários + Fechamento de turno/caixa"
      ]
    },
    {
      codigo: "enterprise",
      nome: "Plano Enterprise",
      descricao: "Notificações no app, lembrete automático de recompra e suporte 24h prioritário.",
      preco_mensal: 149.9,
      dias_ciclo: 30,
      destaque: false,
      beneficios: [
        "Tudo do Plano Pro sem limites",
        "Notificações instantâneas no App (ntfy)",
        "Lembretes automáticos de recompra (Push + WhatsApp)",
        "Suporte 24h com prioridade máxima"
      ]
    }
  ];

  const dom = {};
  let selectedBillingPeriod = "anual";
  let loadedPlans = FALLBACK_PLANS;
  let currentAllowSelfSignup = true;
  let currentSupportWhatsappUrl = "#";
  let currentTrialDays = 7;

  function cacheDOM() {
    const ids = [
      "lpBrandName",
      "lpNavCta",
      "lpHeroPrimaryCta",
      "lpWhatsappBtn",
      "lpRegistrationPausedNotice",
      "lpBillingToggle",
      "lpPlansGrid",
      "lpFinalCtaBtn",
      "lpFooterYear",
      "lpWhatsappFloat",
      "btnOpenLegalModal",
      "lpLegalModal",
      "closeLpLegalModal"
    ];
    for (const id of ids) {
      dom[id] = document.getElementById(id);
    }
  }

  function syncBillingToggleUI() {
    if (!dom.lpBillingToggle) return;
    dom.lpBillingToggle.querySelectorAll("[data-billing-period]").forEach((btn) => {
      const active = btn.getAttribute("data-billing-period") === selectedBillingPeriod;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  function renderPlans(plans, allowSelfSignup, supportWhatsappUrl) {
    if (!dom.lpPlansGrid) return;
    const list = Array.isArray(plans) && plans.length > 0 ? plans : FALLBACK_PLANS;
    const isAnual = selectedBillingPeriod === "anual";
    syncBillingToggleUI();

    dom.lpPlansGrid.innerHTML = list
      .map((p) => {
        const benefits = Array.isArray(p.beneficios) ? p.beneficios : [];
        const monthly = Number(p.preco_mensal || 0);
        const annualTotal = monthly * 10;
        const regularAnnual = monthly * 12;
        const savings = monthly * 2;
        const monthlyEq = annualTotal / 12;

        const targetHref = allowSelfSignup
          ? `/admin?modo=cadastro&plano=${encodeURIComponent(p.codigo)}&periodo=${encodeURIComponent(selectedBillingPeriod)}`
          : supportWhatsappUrl && supportWhatsappUrl !== "#"
            ? supportWhatsappUrl
            : "/admin";
        const isExternal = !allowSelfSignup && supportWhatsappUrl && supportWhatsappUrl !== "#";

        const priceHtml = isAnual
          ? `
            <div class="lp-plan-price">
              <div class="lp-plan-price-strike">De ${formatBRL(regularAnnual)}/ano</div>
              <div>${formatBRL(annualTotal)} <span>/ ano (365 dias)</span></div>
              <div class="lp-plan-price-sub">Equivale a ${formatBRL(monthlyEq)}/mês • 🎁 Economize ${formatBRL(savings)} (2 meses grátis)</div>
            </div>`
          : `
            <div class="lp-plan-price">
              <div>${formatBRL(monthly)} <span>/ ${p.dias_ciclo || 30} dias</span></div>
              <div class="lp-plan-price-sub">Ou ${formatBRL(annualTotal)}/ano (2 meses grátis)</div>
            </div>`;

        return `
          <article class="lp-plan-card ${p.destaque ? "is-featured" : ""}">
            <div class="lp-plan-top">
              <h3>${escapeHTML(p.nome)}</h3>
              ${p.destaque ? `<span class="lp-plan-badge">Mais Escolhido</span>` : ""}
            </div>
            <p class="lp-plan-desc">${escapeHTML(p.descricao || "")}</p>
            ${
              allowSelfSignup && currentTrialDays > 0
                ? `<div class="lp-plan-price-sub" style="margin-top:0;">🎁 ${currentTrialDays} dias grátis para testar antes de assinar</div>`
                : ""
            }
            ${priceHtml}
            <ul class="lp-plan-list">
              ${benefits.map((b) => `<li>${escapeHTML(b)}</li>`).join("")}
            </ul>
            <a
              href="${escapeHTML(targetHref)}"
              ${isExternal ? 'target="_blank" rel="noopener noreferrer"' : ""}
              class="btn ${p.destaque ? "btn-primary" : "btn-outline"} btn-full"
            >
              ${
                allowSelfSignup
                  ? currentTrialDays > 0
                    ? `Testar ${currentTrialDays} dias grátis →`
                    : isAnual
                      ? `Começar Anual — 2 meses grátis →`
                      : `Começar com ${escapeHTML(p.nome)} →`
                  : "Solicitar Liberação no WhatsApp"
              }
            </a>
          </article>`;
      })
      .join("");
  }

  async function init() {
    cacheDOM();

    dom.lpBillingToggle?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-billing-period]");
      if (!btn) return;
      const period = btn.getAttribute("data-billing-period");
      if (period !== "mensal" && period !== "anual") return;
      selectedBillingPeriod = period;
      renderPlans(loadedPlans, currentAllowSelfSignup, currentSupportWhatsappUrl);
    });

    dom.btnOpenLegalModal?.addEventListener("click", () => {
      dom.lpLegalModal?.classList.add("active");
    });
    dom.closeLpLegalModal?.addEventListener("click", () => {
      dom.lpLegalModal?.classList.remove("active");
    });
    dom.lpLegalModal?.addEventListener("click", (e) => {
      if (e.target === dom.lpLegalModal) dom.lpLegalModal.classList.remove("active");
    });

    const platformName = String(window.PLATFORM_CONFIG?.platformName || "PAR Pets").trim();
    if (dom.lpBrandName) dom.lpBrandName.textContent = platformName;
    if (dom.lpFooterYear) {
      dom.lpFooterYear.textContent = `© ${new Date().getFullYear()} ${platformName} — Plataforma Multi-Lojas para Casas de Ração e Pet Shops.`;
    }

    let plans = FALLBACK_PLANS;
    let allowSelfSignup = true;
    let whatsappUrl = "#";
    let trialDays = 7;

    const client = window.supabaseClient;
    if (client) {
      try {
        let cfgRes = await client
          .from("saas_config")
          .select("permitir_auto_cadastro, whatsapp_suporte_saas, dias_teste_gratis, plano_teste_gratis")
          .eq("id", 1)
          .maybeSingle();

        if (cfgRes.error) {
          cfgRes = await client
            .from("saas_config")
            .select("permitir_auto_cadastro, whatsapp_suporte_saas")
            .eq("id", 1)
            .maybeSingle();
        }

        const plansRes = await client
          .from("planos_saas")
          .select("*")
          .eq("ativo", true)
          .order("ordem", { ascending: true });

        if (Array.isArray(plansRes.data) && plansRes.data.length > 0) {
          plans = plansRes.data;
        }

        if (cfgRes.data) {
          allowSelfSignup = cfgRes.data.permitir_auto_cadastro !== false;
          if (cfgRes.data.dias_teste_gratis !== undefined && cfgRes.data.dias_teste_gratis !== null) {
            trialDays = Math.max(0, Number(cfgRes.data.dias_teste_gratis || 0));
          }
          const rawPhone = String(cfgRes.data.whatsapp_suporte_saas || "").trim();
          if (rawPhone) {
            whatsappUrl = buildWhatsAppUrl(
              rawPhone,
              "Olá! Vi a página da plataforma PAR Pets e quero cadastrar minha Casa de Ração."
            );
          }
        }
      } catch (_) {}
    }

    loadedPlans = plans;
    currentAllowSelfSignup = allowSelfSignup;
    currentSupportWhatsappUrl = whatsappUrl;
    currentTrialDays = trialDays;

    if (allowSelfSignup && trialDays > 0) {
      if (dom.lpNavCta) dom.lpNavCta.textContent = `Testar ${trialDays} Dias Grátis`;
      if (dom.lpHeroPrimaryCta) dom.lpHeroPrimaryCta.textContent = `Testar ${trialDays} Dias Grátis Agora →`;
      if (dom.lpFinalCtaBtn) dom.lpFinalCtaBtn.textContent = `Criar Loja e Testar ${trialDays} Dias Grátis →`;
    }

    if (whatsappUrl !== "#") {
      if (dom.lpWhatsappBtn) {
        dom.lpWhatsappBtn.href = whatsappUrl;
        dom.lpWhatsappBtn.classList.remove("hidden");
      }
      if (dom.lpWhatsappFloat) {
        dom.lpWhatsappFloat.href = whatsappUrl;
        dom.lpWhatsappFloat.classList.remove("hidden");
      }
    }

    if (!allowSelfSignup) {
      dom.lpRegistrationPausedNotice?.classList.remove("hidden");
      if (dom.lpNavCta) {
        dom.lpNavCta.textContent = whatsappUrl !== "#" ? "Falar no WhatsApp" : "Acessar Painel";
        dom.lpNavCta.href = whatsappUrl !== "#" ? whatsappUrl : "/admin";
      }
      if (dom.lpFinalCtaBtn && whatsappUrl !== "#") {
        dom.lpFinalCtaBtn.textContent = "Falar com Nossa Equipe no WhatsApp";
        dom.lpFinalCtaBtn.href = whatsappUrl;
      }
    }

    renderPlans(loadedPlans, currentAllowSelfSignup, currentSupportWhatsappUrl);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
