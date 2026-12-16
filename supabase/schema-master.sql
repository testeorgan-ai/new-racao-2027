-- ============================================================================
-- SCHEMA MASTER WHITE-LABEL — SUPABASE (POSTGRESQL + RLS + STORAGE)
-- ============================================================================
-- Suporte nativo para:
--   • Delivery Local (Casa de Ração / Pet Shop / Food / Comércio de Bairro)
--   • E-commerce Nacional (Correios / Transportadoras via Melhor Envio)
--
-- Script 100% idempotente: pronto para subir clientes novos do zero no
-- SQL Editor do Supabase.
--
-- Conteúdo:
--   1. Extensões e função utilitária set_updated_at() com search_path fixo
--   2. public.products         (catálogo + dimensões + variacoes JSONB)
--   3. public.bairros_entrega  (frete local por bairro + regra de frete grátis)
--   4. public.loja_status      (pausa manual + horário de funcionamento)
--   5. public.store_settings   (desconto Pix, parcelamento e retirada)
--   6. public.orders           (pedidos híbridos: MP online ou na entrega)
--   7. Grants e Row Level Security (RLS) restritivo por perfil
--   8. Storage bucket 'product-images' + políticas restritas ao Admin
--
-- CHECKLIST PÓS-EXECUÇÃO NO SUPABASE:
--   [ ] 1. Authentication -> Sign In / Providers -> Email:
--          DESATIVAR "Allow new users to sign up" (impede cadastros externos).
--   [ ] 2. Authentication -> Users -> Add user:
--          Criar o e-mail e senha forte do administrador (marcar Auto Confirm).
--   [ ] 3. Configurar js/config.js (chaves públicas) e Vercel Env (chaves secretas).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. EXTENSÕES E FUNÇÃO UTILITÁRIA DE TIMESTAMP
-- ----------------------------------------------------------------------------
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
-- 2. TABELA DE PRODUTOS (public.products)
-- ----------------------------------------------------------------------------
-- Exemplo do campo variacoes (JSONB):
-- [
--   {"label": "1kg",  "preco": 24.90,  "estoque": 15},
--   {"label": "15kg", "preco": 189.90, "estoque": 4}
-- ]
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  tag text,
  price numeric(10,2) not null default 0 check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  variacoes jsonb not null default '[]'::jsonb
    constraint products_variacoes_is_array check (jsonb_typeof(variacoes) = 'array'),
  weight_kg numeric(8,3) not null default 0.250 check (weight_kg > 0),
  length_cm integer not null default 20 check (length_cm > 0),
  width_cm integer not null default 15 check (width_cm > 0),
  height_cm integer not null default 8 check (height_cm > 0),
  short_desc text,
  full_desc text,
  specs jsonb not null default '{}'::jsonb,
  image_url text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_active_created
  on public.products (active, created_at desc);

create index if not exists idx_products_category
  on public.products (category);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row
  execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. TABELA DE BAIRROS E TAXAS DE ENTREGA LOCAL (public.bairros_entrega)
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

-- ----------------------------------------------------------------------------
-- 4. TABELA DE STATUS / EXPEDIENTE DA LOJA (public.loja_status)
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

-- ----------------------------------------------------------------------------
-- 5. TABELA DE CONFIGURAÇÕES COMERCIAIS (public.store_settings)
-- ----------------------------------------------------------------------------
create table if not exists public.store_settings (
  id integer primary key default 1 check (id = 1),
  pix_discount_percent numeric(5,2) not null default 5
    check (pix_discount_percent >= 0 and pix_discount_percent <= 50),
  max_installments integer not null default 3
    check (max_installments >= 1 and max_installments <= 12),
  pickup_enabled boolean not null default true,
  pickup_label text not null default 'Retirada na Loja',
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id, pix_discount_percent, max_installments, pickup_enabled, pickup_label)
values (1, 5, 3, true, 'Retirada na Loja')
on conflict (id) do nothing;

