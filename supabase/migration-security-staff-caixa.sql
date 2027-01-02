-- ============================================================================
-- MIGRATION: CREDENCIAIS WRITE-ONLY + FUNCIONARIOS (PRO+) + FECHAMENTO DE CAIXA
-- ============================================================================
-- INSTRUCOES DE DEPLOY SEM DOWNTIME:
--   1. Execute APENAS o BLOCO 1 no SQL Editor do Supabase antes do deploy.
--   2. Faca o deploy da branch/app com o novo /admin e /api/store-security.
--   3. Valide o login do dono, das chaves write-only e dos funcionarios.
--   4. Execute o BLOCO 2 no SQL Editor do Supabase para travar as colunas
--      secretas diretamente no banco (nem o dono via DevTools consegue ler
--      mp_access_token / mp_webhook_secret nem alterar chaves sem a API).
-- ============================================================================

-- ============================================================================
-- BLOCO 1 — ADITIVO (RODAR ANTES DO DEPLOY)
-- ============================================================================

-- 1. Flag no plano SaaS (liberado a partir do Plano Pro)
alter table public.planos_saas
  add column if not exists permite_funcionarios boolean not null default false;

update public.planos_saas
set permite_funcionarios = true
where codigo in ('pro', 'enterprise');

-- 2. Tabela de membros / funcionarios da loja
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

-- 3. Tabela de fechamentos de turno / caixa (imutavel para authenticated)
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

-- 4. Schema privado para helpers SECURITY DEFINER usados nas politicas RLS
--    (nao exposto via PostgREST Data API; apenas USAGE/EXECUTE para authenticated
--     para permitir avaliacao das policies RLS sem erro de permissao)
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

-- 5. View segura para o /admin (NUNCA expoe mp_access_token nem mp_webhook_secret)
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

-- 6. RLS de lojas_membros e fechamentos_caixa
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

-- 7. Permissoes operacionais de membros em pedidos, itens_pedido, produtos e categorias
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

-- Upload de imagens de produtos por gerente ou operador com pode_editar_produtos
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

-- ============================================================================
-- BLOCO 2 — TRAVA DEFINITIVA DAS CHAVES (RODAR APOS O DEPLOY DO NOVO /admin)
-- ============================================================================
-- ATENCAO: Rodar este bloco ANTES do deploy do novo /admin quebrara o painel
-- antigo porque ele ainda faz .from('lojas').select('*').
-- /api/* e /superadmin continuam funcionando pois usam SUPABASE_SERVICE_ROLE_KEY.
--
-- Descomente e execute SOMENTE apos publicar o novo /admin:
--
-- revoke select (mp_access_token, mp_webhook_secret) on public.lojas from authenticated;
-- revoke update (mp_public_key, mp_access_token, mp_webhook_secret, ntfy_topic) on public.lojas from authenticated;
