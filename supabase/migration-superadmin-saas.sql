-- ============================================================================
-- MIGRAÇÃO INCREMENTAL — PAINEL DEV / SUPER ADMIN DO SAAS (/superadmin)
-- ============================================================================
-- Execute este script no SQL Editor do Supabase para adicionar colunas de plano,
-- assinatura e notas internas na tabela `lojas`, proteger esses campos contra
-- edição direta do lojista via trigger e criar a tabela global `saas_config`.
-- ============================================================================

-- 1. Novas colunas de gestão SaaS na tabela public.lojas
alter table public.lojas
  add column if not exists plano text not null default 'basico',
  add column if not exists assinatura_valida_ate date default null,
  add column if not exists notas_internas_saas text not null default '';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'lojas_plano_check'
      and conrelid = 'public.lojas'::regclass
  ) then
    alter table public.lojas
      add constraint lojas_plano_check check (plano in ('basico', 'pro', 'enterprise'));
  end if;
end
$$;

-- 2. Trigger de segurança: impede que o lojista (role authenticated) altere
--    seu próprio plano, validade, notas internas ou reative uma loja suspensa.
--    Apenas service_role (API /api/superadmin) ou SQL Editor podem alterar.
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
  end if;
  return new;
end;
$$;

drop trigger if exists trg_lojas_protect_saas_fields on public.lojas;
create trigger trg_lojas_protect_saas_fields
  before update on public.lojas
  for each row execute function public.protect_lojas_saas_fields();

-- 3. Tabela de configuração global da plataforma SaaS (linha única id = 1)
create table if not exists public.saas_config (
  id integer primary key default 1 check (id = 1),
  permitir_auto_cadastro boolean not null default true,
  manutencao_global boolean not null default false,
  mensagem_manutencao text not null default 'Plataforma em manutenção programada. Voltamos em instantes!',
  aviso_global_lojistas text not null default '',
  whatsapp_suporte_saas text not null default '',
  updated_at timestamptz not null default timezone('utc', now())
);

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
