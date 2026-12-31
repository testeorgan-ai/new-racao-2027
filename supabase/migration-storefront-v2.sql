-- ============================================================================
-- MIGRAÇÃO VITRINE V2 — HORÁRIO DE FUNCIONAMENTO OPCIONAL POR LOJA
-- ============================================================================
-- Execute no SQL Editor do Supabase.
-- Padrão vazio ('') para não inventar horário em lojas existentes:
-- enquanto estiver vazio, a vitrine não exibe horário nem status aberto/fechado.
-- ============================================================================

alter table public.lojas
  add column if not exists horario_funcionamento text not null default '';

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
