-- ============================================================================
-- MIGRAÇÃO INCREMENTAL — PLANOS DE ASSINATURA SAAS PRÉ-PAGO + MERCADO PAGO
-- ============================================================================
-- Execute este script no SQL Editor do Supabase para habilitar:
-- 1. Modo Pré-pago imediato (lojas criadas no /admin nascem aguardando pagamento)
-- 2. Bloqueio automático da vitrine ao vencer `assinatura_valida_ate`
-- 3. Tabela `public.planos_saas` (3 planos editáveis pelo Dev em /superadmin)
-- 4. Tabela `public.assinaturas_pagamentos` (faturas Checkout Pro SaaS)
-- ============================================================================

-- 1. Coluna status_assinatura na tabela lojas
alter table public.lojas
  add column if not exists status_assinatura text not null default 'aguardando_pagamento';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'lojas_status_assinatura_check'
      and conrelid = 'public.lojas'::regclass
  ) then
    alter table public.lojas
      add constraint lojas_status_assinatura_check
      check (status_assinatura in ('aguardando_pagamento', 'ativa', 'vencida', 'suspensa'));
  end if;
end
$$;

-- Mantém lojas já ativas antes desta migração como 'ativa'
update public.lojas
set status_assinatura = 'ativa'
where ativo = true
  and status_assinatura = 'aguardando_pagamento';

-- 2. Triggers de segurança pré-pago (INSERT e UPDATE para role authenticated)
create or replace function public.enforce_lojas_prepaid_insert()
returns trigger
language plpgsql
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'authenticated' then
    new.ativo := false;
    new.status_assinatura := 'aguardando_pagamento';
    new.plano := 'basico';
    new.assinatura_valida_ate := null;
    new.notas_internas_saas := '';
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
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'authenticated' then
    new.plano := old.plano;
    new.assinatura_valida_ate := old.assinatura_valida_ate;
    new.notas_internas_saas := old.notas_internas_saas;
    new.ativo := old.ativo;
    new.status_assinatura := old.status_assinatura;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_lojas_protect_saas_fields on public.lojas;
create trigger trg_lojas_protect_saas_fields
  before update on public.lojas
  for each row execute function public.protect_lojas_saas_fields();

-- 3. Atualiza is_loja_ativa() e view lojas_publicas para considerar vencimento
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

drop view if exists public.lojas_publicas;
create view public.lojas_publicas
with (security_invoker = false)
as
select
  l.id,
  l.slug,
  l.dominio_customizado,
  l.nome,
  l.slogan,
  l.whatsapp,
  l.instagram,
  l.endereco_texto,
  l.cidade,
  l.logo_url,
  l.cor_primaria,
  l.cor_secundaria,
  l.taxa_entrega_fixa,
  l.pedido_minimo,
  l.frete_gratis_acima_de,
  l.tempo_estimado_entrega,
  l.aceita_retirada,
  l.aceita_pagamento_na_entrega,
  l.mp_public_key,
  (
    coalesce(length(trim(l.mp_access_token)), 0) > 10
    and coalesce(length(trim(l.mp_public_key)), 0) > 10
  ) as aceita_pagamento_online,
  l.aberto,
  l.mensagem_fechado,
  l.ativo,
  l.created_at
from public.lojas l
where l.ativo = true
  and (
    l.assinatura_valida_ate is null
    or l.assinatura_valida_ate >= (timezone('America/Sao_Paulo', now()))::date
  );

grant select on public.lojas_publicas to anon, authenticated;

-- 4. Tabela de Planos SaaS (editável via /superadmin)
create table if not exists public.planos_saas (
  codigo text primary key check (codigo in ('basico', 'pro', 'enterprise')),
  nome text not null,
  descricao text not null default '',
  preco_mensal numeric(10, 2) not null check (preco_mensal > 0),
  dias_ciclo integer not null default 30 check (dias_ciclo > 0),
  limite_produtos integer check (limite_produtos is null or limite_produtos > 0),
  permite_dominio_proprio boolean not null default false,
  destaque boolean not null default false,
  beneficios jsonb not null default '[]'::jsonb,
  ativo boolean not null default true,
  ordem integer not null default 0,
  updated_at timestamptz not null default timezone('utc', now())
);

insert into public.planos_saas (
  codigo, nome, descricao, preco_mensal, dias_ciclo, limite_produtos,
  permite_dominio_proprio, destaque, beneficios, ativo, ordem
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
    '["Até 50 produtos cadastrados", "Link exclusivo (?loja=sua-loja)", "Entrega local via motoboy e retirada", "Pix, Cartão MP e Pagamento na entrega"]'::jsonb,
    true,
    1
  ),
  (
    'pro',
    'Plano Pro',
    'Produtos ilimitados e domínio próprio profissional para sua marca.',
    89.90,
    30,
    null,
    true,
    true,
    '["Produtos ilimitados", "Domínio próprio (sualoja.com.br)", "Variações de peso e granel ilimitadas", "Notificações push via ntfy e suporte prioritário"]'::jsonb,
    true,
    2
  ),
  (
    'enterprise',
    'Plano Enterprise',
    'Para grandes pet shops, redes ou implantação assistida completa.',
    149.90,
    30,
    null,
    true,
    false,
    '["Tudo do Plano Pro sem limites", "Domínio próprio e acompanhamento dedicado", "Apoio na configuração de Mercado Pago e DNS", "Prioridade máxima em novos recursos"]'::jsonb,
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

-- 5. Tabela de Faturas / Pagamentos de Assinaturas SaaS
create table if not exists public.assinaturas_pagamentos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  plano_codigo text not null references public.planos_saas(codigo),
  plano_nome text not null,
  valor numeric(10, 2) not null check (valor > 0),
  dias_ciclo integer not null default 30 check (dias_ciclo > 0),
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
