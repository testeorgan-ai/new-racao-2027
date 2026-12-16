-- ============================================================================
-- MIGRAÇÃO INCREMENTAL — SUPORTE A DELIVERY LOCAL & VARIAÇÕES DE PESO
-- ============================================================================
-- Execute este script no SQL Editor do Supabase em bancos JÁ EXISTENTES
-- (criados com a versão anterior setup-supabase.sql) sem perder nenhum dado.
--
-- Script 100% idempotente (pode ser re-executado com segurança).
-- ============================================================================

begin;

-- Garante extensão e função de timestamp atualizadas
create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. PRODUTOS: ADICIONA COLUNA variacoes (JSONB)
-- ----------------------------------------------------------------------------
alter table public.products
  add column if not exists variacoes jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_variacoes_is_array'
  ) then
    alter table public.products
      add constraint products_variacoes_is_array
      check (jsonb_typeof(variacoes) = 'array');
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. NOVA TABELA: public.bairros_entrega + RLS
-- ----------------------------------------------------------------------------
create table if not exists public.bairros_entrega (
  id uuid primary key default gen_random_uuid(),
  cidade text not null,
  bairro text not null,
  taxa numeric(10,2) not null default 0 check (taxa >= 0),
  frete_gratis_acima numeric(10,2)
    check (frete_gratis_acima is null or frete_gratis_acima >= 0),
  tempo_estimado text not null default '30 a 50 min',
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_bairros_entrega_unique_cidade_bairro
  on public.bairros_entrega (lower(trim(cidade)), lower(trim(bairro)));

create index if not exists idx_bairros_entrega_ativo_ordem
  on public.bairros_entrega (ativo, cidade, bairro);

drop trigger if exists trg_bairros_entrega_updated_at on public.bairros_entrega;
create trigger trg_bairros_entrega_updated_at
  before update on public.bairros_entrega
  for each row
  execute function public.set_updated_at();

grant select on public.bairros_entrega to anon, authenticated;
grant insert, update, delete on public.bairros_entrega to authenticated;

alter table public.bairros_entrega enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'bairros_entrega'
  loop
    execute format('drop policy if exists %I on public.bairros_entrega;', pol.policyname);
  end loop;
end $$;

create policy "Vitrine leitura bairros ativos"
  on public.bairros_entrega
  for select
  to anon
  using (ativo = true);

create policy "Admin leitura todos bairros"
  on public.bairros_entrega
  for select
  to authenticated
  using (true);

create policy "Admin insercao bairros"
  on public.bairros_entrega
  for insert
  to authenticated
  with check (true);

create policy "Admin atualizacao bairros"
  on public.bairros_entrega
  for update
  to authenticated
  using (true)
  with check (true);

create policy "Admin exclusao bairros"
  on public.bairros_entrega
  for delete
  to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- 3. NOVA TABELA: public.loja_status + RLS
-- ----------------------------------------------------------------------------
create table if not exists public.loja_status (
  id integer primary key default 1 check (id = 1),
  aberto_manual boolean not null default true,
  horario_funcionamento jsonb not null default '{
    "usar_horario_automatico": false,
    "fuso_horario": "America/Sao_Paulo",
    "dias": {
      "0": { "ativo": false, "abre": "09:00", "fecha": "13:00" },
      "1": { "ativo": true,  "abre": "08:00", "fecha": "19:00" },
      "2": { "ativo": true,  "abre": "08:00", "fecha": "19:00" },
      "3": { "ativo": true,  "abre": "08:00", "fecha": "19:00" },
      "4": { "ativo": true,  "abre": "08:00", "fecha": "19:00" },
      "5": { "ativo": true,  "abre": "08:00", "fecha": "19:00" },
      "6": { "ativo": true,  "abre": "08:00", "fecha": "17:00" }
    }
  }'::jsonb
    constraint loja_status_horario_is_object check (jsonb_typeof(horario_funcionamento) = 'object'),
  mensagem_fechado text not null default 'No momento estamos fechados para novos pedidos. Voltamos em breve!',
  updated_at timestamptz not null default now()
);