drop trigger if exists trg_store_settings_updated_at on public.store_settings;
create trigger trg_store_settings_updated_at
  before update on public.store_settings
  for each row
  execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. TABELA DE PEDIDOS (public.orders)
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  protocol text not null unique,
  status text not null default 'Aguardando Pagamento'
    constraint orders_status_check check (status in (
      'Aguardando Pagamento',
      'aguardando_preparo',
      'Pago',
      'Em Separação',
      'Enviado',
      'Entregue',
      'Cancelado'
    )),
  customer_name text not null,
  customer_cpf text not null default '',
  customer_email text,
  customer_whatsapp text not null,

  -- Logística (Nacional Melhor Envio + Delivery Local por Bairro + Retirada)
  tipo_entrega text not null default 'entrega'
    constraint orders_tipo_entrega_check check (tipo_entrega in ('entrega', 'retirada')),
  bairro_id uuid references public.bairros_entrega(id) on delete set null,
  bairro_nome text,
  shipping_cep text,
  shipping_address jsonb not null default '{}'::jsonb,
  shipping_method text,
  shipping_service_id text,
  shipping_cost numeric(10,2) not null default 0 check (shipping_cost >= 0),

  -- Itens, Totais e Pagamento Híbrido
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(10,2) not null default 0 check (subtotal >= 0),
  discount numeric(10,2) not null default 0 check (discount >= 0),
  total numeric(10,2) not null check (total >= 0),
  payment_method text not null default 'pix'
    constraint orders_payment_method_check check (payment_method in (
      'pix',
      'card',
      'mp_online',
      'dinheiro',
      'cartao_entrega'
    )),
  forma_pagamento text not null default 'mp_online'
    constraint orders_forma_pagamento_check check (forma_pagamento in (
      'mp_online',
      'dinheiro',
      'cartao_entrega'
    )),
  troco_para numeric(10,2)
    constraint orders_troco_para_check check (troco_para is null or troco_para >= 0),
  observacoes text,
  mp_payment_id text,
  tracking_code text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_status_created
  on public.orders (status, created_at desc);

create index if not exists idx_orders_created_at
  on public.orders (created_at desc);

create index if not exists idx_orders_mp_payment_id
  on public.orders (mp_payment_id)
  where mp_payment_id is not null;

create index if not exists idx_orders_bairro_id
  on public.orders (bairro_id)
  where bairro_id is not null;

create index if not exists idx_orders_forma_pagamento
  on public.orders (forma_pagamento);

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row
  execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. SEGURANÇA — GRANTS E ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

-- 7.1 RLS: public.products
grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;

alter table public.products enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'products'
  loop
    execute format('drop policy if exists %I on public.products;', pol.policyname);
  end loop;
end $$;

create policy "Vitrine leitura produtos ativos"
  on public.products
  for select
  to anon
  using (active = true);

create policy "Admin leitura todos produtos"
  on public.products
  for select
  to authenticated
  using (true);

create policy "Admin insercao produtos"
  on public.products
  for insert
  to authenticated
  with check (true);

create policy "Admin atualizacao produtos"
  on public.products
  for update
  to authenticated
  using (true)
  with check (true);

create policy "Admin exclusao produtos"
  on public.products
  for delete
  to authenticated
  using (true);

-- 7.2 RLS: public.bairros_entrega
-- Leitura pública apenas para ativo = true; leitura completa e escrita apenas para Admin autenticado.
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

-- 7.3 RLS: public.loja_status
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

-- 7.4 RLS: public.store_settings
grant select on public.store_settings to anon, authenticated;
grant insert, update on public.store_settings to authenticated;

alter table public.store_settings enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'store_settings'
  loop
    execute format('drop policy if exists %I on public.store_settings;', pol.policyname);
  end loop;
end $$;

create policy "Leitura publica das configuracoes da loja"
  on public.store_settings
  for select
  to anon, authenticated
  using (true);

create policy "Admin insere configuracoes"
  on public.store_settings
  for insert
  to authenticated
  with check (id = 1);

create policy "Admin atualiza configuracoes"
  on public.store_settings
  for update
  to authenticated
  using (id = 1)
  with check (id = 1);

-- 7.5 RLS: public.orders
-- ZERO acesso para 'anon'. Criação de pedidos (online ou na entrega),
-- validação de preços/variações/taxas de bairro, baixa de estoque e disparo ntfy
-- ocorrem exclusivamente nas rotas Serverless (/api/*) usando service_role.
revoke all on public.orders from anon;
grant select, update, delete on public.orders to authenticated;

alter table public.orders enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'orders'
  loop
    execute format('drop policy if exists %I on public.orders;', pol.policyname);
  end loop;
end $$;

create policy "Admin leitura pedidos"
  on public.orders
  for select
  to authenticated
  using (true);

create policy "Admin atualizacao pedidos"
  on public.orders
  for update
  to authenticated
  using (true)
  with check (true);

create policy "Admin exclusao pedidos"
  on public.orders
  for delete
  to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- 8. STORAGE — BUCKET DE IMAGENS DOS PRODUTOS (product-images)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880,
  array['image/webp', 'image/jpeg', 'image/png', 'image/avif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Leitura publica imagens produtos" on storage.objects;
drop policy if exists "Admin upload imagens produtos" on storage.objects;
drop policy if exists "Admin atualizacao imagens produtos" on storage.objects;
drop policy if exists "Admin exclusao imagens produtos" on storage.objects;

create policy "Leitura publica imagens produtos"
  on storage.objects
  for select
  using (bucket_id = 'product-images');

create policy "Admin upload imagens produtos"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'product-images');

create policy "Admin atualizacao imagens produtos"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'product-images')
  with check (bucket_id = 'product-images');

create policy "Admin exclusao imagens produtos"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'product-images');
