// ============================================================================
// SERVERLESS: PAINEL MASTER DO DEV / SUPER ADMIN (/api/superadmin)
// ============================================================================
// Acesso protegido por JWT válido do Supabase Auth + lista de e-mails
// autorizados na variável de ambiente SUPERADMIN_EMAILS da Vercel.
// A chave SUPABASE_SERVICE_ROLE_KEY permanece exclusivamente no servidor.
// ============================================================================
const {
  cleanEnv,
  isValidUuid,
  getSupabaseConfig,
  buildSupabaseHeaders,
  normalizeHostname,
  roundMoney,
  getTodaySaoPauloIso,
  addDaysToIsoDate
} = require("./_lib/utils");

const DEFAULT_PET_CATEGORIES = [
  "Rações Cães",
  "Rações Gatos",
  "Petiscos",
  "Higiene & Banho",
  "Acessórios",
  "Farmácia Pet",
  "Aves & Roedores"
];

function slugify(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function getAllowedSuperAdminEmails() {
  return cleanEnv(process.env.SUPERADMIN_EMAILS)
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));
}

async function requireSuperAdmin(req) {
  const { supabaseUrl, serviceKey } = getSupabaseConfig();
  if (!supabaseUrl || !serviceKey) {
    return {
      ok: false,
      status: 500,
      error: "SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configurados na Vercel."
    };
  }

  const allowedEmails = getAllowedSuperAdminEmails();
  if (allowedEmails.length === 0) {
    return {
      ok: false,
      status: 500,
      error: "Variável SUPERADMIN_EMAILS não configurada na Vercel. Adicione seu e-mail de administrador."
    };
  }

  const authHeader = String(req.headers?.authorization || "").trim();
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return { ok: false, status: 401, error: "Token de autenticação ausente." };
  }

  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: "GET",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${token}`
    }
  });

  if (!userRes.ok) {
    return { ok: false, status: 401, error: "Sessão expirada ou token inválido." };
  }

  const user = await userRes.json();
  const email = String(user?.email || "").trim().toLowerCase();
  if (!email || !allowedEmails.includes(email)) {
    return {
      ok: false,
      status: 403,
      error: `Acesso negado para ${email || "este usuário"}. E-mail não autorizado em SUPERADMIN_EMAILS.`
    };
  }

  return { ok: true, user, supabaseUrl, serviceKey };
}

function sanitizeLojaForSuperAdmin(row, ownerEmailMap, statsMap) {
  const stats = statsMap.get(row.id) || { produtos: 0, pedidos: 0, gmv: 0 };
  const hasToken = String(row.mp_access_token || "").trim().length > 10;
  const hasWebhookSecret = String(row.mp_webhook_secret || "").trim().length > 0;

  return {
    id: row.id,
    owner_id: row.owner_id,
    owner_email: ownerEmailMap.get(row.owner_id) || "",
    slug: row.slug,
    dominio_customizado: row.dominio_customizado || "",
    nome: row.nome,
    slogan: row.slogan || "",
    whatsapp: row.whatsapp || "",
    instagram: row.instagram || "",
    endereco_texto: row.endereco_texto || "",
    cidade: row.cidade || "",
    logo_url: row.logo_url || "",
    cor_primaria: row.cor_primaria || "#16a34a",
    cor_secundaria: row.cor_secundaria || "#f59e0b",
    taxa_entrega_fixa: Number(row.taxa_entrega_fixa || 0),
    pedido_minimo: Number(row.pedido_minimo || 0),
    frete_gratis_acima_de:
      row.frete_gratis_acima_de === null || row.frete_gratis_acima_de === undefined
        ? null
        : Number(row.frete_gratis_acima_de),
    tempo_estimado_entrega: row.tempo_estimado_entrega || "30 a 50 min",
    aceita_retirada: row.aceita_retirada !== false,
    aceita_pagamento_na_entrega: row.aceita_pagamento_na_entrega !== false,
    mp_public_key: row.mp_public_key || "",
    mp_token_configurado: hasToken,
    mp_webhook_configurado: hasWebhookSecret,
    ntfy_topic: row.ntfy_topic || "",
    aberto: row.aberto !== false,
    ativo: row.ativo !== false,
    plano: row.plano || "basico",
    status_assinatura: row.status_assinatura || (row.ativo ? "ativa" : "aguardando_pagamento"),
    assinatura_valida_ate: row.assinatura_valida_ate || null,
    notas_internas_saas: row.notas_internas_saas || "",
    created_at: row.created_at,
    produtos_count: stats.produtos,
    pedidos_count: stats.pedidos,
    gmv_total: roundMoney(stats.gmv)
  };
}

async function fetchAuthUsersMap(supabaseUrl, serviceKey) {
  const emailMap = new Map();
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=1&per_page=200`, {
      method: "GET",
      headers: buildSupabaseHeaders(serviceKey, false)
    });
    if (!res.ok) return emailMap;
    const data = await res.json();
    const list = Array.isArray(data?.users) ? data.users : Array.isArray(data) ? data : [];
    for (const u of list) {
      if (u?.id && u?.email) emailMap.set(u.id, u.email);
    }
  } catch (_) {}
  return emailMap;
}

