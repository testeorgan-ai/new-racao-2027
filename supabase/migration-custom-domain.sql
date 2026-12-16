-- ============================================================================
-- MIGRAÇÃO INCREMENTAL — SUPORTE A DOMÍNIO PRÓPRIO POR LOJA (MULTI-TENANT)
-- ============================================================================
-- Execute este script no SQL Editor do Supabase caso já tenha rodado o schema.sql
-- anteriormente e queira habilitar domínios próprios (ex: racoessilva.com.br).
-- ============================================================================

alter table public.lojas
  add column if not exists dominio_customizado text default null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'lojas_dominio_format'
      and conrelid = 'public.lojas'::regclass
  ) then
    alter table public.lojas
      add constraint lojas_dominio_format check (
        dominio_customizado is null or dominio_customizado ~ '^[a-z0-9.-]+\.[a-z]{2,}$'
      );
  end if;
end
$$;

create unique index if not exists idx_lojas_dominio_customizado_unique
  on public.lojas (lower(trim(dominio_customizado)))
  where dominio_customizado is not null and trim(dominio_customizado) <> '';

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
where l.ativo = true;

grant select on public.lojas_publicas to anon, authenticated;
