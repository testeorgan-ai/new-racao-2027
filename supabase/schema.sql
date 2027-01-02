-- ============================================================================
-- SCHEMA MULTI-TENANT (SAAS) — PLATAFORMA DE DELIVERY LOCAL & PET SHOP
-- Banco: Supabase (PostgreSQL + Auth + RLS + Storage)
-- ============================================================================
-- Execute este arquivo integralmente no SQL Editor do seu projeto Supabase.
-- Ele cria todas as tabelas isoladas por loja_id, funções auxiliares,
-- view pública segura (sem expor tokens secretos) e políticas de RLS/Storage.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. FUNÇÕES UTILITÁRIAS GERAIS
-- ----------------------------------------------------------------------------

-- Atualiza automaticamente a coluna updated_at em operações de UPDATE
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- Converte texto para UUID sem lançar exceção quando o caminho do Storage for inválido
create or replace function public.try_parse_uuid(p_text text)
returns uuid
language plpgsql
immutable
as $$
begin
  if p_text is null or trim(p_text) = '' then
    return null;
  end if;
  return p_text::uuid;
exception
  when invalid_text_representation then
    return null;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. TABELA DE LOJAS (TENANTS)
-- ----------------------------------------------------------------------------

create table if not exists public.lojas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  slug text not null,
  dominio_customizado text default null,
  nome text not null,
  slogan text not null default 'Tudo para o bem-estar e nutrição do seu pet',
  whatsapp text not null default '',
  instagram text not null default '',
  endereco_texto text not null default '',
  cidade text not null default '',
  horario_funcionamento text not null default '',
  logo_url text not null default '',
  cor_primaria text not null default '#16a34a',
  cor_secundaria text not null default '#f59e0b',
  taxa_entrega_fixa numeric(10, 2) not null default 0 check (taxa_entrega_fixa >= 0),
  modo_taxa_entrega text not null default 'fixa' check (modo_taxa_entrega in ('fixa', 'bairros')),
  pedido_minimo numeric(10, 2) not null default 0 check (pedido_minimo >= 0),
  frete_gratis_acima_de numeric(10, 2) check (frete_gratis_acima_de is null or frete_gratis_acima_de >= 0),
  tempo_estimado_entrega text not null default '30 a 50 min',
  aceita_retirada boolean not null default true,
  aceita_pagamento_na_entrega boolean not null default true,
  mp_public_key text not null default '',
  mp_access_token text not null default '',
  mp_webhook_secret text not null default '',
  ntfy_topic text not null default '',
  aberto boolean not null default true,
  mensagem_fechado text not null default 'No momento estamos fechados. Confira nosso horário e volte em breve!',
  ativo boolean not null default true,
  plano text not null default 'basico' check (plano in ('basico', 'pro', 'enterprise')),
  status_assinatura text not null default 'aguardando_pagamento' check (
    status_assinatura in ('aguardando_pagamento', 'trial', 'ativa', 'vencida', 'suspensa')
  ),
  assinatura_valida_ate date default null,
  notas_internas_saas text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint lojas_slug_unique unique (slug),
  constraint lojas_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint lojas_dominio_format check (
    dominio_customizado is null or dominio_customizado ~ '^[a-z0-9.-]+\.[a-z]{2,}$'
  )
);

create index if not exists idx_lojas_owner_id on public.lojas(owner_id);
create index if not exists idx_lojas_slug_ativo on public.lojas(slug, ativo);
create unique index if not exists idx_lojas_dominio_customizado_unique
  on public.lojas (lower(trim(dominio_customizado)))
  where dominio_customizado is not null and trim(dominio_customizado) <> '';

drop trigger if exists trg_lojas_updated_at on public.lojas;
create trigger trg_lojas_updated_at
  before update on public.lojas
  for each row execute function public.set_updated_at();

create or replace function public.enforce_lojas_prepaid_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_permitir_cadastro boolean := true;
  v_dias_trial integer := 0;
  v_plano_trial text := 'pro';
  v_is_first_store boolean := false;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'authenticated' then
    select
      coalesce(sc.permitir_auto_cadastro, true),
      coalesce(sc.dias_teste_gratis, 0),
      coalesce(sc.plano_teste_gratis, 'pro')
    into v_permitir_cadastro, v_dias_trial, v_plano_trial
    from public.saas_config sc
    where sc.id = 1;

    if not coalesce(v_permitir_cadastro, true) then
      raise exception 'Novos cadastros de loja estão temporariamente pausados. Fale com o suporte.';
    end if;

    if v_plano_trial not in ('basico', 'pro', 'enterprise') then
      v_plano_trial := 'pro';
    end if;

    v_is_first_store := not exists (
      select 1
      from public.lojas l
      where l.owner_id = new.owner_id
    );

    if coalesce(v_dias_trial, 0) > 0 and v_is_first_store then
      new.ativo := true;
      new.status_assinatura := 'trial';
      new.plano := v_plano_trial;
      new.assinatura_valida_ate := (timezone('America/Sao_Paulo', now()))::date + v_dias_trial;
      new.notas_internas_saas := '';
    else
      new.ativo := false;
      new.status_assinatura := 'aguardando_pagamento';
      new.plano := 'basico';
      new.assinatura_valida_ate := null;
      new.notas_internas_saas := '';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_lojas_enforce_prepaid_insert on public.lojas;
create trigger trg_lojas_enforce_prepaid_insert
  before insert on public.lojas
  for each row execute function public.enforce_lojas_prepaid_insert();

