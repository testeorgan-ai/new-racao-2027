// ============================================================================
// CONFIGURAÇÃO DA PLATAFORMA MULTI-TENANT (SAAS) — PET SHOPS & CASAS DE RAÇÃO
// ============================================================================
// Este arquivo define apenas a infraestrutura pública da plataforma (Supabase).
// Os dados de cada loja (nome, logo, cores, taxa de entrega, pedido mínimo,
// WhatsApp e Public Key do Mercado Pago) são carregados dinamicamente do banco
// a partir do parâmetro ?loja=slug na URL (via js/store-context.js).
//
// ATENÇÃO: Chaves secretas (SUPABASE_SERVICE_ROLE_KEY e mp_access_token)
// NUNCA devem ser colocadas aqui. O mp_access_token fica salvo por loja no
// Supabase e é lido exclusivamente nas funções Serverless (/api/*).
// ============================================================================

const PLATFORM_CONFIG = {
  // Identidade padrão exibida quando nenhuma loja está carregada ou no Painel Admin
  platformName: "PetDelivery SaaS",
  platformTagline: "Plataforma Multi-Lojas para Casas de Ração e Pet Shops",
  iconePadrao: "🐾",
  nicho: "casa_racao",

  // Slug padrão opcional caso o cliente acesse a raiz "/" sem ?loja=slug.
  // Deixe vazio ("") para exibir a tela elegante de "Loja não encontrada"
  // quando não houver ?loja= na URL, ou defina ex.: "racoes-silva".
  defaultStoreSlug: "",

  // Domínios principais da sua plataforma SaaS (opcional).
  // localhost, 127.0.0.1 e *.vercel.app já são tratados automaticamente como plataforma.
  // Se usar um domínio próprio para o SaaS (ex: "app.meusaas.com.br"), liste-o aqui
  // para que ele continue resolvendo lojas via ?loja=slug.
  platformHosts: [],

  // Valores de fallback visual e operacional caso algum campo da loja esteja vazio
  defaults: {
    corPrimaria: "#16a34a",
    corSecundaria: "#f59e0b",
    slogan: "Nutrição, carinho e entrega rápida para o seu pet",
    tempoEstimadoEntrega: "30 a 50 min",
    mensagemFechado: "No momento estamos fechados. Confira nosso horário e volte em breve!",
    whatsappMensagem: "Olá! Vim pela loja virtual e gostaria de tirar uma dúvida sobre um pedido."
  },

  // Credenciais públicas globais da plataforma Supabase (preencher antes do deploy)
  credentials: {
    supabaseUrl: "https://ecdumuvbusclthjsgkvy.supabase.co",
    supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjZHVtdXZidXNjbHRoanNna3Z5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNzY5MjEsImV4cCI6MjExMjk1MjkyMX0.zr6D_tEKRmNj9v24p2SY02yMPk2wkRSooBkkoguDFj8",
    gtmId: ""
  }
};

// Inicialização no Navegador (Zero-Build)
if (typeof window !== "undefined") {
  window.PLATFORM_CONFIG = PLATFORM_CONFIG;
  // Alias leve de compatibilidade
  window.STORE_CONFIG = PLATFORM_CONFIG;

  const supaUrl = String(PLATFORM_CONFIG.credentials?.supabaseUrl || "").trim();
  const supaAnon = String(PLATFORM_CONFIG.credentials?.supabaseAnonKey || "").trim();
  const gtmId = String(PLATFORM_CONFIG.credentials?.gtmId || "").trim();

  window.supabaseClient = null;
  window.MP_PUBLIC_KEY = "";

  if (supaUrl.startsWith("https://") && supaAnon.length > 20 && window.supabase) {
    window.supabaseClient = window.supabase.createClient(supaUrl, supaAnon);
  }

  // Google Tag Manager condicional (carrega apenas se gtmId válido estiver preenchido)
  if (/^GTM-[A-Z0-9]+$/i.test(gtmId) && typeof document !== "undefined") {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
    const firstScript = document.getElementsByTagName("script")[0];
    const gtmScript = document.createElement("script");
    gtmScript.async = true;
    gtmScript.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`;
    if (firstScript && firstScript.parentNode) {
      firstScript.parentNode.insertBefore(gtmScript, firstScript);
    } else if (document.head) {
      document.head.appendChild(gtmScript);
    }
  }
}

// Exportação compatível com Vercel Serverless Functions (Node.js)
if (typeof module !== "undefined" && module.exports) {
  module.exports = PLATFORM_CONFIG;
}