async function handleOverview({ supabaseUrl, serviceKey }) {
  const headers = buildSupabaseHeaders(serviceKey, false);

  const [lojasRes, prodsRes, pedidosRes, saasRes, planosRes, faturasRes, ownerEmailMap] = await Promise.all([
    fetch(`${supabaseUrl}/rest/v1/lojas?select=*&order=created_at.desc`, { headers }),
    fetch(`${supabaseUrl}/rest/v1/produtos?select=id,loja_id,ativo`, { headers }),
    fetch(
      `${supabaseUrl}/rest/v1/pedidos?select=id,loja_id,protocolo,cliente_nome,cliente_whatsapp,tipo_entrega,forma_pagamento,total,status,created_at&order=created_at.desc&limit=500`,
      { headers }
    ),
    fetch(`${supabaseUrl}/rest/v1/saas_config?id=eq.1&select=*&limit=1`, { headers }),
    fetch(`${supabaseUrl}/rest/v1/planos_saas?select=*&order=ordem.asc`, { headers }),
    fetch(`${supabaseUrl}/rest/v1/assinaturas_pagamentos?select=*&order=created_at.desc&limit=150`, {
      headers
    }),
    fetchAuthUsersMap(supabaseUrl, serviceKey)
  ]);

  if (!lojasRes.ok) {
    const txt = await lojasRes.text().catch(() => "");
    throw new Error(`Erro ao carregar lojas (${lojasRes.status}): ${txt}`);
  }

  const lojasRaw = (await lojasRes.json()) || [];
  const prodsRaw = prodsRes.ok ? (await prodsRes.json()) || [] : [];
  const pedidosRaw = pedidosRes.ok ? (await pedidosRes.json()) || [] : [];
  const saasRows = saasRes.ok ? (await saasRes.json()) || [] : [];
  const planos = planosRes.ok ? (await planosRes.json()) || [] : [];
  const faturasRaw = faturasRes.ok ? (await faturasRes.json()) || [] : [];

  const lojaNameMap = new Map(lojasRaw.map((l) => [l.id, l.nome]));
  const statsMap = new Map();
  const ensureStats = (lojaId) => {
    if (!statsMap.has(lojaId)) statsMap.set(lojaId, { produtos: 0, pedidos: 0, gmv: 0 });
    return statsMap.get(lojaId);
  };

  for (const p of prodsRaw) {
    ensureStats(p.loja_id).produtos += 1;
  }

  const cutoff30d = Date.now() - 30 * 24 * 60 * 60 * 1000;
  let pedidos30d = 0;
  let gmvTotal = 0;
  let gmv30d = 0;

  for (const ord of pedidosRaw) {
    const st = ensureStats(ord.loja_id);
    st.pedidos += 1;
    const isCancelled = ord.status === "cancelado";
    const val = Number(ord.total || 0);
    if (!isCancelled) {
      st.gmv += val;
      gmvTotal += val;
    }
    const ts = ord.created_at ? new Date(ord.created_at).getTime() : 0;
    if (ts >= cutoff30d) {
      pedidos30d += 1;
      if (!isCancelled) gmv30d += val;
    }
  }

  let receitaSaasTotal = 0;
  let receitaSaas30d = 0;
  for (const f of faturasRaw) {
    if (f.status !== "pago") continue;
    const val = Number(f.valor || 0);
    receitaSaasTotal += val;
    const ts = new Date(f.pago_em || f.created_at || 0).getTime();
    if (ts >= cutoff30d) receitaSaas30d += val;
  }

  const faturas = faturasRaw.map((f) => ({
    ...f,
    loja_nome: lojaNameMap.get(f.loja_id) || "Loja removida"
  }));

  const todayIso = getTodaySaoPauloIso();
  const lojas = lojasRaw.map((l) => sanitizeLojaForSuperAdmin(l, ownerEmailMap, statsMap));

  const kpis = {
    totalLojas: lojas.length,
    lojasAtivas: lojas.filter((l) => l.ativo).length,
    lojasEmTrial: lojas.filter((l) => l.ativo && l.status_assinatura === "trial").length,
    lojasSuspensas: lojas.filter((l) => !l.ativo).length,
    lojasAbertas: lojas.filter((l) => l.ativo && l.aberto).length,
    lojasDominioProprio: lojas.filter((l) => Boolean(l.dominio_customizado)).length,
    lojasMpOnline: lojas.filter((l) => l.mp_token_configurado && l.mp_public_key).length,
    lojasVencidas: lojas.filter(
      (l) => l.assinatura_valida_ate && String(l.assinatura_valida_ate) < todayIso
    ).length,
    totalProdutos: prodsRaw.length,
    totalPedidos: pedidosRaw.length,
    pedidos30d,
    gmvTotal: roundMoney(gmvTotal),
    gmv30d: roundMoney(gmv30d),
    receitaSaasTotal: roundMoney(receitaSaasTotal),
    receitaSaas30d: roundMoney(receitaSaas30d)
  };

  const recentOrders = pedidosRaw.slice(0, 100).map((o) => ({
    ...o,
    loja_nome: lojaNameMap.get(o.loja_id) || "Loja removida"
  }));

  const saasConfig = saasRows[0] || {
    id: 1,
    permitir_auto_cadastro: true,
    manutencao_global: false,
    dias_teste_gratis: 7,
    plano_teste_gratis: "pro",
    mensagem_manutencao: "",
    aviso_global_lojistas: "",
    whatsapp_suporte_saas: "",
    migration_pending: !saasRes.ok
  };

  return { kpis, lojas, recentOrders, saasConfig, planos, faturas };
}

