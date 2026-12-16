// ============================================================================
// PÁGINA DE CAPTAÇÃO COMERCIAL (/vender e /planos) — PETDELIVERY SAAS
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
        "Link exclusivo (?loja=sua-loja)",
        "Entrega local via motoboy e retirada grátis",
        "Pagamento na Entrega (Dinheiro / Maquininha)"
      ]
    },
    {
      codigo: "pro",
      nome: "Plano Pro",
      descricao: "Produtos ilimitados, domínio próprio, MP Online e notificações no App.",
      preco_mensal: 89.9,
      dias_ciclo: 30,
      destaque: true,
      beneficios: [
        "Produtos ilimitados",
        "Domínio próprio (sualoja.com.br)",
        "Mercado Pago Online (Pix e Cartão no site)",
        "Notificações instantâneas no App (ntfy)"
      ]
    },
    {
      codigo: "enterprise",
      nome: "Plano Enterprise",
      descricao: "Para grandes pet shops, redes ou implantação assistida completa.",
      preco_mensal: 149.9,
      dias_ciclo: 30,
      destaque: false,
      beneficios: [
        "Tudo do Plano Pro sem limites",
        "Domínio próprio e Mercado Pago Online",
        "Notificações instantâneas no App (ntfy)",
        "Apoio dedicado na configuração de MP e DNS"
      ]
    }
  ];

  const dom = {};

  function cacheDOM() {
    const ids = [
      "lpBrandName",
      "lpNavCta",
      "lpHeroPrimaryCta",
      "lpWhatsappBtn",
      "lpRegistrationPausedNotice",
      "lpPlansGrid",
      "lpFinalCtaBtn",
      "lpFooterYear",
      "lpWhatsappFloat"
    ];
    for (const id of ids) {
      dom[id] = document.getElementById(id);
    }
  }

  function renderPlans(plans, allowSelfSignup, supportWhatsappUrl) {
    if (!dom.lpPlansGrid) return;
    const list = Array.isArray(plans) && plans.length > 0 ? plans : FALLBACK_PLANS;

    dom.lpPlansGrid.innerHTML = list
      .map((p) => {
        const benefits = Array.isArray(p.beneficios) ? p.beneficios : [];
        const targetHref = allowSelfSignup
          ? `/admin?modo=cadastro&plano=${encodeURIComponent(p.codigo)}`
          : supportWhatsappUrl && supportWhatsappUrl !== "#"
            ? supportWhatsappUrl
            : "/admin";
        const isExternal = !allowSelfSignup && supportWhatsappUrl && supportWhatsappUrl !== "#";

        return `
          <article class="lp-plan-card ${p.destaque ? "is-featured" : ""}">
            <div class="lp-plan-top">
              <h3>${escapeHTML(p.nome)}</h3>
              ${p.destaque ? `<span class="lp-plan-badge">Mais Escolhido</span>` : ""}
            </div>
            <p class="lp-plan-desc">${escapeHTML(p.descricao || "")}</p>
            <div class="lp-plan-price">
              ${formatBRL(p.preco_mensal)} <span>/ ${p.dias_ciclo || 30} dias</span>
            </div>
            <ul class="lp-plan-list">
              ${benefits.map((b) => `<li>${escapeHTML(b)}</li>`).join("")}
            </ul>
            <a
              href="${escapeHTML(targetHref)}"
              ${isExternal ? 'target="_blank" rel="noopener noreferrer"' : ""}
              class="btn ${p.destaque ? "btn-primary" : "btn-outline"} btn-full"
            >
              ${allowSelfSignup ? `Começar com ${escapeHTML(p.nome)} →` : "Solicitar Liberação no WhatsApp"}
            </a>
          </article>`;
      })
      .join("");
  }

  async function init() {
    cacheDOM();

    const platformName = String(window.PLATFORM_CONFIG?.platformName || "PetDelivery SaaS").trim();
    if (dom.lpBrandName) dom.lpBrandName.textContent = platformName;
    if (dom.lpFooterYear) {
      dom.lpFooterYear.textContent = `© ${new Date().getFullYear()} ${platformName} — Plataforma Multi-Lojas para Casas de Ração e Pet Shops.`;
    }

    let plans = FALLBACK_PLANS;
    let allowSelfSignup = true;
    let whatsappUrl = "#";

    const client = window.supabaseClient;
    if (client) {
      try {
        const [plansRes, cfgRes] = await Promise.all([
          client.from("planos_saas").select("*").eq("ativo", true).order("ordem", { ascending: true }),
          client
            .from("saas_config")
            .select("permitir_auto_cadastro, whatsapp_suporte_saas")
            .eq("id", 1)
            .maybeSingle()
        ]);

        if (Array.isArray(plansRes.data) && plansRes.data.length > 0) {
          plans = plansRes.data;
        }

        if (cfgRes.data) {
          allowSelfSignup = cfgRes.data.permitir_auto_cadastro !== false;
          const rawPhone = String(cfgRes.data.whatsapp_suporte_saas || "").trim();
          if (rawPhone) {
            whatsappUrl = buildWhatsAppUrl(
              rawPhone,
              "Olá! Vi a página da plataforma PetDelivery SaaS e quero cadastrar minha Casa de Ração."
            );
          }
        }
      } catch (_) {}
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

    renderPlans(plans, allowSelfSignup, whatsappUrl);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
