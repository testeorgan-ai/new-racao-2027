// ============================================================================
// GERENCIADOR DE CONTEXTO MULTI-TENANT (?loja=slug + sessionStorage)
// ============================================================================
// Responsável por identificar a loja ativa pela URL, buscar suas informações
// públicas na view `lojas_publicas` do Supabase, aplicar identidade visual
// dinâmica (nome, logo, WhatsApp, variáveis CSS --cor-primaria/--cor-secundaria)
// e garantir isolamento de armazenamento e navegação entre lojas.
// ============================================================================
(function () {
  const SESSION_SLUG_KEY = "multi_store_active_slug";
  const SESSION_LOJA_ID_KEY = "multi_store_active_loja_id";
  let activeStore = null;

  function sanitizeSlug(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "");
  }

  function getRequestedSlug() {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlSlug = sanitizeSlug(params.get("loja"));
      if (urlSlug) return urlSlug;
    } catch (_) {}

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
    const slug = activeStore?.slug || getRequestedSlug();
    const raw = String(targetUrl || "").trim();
    if (!raw || !slug || raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("tel:")) {
      return raw || "#";
    }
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

  function applyStoreTheme(loja) {
    if (!loja || typeof document === "undefined") return;
    const utils = window.StoreUtils;
    const defaults = window.PLATFORM_CONFIG?.defaults || {};

    const corPrimaria = utils
      ? utils.normalizeHexColor(loja.cor_primaria, defaults.corPrimaria || "#16a34a")
      : loja.cor_primaria || "#16a34a";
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

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", corPrimaria);

    const storeName = String(loja.nome || "Casa de Ração").trim();
    const slogan = String(loja.slogan || defaults.slogan || "").trim();
    document.title = slogan ? `${storeName} | ${slogan}` : storeName;
  }

  function normalizePublicLojaRow(row) {
    if (!row || typeof row !== "object") return null;
    const defaults = window.PLATFORM_CONFIG?.defaults || {};
    return {
      id: row.id,
      slug: String(row.slug || "").trim(),
      nome: String(row.nome || "Casa de Ração").trim(),
      slogan: String(row.slogan || defaults.slogan || "").trim(),
      whatsapp: String(row.whatsapp || "").trim(),
      instagram: String(row.instagram || "").trim(),
      endereco_texto: String(row.endereco_texto || "").trim(),
      cidade: String(row.cidade || "").trim(),
      logo_url: String(row.logo_url || "").trim(),
      cor_primaria: String(row.cor_primaria || defaults.corPrimaria || "#16a34a").trim(),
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
      aberto: row.aberto !== false,
      mensagem_fechado: String(
        row.mensagem_fechado || defaults.mensagemFechado || "Loja fechada no momento."
      ).trim(),
      ativo: row.ativo !== false
    };
  }

  function activateStoreRow(row) {
    activeStore = normalizePublicLojaRow(row);
    window.MP_PUBLIC_KEY = activeStore.mp_public_key || "";

    try {
      sessionStorage.setItem(SESSION_SLUG_KEY, activeStore.slug);
      sessionStorage.setItem(SESSION_LOJA_ID_KEY, activeStore.id);
    } catch (_) {}

    syncUrlWithSlug(activeStore.slug);
    applyStoreTheme(activeStore);

    return { ok: true, loja: activeStore };
  }

  async function loadActiveStore() {
    const client = window.supabaseClient;
    if (!client) {
      return {
        ok: false,
        reason: "missing_config",
        message: "Credenciais públicas do Supabase ainda não configuradas em js/config.js."
      };
    }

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
        message: "Nenhuma loja ativa cadastrada ainda. Acesse o Painel Administrativo para criar sua primeira loja."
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
    const mainApp = document.getElementById("storeMainApp");
    const notFoundView = document.getElementById("storeNotFoundView");
    const titleEl = document.getElementById("storeNotFoundTitle");
    const msgEl = document.getElementById("storeNotFoundMessage");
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

    if (titleEl) {
      titleEl.textContent =
        reason === "missing_slug"
          ? "Selecione uma Casa de Ração"
          : reason === "missing_config"
            ? "Plataforma aguardando configuração"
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
    getActiveStore: () => activeStore,
    getScopedStorageKey,
    appendLojaParam,
    applyStoreTheme,
    loadActiveStore,
    showStoreNotFoundScreen,
    showStoreAppScreen
  });
})();
