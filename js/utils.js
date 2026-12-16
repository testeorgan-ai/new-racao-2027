// ============================================================================
// UTILITÁRIOS COMPARTILHADOS — PLATAFORMA MULTI-TENANT (CASAS DE RAÇÃO / PET)
// ============================================================================
(function () {
  const DEFAULT_PET_CATEGORIES = Object.freeze([
    "Rações Cães",
    "Rações Gatos",
    "Petiscos",
    "Higiene & Banho",
    "Acessórios",
    "Farmácia Pet",
    "Aves & Roedores"
  ]);

  const ORDER_STATUS_META = Object.freeze({
    pendente: { label: "Aguardando Pagamento", badgeClass: "badge-pendente" },
    aguardando_preparo: { label: "Aguardando Preparo", badgeClass: "badge-aguardando_preparo" },
    pago: { label: "Pago / Confirmado", badgeClass: "badge-pago" },
    em_preparo: { label: "Separando Pedido", badgeClass: "badge-em_preparo" },
    saiu_entrega: { label: "Saiu para Entrega", badgeClass: "badge-saiu_entrega" },
    entregue: { label: "Entregue", badgeClass: "badge-entregue" },
    cancelado: { label: "Cancelado", badgeClass: "badge-cancelado" }
  });

  const PAYMENT_METHOD_LABELS = Object.freeze({
    mp_online: "Mercado Pago Online (Pix / Cartão)",
    dinheiro_entrega: "Dinheiro na Entrega",
    cartao_entrega: "Cartão na Entrega (Maquininha)"
  });

  const brlFormatter = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  });

  function formatBRL(value) {
    const num = Number(value);
    return brlFormatter.format(Number.isFinite(num) ? num : 0);
  }

  function formatPercent(value) {
    const num = Number(value || 0);
    if (!Number.isFinite(num)) return "0";
    return Number.isInteger(num)
      ? String(num)
      : num.toLocaleString("pt-BR", {
          minimumFractionDigits: 0,
          maximumFractionDigits: 2
        });
  }

  function escapeHTML(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isSafeImageUrl(url) {
    return typeof url === "string" && /^https?:\/\//i.test(url.trim());
  }

  function slugify(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64);
  }

  function splitFullName(fullName) {
    const parts = String(fullName || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return { firstName: "Cliente", lastName: "Pet" };
    if (parts.length === 1) return { firstName: parts[0], lastName: "Cliente" };
    return {
      firstName: parts[0],
      lastName: parts.slice(1).join(" ")
    };
  }

  function isValidCPF(cpfRaw) {
    const digits = String(cpfRaw || "").replace(/\D/g, "");
    if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

    let sum = 0;
    for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
    let rest = (sum * 10) % 11;
    if (rest === 10) rest = 0;
    if (rest !== Number(digits[9])) return false;

    sum = 0;
    for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
    rest = (sum * 10) % 11;
    if (rest === 10) rest = 0;
    return rest === Number(digits[10]);
  }

  function maskCPF(value) {
    return String(value || "")
      .replace(/\D/g, "")
      .slice(0, 11)
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }

  function maskPhone(value) {
    const d = String(value || "").replace(/\D/g, "").slice(0, 11);
    if (d.length <= 2) return d;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }

  function maskCEP(value) {
    return String(value || "")
      .replace(/\D/g, "")
      .slice(0, 8)
      .replace(/(\d{5})(\d)/, "$1-$2");
  }

  function formatWhatsAppDisplay(raw) {
    const digits = String(raw || "").replace(/\D/g, "");
    const local = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
    if (local.length === 11) {
      return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
    }
    if (local.length === 10) {
      return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
    }
    return String(raw || "").trim();
  }

  function normalizeWhatsAppPhone(raw) {
    const digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    return digits.startsWith("55") && digits.length >= 12 ? digits : `55${digits}`;
  }

  function buildWhatsAppUrl(rawPhone, customText) {
    const phone = normalizeWhatsAppPhone(rawPhone);
    if (!phone) return "#";
    const message = String(customText || "").trim();
    return message
      ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/${phone}`;
  }

  function buildStoreWhatsAppUrl(customText) {
    const activeLoja =
      (typeof window !== "undefined" && window.StoreContext?.getActiveStore?.()) || null;
    const defaultMsg = window.PLATFORM_CONFIG?.defaults?.whatsappMensagem || "";
    return buildWhatsAppUrl(activeLoja?.whatsapp || "", customText ?? defaultMsg);
  }

  function normalizeHexColor(hex, fallback = "#16a34a") {
    const cleaned = String(hex || "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) return cleaned.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(cleaned)) {
      return (
        "#" +
        cleaned
          .slice(1)
          .split("")
          .map((c) => c + c)
          .join("")
          .toLowerCase()
      );
    }
    return fallback;
  }

  function hexToRgb(hex) {
    const normalized = normalizeHexColor(hex, "#16a34a").slice(1);
    const r = parseInt(normalized.slice(0, 2), 16);
    const g = parseInt(normalized.slice(2, 4), 16);
    const b = parseInt(normalized.slice(4, 6), 16);
    return `${r}, ${g}, ${b}`;
  }

  function darkenHex(hex, amount = 0.14) {
    const normalized = normalizeHexColor(hex, "#16a34a").slice(1);
    const factor = Math.max(0, Math.min(1, 1 - Number(amount || 0.14)));
    const r = Math.round(parseInt(normalized.slice(0, 2), 16) * factor);
    const g = Math.round(parseInt(normalized.slice(2, 4), 16) * factor);
    const b = Math.round(parseInt(normalized.slice(4, 6), 16) * factor);
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  }

  function normalizeProductVariations(rawVariations) {
    if (!Array.isArray(rawVariations)) return [];
    const seen = new Set();
    const list = [];

    for (const item of rawVariations) {
      if (!item || typeof item !== "object") continue;
      const label = String(item.label || item.nome || "").trim().slice(0, 60);
      const preco = Number(item.preco);
      if (!label || !Number.isFinite(preco) || preco <= 0) continue;

      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const rawStock = parseInt(item.estoque, 10);
      const estoque = Number.isInteger(rawStock) && rawStock >= 0 ? rawStock : 0;

      list.push({
        label,
        preco: Math.round(preco * 100) / 100,
        estoque
      });
    }
    return list;
  }

  function normalizePetAttributes(rawAttrs) {
    const obj = rawAttrs && typeof rawAttrs === "object" && !Array.isArray(rawAttrs) ? rawAttrs : {};
    return {
      especie: String(obj.especie || "").trim().slice(0, 60),
      idade_pet: String(obj.idade_pet || "").trim().slice(0, 60),
      porte: String(obj.porte || "").trim().slice(0, 60),
      sabor: String(obj.sabor || "").trim().slice(0, 80),
      marca: String(obj.marca || "").trim().slice(0, 80)
    };
  }

  function formatPetAttributeBadges(rawAttrs) {
    const attrs = normalizePetAttributes(rawAttrs);
    const items = [];
    if (attrs.marca) items.push({ key: "Marca", value: attrs.marca });
    if (attrs.especie) items.push({ key: "Espécie", value: attrs.especie });
    if (attrs.idade_pet) items.push({ key: "Idade", value: attrs.idade_pet });
    if (attrs.porte) items.push({ key: "Porte", value: attrs.porte });
    if (attrs.sabor) items.push({ key: "Sabor", value: attrs.sabor });
    return items;
  }

  function formatOrderStatusLabel(status) {
    return ORDER_STATUS_META[status]?.label || String(status || "Pendente");
  }

  function getOrderStatusBadgeClass(status) {
    return ORDER_STATUS_META[status]?.badgeClass || "badge-pendente";
  }

  function formatPaymentMethodLabel(method) {
    return PAYMENT_METHOD_LABELS[method] || String(method || "Não informado");
  }

  function debounce(fn, delay = 200) {
    let timer = null;
    function debounced(...args) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn.apply(this, args);
      }, delay);
    }
    debounced.cancel = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };
    return debounced;
  }

  async function copyToClipboard(text) {
    const value = String(text ?? "");
    if (!value) return false;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch (_) {}
    }

    try {
      const temp = document.createElement("textarea");
      temp.value = value;
      temp.setAttribute("readonly", "");
      temp.style.position = "fixed";
      temp.style.top = "-9999px";
      temp.style.opacity = "0";
      document.body.appendChild(temp);
      temp.focus();
      temp.select();
      temp.setSelectionRange(0, value.length);
      const ok = document.execCommand("copy");
      temp.remove();
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  async function fetchJSON(url, options = {}, timeoutMs = 15000) {
    const controller = new AbortController();
    const externalSignal = options.signal;
    let timedOut = false;

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }

    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : null;

    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal
      });

      const text = await res.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch (_) {
          const parseErr = new Error(
            res.ok
              ? "Resposta inválida recebida do servidor."
              : `Erro temporário no servidor (HTTP ${res.status}).`
          );
          parseErr.status = res.status;
          throw parseErr;
        }
      }

      if (!res.ok) {
        const msg =
          data?.error ||
          data?.message ||
          `Erro na requisição (HTTP ${res.status}).`;
        const err = new Error(msg);
        err.status = res.status;
        err.data = data;
        throw err;
      }

      return data;
    } catch (err) {
      if (timedOut) {
        const timeoutErr = new Error("Tempo esgotado ao conectar ao servidor. Tente novamente.");
        timeoutErr.isTimeout = true;
        throw timeoutErr;
      }
      if (err?.name === "AbortError") {
        const abortErr = new Error("Requisição cancelada.");
        abortErr.isAbort = true;
        throw abortErr;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }

  const exportedUtils = Object.freeze({
    DEFAULT_PET_CATEGORIES,
    ORDER_STATUS_META,
    PAYMENT_METHOD_LABELS,
    formatBRL,
    formatPercent,
    escapeHTML,
    isSafeImageUrl,
    slugify,
    splitFullName,
    isValidCPF,
    maskCPF,
    maskPhone,
    maskCEP,
    formatWhatsAppDisplay,
    normalizeWhatsAppPhone,
    buildWhatsAppUrl,
    buildStoreWhatsAppUrl,
    normalizeHexColor,
    hexToRgb,
    darkenHex,
    normalizeProductVariations,
    normalizePetAttributes,
    formatPetAttributeBadges,
    formatOrderStatusLabel,
    getOrderStatusBadgeClass,
    formatPaymentMethodLabel,
    debounce,
    copyToClipboard,
    fetchJSON
  });

  if (typeof window !== "undefined") {
    window.StoreUtils = exportedUtils;
  }
})();
