// ============================================================================
// SERVERLESS: CREDENCIAIS WRITE-ONLY, EQUIPE (PRO+) E ALERTAS DE CAIXA
// ============================================================================
// Centraliza em 1 unica funcao serverless (respeitando limite Hobby 12/12):
//   - update_credentials     (dono, exige senha atual, nunca retorna tokens)
//   - list_members           (dono, exige plano com permite_funcionarios)
//   - create_member          (dono, exige plano com permite_funcionarios)
//   - update_member          (dono, exige plano com permite_funcionarios)
//   - reset_member_password  (dono, bloqueia reset de contas proprietarias)
//   - remove_member          (dono, exige plano com permite_funcionarios)
//   - notify_shift_closed    (dono ou membro ativo, le fechamento do banco)
// ============================================================================
const {
  isValidUuid,
  getSupabaseConfig,
  buildSupabaseHeaders,
  getPlanFeaturesServer,
  sendCustomTenantNtfy,
  formatBRL
} = require("./_lib/utils");

function maskTokenTail(rawToken) {
  const clean = String(rawToken || "").trim();
  if (clean.length <= 10) return { configured: false, tail: "" };
  return { configured: true, tail: clean.slice(-4) };
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

async function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === "object") return req.body;
  try {
    return JSON.parse(req.body);
  } catch (_) {
    return {};
  }
}