insert into public.loja_status (id, aberto_manual, mensagem_fechado)
values (
  1,
  true,
  'No momento estamos fechados para novos pedidos. Voltamos em breve!'
)
on conflict (id) do nothing;

drop trigger if exists trg_loja_status_updated_at on public.loja_status;
create trigger trg_loja_status_updated_at
  before update on public.loja_status
  for each row
  execute function public.set_updated_at();

grant select on public.loja_status to anon, authenticated;
grant insert, update on public.loja_status to authenticated;

alter table public.loja_status enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'loja_status'
  loop
    execute format('drop policy if exists %I on public.loja_status;', pol.policyname);
  end loop;
end $$;

create policy "Leitura publica status da loja"
  on public.loja_status
  for select
  to anon, authenticated
  using (true);

create policy "Admin insere status da loja"
  on public.loja_status
  for insert
  to authenticated
  with check (id = 1);

create policy "Admin atualiza status da loja"
  on public.loja_status
  for update
  to authenticated
  using (id = 1)
  with check (id = 1);

-- ----------------------------------------------------------------------------
-- 4. PEDIDOS (public.orders): NOVAS COLUNAS + ATUALIZAÇÃO DE CONSTRAINTS
-- ----------------------------------------------------------------------------
alter table public.orders
  alter column customer_cpf set default '';

alter table public.orders
  add column if not exists tipo_entrega text not null default 'entrega';

alter table public.orders
  add column if not exists bairro_id uuid references public.bairros_entrega(id) on delete set null;

alter table public.orders
  add column if not exists bairro_nome text;

alter table public.orders
  add column if not exists forma_pagamento text not null default 'mp_online';

alter table public.orders
  add column if not exists troco_para numeric(10,2);

alter table public.orders
  add column if not exists observacoes text;

-- Remove constraints antigas de status / payment_method / novas colunas (independente do nome gerado)
do $$
declare
  con record;
begin
  for con in
    select conname
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%status%'
        or pg_get_constraintdef(oid) ilike '%payment_method%'
        or pg_get_constraintdef(oid) ilike '%tipo_entrega%'
        or pg_get_constraintdef(oid) ilike '%forma_pagamento%'
        or pg_get_constraintdef(oid) ilike '%troco_para%'
      )
  loop
    execute format('alter table public.orders drop constraint if exists %I;', con.conname);
  end loop;
end $$;

-- Recria constraints expandidas (compatível com pedidos legados + delivery local)
alter table public.orders
  add constraint orders_status_check check (status in (
    'Aguardando Pagamento',
    'aguardando_preparo',
    'Pago',
    'Em Separação',
    'Enviado',
    'Entregue',
    'Cancelado'
  ));

alter table public.orders
  add constraint orders_payment_method_check check (payment_method in (
    'pix',
    'card',
    'mp_online',
    'dinheiro',
    'cartao_entrega'
  ));

alter table public.orders
  add constraint orders_tipo_entrega_check check (tipo_entrega in (
    'entrega',
    'retirada'
  ));

alter table public.orders
  add constraint orders_forma_pagamento_check check (forma_pagamento in (
    'mp_online',
    'dinheiro',
    'cartao_entrega'
  ));

alter table public.orders
  add constraint orders_troco_para_check check (troco_para is null or troco_para >= 0);

-- Backfill seguro em pedidos já existentes
update public.orders
set tipo_entrega = 'retirada'
where tipo_entrega = 'entrega'
  and (
    shipping_service_id = 'pickup'
    or coalesce((shipping_address->>'pickup')::boolean, false) = true
  );

update public.orders
set bairro_nome = nullif(trim(coalesce(shipping_address->>'neighborhood', '')), '')
where bairro_nome is null
  and tipo_entrega = 'entrega'
  and nullif(trim(coalesce(shipping_address->>'neighborhood', '')), '') is not null
  and trim(coalesce(shipping_address->>'neighborhood', '')) <> '-';

-- Novos índices de performance para delivery local
create index if not exists idx_orders_bairro_id
  on public.orders (bairro_id)
  where bairro_id is not null;

create index if not exists idx_orders_forma_pagamento
  on public.orders (forma_pagamento);

-- Reforça blindagem de public.orders para anon
revoke all on public.orders from anon;

commit;