create or replace function public.protect_lojas_saas_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_permite_dominio boolean := false;
  v_permite_mp boolean := false;
  v_permite_ntfy boolean := false;
  v_permite_bairros boolean := false;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'authenticated' then
    new.plano := old.plano;
    new.assinatura_valida_ate := old.assinatura_valida_ate;
    new.notas_internas_saas := old.notas_internas_saas;
    new.ativo := old.ativo;
    new.status_assinatura := old.status_assinatura;

    select
      coalesce(p.permite_dominio_proprio, false),
      coalesce(p.permite_mp_online, false),
      coalesce(p.permite_ntfy, false),
      coalesce(p.permite_taxa_bairros, false)
    into v_permite_dominio, v_permite_mp, v_permite_ntfy, v_permite_bairros
    from public.planos_saas p
    where p.codigo = old.plano;

    if not coalesce(v_permite_dominio, false) then
      new.dominio_customizado := old.dominio_customizado;
    end if;

    if not coalesce(v_permite_mp, false) then
      new.mp_public_key := old.mp_public_key;
      new.mp_access_token := old.mp_access_token;
      new.mp_webhook_secret := old.mp_webhook_secret;
    end if;

    if not coalesce(v_permite_ntfy, false) then
      new.ntfy_topic := old.ntfy_topic;
    end if;

    if not coalesce(v_permite_bairros, false) then
      new.modo_taxa_entrega := 'fixa';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_lojas_protect_saas_fields on public.lojas;
create trigger trg_lojas_protect_saas_fields
  before update on public.lojas
  for each row execute function public.protect_lojas_saas_fields();

-- ----------------------------------------------------------------------------
-- 3. FUNÇÕES DE SEGURANÇA (SECURITY DEFINER PARA RLS SEM VAZAR TABELA LOJAS)
-- ----------------------------------------------------------------------------

-- Verifica se o usuário autenticado é dono da loja informada
create or replace function public.user_owns_loja(p_loja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.lojas l
    where l.id = p_loja_id
      and l.owner_id = auth.uid()
  );
$$;

-- Verifica se a loja está ativa (permite políticas públicas em categorias/produtos
-- mesmo com acesso direto à tabela public.lojas revogado para anon)
create or replace function public.is_loja_ativa(p_loja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.lojas l
    where l.id = p_loja_id
      and l.ativo = true
      and (
        l.assinatura_valida_ate is null
        or l.assinatura_valida_ate >= (timezone('America/Sao_Paulo', now()))::date
      )
  );
$$;

revoke all on function public.user_owns_loja(uuid) from public;
grant execute on function public.user_owns_loja(uuid) to authenticated;

revoke all on function public.is_loja_ativa(uuid) from public;
grant execute on function public.is_loja_ativa(uuid) to anon, authenticated;

create or replace function public.loja_permite_cupons(p_loja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.lojas l
    join public.planos_saas p on p.codigo = l.plano
    where l.id = p_loja_id
      and coalesce(p.permite_cupons, false) = true
  );
$$;

revoke all on function public.loja_permite_cupons(uuid) from public;
grant execute on function public.loja_permite_cupons(uuid) to authenticated;

create or replace function public.loja_permite_bairros(p_loja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.lojas l
    join public.planos_saas p on p.codigo = l.plano
    where l.id = p_loja_id
      and coalesce(p.permite_taxa_bairros, false) = true
  );
$$;