async function handleToggleFlag({ supabaseUrl, serviceKey }, body) {
  const lojaId = String(body.loja_id || "").trim();
  const field = String(body.field || "").trim();
  if (!isValidUuid(lojaId) || !["ativo", "aberto"].includes(field)) {
    throw Object.assign(new Error("Parâmetros loja_id ou field inválidos."), { status: 400 });
  }

  const res = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(lojaId)}`,
    {
      method: "PATCH",
      headers: buildSupabaseHeaders(serviceKey, true),
      body: JSON.stringify({ [field]: Boolean(body.value) })
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Falha ao atualizar loja (${res.status}): ${txt}`);
  }
  return { ok: true };
}

async function handleUpdateStore({ supabaseUrl, serviceKey }, body) {
  const lojaId = String(body.loja_id || "").trim();
  if (!isValidUuid(lojaId)) {
    throw Object.assign(new Error("Identificador loja_id inválido."), { status: 400 });
  }

  const slug = slugify(body.slug || "");
  if (!slug) {
    throw Object.assign(new Error("Slug inválido."), { status: 400 });
  }

  const customDomain = normalizeHostname(body.dominio_customizado || "");
  if (customDomain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(customDomain)) {
    throw Object.assign(new Error("Domínio próprio inválido (ex: loja.com.br)."), { status: 400 });
  }

  const plano = ["basico", "pro", "enterprise"].includes(body.plano) ? body.plano : "basico";
  const validadeRaw = String(body.assinatura_valida_ate || "").trim();

  const patchPayload = {
    nome: String(body.nome || "").trim(),
    slug,
    dominio_customizado: customDomain || null,
    plano,
    assinatura_valida_ate: validadeRaw || null,
    notas_internas_saas: String(body.notas_internas_saas || "").trim(),
    ativo: Boolean(body.ativo),
    aberto: Boolean(body.aberto),
    whatsapp: String(body.whatsapp || "").trim(),
    cidade: String(body.cidade || "").trim(),
    taxa_entrega_fixa: Math.max(0, Number(body.taxa_entrega_fixa || 0)),
    pedido_minimo: Math.max(0, Number(body.pedido_minimo || 0)),
    frete_gratis_acima_de:
      body.frete_gratis_acima_de !== "" && body.frete_gratis_acima_de !== null && body.frete_gratis_acima_de !== undefined
        ? Math.max(0, Number(body.frete_gratis_acima_de))
        : null,
    cor_primaria: /^#[0-9a-fA-F]{6}$/.test(String(body.cor_primaria || "").trim())
      ? String(body.cor_primaria).trim().toLowerCase()
      : "#16a34a",
    cor_secundaria: /^#[0-9a-fA-F]{6}$/.test(String(body.cor_secundaria || "").trim())
      ? String(body.cor_secundaria).trim().toLowerCase()
      : "#f59e0b",
    mp_public_key: String(body.mp_public_key || "").trim(),
    ntfy_topic: String(body.ntfy_topic || "").trim()
  };

  if (String(body.mp_access_token || "").trim()) {
    patchPayload.mp_access_token = String(body.mp_access_token).trim();
  }
  if (String(body.mp_webhook_secret || "").trim()) {
    patchPayload.mp_webhook_secret = String(body.mp_webhook_secret).trim();
  }

  const res = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(lojaId)}`,
    {
      method: "PATCH",
      headers: buildSupabaseHeaders(serviceKey, true),
      body: JSON.stringify(patchPayload)
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw Object.assign(new Error(`Erro ao atualizar loja (${res.status}): ${txt}`), { status: 400 });
  }
  return { ok: true };
}

async function handleCreateTenant({ supabaseUrl, serviceKey }, body) {
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const nome = String(body.nome || "").trim();
  const slug = slugify(body.slug || nome);
  const whatsapp = String(body.whatsapp || "").trim();
  const cidade = String(body.cidade || "").trim();
  const plano = ["basico", "pro", "enterprise"].includes(body.plano) ? body.plano : "basico";
  const validadeRaw = String(body.assinatura_valida_ate || "").trim();
  const customDomain = normalizeHostname(body.dominio_customizado || "");

  if (!email.includes("@") || password.length < 6 || !nome || !slug) {
    throw Object.assign(
      new Error("Preencha e-mail válido, senha (mín. 6 caracteres), nome e slug da loja."),
      { status: 400 }
    );
  }
  if (customDomain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(customDomain)) {
    throw Object.assign(new Error("Domínio próprio inválido."), { status: 400 });
  }

  // 1. Cria usuário no Supabase Auth (já confirmado) ou reutiliza caso já exista
  let ownerId = null;
  const createUserRes = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: buildSupabaseHeaders(serviceKey, true),
    body: JSON.stringify({
      email,
      password,
      email_confirm: true
    })
  });

  if (createUserRes.ok) {
    const createdUser = await createUserRes.json();
    ownerId = createdUser?.id || createdUser?.user?.id || null;
  } else {
    const emailMap = await fetchAuthUsersMap(supabaseUrl, serviceKey);
    for (const [uid, uEmail] of emailMap.entries()) {
      if (String(uEmail).toLowerCase() === email) {
        ownerId = uid;
        break;
      }
    }
    if (!ownerId) {
      const errTxt = await createUserRes.text().catch(() => "");
      throw Object.assign(new Error(`Não foi possível criar o usuário lojista: ${errTxt}`), {
        status: 400
      });
    }
  }

  // 2. Cria a loja vinculada ao owner_id
  const lojaRes = await fetch(`${supabaseUrl}/rest/v1/lojas`, {
    method: "POST",
    headers: buildSupabaseHeaders(serviceKey, true),
    body: JSON.stringify({
      owner_id: ownerId,
      nome,
      slug,
      dominio_customizado: customDomain || null,
      whatsapp,
      cidade,
      plano,
      status_assinatura: "ativa",
      assinatura_valida_ate: validadeRaw || null,
      taxa_entrega_fixa: Math.max(0, Number(body.taxa_entrega_fixa || 0)),
      pedido_minimo: Math.max(0, Number(body.pedido_minimo || 0)),
      ativo: true,
      aberto: true
    })
  });

  if (!lojaRes.ok) {
    const txt = await lojaRes.text().catch(() => "");
    throw Object.assign(new Error(`Erro ao criar loja: ${txt}`), { status: 400 });
  }

  const createdRows = await lojaRes.json();
  const createdLoja = Array.isArray(createdRows) ? createdRows[0] : null;

  // 3. Semeia categorias padrão Pet Shop
  if (createdLoja?.id) {
    await fetch(`${supabaseUrl}/rest/v1/categorias`, {
      method: "POST",
      headers: buildSupabaseHeaders(serviceKey, false),
      body: JSON.stringify(
        DEFAULT_PET_CATEGORIES.map((catName, idx) => ({
          loja_id: createdLoja.id,
          nome: catName,
          slug: slugify(catName),
          ordem: idx,
          ativo: true
        }))
      )
    });
  }

  return { ok: true, loja: createdLoja };
}

async function handleDeleteStore({ supabaseUrl, serviceKey }, body) {
  const lojaId = String(body.loja_id || "").trim();
  const confirmSlug = String(body.confirm_slug || "").trim();
  if (!isValidUuid(lojaId) || !confirmSlug) {
    throw Object.assign(new Error("Confirme o slug da loja para excluir."), { status: 400 });
  }

  const getRes = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(lojaId)}&select=id,slug&limit=1`,
    { headers: buildSupabaseHeaders(serviceKey, false) }
  );
  const rows = getRes.ok ? await getRes.json() : [];
  const loja = Array.isArray(rows) ? rows[0] : null;
  if (!loja) {
    throw Object.assign(new Error("Loja não encontrada."), { status: 404 });
  }
  if (loja.slug !== confirmSlug) {
    throw Object.assign(new Error("O slug digitado não confere com a loja."), { status: 400 });
  }

  const delRes = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(lojaId)}`,
    {
      method: "DELETE",
      headers: buildSupabaseHeaders(serviceKey, false)
    }
  );
  if (!delRes.ok) {
    const txt = await delRes.text().catch(() => "");
    throw new Error(`Falha ao excluir loja (${delRes.status}): ${txt}`);
  }
  return { ok: true };
}

async function handleUpdateSaasConfig({ supabaseUrl, serviceKey }, body) {
  const diasTrial = Math.min(90, Math.max(0, parseInt(body.dias_teste_gratis ?? "7", 10) || 0));
  const planoTrial = ["basico", "pro", "enterprise"].includes(body.plano_teste_gratis)
    ? body.plano_teste_gratis
    : "pro";

  const payload = {
    id: 1,
    permitir_auto_cadastro: Boolean(body.permitir_auto_cadastro),
    manutencao_global: Boolean(body.manutencao_global),
    dias_teste_gratis: diasTrial,
    plano_teste_gratis: planoTrial,
    mensagem_manutencao: String(body.mensagem_manutencao || "").trim(),
    aviso_global_lojistas: String(body.aviso_global_lojistas || "").trim(),
    whatsapp_suporte_saas: String(body.whatsapp_suporte_saas || "").trim()
  };

  let res = await fetch(`${supabaseUrl}/rest/v1/saas_config?on_conflict=id`, {
    method: "POST",
    headers: {
      ...buildSupabaseHeaders(serviceKey, true),
      Prefer: "resolution=merge-duplicates,return=representation"
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errTxt = await res.text().catch(() => "");
    if (/dias_teste_gratis|plano_teste_gratis|PGRST204|42703/i.test(errTxt)) {
      const legacyPayload = { ...payload };
      delete legacyPayload.dias_teste_gratis;
      delete legacyPayload.plano_teste_gratis;
      res = await fetch(`${supabaseUrl}/rest/v1/saas_config?on_conflict=id`, {
        method: "POST",
        headers: {
          ...buildSupabaseHeaders(serviceKey, true),
          Prefer: "resolution=merge-duplicates,return=representation"
        },
        body: JSON.stringify(legacyPayload)
      });
    } else {
      throw Object.assign(new Error(`Erro ao salvar configuração global (${res.status}): ${errTxt}`), {
        status: 400
      });
    }
  }

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw Object.assign(new Error(`Erro ao salvar configuração global (${res.status}): ${txt}`), {
      status: 400
    });
  }

  return { ok: true };
}

async function handleUpdatePlan({ supabaseUrl, serviceKey }, body) {
  const codigo = String(body.codigo || "").trim().toLowerCase();
  if (!["basico", "pro", "enterprise"].includes(codigo)) {
    throw Object.assign(new Error("Código de plano inválido."), { status: 400 });
  }

  const precoMensal = roundMoney(body.preco_mensal);
  const diasCiclo = Math.max(1, parseInt(body.dias_ciclo || "30", 10) || 30);
  const limiteRaw = String(body.limite_produtos ?? "").trim();
  const limiteProdutos = limiteRaw ? Math.max(1, parseInt(limiteRaw, 10)) : null;

  if (!Number.isFinite(precoMensal) || precoMensal <= 0) {
    throw Object.assign(new Error("Preço mensal deve ser maior que zero."), { status: 400 });
  }

  const payload = {
    nome: String(body.nome || "").trim(),
    descricao: String(body.descricao || "").trim(),
    preco_mensal: precoMensal,
    dias_ciclo: diasCiclo,
    limite_produtos: limiteProdutos,
    permite_dominio_proprio: Boolean(body.permite_dominio_proprio),
    permite_mp_online: Boolean(body.permite_mp_online),
    permite_ntfy: Boolean(body.permite_ntfy),
    permite_cupons: Boolean(body.permite_cupons),
    permite_recompra_notif: Boolean(body.permite_recompra_notif),
    suporte_24h_prioritario: Boolean(body.suporte_24h_prioritario),
    permite_taxa_bairros: Boolean(body.permite_taxa_bairros),
    permite_funcionarios: Boolean(body.permite_funcionarios),
    destaque: Boolean(body.destaque),
    ativo: Boolean(body.ativo)
  };

  let res = await fetch(
    `${supabaseUrl}/rest/v1/planos_saas?codigo=eq.${encodeURIComponent(codigo)}`,
    {
      method: "PATCH",
      headers: buildSupabaseHeaders(serviceKey, true),
      body: JSON.stringify(payload)
    }
  );
  if (!res.ok) {
    const errTxt = await res.text().catch(() => "");
    if (/permite_taxa_bairros|permite_funcionarios|PGRST204|42703/i.test(errTxt)) {
      const legacyPayload = { ...payload };
      if (/permite_taxa_bairros/i.test(errTxt)) delete legacyPayload.permite_taxa_bairros;
      if (/permite_funcionarios/i.test(errTxt)) delete legacyPayload.permite_funcionarios;
      res = await fetch(
        `${supabaseUrl}/rest/v1/planos_saas?codigo=eq.${encodeURIComponent(codigo)}`,
        {
          method: "PATCH",
          headers: buildSupabaseHeaders(serviceKey, true),
          body: JSON.stringify(legacyPayload)
        }
      );
    } else {
      throw Object.assign(new Error(`Erro ao atualizar plano (${res.status}): ${errTxt}`), { status: 400 });
    }
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw Object.assign(new Error(`Erro ao atualizar plano (${res.status}): ${txt}`), { status: 400 });
  }
  return { ok: true };
}

async function handleManualExtendSubscription({ supabaseUrl, serviceKey }, body) {
  const lojaId = String(body.loja_id || "").trim();
  const dias = Math.max(1, parseInt(body.dias || "30", 10) || 30);
  if (!isValidUuid(lojaId)) {
    throw Object.assign(new Error("Identificador loja_id inválido."), { status: 400 });
  }

  const getRes = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(lojaId)}&select=id,assinatura_valida_ate&limit=1`,
    { headers: buildSupabaseHeaders(serviceKey, false) }
  );
  const rows = getRes.ok ? await getRes.json() : [];
  const loja = Array.isArray(rows) ? rows[0] : null;
  if (!loja) throw Object.assign(new Error("Loja não encontrada."), { status: 404 });

  const today = getTodaySaoPauloIso();
  const currentValid = loja.assinatura_valida_ate ? String(loja.assinatura_valida_ate).slice(0, 10) : "";
  const baseDate = currentValid && currentValid > today ? currentValid : today;
  const nextValidUntil = addDaysToIsoDate(baseDate, dias);

  const patchRes = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(lojaId)}`,
    {
      method: "PATCH",
      headers: buildSupabaseHeaders(serviceKey, true),
      body: JSON.stringify({
        ativo: true,
        status_assinatura: "ativa",
        assinatura_valida_ate: nextValidUntil
      })
    }
  );
  if (!patchRes.ok) {
    const txt = await patchRes.text().catch(() => "");
    throw Object.assign(new Error(`Erro ao estender assinatura: ${txt}`), { status: 400 });
  }
  return { ok: true, assinatura_valida_ate: nextValidUntil };
}

module.exports = async (req, res) => {
  try {
    const auth = await requireSuperAdmin(req);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }

    if (req.method === "GET") {
      const data = await handleOverview(auth);
      return res.status(200).json(data);
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Método não permitido." });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const action = String(body.action || "").trim();

    if (action === "toggle_store_flag") {
      return res.status(200).json(await handleToggleFlag(auth, body));
    }
    if (action === "update_store") {
      return res.status(200).json(await handleUpdateStore(auth, body));
    }
    if (action === "create_tenant") {
      return res.status(201).json(await handleCreateTenant(auth, body));
    }
    if (action === "delete_store") {
      return res.status(200).json(await handleDeleteStore(auth, body));
    }
    if (action === "update_saas_config") {
      return res.status(200).json(await handleUpdateSaasConfig(auth, body));
    }
    if (action === "update_plan") {
      return res.status(200).json(await handleUpdatePlan(auth, body));
    }
    if (action === "manual_extend_subscription") {
      return res.status(200).json(await handleManualExtendSubscription(auth, body));
    }

    return res.status(400).json({ error: "Ação desconhecida em /api/superadmin." });
  } catch (err) {
    const status = err?.status || 500;
    return res.status(status).json({ error: err?.message || "Erro interno no painel Dev." });
  }
};
