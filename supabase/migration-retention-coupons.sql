-- ============================================================================
-- MIGRAÇÃO INCREMENTAL — LOGIN DE CLIENTE, CUPONS, RECOMPRA & SUPORTE 24H
-- ============================================================================
-- Execute este script no SQL Editor do Supabase para habilitar:
--   1. Login do cliente + histórico próprio em pedidos (`cliente_user_id`)
--   2. Cupons de desconto (Pro e Enterprise) em `public.cupons_desconto`
--   3. Lembrete de recompra (Enterprise) com `dias_recompra`, `proxima_recompra_em`
--      e inscrições Web Push nativas em `public.push_subscriptions`
--   4. Notificações ntfy + Suporte 24h Prioritário exclusivos do Plano Enterprise
-- ============================================================================

-- 1. Novas flags por plano em public.planos_saas
alter table public.planos_saas
  add column if not exists permite_cupons boolean not null default false,
  add column if not exists permite_recompra_notif boolean not null default false,
  add column if not exists suporte_24h_prioritario boolean not null default false;

update public.planos_saas
set
  permite_dominio_proprio = false,
  permite_mp_online = false,
  permite_ntfy = false,
  permite_cupons = false,
  permite_recompra_notif = false,
  suporte_24h_prioritario = false,
  beneficios = '["Até 50 produtos cadastrados", "Login do cliente + Histórico de pedidos", "Sinalizador de pedidos ao vivo no painel", "Pagamento na Entrega (Dinheiro / Maquininha)"]'::jsonb
where codigo = 'basico';

update public.planos_saas
set
  permite_dominio_proprio = true,
  permite_mp_online = true,
  permite_ntfy = false,
  permite_cupons = true,
  permite_recompra_notif = false,
  suporte_24h_prioritario = false,
  beneficios = '["Produtos ilimitados", "Domínio próprio (sualoja.com.br)", "Mercado Pago Online (Pix e Cartão no site)", "Cupons de desconto promocionais"]'::jsonb
where codigo = 'pro';

update public.planos_saas
set
  permite_dominio_proprio = true,
  permite_mp_online = true,
  permite_ntfy = true,
  permite_cupons = true,
  permite_recompra_notif = true,
  suporte_24h_prioritario = true,
  beneficios = '["Tudo do Plano Pro sem limites", "Notificações push de pedidos no App (ntfy)", "Lembrete automático de recompra (Push + Radar WhatsApp)", "Suporte 24h com Prioridade máxima"]'::jsonb
where codigo = 'enterprise';

-- 2. Campo dias_recompra em public.produtos
alter table public.produtos
  add column if not exists dias_recompra integer default null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'produtos_dias_recompra_check'
      and conrelid = 'public.produtos'::regclass
  ) then
    alter table public.produtos
      add constraint produtos_dias_recompra_check
      check (dias_recompra is null or dias_recompra > 0);
  end if;
end
$$;

-- 3. Novas colunas em public.pedidos (vínculo ao cliente + cupom + ciclo de recompra)
alter table public.pedidos
  add column if not exists cliente_user_id uuid references auth.users(id) on delete set null,
  add column if not exists cupom_codigo text not null default '',
  add column if not exists desconto numeric(10, 2) not null default 0,
  add column if not exists proxima_recompra_em date default null,
  add column if not exists lembrete_recompra_enviado_em timestamptz default null;

create index if not exists idx_pedidos_cliente_user_id
  on public.pedidos(loja_id, cliente_user_id, created_at desc);

create index if not exists idx_pedidos_proxima_recompra
  on public.pedidos(loja_id, proxima_recompra_em)
  where proxima_recompra_em is not null;

-- Permite que o cliente autenticado visualize APENAS os seus próprios pedidos
drop policy if exists "pedidos_customer_select" on public.pedidos;
create policy "pedidos_customer_select"
  on public.pedidos for select
  to authenticated
  using (auth.uid() = cliente_user_id);

-- 4. Função auxiliar SECURITY DEFINER para validar permissão de cupons no RLS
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

-- 5. Tabela de cupons de desconto por loja (Pro e Enterprise)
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

-- 6. Tabela de inscrições Web Push (Lembretes de Recompra — Enterprise)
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

-- 7. Atualiza view lojas_publicas expondo flags de cupons e notificação de recompra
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