revoke all on function public.loja_permite_bairros(uuid) from public;
grant execute on function public.loja_permite_bairros(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3.5 TABELA DE PLANOS SAAS (CRIADA ANTES DA VIEW lojas_publicas)
-- ----------------------------------------------------------------------------

create table if not exists public.planos_saas (
  codigo text primary key check (codigo in ('basico', 'pro', 'enterprise')),
  nome text not null,
  descricao text not null default '',
  preco_mensal numeric(10, 2) not null check (preco_mensal > 0),
  dias_ciclo integer not null default 30 check (dias_ciclo > 0),
  limite_produtos integer check (limite_produtos is null or limite_produtos > 0),
  permite_dominio_proprio boolean not null default false,
  permite_mp_online boolean not null default false,
  permite_ntfy boolean not null default false,
  permite_cupons boolean not null default false,
  permite_recompra_notif boolean not null default false,
  suporte_24h_prioritario boolean not null default false,
  permite_taxa_bairros boolean not null default false,
  permite_funcionarios boolean not null default false,
  destaque boolean not null default false,
  beneficios jsonb not null default '[]'::jsonb,
  ativo boolean not null default true,
  ordem integer not null default 0,
  updated_at timestamptz not null default timezone('utc', now())
);

insert into public.planos_saas (
  codigo, nome, descricao, preco_mensal, dias_ciclo, limite_produtos,
  permite_dominio_proprio, permite_mp_online, permite_ntfy,
  permite_cupons, permite_recompra_notif, suporte_24h_prioritario,
  permite_taxa_bairros, permite_funcionarios, destaque, beneficios, ativo, ordem
)
values
  (
    'basico',
    'Plano Básico',
    'Ideal para começar sua casa de ração com vitrine online e motoboy.',
    49.90,
    30,
    50,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    '["Até 50 produtos cadastrados", "Login do cliente + Histórico de pedidos", "Sinalizador de pedidos ao vivo no painel", "Pagamento na Entrega (Dinheiro / Maquininha)"]'::jsonb,
    true,
    1
  ),
  (
    'pro',
    'Plano Pro',
    'Produtos ilimitados, domínio próprio, MP Online, taxas por bairro e cupons.',
    89.90,
    30,
    null,
    true,
    true,
    false,
    true,
    false,
    false,
    true,
    true,
    true,
    '["Produtos ilimitados", "Domínio próprio (sualoja.com.br)", "Pagamento online via Mercado Pago (cartão; Pix conforme conta do lojista)", "Taxa de entrega configurável e cupons", "Login de funcionários + Fechamento de turno/caixa"]'::jsonb,
    true,
    2
  ),
  (
    'enterprise',
    'Plano Enterprise',
    'Notificações no app, lembrete automático de recompra e suporte 24h prioritário.',
    149.90,
    30,
    null,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    false,
    '["Tudo do Plano Pro sem limites", "Notificações push de pedidos no App (ntfy)", "Lembrete automático de recompra (Push + Radar WhatsApp)", "Suporte 24h com Prioridade máxima"]'::jsonb,
    true,
    3
  )
on conflict (codigo) do nothing;

drop trigger if exists trg_planos_saas_updated_at on public.planos_saas;
create trigger trg_planos_saas_updated_at
  before update on public.planos_saas
  for each row execute function public.set_updated_at();

alter table public.planos_saas enable row level security;

grant select on public.planos_saas to anon, authenticated;
revoke insert, update, delete on public.planos_saas from anon, authenticated;

drop policy if exists "planos_saas_public_select" on public.planos_saas;
create policy "planos_saas_public_select"
  on public.planos_saas for select
  to anon, authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- 4. VIEW PÚBLICA DE LOJAS (NUNCA EXPÕE mp_access_token, mp_webhook_secret OU ntfy_topic)
-- ----------------------------------------------------------------------------

drop view if exists public.lojas_publicas;
create view public.lojas_publicas
with (security_invoker = false)
as
select
  l.id,
  l.slug,
  case
    when coalesce(p.permite_dominio_proprio, false) then l.dominio_customizado
    else null
  end as dominio_customizado,
  l.nome,
  l.slogan,
  l.whatsapp,
  l.instagram,
  l.endereco_texto,
  l.cidade,
  l.horario_funcionamento,
  l.logo_url,
  l.cor_primaria,
  l.cor_secundaria,
  l.taxa_entrega_fixa,
  l.pedido_minimo,
  l.frete_gratis_acima_de,
  l.tempo_estimado_entrega,
  l.aceita_retirada,
  l.aceita_pagamento_na_entrega,
  case
    when coalesce(p.permite_mp_online, false) then l.mp_public_key
    else ''
  end as mp_public_key,
  (
    coalesce(p.permite_mp_online, false)
    and coalesce(length(trim(l.mp_access_token)), 0) > 10
    and coalesce(length(trim(l.mp_public_key)), 0) > 10
  ) as aceita_pagamento_online,
  coalesce(p.permite_cupons, false) as aceita_cupons,
  coalesce(p.permite_recompra_notif, false) as aceita_notificacao_recompra,
  coalesce(p.permite_taxa_bairros, false) as aceita_taxa_bairros,
  case
    when coalesce(p.permite_taxa_bairros, false) then coalesce(l.modo_taxa_entrega, 'fixa')
    else 'fixa'
  end as modo_taxa_entrega,
  l.aberto,
  l.mensagem_fechado,
  l.ativo,
  l.created_at
from public.lojas l
left join public.planos_saas p on p.codigo = l.plano
where l.ativo = true
  and (
    l.assinatura_valida_ate is null
    or l.assinatura_valida_ate >= (timezone('America/Sao_Paulo', now()))::date
  );

grant select on public.lojas_publicas to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. TABELAS DE NEGÓCIO ISOLADAS POR loja_id
-- ----------------------------------------------------------------------------

create table if not exists public.categorias (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  nome text not null,
  slug text not null,
  ordem integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint categorias_loja_slug_unique unique (loja_id, slug)
);

create index if not exists idx_categorias_loja_id on public.categorias(loja_id, ordem);

drop trigger if exists trg_categorias_updated_at on public.categorias;
create trigger trg_categorias_updated_at
  before update on public.categorias
  for each row execute function public.set_updated_at();

create table if not exists public.produtos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  categoria_id uuid references public.categorias(id) on delete set null,
  categoria text not null default 'Geral',
  nome text not null,
  descricao text not null default '',
  preco numeric(10, 2) not null default 0 check (preco >= 0),
  preco_promocional numeric(10, 2) check (preco_promocional is null or preco_promocional >= 0),
  estoque integer not null default 0 check (estoque >= 0),
  imagem_url text not null default '',
  imagens_galeria jsonb not null default '[]'::jsonb,
  -- Ex: [{"label": "1kg", "preco": 24.90, "estoque": 15}, {"label": "Granel (kg)", "preco": 19.90, "estoque": 40}]
  variacoes jsonb not null default '[]'::jsonb,
  -- Ex: {"especie": "Cães", "idade_pet": "Adulto", "porte": "Médio/Grande", "sabor": "Carne & Arroz", "marca": "Premier"}
  atributos jsonb not null default '{}'::jsonb,
  dias_recompra integer default null check (dias_recompra is null or dias_recompra > 0),
  destaque boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_produtos_loja_id on public.produtos(loja_id, ativo);
create index if not exists idx_produtos_loja_categoria on public.produtos(loja_id, categoria);
create index if not exists idx_produtos_atributos_gin on public.produtos using gin (atributos);

drop trigger if exists trg_produtos_updated_at on public.produtos;
create trigger trg_produtos_updated_at
  before update on public.produtos
  for each row execute function public.set_updated_at();

create or replace function public.enforce_produtos_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limite integer;
  v_atual integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'authenticated' then
    select p.limite_produtos
      into v_limite
      from public.lojas l
      join public.planos_saas p on p.codigo = l.plano
     where l.id = new.loja_id;

    if v_limite is not null then
      select count(*)
        into v_atual
        from public.produtos pr
       where pr.loja_id = new.loja_id;

      if v_atual >= v_limite then
        raise exception 'Limite de % produtos do seu plano atingido. Faça upgrade para cadastrar mais itens.', v_limite;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_produtos_enforce_plan_limit on public.produtos;
create trigger trg_produtos_enforce_plan_limit
  before insert on public.produtos
  for each row execute function public.enforce_produtos_plan_limit();

create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  cliente_user_id uuid references auth.users(id) on delete set null,
  protocolo text not null,
  cliente_nome text not null,
  cliente_cpf text not null default '',
  cliente_whatsapp text not null,
  cliente_email text not null default '',
  tipo_entrega text not null default 'entrega' check (tipo_entrega in ('entrega', 'retirada')),
  -- Ex: {"rua": "...", "numero": "...", "bairro": "...", "complemento": "...", "referencia": "..."}
  endereco_entrega jsonb not null default '{}'::jsonb,
  taxa_entrega numeric(10, 2) not null default 0 check (taxa_entrega >= 0),
  cupom_codigo text not null default '',
  desconto numeric(10, 2) not null default 0 check (desconto >= 0),
  subtotal numeric(10, 2) not null default 0 check (subtotal >= 0),
  total numeric(10, 2) not null default 0 check (total >= 0),
  forma_pagamento text not null default 'mp_online' check (forma_pagamento in ('mp_online', 'dinheiro_entrega', 'cartao_entrega')),
  troco_para numeric(10, 2) check (troco_para is null or troco_para >= 0),
  observacoes text not null default '',
  proxima_recompra_em date default null,
  lembrete_recompra_enviado_em timestamptz default null,
  status text not null default 'pendente' check (
    status in (
      'pendente',
      'aguardando_preparo',
      'pago',
      'em_preparo',
      'saiu_entrega',
      'entregue',
      'cancelado'
    )
  ),
  mp_payment_id text,
  mp_status text,
  itens_resumo jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint pedidos_loja_protocolo_unique unique (loja_id, protocolo)
);

