-- ============================================================================
-- MIGRAÇÃO V2 — TESTE GRÁTIS CONFIGURÁVEL + TAXA POR BAIRRO (PRO/ENTERPRISE)
-- ============================================================================
-- Execute este script no SQL Editor do Supabase para habilitar:
-- 1. Teste Grátis configurável no /superadmin (padrão 7 dias no Plano Pro,
--    aplicado apenas na primeira loja de cada usuário autenticado).
-- 2. Permissão `permite_taxa_bairros` nos planos Pro e Enterprise (Básico = fixa).
-- 3. Tabela `public.bairros_entrega` multi-tenant (convertendo eventual tabela
--    legada mono-loja) + RLS restritiva por plano e dono.
-- 4. Atualização da view `public.lojas_publicas` com `aceita_taxa_bairros` e
--    `modo_taxa_entrega`.
-- ============================================================================

-- 1. Configuração global do Teste Grátis em public.saas_config
alter table public.saas_config
  add column if not exists dias_teste_gratis integer not null default 7,
  add column if not exists plano_teste_gratis text not null default 'pro';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'saas_config_dias_teste_gratis_check'
      and conrelid = 'public.saas_config'::regclass
  ) then
    alter table public.saas_config
      add constraint saas_config_dias_teste_gratis_check
      check (dias_teste_gratis >= 0 and dias_teste_gratis <= 90);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'saas_config_plano_teste_gratis_check'
      and conrelid = 'public.saas_config'::regclass
  ) then
    alter table public.saas_config
      add constraint saas_config_plano_teste_gratis_check
      check (plano_teste_gratis in ('basico', 'pro', 'enterprise'));
  end if;
end
$$;

-- 2. Flag de Taxa por Bairro em public.planos_saas (Pro & Enterprise)
alter table public.planos_saas
  add column if not exists permite_taxa_bairros boolean not null default false;

update public.planos_saas
set permite_taxa_bairros = (codigo in ('pro', 'enterprise'));

-- 3. Modo de taxa de entrega e status 'trial' em public.lojas
alter table public.lojas
  add column if not exists modo_taxa_entrega text not null default 'fixa';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'lojas_modo_taxa_entrega_check'
      and conrelid = 'public.lojas'::regclass
  ) then
    alter table public.lojas
      add constraint lojas_modo_taxa_entrega_check
      check (modo_taxa_entrega in ('fixa', 'bairros'));
  end if;

  if exists (
    select 1
    from pg_constraint
    where conname = 'lojas_status_assinatura_check'
      and conrelid = 'public.lojas'::regclass
  ) then
    alter table public.lojas
      drop constraint lojas_status_assinatura_check;
  end if;

  alter table public.lojas
    add constraint lojas_status_assinatura_check
    check (status_assinatura in ('aguardando_pagamento', 'trial', 'ativa', 'vencida', 'suspensa'));
end
$$;

-- 4. Função auxiliar RLS para checar se o plano da loja permite bairros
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

-- 5. Atualiza trigger de criação da loja: aplica Trial automático apenas na 1ª loja do dono
create or replace function public.enforce_lojas_prepaid_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dias_trial integer := 0;
  v_plano_trial text := 'pro';
  v_is_first_store boolean := false;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'authenticated' then
    select
      coalesce(sc.dias_teste_gratis, 0),
      coalesce(sc.plano_teste_gratis, 'pro')
    into v_dias_trial, v_plano_trial
    from public.saas_config sc
    where sc.id = 1;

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

-- 6. Atualiza trigger de proteção em UPDATE para proteger modo_taxa_entrega no Plano Básico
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

-- 7. Tabela public.bairros_entrega (cria ou converte tabela legada mono-loja) + RLS restritiva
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
  -- Se a tabela veio da fase mono-loja (sem coluna loja_id), adapta para multi-tenant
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

  alter table public.bairros_entrega add column if not exists taxa numeric(10, 2) not null default 0;
  alter table public.bairros_entrega add column if not exists frete_gratis_acima numeric(10, 2);
  alter table public.bairros_entrega add column if not exists tempo_estimado text not null default '';
  alter table public.bairros_entrega alter column tempo_estimado set default '';
  alter table public.bairros_entrega add column if not exists ativo boolean not null default true;
  alter table public.bairros_entrega add column if not exists created_at timestamptz not null default timezone('utc', now());
  alter table public.bairros_entrega add column if not exists updated_at timestamptz not null default timezone('utc', now());

  -- Remove todas as políticas antigas (inclusive legadas mono-loja) antes de recriar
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

-- 8. Atualiza View pública lojas_publicas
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