async function requireAuthenticatedUser(req, { supabaseUrl, serviceKey }) {
  const authHeader = String(req.headers?.authorization || "").trim();
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    throw httpError(401, "Token de autenticação ausente. Faça login novamente.");
  }

  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: "GET",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${token}`
    }
  });
  if (!userRes.ok) {
    throw httpError(401, "Sessão expirada ou inválida. Faça login novamente.");
  }

  const user = await userRes.json();
  if (!user?.id) {
    throw httpError(401, "Usuário não identificado.");
  }
  return user;
}

async function getStoreAndPlan({ supabaseUrl, serviceKey }, lojaId) {
  if (!isValidUuid(lojaId)) {
    throw httpError(400, "Identificador da loja inválido.");
  }

  const res = await fetch(
    `${supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(lojaId)}&select=*&limit=1`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(serviceKey, false)
    }
  );
  if (!res.ok) {
    throw httpError(500, `Falha ao consultar loja (${res.status}).`);
  }

  const rows = await res.json();
  const loja = Array.isArray(rows) ? rows[0] : null;
  if (!loja) {
    throw httpError(404, "Loja não encontrada.");
  }

  const planFeatures = await getPlanFeaturesServer(loja.plano);
  loja.plan_features = planFeatures;
  return { loja, planFeatures };
}

function assertOwner(loja, callerUser) {
  if (String(loja.owner_id) !== String(callerUser.id)) {
    throw httpError(403, "Apenas o proprietário da loja pode realizar esta ação.");
  }
}

function assertFuncionariosPlan(planFeatures) {
  if (!planFeatures?.permite_funcionarios) {
    throw httpError(
      403,
      "Funcionários e Fechamento de Turno estão disponíveis a partir do Plano Pro."
    );
  }
}

async function verifyOwnerPassword({ supabaseUrl, anonKey, serviceKey, email, password, expectedUserId }) {
  const cleanPass = String(password || "");
  if (!cleanPass) {
    throw httpError(400, "Informe a senha atual da sua conta para alterar credenciais.");
  }
  const keyToUse = anonKey || serviceKey;
  const authRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: keyToUse,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      email: String(email || "").trim().toLowerCase(),
      password: cleanPass
    })
  });

  if (!authRes.ok) {
    throw httpError(403, "Senha atual incorreta. As credenciais não foram alteradas.");
  }

  const data = await authRes.json().catch(() => null);
  if (!data?.user?.id || String(data.user.id) !== String(expectedUserId)) {
    throw httpError(403, "Falha ao validar a identidade do proprietário.");
  }
  return true;
}

async function findAuthUserByEmail({ supabaseUrl, serviceKey }, targetEmail) {
  const needle = String(targetEmail || "").trim().toLowerCase();
  for (let page = 1; page <= 25; page++) {
    const res = await fetch(
      `${supabaseUrl}/auth/v1/admin/users?page=${page}&per_page=200`,
      {
        method: "GET",
        headers: buildSupabaseHeaders(serviceKey, false)
      }
    );
    if (!res.ok) break;
    const payload = await res.json().catch(() => ({}));
    const users = Array.isArray(payload?.users) ? payload.users : [];
    const found = users.find((u) => String(u?.email || "").trim().toLowerCase() === needle);
    if (found) return found;
    if (users.length < 200) break;
  }
  return null;
}

async function handleUpdateCredentials(cfg, loja, planFeatures, callerUser, body) {
  assertOwner(loja, callerUser);
  await verifyOwnerPassword({
    ...cfg,
    email: callerUser.email,
    password: body.currentPassword,
    expectedUserId: callerUser.id
  });

  const canMpOnline = Boolean(planFeatures?.permite_mp_online);
  const canNtfy = Boolean(planFeatures?.permite_ntfy);
  const patch = {};
  const changedLabels = [];

  if (canMpOnline) {
    if (body.mp_public_key !== undefined) {
      const nextPub = String(body.mp_public_key || "").trim();
      if (nextPub !== String(loja.mp_public_key || "").trim()) {
        patch.mp_public_key = nextPub;
        changedLabels.push("Public Key MP");
      }
    }

    if (body.clear_mp_access_token === true) {
      patch.mp_access_token = "";
      changedLabels.push("Access Token MP (removido)");
    } else if (String(body.mp_access_token || "").trim()) {
      patch.mp_access_token = String(body.mp_access_token).trim();
      changedLabels.push("Access Token MP");
    }

    if (body.clear_mp_webhook_secret === true) {
      patch.mp_webhook_secret = "";
      changedLabels.push("Webhook Secret MP (removido)");
    } else if (String(body.mp_webhook_secret || "").trim()) {
      patch.mp_webhook_secret = String(body.mp_webhook_secret).trim();
      changedLabels.push("Webhook Secret MP");
    }
  }

  if (canNtfy && body.ntfy_topic !== undefined) {
    const nextTopic = String(body.ntfy_topic || "").trim();
    if (nextTopic !== String(loja.ntfy_topic || "").trim()) {
      patch.ntfy_topic = nextTopic;
      changedLabels.push("Tópico ntfy");
    }
  }

  let updated = loja;
  if (Object.keys(patch).length > 0) {
    const res = await fetch(
      `${cfg.supabaseUrl}/rest/v1/lojas?id=eq.${encodeURIComponent(loja.id)}`,
      {
        method: "PATCH",
        headers: buildSupabaseHeaders(cfg.serviceKey, true),
        body: JSON.stringify(patch)
      }
    );
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      throw httpError(500, `Erro ao salvar credenciais (${res.status}): ${errTxt}`);
    }
    const rows = await res.json();
    if (Array.isArray(rows) && rows[0]) {
      updated = { ...loja, ...rows[0], plan_features: planFeatures };
    } else {
      updated = { ...loja, ...patch, plan_features: planFeatures };
    }

    // Dispara alerta de seguranca no ntfy (plano Enterprise com topico configurado)
    if (canNtfy && (loja.ntfy_topic || updated.ntfy_topic)) {
      const notifyLoja = updated.ntfy_topic ? updated : loja;
      sendCustomTenantNtfy({
        loja: notifyLoja,
        title: `Segurança — ${loja.nome}`,
        message: `Credenciais atualizadas pelo proprietário (${callerUser.email}): ${changedLabels.join(", ")}.`,
        tags: "lock,warning",
        priority: "high"
      }).catch(() => {});
    }
  }

  const tokenMeta = maskTokenTail(updated.mp_access_token);
  const hasWebhook = String(updated.mp_webhook_secret || "").trim().length > 0;

  return {
    ok: true,
    changed: changedLabels,
    mp_public_key: canMpOnline ? String(updated.mp_public_key || "") : String(loja.mp_public_key || ""),
    mp_token_configurado: tokenMeta.configured,
    mp_token_final: tokenMeta.tail,
    mp_webhook_configurado: hasWebhook,
    ntfy_topic: String(updated.ntfy_topic || "")
  };
}

async function handleListMembers(cfg, loja, planFeatures, callerUser) {
  assertOwner(loja, callerUser);
  assertFuncionariosPlan(planFeatures);

  const res = await fetch(
    `${cfg.supabaseUrl}/rest/v1/lojas_membros?loja_id=eq.${encodeURIComponent(loja.id)}&select=id,loja_id,user_id,nome,email,papel,pode_editar_produtos,ativo,created_at,updated_at&order=created_at.desc`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(cfg.serviceKey, false)
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw httpError(500, `Erro ao listar equipe (${res.status}): ${txt}`);
  }
  const members = await res.json();
  return { ok: true, members: Array.isArray(members) ? members : [] };
}

async function handleCreateMember(cfg, loja, planFeatures, callerUser, body) {
  assertOwner(loja, callerUser);
  assertFuncionariosPlan(planFeatures);

  const nome = String(body.nome || "").trim().slice(0, 100);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const papel = body.papel === "gerente" ? "gerente" : "operador";
  const podeEditarProdutos = papel === "gerente" ? true : Boolean(body.pode_editar_produtos);

  if (nome.length < 2) {
    throw httpError(400, "Informe o nome completo do funcionário.");
  }
  if (!email.includes("@") || !email.includes(".")) {
    throw httpError(400, "Informe um e-mail válido para o funcionário.");
  }
  if (email === String(callerUser.email || "").trim().toLowerCase()) {
    throw httpError(400, "Use um e-mail diferente do e-mail do proprietário.");
  }
  if (password.length < 6) {
    throw httpError(400, "A senha inicial deve ter no mínimo 6 caracteres.");
  }

  let userId = null;
  let existingAccountLinked = false;

  const createUserRes = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: buildSupabaseHeaders(cfg.serviceKey, true),
    body: JSON.stringify({
      email,
      password,
      email_confirm: true
    })
  });

  if (createUserRes.ok) {
    const createdUser = await createUserRes.json();
    userId = createdUser?.id || createdUser?.user?.id || null;
  } else {
    const existing = await findAuthUserByEmail(cfg, email);
    if (!existing?.id) {
      const errTxt = await createUserRes.text().catch(() => "");
      throw httpError(400, `Não foi possível criar a conta do funcionário: ${errTxt}`);
    }
    // Vincula conta existente SEM sobrescrever a senha do usuario
    userId = existing.id;
    existingAccountLinked = true;
  }

  if (!userId) {
    throw httpError(500, "ID do usuário não retornado pelo servidor de autenticação.");
  }

  const insertRes = await fetch(`${cfg.supabaseUrl}/rest/v1/lojas_membros`, {
    method: "POST",
    headers: buildSupabaseHeaders(cfg.serviceKey, true),
    body: JSON.stringify({
      loja_id: loja.id,
      user_id: userId,
      nome,
      email,
      papel,
      pode_editar_produtos: podeEditarProdutos,
      ativo: true
    })
  });

  if (!insertRes.ok) {
    const errTxt = await insertRes.text().catch(() => "");
    if (insertRes.status === 409 || /duplicate|unique|23505/i.test(errTxt)) {
      throw httpError(409, "Este e-mail já está cadastrado na equipe desta loja.");
    }
    throw httpError(400, `Erro ao vincular funcionário (${insertRes.status}): ${errTxt}`);
  }

  const insertedRows = await insertRes.json();
  const member = Array.isArray(insertedRows) ? insertedRows[0] : insertedRows;
  return { ok: true, member, existingAccountLinked };
}

async function handleUpdateMember(cfg, loja, planFeatures, callerUser, body) {
  assertOwner(loja, callerUser);
  assertFuncionariosPlan(planFeatures);

  const memberId = String(body.memberId || "").trim();
  if (!isValidUuid(memberId)) {
    throw httpError(400, "Identificador do funcionário inválido.");
  }

  const patch = {};
  if (body.nome !== undefined) {
    const nome = String(body.nome || "").trim().slice(0, 100);
    if (nome.length < 2) throw httpError(400, "Nome do funcionário inválido.");
    patch.nome = nome;
  }
  if (body.papel !== undefined) {
    patch.papel = body.papel === "gerente" ? "gerente" : "operador";
    if (patch.papel === "gerente") {
      patch.pode_editar_produtos = true;
    }
  }
  if (body.pode_editar_produtos !== undefined && patch.papel !== "gerente") {
    patch.pode_editar_produtos = Boolean(body.pode_editar_produtos);
  }
  if (body.ativo !== undefined) {
    patch.ativo = Boolean(body.ativo);
  }

  if (Object.keys(patch).length === 0) {
    throw httpError(400, "Nenhuma alteração informada.");
  }

  const res = await fetch(
    `${cfg.supabaseUrl}/rest/v1/lojas_membros?id=eq.${encodeURIComponent(memberId)}&loja_id=eq.${encodeURIComponent(loja.id)}`,
    {
      method: "PATCH",
      headers: buildSupabaseHeaders(cfg.serviceKey, true),
      body: JSON.stringify(patch)
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw httpError(400, `Erro ao atualizar funcionário (${res.status}): ${txt}`);
  }
  const rows = await res.json();
  if (!Array.isArray(rows) || !rows[0]) {
    throw httpError(404, "Funcionário não encontrado nesta loja.");
  }
  return { ok: true, member: rows[0] };
}

async function handleResetMemberPassword(cfg, loja, planFeatures, callerUser, body) {
  assertOwner(loja, callerUser);
  assertFuncionariosPlan(planFeatures);

  const memberId = String(body.memberId || "").trim();
  const newPassword = String(body.newPassword || "");
  if (!isValidUuid(memberId)) {
    throw httpError(400, "Identificador do funcionário inválido.");
  }
  if (newPassword.length < 6) {
    throw httpError(400, "A nova senha deve ter no mínimo 6 caracteres.");
  }

  const mRes = await fetch(
    `${cfg.supabaseUrl}/rest/v1/lojas_membros?id=eq.${encodeURIComponent(memberId)}&loja_id=eq.${encodeURIComponent(loja.id)}&select=id,user_id,nome,email&limit=1`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(cfg.serviceKey, false)
    }
  );
  if (!mRes.ok) throw httpError(500, "Falha ao consultar funcionário.");
  const mRows = await mRes.json();
  const member = Array.isArray(mRows) ? mRows[0] : null;
  if (!member) throw httpError(404, "Funcionário não encontrado nesta loja.");

  // Guarda de seguranca: impede redefinir senha de qualquer conta que possua loja propria
  const ownerCheckRes = await fetch(
    `${cfg.supabaseUrl}/rest/v1/lojas?owner_id=eq.${encodeURIComponent(member.user_id)}&select=id&limit=1`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(cfg.serviceKey, false)
    }
  );
  if (ownerCheckRes.ok) {
    const ownedRows = await ownerCheckRes.json();
    if (Array.isArray(ownedRows) && ownedRows.length > 0) {
      throw httpError(
        403,
        "Não é permitido redefinir senha de uma conta proprietária de loja."
      );
    }
  }

  const authRes = await fetch(
    `${cfg.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(member.user_id)}`,
    {
      method: "PUT",
      headers: buildSupabaseHeaders(cfg.serviceKey, true),
      body: JSON.stringify({ password: newPassword })
    }
  );
  if (!authRes.ok) {
    const txt = await authRes.text().catch(() => "");
    throw httpError(400, `Falha ao redefinir senha (${authRes.status}): ${txt}`);
  }
  return { ok: true };
}

async function handleRemoveMember(cfg, loja, planFeatures, callerUser, body) {
  assertOwner(loja, callerUser);
  assertFuncionariosPlan(planFeatures);

  const memberId = String(body.memberId || "").trim();
  if (!isValidUuid(memberId)) {
    throw httpError(400, "Identificador do funcionário inválido.");
  }

  const res = await fetch(
    `${cfg.supabaseUrl}/rest/v1/lojas_membros?id=eq.${encodeURIComponent(memberId)}&loja_id=eq.${encodeURIComponent(loja.id)}`,
    {
      method: "DELETE",
      headers: buildSupabaseHeaders(cfg.serviceKey, true)
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw httpError(400, `Erro ao remover funcionário (${res.status}): ${txt}`);
  }
  return { ok: true };
}

async function handleNotifyShiftClosed(cfg, loja, planFeatures, callerUser, body) {
  assertFuncionariosPlan(planFeatures);

  const isOwner = String(loja.owner_id) === String(callerUser.id);
  if (!isOwner) {
    const mRes = await fetch(
      `${cfg.supabaseUrl}/rest/v1/lojas_membros?loja_id=eq.${encodeURIComponent(loja.id)}&user_id=eq.${encodeURIComponent(callerUser.id)}&ativo=eq.true&select=id&limit=1`,
      {
        method: "GET",
        headers: buildSupabaseHeaders(cfg.serviceKey, false)
      }
    );
    const mRows = mRes.ok ? await mRes.json() : [];
    if (!Array.isArray(mRows) || mRows.length === 0) {
      throw httpError(403, "Sem permissão para notificar fechamento nesta loja.");
    }
  }

  const fechamentoId = String(body.fechamentoId || "").trim();
  if (!isValidUuid(fechamentoId)) {
    throw httpError(400, "Identificador do fechamento inválido.");
  }

  const fRes = await fetch(
    `${cfg.supabaseUrl}/rest/v1/fechamentos_caixa?id=eq.${encodeURIComponent(fechamentoId)}&loja_id=eq.${encodeURIComponent(loja.id)}&select=*&limit=1`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(cfg.serviceKey, false)
    }
  );
  if (!fRes.ok) throw httpError(500, "Falha ao consultar fechamento.");
  const fRows = await fRes.json();
  const f = Array.isArray(fRows) ? fRows[0] : null;
  if (!f) throw httpError(404, "Fechamento de turno não encontrado.");

  const lines = [
    `Operador: ${f.operador_nome}`,
    `Pedidos válidos: ${Number(f.qtd_pedidos || 0)} (cancelados: ${Number(f.qtd_cancelados || 0)})`,
    `Total sistema: ${formatBRL(f.total_sistema)}`,
    `Dinheiro: informado ${formatBRL(f.dinheiro_informado)} / dif. ${formatBRL(f.diferenca_dinheiro)}`,
    `Maquininha: informado ${formatBRL(f.cartao_informado)} / dif. ${formatBRL(f.diferenca_cartao)}`,
    `MP Online: ${formatBRL(f.total_mp_online_sistema)}`
  ];
  if (f.observacoes) {
    lines.push(`Obs: ${String(f.observacoes).slice(0, 200)}`);
  }

  const pushRes = await sendCustomTenantNtfy({
    loja,
    title: `Turno Fechado — ${loja.nome}`,
    message: lines.join("\n"),
    tags: "moneybag,checkered_flag",
    priority: "default"
  });

  return { ok: true, notified: Boolean(pushRes.sent) };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido. Use POST." });
  }

  const cfg = getSupabaseConfig();
  if (!cfg.supabaseUrl || !cfg.serviceKey) {
    return res.status(500).json({
      error: "SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configurados na Vercel."
    });
  }

  try {
    const callerUser = await requireAuthenticatedUser(req, cfg);
    const body = await parseBody(req);
    const action = String(body.action || "").trim();
    const lojaId = String(body.lojaId || "").trim();

    const { loja, planFeatures } = await getStoreAndPlan(cfg, lojaId);

    switch (action) {
      case "update_credentials":
        return res.status(200).json(await handleUpdateCredentials(cfg, loja, planFeatures, callerUser, body));
      case "list_members":
        return res.status(200).json(await handleListMembers(cfg, loja, planFeatures, callerUser));
      case "create_member":
        return res.status(200).json(await handleCreateMember(cfg, loja, planFeatures, callerUser, body));
      case "update_member":
        return res.status(200).json(await handleUpdateMember(cfg, loja, planFeatures, callerUser, body));
      case "reset_member_password":
        return res.status(200).json(await handleResetMemberPassword(cfg, loja, planFeatures, callerUser, body));
      case "remove_member":
        return res.status(200).json(await handleRemoveMember(cfg, loja, planFeatures, callerUser, body));
      case "notify_shift_closed":
        return res.status(200).json(await handleNotifyShiftClosed(cfg, loja, planFeatures, callerUser, body));
      default:
        return res.status(400).json({ error: "Ação inválida." });
    }
  } catch (err) {
    const status = Number(err.status) || 500;
    return res.status(status).json({ error: err.message || "Erro interno." });
  }
};
