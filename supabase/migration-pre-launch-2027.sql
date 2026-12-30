-- ============================================================================
-- MIGRAÇÃO PRÉ-LANÇAMENTO 10/01/2027 — PAR PETS SAAS
-- ============================================================================
-- Execute integralmente no SQL Editor do Supabase (projeto ecdumuvbusclthjsgkvy):
-- https://supabase.com/dashboard/project/ecdumuvbusclthjsgkvy/sql/new
--
-- O que este script faz (100% idempotente):
-- 1. Alinha Plano Pro com a promessa comercial ("Produtos ilimitados" => NULL)
--    e atualiza a lista de benefícios exibida em /vender e /admin.
-- 2. Cria trigger no PostgreSQL impondo `limite_produtos` do plano para
--    inserções feitas por lojistas autenticados (service_role continua livre).
-- 3. Atualiza `enforce_lojas_prepaid_insert()` para bloquear auto-cadastro via
--    REST quando `saas_config.permitir_auto_cadastro = false` (criação pelo
--    /superadmin via service_role continua funcionando normalmente).
-- ============================================================================

-- 1. Alinha Plano Pro (sem limite artificial de 150 produtos)
update public.planos_saas
set
  limite_produtos = null,
  beneficios = '["Produtos ilimitados", "Domínio próprio (sualoja.com.br)", "Mercado Pago Online (Pix e Cartão no site)", "Taxas de entrega por bairro e cupons"]'::jsonb
where codigo = 'pro';

-- 2. Trava server-side de limite de produtos por plano
create or replace function public.enforce_produtos_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limite integer;
  v_atual integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'authenticated' then
    select p.limite_produtos
      into v_limite
      from public.lojas l
      join public.planos_saas p on p.codigo = l.plano
     where l.id = new.loja_id;

    if v_limite is not null then
      select count(*)
        into v_atual
        from public.produtos pr
       where pr.loja_id = new.loja_id;

      if v_atual >= v_limite then
        raise exception 'Limite de % produtos do seu plano atingido. Faça upgrade para cadastrar mais itens.', v_limite;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_produtos_enforce_plan_limit on public.produtos;
create trigger trg_produtos_enforce_plan_limit
  before insert on public.produtos
  for each row execute function public.enforce_produtos_plan_limit();

-- 3. Trava server-side de auto-cadastro quando permitir_auto_cadastro = false
create or replace function public.enforce_lojas_prepaid_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_permitir_cadastro boolean := true;
  v_dias_trial integer := 0;
  v_plano_trial text := 'pro';
  v_is_first_store boolean := false;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'authenticated' then
    select
      coalesce(sc.permitir_auto_cadastro, true),
      coalesce(sc.dias_teste_gratis, 0),
      coalesce(sc.plano_teste_gratis, 'pro')
    into v_permitir_cadastro, v_dias_trial, v_plano_trial
    from public.saas_config sc
    where sc.id = 1;

    if not coalesce(v_permitir_cadastro, true) then
      raise exception 'Novos cadastros de loja estão temporariamente pausados. Fale com o suporte.';
    end if;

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

drop trigger if exists trg_lojas_enforce_prepaid_insert on public.lojas;
create trigger trg_lojas_enforce_prepaid_insert
  before insert on public.lojas
  for each row execute function public.enforce_lojas_prepaid_insert();