create index if not exists idx_pedidos_loja_created on public.pedidos(loja_id, created_at desc);
create index if not exists idx_pedidos_cliente_user_id on public.pedidos(loja_id, cliente_user_id, created_at desc);
create index if not exists idx_pedidos_proxima_recompra on public.pedidos(loja_id, proxima_recompra_em) where proxima_recompra_em is not null;
create index if not exists idx_pedidos_protocolo on public.pedidos(protocolo);
create index if not exists idx_pedidos_mp_payment_id on public.pedidos(mp_payment_id);

drop trigger if exists trg_pedidos_updated_at on public.pedidos;
create trigger trg_pedidos_updated_at
  before update on public.pedidos
  for each row execute function public.set_updated_at();

create table if not exists public.itens_pedido (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  produto_id uuid references public.produtos(id) on delete set null,
  produto_nome text not null,
  variacao_label text not null default '',
  quantidade integer not null default 1 check (quantidade > 0),
  preco_unitario numeric(10, 2) not null default 0 check (preco_unitario >= 0),
  subtotal numeric(10, 2) not null default 0 check (subtotal >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_itens_pedido_pedido_id on public.itens_pedido(pedido_id);
create index if not exists idx_itens_pedido_loja_id on public.itens_pedido(loja_id);

-- ----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (RLS) E PERMISSÕES
-- ----------------------------------------------------------------------------

alter table public.lojas enable row level security;
alter table public.categorias enable row level security;
alter table public.produtos enable row level security;
alter table public.pedidos enable row level security;
alter table public.itens_pedido enable row level security;

-- Bloqueia acesso direto à tabela lojas para anônimos (protege mp_access_token e secrets)
revoke all on public.lojas from anon;
grant select, insert, update, delete on public.lojas to authenticated;

grant select on public.categorias to anon, authenticated;
grant insert, update, delete on public.categorias to authenticated;

grant select on public.produtos to anon, authenticated;
grant insert, update, delete on public.produtos to authenticated;

-- Pedidos e itens são gravados e consultados publicamente apenas via API serverless (/api/* com service_role)
revoke all on public.pedidos from anon;
revoke all on public.itens_pedido from anon;
grant select, insert, update, delete on public.pedidos to authenticated;
grant select, insert, update, delete on public.itens_pedido to authenticated;

-- Políticas de LOJAS (somente o dono autenticado acessa/altera sua própria linha)
drop policy if exists "lojas_owner_select" on public.lojas;
create policy "lojas_owner_select"
  on public.lojas for select
  to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "lojas_owner_insert" on public.lojas;
create policy "lojas_owner_insert"
  on public.lojas for insert
  to authenticated
  with check (auth.uid() = owner_id);

drop policy if exists "lojas_owner_update" on public.lojas;
create policy "lojas_owner_update"
  on public.lojas for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "lojas_owner_delete" on public.lojas;
create policy "lojas_owner_delete"
  on public.lojas for delete
  to authenticated
  using (auth.uid() = owner_id);

-- Políticas de CATEGORIAS
drop policy if exists "categorias_public_select" on public.categorias;
create policy "categorias_public_select"
  on public.categorias for select
  to anon, authenticated
  using (ativo = true and public.is_loja_ativa(loja_id));

drop policy if exists "categorias_owner_all" on public.categorias;
create policy "categorias_owner_all"
  on public.categorias for all
  to authenticated
  using (public.user_owns_loja(loja_id))
  with check (public.user_owns_loja(loja_id));

-- Políticas de PRODUTOS
drop policy if exists "produtos_public_select" on public.produtos;
create policy "produtos_public_select"
  on public.produtos for select
  to anon, authenticated
  using (ativo = true and public.is_loja_ativa(loja_id));

drop policy if exists "produtos_owner_all" on public.produtos;
create policy "produtos_owner_all"
  on public.produtos for all
  to authenticated
  using (public.user_owns_loja(loja_id))
  with check (public.user_owns_loja(loja_id));

-- Políticas de PEDIDOS (dono da loja gerencia; cliente autenticado consulta apenas seus próprios pedidos)
drop policy if exists "pedidos_owner_all" on public.pedidos;
create policy "pedidos_owner_all"
  on public.pedidos for all
  to authenticated
  using (public.user_owns_loja(loja_id))
  with check (public.user_owns_loja(loja_id));

drop policy if exists "pedidos_customer_select" on public.pedidos;
create policy "pedidos_customer_select"
  on public.pedidos for select
  to authenticated
  using (auth.uid() = cliente_user_id);

-- Cupons de desconto por loja (Pro e Enterprise)
create table if not exists public.cupons_desconto (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  codigo text not null,
  tipo text not null default 'percentual' check (tipo in ('percentual', 'valor_fixo')),
  valor numeric(10, 2) not null check (valor > 0),
  valor_minimo numeric(10, 2) not null default 0 check (valor_minimo >= 0),
  limite_usos integer check (limite_usos is null or limite_usos > 0),
  usos_atuais integer not null default 0 check (usos_atuais >= 0),
  valido_ate date default null,
  ativo boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint cupons_loja_codigo_unique unique (loja_id, codigo)
);

create index if not exists idx_cupons_loja_id on public.cupons_desconto(loja_id, ativo);

drop trigger if exists trg_cupons_desconto_updated_at on public.cupons_desconto;
create trigger trg_cupons_desconto_updated_at
  before update on public.cupons_desconto
  for each row execute function public.set_updated_at();

alter table public.cupons_desconto enable row level security;

revoke all on public.cupons_desconto from anon;
grant select, insert, update, delete on public.cupons_desconto to authenticated;

drop policy if exists "cupons_owner_select" on public.cupons_desconto;
create policy "cupons_owner_select"
  on public.cupons_desconto for select
  to authenticated
  using (public.user_owns_loja(loja_id));

drop policy if exists "cupons_owner_write" on public.cupons_desconto;
create policy "cupons_owner_write"
  on public.cupons_desconto for all
  to authenticated
  using (public.user_owns_loja(loja_id) and public.loja_permite_cupons(loja_id))
  with check (public.user_owns_loja(loja_id) and public.loja_permite_cupons(loja_id));

-- Inscrições Web Push para Lembrete de Recompra (Enterprise)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  cliente_user_id uuid references auth.users(id) on delete set null,
  cliente_whatsapp text not null default '',
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  ativo boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint push_subs_loja_endpoint_unique unique (loja_id, endpoint)
);

create index if not exists idx_push_subs_loja_id on public.push_subscriptions(loja_id, ativo);

drop trigger if exists trg_push_subs_updated_at on public.push_subscriptions;
create trigger trg_push_subs_updated_at
  before update on public.push_subscriptions
  for each row execute function public.set_updated_at();

alter table public.push_subscriptions enable row level security;

revoke all on public.push_subscriptions from anon;
revoke insert, update, delete on public.push_subscriptions from authenticated;
grant select on public.push_subscriptions to authenticated;

drop policy if exists "push_subs_select_owner_or_customer" on public.push_subscriptions;
create policy "push_subs_select_owner_or_customer"
  on public.push_subscriptions for select
  to authenticated
  using (public.user_owns_loja(loja_id) or auth.uid() = cliente_user_id);

-- Políticas de ITENS_PEDIDO
drop policy if exists "itens_pedido_owner_all" on public.itens_pedido;
create policy "itens_pedido_owner_all"
  on public.itens_pedido for all
  to authenticated
  using (public.user_owns_loja(loja_id))
  with check (public.user_owns_loja(loja_id));

-- ----------------------------------------------------------------------------
-- 7. STORAGE BUCKET PARA IMAGENS E LOGOS (ISOLADO POR pasta <loja_id>/)
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

drop policy if exists "product_images_public_read" on storage.objects;
create policy "product_images_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'product-images');

drop policy if exists "product_images_owner_insert" on storage.objects;
create policy "product_images_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and public.user_owns_loja(public.try_parse_uuid((storage.foldername(name))[1]))
  );

drop policy if exists "product_images_owner_update" on storage.objects;
create policy "product_images_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and public.user_owns_loja(public.try_parse_uuid((storage.foldername(name))[1]))
  )
  with check (
    bucket_id = 'product-images'
    and public.user_owns_loja(public.try_parse_uuid((storage.foldername(name))[1]))
  );

drop policy if exists "product_images_owner_delete" on storage.objects;
create policy "product_images_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and public.user_owns_loja(public.try_parse_uuid((storage.foldername(name))[1]))
  );

-- ----------------------------------------------------------------------------
-- 8. CONFIGURAÇÃO GLOBAL DO SAAS (PAINEL SUPER ADMIN / DEV)
-- ----------------------------------------------------------------------------

create table if not exists public.saas_config (
  id integer primary key default 1 check (id = 1),
  permitir_auto_cadastro boolean not null default true,
  manutencao_global boolean not null default false,
  dias_teste_gratis integer not null default 7 check (dias_teste_gratis >= 0 and dias_teste_gratis <= 90),
  plano_teste_gratis text not null default 'pro' check (plano_teste_gratis in ('basico', 'pro', 'enterprise')),
  mensagem_manutencao text not null default 'Plataforma em manutenção programada. Voltamos em instantes!',
  aviso_global_lojistas text not null default '',
  whatsapp_suporte_saas text not null default '',
  updated_at timestamptz not null default timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 8.5 TAXAS DE ENTREGA POR BAIRRO (EXCLUSIVO PRO E ENTERPRISE)
-- ----------------------------------------------------------------------------

create table if not exists public.bairros_entrega (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  nome text not null,
  taxa numeric(10, 2) not null default 0 check (taxa >= 0),
  frete_gratis_acima numeric(10, 2) check (frete_gratis_acima is null or frete_gratis_acima >= 0),
  tempo_estimado text not null default '',
  ativo boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

do $$
declare
  pol record;
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'bairros_entrega'
      and column_name = 'loja_id'
  ) then
    delete from public.bairros_entrega;

    drop index if exists public.idx_bairros_entrega_unique_cidade_bairro;
    drop index if exists public.idx_bairros_entrega_ativo_ordem;

    if exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'bairros_entrega'
        and column_name = 'bairro'
    ) and not exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'bairros_entrega'
        and column_name = 'nome'
    ) then
      alter table public.bairros_entrega rename column bairro to nome;
    end if;

    alter table public.bairros_entrega drop column if exists cidade;
    alter table public.bairros_entrega add column if not exists nome text not null default '';
    alter table public.bairros_entrega
      add column loja_id uuid not null references public.lojas(id) on delete cascade;
  end if;

  for pol in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'bairros_entrega'
  loop
    execute format('drop policy if exists %I on public.bairros_entrega;', pol.policyname);
  end loop;
end
$$;

create index if not exists idx_bairros_entrega_loja
  on public.bairros_entrega(loja_id, ativo, nome);

drop trigger if exists trg_bairros_entrega_updated_at on public.bairros_entrega;
create trigger trg_bairros_entrega_updated_at
  before update on public.bairros_entrega
  for each row execute function public.set_updated_at();

alter table public.bairros_entrega enable row level security;

grant select on public.bairros_entrega to anon, authenticated;
grant insert, update, delete on public.bairros_entrega to authenticated;

create policy "bairros_public_select"
  on public.bairros_entrega for select
  to anon, authenticated
  using (ativo = true and public.is_loja_ativa(loja_id));

create policy "bairros_owner_select"
  on public.bairros_entrega for select
  to authenticated
  using (public.user_owns_loja(loja_id));

create policy "bairros_owner_insert"
  on public.bairros_entrega for insert
  to authenticated
  with check (public.user_owns_loja(loja_id) and public.loja_permite_bairros(loja_id));

create policy "bairros_owner_update"
  on public.bairros_entrega for update
  to authenticated
  using (public.user_owns_loja(loja_id) and public.loja_permite_bairros(loja_id))
  with check (public.user_owns_loja(loja_id) and public.loja_permite_bairros(loja_id));

create policy "bairros_owner_delete"
  on public.bairros_entrega for delete
  to authenticated
  using (public.user_owns_loja(loja_id) and public.loja_permite_bairros(loja_id));

insert into public.saas_config (id)
values (1)
on conflict (id) do nothing;

drop trigger if exists trg_saas_config_updated_at on public.saas_config;
create trigger trg_saas_config_updated_at
  before update on public.saas_config
  for each row execute function public.set_updated_at();

alter table public.saas_config enable row level security;

grant select on public.saas_config to anon, authenticated;
revoke insert, update, delete on public.saas_config from anon, authenticated;

drop policy if exists "saas_config_public_select" on public.saas_config;
create policy "saas_config_public_select"
  on public.saas_config for select
  to anon, authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- 9. PAGAMENTOS DE ASSINATURA DO SAAS (PRÉ-PAGO MERCADO PAGO)
-- ----------------------------------------------------------------------------

create table if not exists public.assinaturas_pagamentos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  plano_codigo text not null references public.planos_saas(codigo),
  plano_nome text not null,
  valor numeric(10, 2) not null check (valor > 0),
  dias_ciclo integer not null default 30 check (dias_ciclo > 0),
  periodo text not null default 'mensal' check (periodo in ('mensal', 'anual')),
  status text not null default 'pendente' check (status in ('pendente', 'pago', 'cancelado', 'expirado')),
  mp_preference_id text,
  mp_payment_id text,
  mp_status text,
  checkout_url text,
  pago_em timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_assinaturas_loja_created
  on public.assinaturas_pagamentos(loja_id, created_at desc);
create index if not exists idx_assinaturas_mp_payment_id
  on public.assinaturas_pagamentos(mp_payment_id);

drop trigger if exists trg_assinaturas_pagamentos_updated_at on public.assinaturas_pagamentos;
create trigger trg_assinaturas_pagamentos_updated_at
  before update on public.assinaturas_pagamentos
  for each row execute function public.set_updated_at();

alter table public.assinaturas_pagamentos enable row level security;

revoke all on public.assinaturas_pagamentos from anon;
revoke insert, update, delete on public.assinaturas_pagamentos from authenticated;
grant select on public.assinaturas_pagamentos to authenticated;

drop policy if exists "assinaturas_owner_select" on public.assinaturas_pagamentos;
create policy "assinaturas_owner_select"
  on public.assinaturas_pagamentos for select
  to authenticated
  using (public.user_owns_loja(loja_id));

-- ----------------------------------------------------------------------------
-- 10. CREDENCIAIS WRITE-ONLY, FUNCIONARIOS (PRO+) E FECHAMENTO DE CAIXA
-- ----------------------------------------------------------------------------

create table if not exists public.lojas_membros (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  email text not null,
  papel text not null default 'operador' check (papel in ('operador', 'gerente')),
  pode_editar_produtos boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint lojas_membros_loja_user_unique unique (loja_id, user_id)
);

create index if not exists idx_lojas_membros_loja_ativo
  on public.lojas_membros(loja_id, ativo);
create index if not exists idx_lojas_membros_user_ativo
  on public.lojas_membros(user_id, ativo);

drop trigger if exists trg_lojas_membros_updated_at on public.lojas_membros;
create trigger trg_lojas_membros_updated_at
  before update on public.lojas_membros
  for each row execute function public.set_updated_at();

create table if not exists public.fechamentos_caixa (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  operador_user_id uuid references auth.users(id) on delete set null,
  operador_nome text not null,
  aberto_em timestamptz not null,
  fechado_em timestamptz not null default timezone('utc', now()),
  qtd_pedidos integer not null default 0 check (qtd_pedidos >= 0),
  qtd_cancelados integer not null default 0 check (qtd_cancelados >= 0),
  total_dinheiro_sistema numeric(10, 2) not null default 0,
  total_cartao_entrega_sistema numeric(10, 2) not null default 0,
  total_mp_online_sistema numeric(10, 2) not null default 0,
  total_taxas_entrega numeric(10, 2) not null default 0,
  total_sistema numeric(10, 2) not null default 0,
  dinheiro_informado numeric(10, 2) not null default 0,
  cartao_informado numeric(10, 2) not null default 0,
  diferenca_dinheiro numeric(10, 2) not null default 0,
  diferenca_cartao numeric(10, 2) not null default 0,
  observacoes text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_fechamentos_caixa_loja_fechado
  on public.fechamentos_caixa(loja_id, fechado_em desc);

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.loja_permite_funcionarios(p_loja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.lojas l
    join public.planos_saas p on p.codigo = l.plano
    where l.id = p_loja_id
      and coalesce(p.permite_funcionarios, false) = true
      and (
        l.owner_id = (select auth.uid())
        or exists (
          select 1
          from public.lojas_membros m
          where m.loja_id = l.id
            and m.user_id = (select auth.uid())
            and m.ativo = true
        )
      )
  );
$$;

create or replace function private.user_can_operate_loja(p_loja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.lojas l
    where l.id = p_loja_id
      and l.owner_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.lojas_membros m
    join public.lojas l on l.id = m.loja_id
    join public.planos_saas p on p.codigo = l.plano
    where m.loja_id = p_loja_id
      and m.user_id = (select auth.uid())
      and m.ativo = true
      and coalesce(p.permite_funcionarios, false) = true
  );
$$;

create or replace function private.user_can_edit_products(p_loja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.lojas l
    where l.id = p_loja_id
      and l.owner_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.lojas_membros m
    join public.lojas l on l.id = m.loja_id
    join public.planos_saas p on p.codigo = l.plano
    where m.loja_id = p_loja_id
      and m.user_id = (select auth.uid())
      and m.ativo = true
      and coalesce(p.permite_funcionarios, false) = true
      and (m.papel = 'gerente' or m.pode_editar_produtos = true)
  );
$$;

create or replace function private.user_is_loja_gerente(p_loja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.lojas l
    where l.id = p_loja_id
      and l.owner_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.lojas_membros m
    join public.lojas l on l.id = m.loja_id
    join public.planos_saas p on p.codigo = l.plano
    where m.loja_id = p_loja_id
      and m.user_id = (select auth.uid())
      and m.ativo = true
      and m.papel = 'gerente'
      and coalesce(p.permite_funcionarios, false) = true
  );
$$;

revoke all on function private.loja_permite_funcionarios(uuid) from public, anon;
revoke all on function private.user_can_operate_loja(uuid) from public, anon;
revoke all on function private.user_can_edit_products(uuid) from public, anon;
revoke all on function private.user_is_loja_gerente(uuid) from public, anon;

grant execute on function private.loja_permite_funcionarios(uuid) to authenticated;
grant execute on function private.user_can_operate_loja(uuid) to authenticated;
grant execute on function private.user_can_edit_products(uuid) to authenticated;
grant execute on function private.user_is_loja_gerente(uuid) to authenticated;

drop view if exists public.lojas_painel;
create view public.lojas_painel
with (security_invoker = false)
as
select
  l.id,
  l.owner_id,
  l.slug,
  l.dominio_customizado,
  l.nome,
  l.slogan,
  l.whatsapp,
  l.instagram,
  l.endereco_texto,
  l.cidade,
  l.horario_funcionamento,
  l.logo_url,
  l.cor_primaria,
  l.cor_secundaria,
  l.taxa_entrega_fixa,
  l.pedido_minimo,
  l.frete_gratis_acima_de,
  l.tempo_estimado_entrega,
  l.aceita_retirada,
  l.aceita_pagamento_na_entrega,
  l.modo_taxa_entrega,
  case when l.owner_id = (select auth.uid()) then l.mp_public_key else '' end as mp_public_key,
  (coalesce(length(trim(l.mp_access_token)), 0) > 10) as mp_token_configurado,
  case
    when l.owner_id = (select auth.uid()) and coalesce(length(trim(l.mp_access_token)), 0) > 10
      then right(trim(l.mp_access_token), 4)
    else ''
  end as mp_token_final,
  (coalesce(length(trim(l.mp_webhook_secret)), 0) > 0) as mp_webhook_configurado,
  case when l.owner_id = (select auth.uid()) then l.ntfy_topic else '' end as ntfy_topic,
  l.aberto,
  l.mensagem_fechado,
  l.ativo,
  l.plano,
  l.status_assinatura,
  l.assinatura_valida_ate,
  l.created_at,
  l.updated_at,
  case
    when l.owner_id = (select auth.uid()) then 'owner'
    else coalesce(m.papel, 'operador')
  end as meu_papel,
  case
    when l.owner_id = (select auth.uid()) then true
    else coalesce(m.papel = 'gerente' or m.pode_editar_produtos, false)
  end as pode_editar_produtos,
  case
    when l.owner_id = (select auth.uid()) then ''
    else coalesce(m.nome, '')
  end as meu_nome_membro
from public.lojas l
left join public.lojas_membros m
  on m.loja_id = l.id
  and m.user_id = (select auth.uid())
  and m.ativo = true
left join public.planos_saas p
  on p.codigo = l.plano
where l.owner_id = (select auth.uid())
   or (m.id is not null and coalesce(p.permite_funcionarios, false) = true);

revoke all on public.lojas_painel from anon;
grant select on public.lojas_painel to authenticated;

alter table public.lojas_membros enable row level security;
revoke all on public.lojas_membros from anon;
revoke insert, update, delete on public.lojas_membros from authenticated;
grant select on public.lojas_membros to authenticated;

drop policy if exists "lojas_membros_select" on public.lojas_membros;
create policy "lojas_membros_select"
  on public.lojas_membros for select
  to authenticated
  using (public.user_owns_loja(loja_id) or user_id = (select auth.uid()));

alter table public.fechamentos_caixa enable row level security;
revoke all on public.fechamentos_caixa from anon;
revoke update, delete on public.fechamentos_caixa from authenticated;
grant select, insert on public.fechamentos_caixa to authenticated;

drop policy if exists "fechamentos_caixa_select" on public.fechamentos_caixa;
create policy "fechamentos_caixa_select"
  on public.fechamentos_caixa for select
  to authenticated
  using (
    public.user_owns_loja(loja_id)
    or (
      (select private.user_can_operate_loja(loja_id))
      and fechamentos_caixa.fechado_em >= timezone('America/Sao_Paulo', now())::date
    )
  );

drop policy if exists "fechamentos_caixa_insert" on public.fechamentos_caixa;
create policy "fechamentos_caixa_insert"
  on public.fechamentos_caixa for insert
  to authenticated
  with check (
    (select private.user_can_operate_loja(loja_id))
    and (select private.loja_permite_funcionarios(loja_id))
    and operador_user_id = (select auth.uid())
  );

drop policy if exists "pedidos_membro_select" on public.pedidos;
create policy "pedidos_membro_select"
  on public.pedidos for select
  to authenticated
  using ((select private.user_can_operate_loja(loja_id)));

drop policy if exists "pedidos_membro_update" on public.pedidos;
create policy "pedidos_membro_update"
  on public.pedidos for update
  to authenticated
  using ((select private.user_can_operate_loja(loja_id)))
  with check ((select private.user_can_operate_loja(loja_id)));

drop policy if exists "itens_pedido_membro_select" on public.itens_pedido;
create policy "itens_pedido_membro_select"
  on public.itens_pedido for select
  to authenticated
  using ((select private.user_can_operate_loja(loja_id)));

drop policy if exists "produtos_membro_select" on public.produtos;
create policy "produtos_membro_select"
  on public.produtos for select
  to authenticated
  using ((select private.user_can_operate_loja(loja_id)));

drop policy if exists "produtos_membro_insert" on public.produtos;
create policy "produtos_membro_insert"
  on public.produtos for insert
  to authenticated
  with check ((select private.user_can_edit_products(loja_id)));

drop policy if exists "produtos_membro_update" on public.produtos;
create policy "produtos_membro_update"
  on public.produtos for update
  to authenticated
  using ((select private.user_can_edit_products(loja_id)))
  with check ((select private.user_can_edit_products(loja_id)));

drop policy if exists "categorias_membro_select" on public.categorias;
create policy "categorias_membro_select"
  on public.categorias for select
  to authenticated
  using ((select private.user_can_operate_loja(loja_id)));

drop policy if exists "categorias_gerente_insert" on public.categorias;
create policy "categorias_gerente_insert"
  on public.categorias for insert
  to authenticated
  with check ((select private.user_is_loja_gerente(loja_id)));

drop policy if exists "categorias_gerente_update" on public.categorias;
create policy "categorias_gerente_update"
  on public.categorias for update
  to authenticated
  using ((select private.user_is_loja_gerente(loja_id)))
  with check ((select private.user_is_loja_gerente(loja_id)));

drop policy if exists "product_images_membro_insert" on storage.objects;
create policy "product_images_membro_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (select private.user_can_edit_products(public.try_parse_uuid((storage.foldername(name))[1])))
  );

drop policy if exists "product_images_membro_update" on storage.objects;
create policy "product_images_membro_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and (select private.user_can_edit_products(public.try_parse_uuid((storage.foldername(name))[1])))
  )
  with check (
    bucket_id = 'product-images'
    and (select private.user_can_edit_products(public.try_parse_uuid((storage.foldername(name))[1])))
  );

-- Bloqueia leitura/escrita direta das credenciais secretas para authenticated
revoke select (mp_access_token, mp_webhook_secret) on public.lojas from authenticated;
revoke update (mp_public_key, mp_access_token, mp_webhook_secret, ntfy_topic) on public.lojas from authenticated;
