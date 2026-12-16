-- ============================================================================
-- MIGRAÇÃO INCREMENTAL — PERMISSÕES POR PLANO (PRO/ENTERPRISE EXCLUSIVOS)
-- ============================================================================
-- Restringe ao Plano Pro e Enterprise (via flags configuráveis em planos_saas):
--   • Domínio Próprio (`permite_dominio_proprio`)
--   • Pagamento Online via Mercado Pago (`permite_mp_online`)
--   • Notificações Push no App ntfy (`permite_ntfy`)
-- No Plano Básico ficam liberados até 50 produtos e Pagamento na Entrega.
-- ============================================================================

-- 1. Novas colunas de controle em public.planos_saas
alter table public.planos_saas
  add column if not exists permite_mp_online boolean not null default false,
  add column if not exists permite_ntfy boolean not null default false;

-- 2. Atualiza os 3 planos com as travas e descrições comerciais corretas
update public.planos_saas
set
  permite_dominio_proprio = false,
  permite_mp_online = false,
  permite_ntfy = false,
  beneficios = '["Até 50 produtos cadastrados", "Link exclusivo (?loja=sua-loja)", "Entrega local via motoboy e retirada grátis", "Pagamento na Entrega (Dinheiro com troco / Maquininha)"]'::jsonb
where codigo = 'basico';

update public.planos_saas
set
  permite_dominio_proprio = true,
  permite_mp_online = true,
  permite_ntfy = true,
  beneficios = '["Produtos ilimitados", "Domínio próprio (sualoja.com.br)", "Mercado Pago Online (Pix e Cartão no site)", "Notificações instantâneas no App (ntfy)"]'::jsonb
where codigo = 'pro';

update public.planos_saas
set
  permite_dominio_proprio = true,
  permite_mp_online = true,
  permite_ntfy = true,
  beneficios = '["Tudo do Plano Pro sem limites", "Domínio próprio e Mercado Pago Online", "Notificações instantâneas no App (ntfy)", "Apoio dedicado na configuração de MP e DNS"]'::jsonb
where codigo = 'enterprise';

-- 3. Atualiza trigger de segurança para impedir alteração direta de domínio/MP/ntfy sem plano compatível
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
      coalesce(p.permite_ntfy, false)
    into v_permite_dominio, v_permite_mp, v_permite_ntfy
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
  end if;
  return new;
end;
$$;

-- 4. Recria view public.lojas_publicas respeitando permissões do plano ativo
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
