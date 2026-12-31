// ============================================================================
// GERENCIADOR DE CONTEXTO MULTI-TENANT (?loja=slug + DOMÍNIO PRÓPRIO)
// ============================================================================
// Responsável por identificar a loja ativa pelo domínio próprio (ex.: racoes.com.br)
// ou pelo parâmetro ?loja=slug na URL, buscar dados públicos em `lojas_publicas`,
// aplicar identidade visual dinâmica (--cor-primaria/--cor-secundaria) e manter
// chaves de armazenamento isoladas por loja_id.
// ============================================================================
(function () {
  const SESSION_SLUG_KEY = "multi_store_active_slug";
  const SESSION_LOJA_ID_KEY = "multi_store_active_loja_id";
  const DEFAULT_PLATFORM_THEME_COLOR = "#EA580C";
  const DEFAULT_PLATFORM_TITLE =
    "PAR Pets | Crie a Loja Online de Delivery da Sua Casa de Ração";
  const DEFAULT_PLATFORM_OG_TITLE =
    "PAR Pets — Sua Casa de Ração Vendendo Online Sem Comissão";
  const DEFAULT_PLATFORM_DESC =
    "Sistema completo de delivery local para Casas de Ração e Pet Shops. 0% de comissão sobre vendas, venda por kg ou granel, Pix e motoboy próprio.";
  const DEFAULT_PLATFORM_OG_DESC =
    "Monte sua vitrine com peso e granel, entrega local via motoboy, pagamento online ou na entrega e notificações no celular.";
  const DEFAULT_PLATFORM_OG_IMAGE =
    "https://new-racao-2027.vercel.app/assets/img/og-image.png?v=2";
  let activeStore = null;
  let resolvedViaCustomDomain = false;

  function inferImageMimeType(url) {
    const cleanPath = String(url || "")
      .trim()
      .split("#")[0]
      .split("?")[0]
      .toLowerCase();
    if (cleanPath.endsWith(".webp")) return "image/webp";
    if (cleanPath.endsWith(".png")) return "image/png";
    if (cleanPath.endsWith(".jpg") || cleanPath.endsWith(".jpeg")) return "image/jpeg";
    if (cleanPath.endsWith(".svg")) return "image/svg+xml";
    if (cleanPath.endsWith(".ico")) return "image/x-icon";
    if (cleanPath.endsWith(".gif")) return "image/gif";
    return "";
  }

  function setOrCreateMeta(attrName, attrValue, content) {
    if (typeof document === "undefined" || !content) return;
    let el = document.querySelector(`meta[${attrName}="${attrValue}"]`);
    if (!el && document.head) {
      el = document.createElement("meta");
      el.setAttribute(attrName, attrValue);
      document.head.appendChild(el);
    }
    if (el) {
      el.setAttribute("content", content);
    }
  }

  function sanitizeSlug(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "");
  }

  function normalizeHostname(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//i, "")
      .split("/")[0]
      .split(":")[0]
      .replace(/^www\./i, "");
  }

  function isPlatformHost(hostname) {
    const clean = normalizeHostname(hostname);
    if (!clean) return true;
    if (clean === "localhost" || clean === "127.0.0.1" || clean.endsWith(".vercel.app")) {
      return true;
    }
    const configured = Array.isArray(window.PLATFORM_CONFIG?.platformHosts)
      ? window.PLATFORM_CONFIG.platformHosts.map(normalizeHostname).filter(Boolean)
      : [];
    return configured.includes(clean);
  }

  function getExplicitUrlSlug() {
    try {
      const params = new URLSearchParams(window.location.search);
      return sanitizeSlug(params.get("loja"));
    } catch (_) {
      return "";
    }
  }

  function shouldRedirectPlatformRootToLanding() {
    try {
      const pathname = String(window.location.pathname || "/");
      if (pathname !== "/" && pathname !== "/index.html") return false;

      const currentHost = normalizeHostname(window.location.hostname);
      if (!isPlatformHost(currentHost)) return false;

      if (getExplicitUrlSlug()) return false;
      if (sanitizeSlug(window.PLATFORM_CONFIG?.defaultStoreSlug || "")) return false;

      const params = new URLSearchParams(window.location.search);
      const hash = String(window.location.hash || "");
      if (params.has("p") || params.has("recuperar_senha") || hash.includes("type=recovery")) {
        return false;
      }

      return true;
    } catch (_) {
      return false;
    }
  }

  // Redirecionamento síncrono imediato quando acessar a raiz "/" da plataforma sem ?loja=
  if (typeof window !== "undefined" && shouldRedirectPlatformRootToLanding()) {
    try {
      window.location.replace("/vender");
    } catch (_) {}
  }

  function getRequestedSlug() {
    const urlSlug = getExplicitUrlSlug();
    if (urlSlug) return urlSlug;

    try {
      const savedSlug = sanitizeSlug(sessionStorage.getItem(SESSION_SLUG_KEY));
      if (savedSlug) return savedSlug;
    } catch (_) {}

    return sanitizeSlug(window.PLATFORM_CONFIG?.defaultStoreSlug || "");
  }

  function syncUrlWithSlug(slug) {
    const clean = sanitizeSlug(slug);
    if (!clean) return;

    try {
      sessionStorage.setItem(SESSION_SLUG_KEY, clean);
      const url = new URL(window.location.href);
      if (sanitizeSlug(url.searchParams.get("loja")) !== clean) {
        url.searchParams.set("loja", clean);
        window.history.replaceState({}, "", url.toString());
      }
    } catch (_) {}
  }

  function appendLojaParam(targetUrl) {
    const raw = String(targetUrl || "").trim();
    if (!raw || raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("tel:")) {
      return raw || "#";
    }
    if (resolvedViaCustomDomain) {
      return raw;
    }

    const slug = activeStore?.slug || getRequestedSlug();
    if (!slug) return raw;

    try {
      const base = window.location.origin;
      const url = new URL(raw, base);
      if (url.origin !== base) return raw;
      url.searchParams.set("loja", slug);
      return `${url.pathname}${url.search}${url.hash}`;
    } catch (_) {
      return raw;
    }
  }

  function getScopedStorageKey(suffix, explicitLojaId) {
    const id = String(explicitLojaId || activeStore?.id || "global").replace(/[^a-zA-Z0-9_-]/g, "");
    const cleanSuffix = String(suffix || "data").replace(/[^a-zA-Z0-9_-]/g, "");
    return `petstore_${id}_${cleanSuffix}`;
  }

  function updateDynamicPwaLinks(loja) {
    if (typeof document === "undefined") return;
    const utils = window.StoreUtils;
    const rawLogo = String(loja?.logo_url || "").trim();
    const hasValidLogo = utils
      ? utils.isSafeImageUrl(rawLogo)
      : /^https?:\/\//i.test(rawLogo);
    const logoMime = hasValidLogo ? inferImageMimeType(rawLogo) : "";
    const slug = sanitizeSlug(loja?.slug || "");

    // 1. Favicon da aba (todos os tamanhos) -> logo da loja ou fallback PAR Pets
    const iconLinks = document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]');
    iconLinks.forEach((link) => {
      if (!link.hasAttribute("data-default-href")) {
        link.setAttribute("data-default-href", link.getAttribute("href") || "/assets/img/favicon.ico?v=2");
      }
      if (!link.hasAttribute("data-default-type")) {
        link.setAttribute("data-default-type", link.getAttribute("type") || "");
      }

      if (hasValidLogo) {
        link.setAttribute("href", rawLogo);
        if (logoMime) {
          link.setAttribute("type", logoMime);
        } else {
          link.removeAttribute("type");
        }
      } else {
        const defaultHref = link.getAttribute("data-default-href") || "/assets/img/favicon.ico?v=2";
        const defaultType = link.getAttribute("data-default-type") || "";
        link.setAttribute("href", defaultHref);
        if (defaultType) {
          link.setAttribute("type", defaultType);
        } else {
          link.removeAttribute("type");
        }
      }
    });

    // 2. Apple touch icon -> logo da loja ou fallback PAR Pets
    const appleEl =
      document.getElementById("appleTouchIconLink") ||
      document.querySelector('link[rel="apple-touch-icon"]');
    if (appleEl) {
      if (!appleEl.hasAttribute("data-default-href")) {
        appleEl.setAttribute(
          "data-default-href",
          appleEl.getAttribute("href") || "/assets/img/apple-touch-icon.png?v=2"
        );
      }
      const defaultApple =
        appleEl.getAttribute("data-default-href") || "/assets/img/apple-touch-icon.png?v=2";
      appleEl.setAttribute("href", hasValidLogo ? rawLogo : defaultApple);
    }

    // 3. Manifest PWA -> dinâmico por loja ou fallback estático da plataforma
    const manifestEl =
      document.getElementById("appManifestLink") ||
      document.querySelector('link[rel="manifest"]');
    if (manifestEl) {
      if (!manifestEl.hasAttribute("data-default-href")) {
        manifestEl.setAttribute("data-default-href", manifestEl.getAttribute("href") || "manifest.json");
      }
      const defaultManifest = manifestEl.getAttribute("data-default-href") || "manifest.json";
      manifestEl.setAttribute(
        "href",
        slug ? `/api/manifest?loja=${encodeURIComponent(slug)}` : defaultManifest
      );
    }
  }

  function resetToPlatformIdentity() {
    if (typeof document === "undefined") return;
    updateDynamicPwaLinks(null);

    document.title = DEFAULT_PLATFORM_TITLE;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const defaultTheme =
        metaTheme.getAttribute("data-default-content") || DEFAULT_PLATFORM_THEME_COLOR;
      metaTheme.setAttribute("content", defaultTheme);
    }

    const ogImgEl = document.querySelector('meta[property="og:image"]');
    const defaultOgImage =
      (ogImgEl && ogImgEl.getAttribute("data-default-content")) || DEFAULT_PLATFORM_OG_IMAGE;

    setOrCreateMeta("property", "og:site_name", "PAR Pets");
    setOrCreateMeta("property", "og:title", DEFAULT_PLATFORM_OG_TITLE);
    setOrCreateMeta("property", "og:description", DEFAULT_PLATFORM_OG_DESC);
    setOrCreateMeta("property", "og:image", defaultOgImage);
    setOrCreateMeta("name", "twitter:title", DEFAULT_PLATFORM_OG_TITLE);
    setOrCreateMeta("name", "twitter:description", DEFAULT_PLATFORM_OG_DESC);
    setOrCreateMeta("name", "twitter:image", defaultOgImage);
    setOrCreateMeta("name", "description", DEFAULT_PLATFORM_DESC);

    const jsonLdEl = document.getElementById("storeJsonLd");
    if (jsonLdEl) {
      jsonLdEl.textContent = JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Organization",
        name: "PAR Pets",
        description: DEFAULT_PLATFORM_DESC
      });
    }
  }

  function applyStoreTheme(loja) {
    if (!loja || typeof document === "undefined") return;
    const utils = window.StoreUtils;
    const defaults = window.PLATFORM_CONFIG?.defaults || {};

    const rawPrimary = String(
      loja.hasExplicitPrimaryColor === false ? "" : loja.cor_primaria || ""
    ).trim();
    const hasValidPrimary = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(rawPrimary);

    const corPrimaria = utils
      ? utils.normalizeHexColor(rawPrimary, defaults.corPrimaria || "#16a34a")
      : hasValidPrimary
        ? rawPrimary.toLowerCase()
        : "#16a34a";
    const corSecundaria = utils
      ? utils.normalizeHexColor(loja.cor_secundaria, defaults.corSecundaria || "#f59e0b")
      : loja.cor_secundaria || "#f59e0b";

    const hoverPrimaria = utils ? utils.darkenHex(corPrimaria, 0.14) : corPrimaria;
    const rgbPrimaria = utils ? utils.hexToRgb(corPrimaria) : "22, 163, 74";
    const rgbSecundaria = utils ? utils.hexToRgb(corSecundaria) : "245, 158, 11";

    const root = document.documentElement;
    root.style.setProperty("--cor-primaria", corPrimaria);
    root.style.setProperty("--cor-secundaria", corSecundaria);
    root.style.setProperty("--color-primary", corPrimaria);
    root.style.setProperty("--color-primary-hover", hoverPrimaria);
    root.style.setProperty("--color-primary-rgb", rgbPrimaria);
    root.style.setProperty("--color-accent", corSecundaria);
    root.style.setProperty("--color-accent-rgb", rgbSecundaria);

    // Favicons, apple-touch-icon e manifest PWA
    updateDynamicPwaLinks(loja);

    // 6. theme-color -> cor_primaria da loja (fallback padrão PAR Pets se campo vazio)
    const themeColorValue = hasValidPrimary ? corPrimaria : DEFAULT_PLATFORM_THEME_COLOR;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", themeColorValue);

    // 5. <title>, og:title, og:site_name, og:description, twitter:* e meta description
    const rawName = String(loja.hasExplicitName === false ? "" : loja.nome || "").trim();
    const hasStoreName = Boolean(rawName);
    const storeName = hasStoreName ? rawName : "PAR Pets";
    const cityName = String(loja.cidade || "").trim();
    const rawSlogan = String(
      loja.rawSlogan !== undefined ? loja.rawSlogan : loja.slogan || ""
    ).trim();

    const pageTitle = hasStoreName
      ? cityName
        ? `${storeName} — Casa de Ração em ${cityName}`
        : `${storeName} — Casa de Ração`
      : DEFAULT_PLATFORM_TITLE;

    const metaDesc = hasStoreName
      ? `${storeName}${cityName ? ` em ${cityName}` : ""}: ${rawSlogan || "Rações, petiscos e cuidados para seu pet com entrega local."}`
      : DEFAULT_PLATFORM_DESC;

    document.title = pageTitle;

    setOrCreateMeta("property", "og:site_name", storeName);
    setOrCreateMeta("property", "og:title", pageTitle);
    setOrCreateMeta("property", "og:description", metaDesc);
    setOrCreateMeta("name", "twitter:title", pageTitle);
    setOrCreateMeta("name", "twitter:description", metaDesc);
    setOrCreateMeta("name", "description", metaDesc);

    // 4. og:image e twitter:image -> logo da loja (ou fallback PAR Pets se sem logo)
    const rawLogo = String(loja.logo_url || "").trim();
    const hasValidLogo = utils
      ? utils.isSafeImageUrl(rawLogo)
      : /^https?:\/\//i.test(rawLogo);
    const ogImgEl = document.querySelector('meta[property="og:image"]');
    const defaultOgImage =
      (ogImgEl && ogImgEl.getAttribute("data-default-content")) || DEFAULT_PLATFORM_OG_IMAGE;
    const targetOgImage = hasValidLogo ? rawLogo : defaultOgImage;

    setOrCreateMeta("property", "og:image", targetOgImage);
    setOrCreateMeta("name", "twitter:image", targetOgImage);

    if (hasValidLogo) {
      document
        .querySelectorAll('meta[property="og:image:width"], meta[property="og:image:height"]')
        .forEach((el) => el.remove());
    }

    // 7. JSON-LD da loja -> nome, cidade, logo e horário quando houver
    const jsonLdEl = document.getElementById("storeJsonLd");
    if (jsonLdEl) {
      const cleanEndereco = String(loja.endereco_texto || "").trim();
      const cleanHorario = String(loja.horario_funcionamento || "").trim();
      const schemaObj = hasStoreName
        ? {
            "@context": "https://schema.org",
            "@type": "PetStore",
            name: storeName,
            description: metaDesc,
            ...(hasValidLogo ? { logo: rawLogo, image: rawLogo } : {}),
            ...(cleanHorario ? { openingHours: cleanHorario } : {}),
            address: {
              "@type": "PostalAddress",
              ...(cleanEndereco ? { streetAddress: cleanEndereco } : {}),
              ...(cityName ? { addressLocality: cityName } : {}),
              addressCountry: "BR"
            }
          }
        : {
            "@context": "https://schema.org",
            "@type": "Organization",
            name: "PAR Pets",
            description: DEFAULT_PLATFORM_DESC
          };
      jsonLdEl.textContent = JSON.stringify(schemaObj);
    }
  }

  function normalizePublicLojaRow(row) {
    if (!row || typeof row !== "object") return null;
    const defaults = window.PLATFORM_CONFIG?.defaults || {};
    const rawNome = String(row.nome || "").trim();
    const rawSlogan = String(row.slogan || "").trim();
    const rawPrimary = String(row.cor_primaria || "").trim();
    return {
      id: row.id,
      slug: String(row.slug || "").trim(),
      dominio_customizado: normalizeHostname(row.dominio_customizado || ""),
      nome: rawNome || "Casa de Ração",
      hasExplicitName: Boolean(rawNome),
      slogan: rawSlogan || String(defaults.slogan || "").trim(),
      rawSlogan,
      whatsapp: String(row.whatsapp || "").trim(),
      instagram: String(row.instagram || "").trim(),
      endereco_texto: String(row.endereco_texto || "").trim(),
      cidade: String(row.cidade || "").trim(),
      horario_funcionamento: String(row.horario_funcionamento || "").trim(),
      logo_url: String(row.logo_url || "").trim(),
      cor_primaria: rawPrimary || String(defaults.corPrimaria || "#16a34a").trim(),
      hasExplicitPrimaryColor: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(rawPrimary),
      cor_secundaria: String(row.cor_secundaria || defaults.corSecundaria || "#f59e0b").trim(),
      taxa_entrega_fixa: Math.max(0, Number(row.taxa_entrega_fixa || 0)),
      pedido_minimo: Math.max(0, Number(row.pedido_minimo || 0)),
      frete_gratis_acima_de:
        row.frete_gratis_acima_de === null || row.frete_gratis_acima_de === undefined
          ? null
          : Math.max(0, Number(row.frete_gratis_acima_de)),
      tempo_estimado_entrega: String(
        row.tempo_estimado_entrega || defaults.tempoEstimadoEntrega || "30 a 50 min"
      ).trim(),
      aceita_retirada: row.aceita_retirada !== false,
      aceita_pagamento_na_entrega: row.aceita_pagamento_na_entrega !== false,
      mp_public_key: String(row.mp_public_key || "").trim(),
      aceita_pagamento_online: Boolean(row.aceita_pagamento_online),
      aceita_cupons: Boolean(row.aceita_cupons),
      aceita_notificacao_recompra: Boolean(row.aceita_notificacao_recompra),
      aceita_taxa_bairros: Boolean(row.aceita_taxa_bairros),
      modo_taxa_entrega: row.modo_taxa_entrega === "bairros" ? "bairros" : "fixa",
      aberto: row.aberto !== false,
      mensagem_fechado: String(
        row.mensagem_fechado || defaults.mensagemFechado || "Loja fechada no momento."
      ).trim(),
      ativo: row.ativo !== false
    };
  }

  function activateStoreRow(row, { viaCustomDomain = false } = {}) {
    activeStore = normalizePublicLojaRow(row);
    resolvedViaCustomDomain = Boolean(viaCustomDomain);
    window.MP_PUBLIC_KEY = activeStore.mp_public_key || "";

    try {
      sessionStorage.setItem(SESSION_SLUG_KEY, activeStore.slug);
      sessionStorage.setItem(SESSION_LOJA_ID_KEY, activeStore.id);
    } catch (_) {}

    if (!resolvedViaCustomDomain) {
      syncUrlWithSlug(activeStore.slug);
    }
    updateDynamicPwaLinks(activeStore);
    applyStoreTheme(activeStore);

    return { ok: true, loja: activeStore, viaCustomDomain: resolvedViaCustomDomain };
  }

  async function loadActiveStore() {
    if (shouldRedirectPlatformRootToLanding()) {
      try {
        window.location.replace("/vender");
      } catch (_) {}
      return { ok: false, reason: "redirecting_landing" };
    }

    const client = window.supabaseClient;
    if (!client) {
      return {
        ok: false,
        reason: "missing_config",
        message: "Credenciais públicas do Supabase ainda não configuradas em js/config.js."
      };
    }

    // 0. Verifica modo de manutenção global configurado em /superadmin
    try {
      const { data: saasCfg } = await client
        .from("saas_config")
        .select("manutencao_global, mensagem_manutencao")
        .eq("id", 1)
        .maybeSingle();
      if (saasCfg?.manutencao_global === true) {
        return {
          ok: false,
          reason: "maintenance",
          slug: "",
          availableStores: [],
          message:
            String(saasCfg.mensagem_manutencao || "").trim() ||
            "Estamos em manutenção programada. Voltamos em instantes!"
        };
      }
    } catch (_) {}

    // 1. Tenta resolver primeiro pelo domínio próprio (ex: racoessilva.com.br)
    const currentHost = normalizeHostname(window.location.hostname);
    if (!isPlatformHost(currentHost)) {
      const { data: domainRow, error: domainErr } = await client
        .from("lojas_publicas")
        .select("*")
        .eq("dominio_customizado", currentHost)
        .eq("ativo", true)
        .maybeSingle();

      if (domainErr) {
        return {
          ok: false,
          reason: "db_error",
          slug: "",
          message: domainErr.message || "Falha ao consultar domínio da loja no servidor."
        };
      }

      if (domainRow) {
        return activateStoreRow(domainRow, { viaCustomDomain: true });
      }

      if (!getExplicitUrlSlug()) {
        return {
          ok: false,
          reason: "not_found",
          slug: "",
          availableStores: [],
          message: `O domínio "${currentHost}" ainda não está vinculado a nenhuma loja ativa.`
        };
      }
    }

    // 2. Fallback padrão via ?loja=slug ou lista de lojas na plataforma
    const slug = getRequestedSlug();
    if (!slug) {
      const { data: list, error: listErr } = await client
        .from("lojas_publicas")
        .select("*")
        .eq("ativo", true)
        .order("created_at", { ascending: true })
        .limit(20);

      if (listErr) {
        return {
          ok: false,
          reason: "db_error",
          slug: "",
          message: listErr.message || "Falha ao consultar lojas ativas."
        };
      }

      if (Array.isArray(list) && list.length === 1) {
        return activateStoreRow(list[0]);
      }

      if (Array.isArray(list) && list.length > 1) {
        return {
          ok: false,
          reason: "missing_slug",
          slug: "",
          availableStores: list,
          message: "Escolha uma das lojas abaixo ou informe o código da loja."
        };
      }

      return {
        ok: false,
        reason: "missing_slug",
        slug: "",
        availableStores: [],
        message: "Nenhuma loja disponível no momento. Verifique o endereço informado."
      };
    }

    const { data, error } = await client
      .from("lojas_publicas")
      .select("*")
      .eq("slug", slug)
      .eq("ativo", true)
      .maybeSingle();

    if (error) {
      return {
        ok: false,
        reason: "db_error",
        slug,
        message: error.message || "Falha ao consultar dados da loja no servidor."
      };
    }

    if (!data) {
      const { data: fallbackList } = await client
        .from("lojas_publicas")
        .select("slug, nome, cidade")
        .eq("ativo", true)
        .order("created_at", { ascending: true })
        .limit(10);

      return {
        ok: false,
        reason: "not_found",
        slug,
        availableStores: Array.isArray(fallbackList) ? fallbackList : [],
        message: `Não encontramos nenhuma loja ativa para o identificador "${slug}".`
      };
    }

    return activateStoreRow(data);
  }

  function showStoreNotFoundScreen({
    reason = "not_found",
    slug = "",
    message = "",
    availableStores = []
  } = {}) {
    resetToPlatformIdentity();
    const mainApp = document.getElementById("storeMainApp");
    const notFoundView = document.getElementById("storeNotFoundView");
    const titleEl = document.getElementById("storeNotFoundTitle");
    const msgEl = document.getElementById("storeNotFoundMessage");
    const slugForm = document.getElementById("storeSlugFinderForm");
    const slugInput = document.getElementById("storeSlugFinderInput");
    const listEl = document.getElementById("availableStoresList");

    if (mainApp) {
      mainApp.hidden = true;
      mainApp.classList.add("hidden");
    }
    if (notFoundView) {
      notFoundView.hidden = false;
      notFoundView.classList.remove("hidden");
    }

    if (slugForm) {
      slugForm.classList.toggle("hidden", reason === "maintenance");
    }

    if (titleEl) {
      titleEl.textContent =
        reason === "maintenance"
          ? "Sistema em manutenção"
          : reason === "missing_slug"
            ? "Selecione uma Casa de Ração"
            : reason === "missing_config"
              ? "Loja aguardando configuração"
              : "Loja não encontrada ou inativa";
    }

    if (msgEl) {
      msgEl.textContent =
        message ||
        "Verifique o endereço com o código da loja (?loja=slug) ou acesse pelo link enviado pelo lojista.";
    }

    if (slugInput && slug) {
      slugInput.value = slug;
    }

    if (listEl) {
      listEl.innerHTML = "";
      if (Array.isArray(availableStores) && availableStores.length > 0) {
        for (const store of availableStores) {
          if (!store?.slug) continue;
          const link = document.createElement("a");
          link.className = "available-store-item";
          link.href = `/?loja=${encodeURIComponent(store.slug)}`;

          const nameSpan = document.createElement("span");
          nameSpan.textContent = String(store.nome || store.slug);

          const metaSmall = document.createElement("small");
          metaSmall.textContent = store.cidade ? String(store.cidade) : `/?loja=${store.slug}`;

          link.appendChild(nameSpan);
          link.appendChild(metaSmall);
          listEl.appendChild(link);
        }
        listEl.classList.remove("hidden");
      } else {
        listEl.classList.add("hidden");
      }
    }
  }

  function showStoreAppScreen() {
    const mainApp = document.getElementById("storeMainApp");
    const notFoundView = document.getElementById("storeNotFoundView");
    if (notFoundView) {
      notFoundView.hidden = true;
      notFoundView.classList.add("hidden");
    }
    if (mainApp) {
      mainApp.hidden = false;
      mainApp.classList.remove("hidden");
    }
  }

  window.StoreContext = Object.freeze({
    getRequestedSlug,
    shouldRedirectPlatformRootToLanding,
    getActiveStore: () => activeStore,
    isCustomDomain: () => resolvedViaCustomDomain,
    normalizeHostname,
    getScopedStorageKey,
    appendLojaParam,
    applyStoreTheme,
    loadActiveStore,
    showStoreNotFoundScreen,
    showStoreAppScreen
  });
})();
