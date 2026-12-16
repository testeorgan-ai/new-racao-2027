-- ============================================================================
-- MIGRAÇÃO INCREMENTAL — CICLO ANUAL (2 MESES GRÁTIS EM QUALQUER PLANO)
-- ============================================================================
-- Execute este script no SQL Editor do Supabase para registrar o período
-- ('mensal' | 'anual') nas faturas de assinatura SaaS (`assinaturas_pagamentos`).
-- ============================================================================

alter table public.assinaturas_pagamentos
  add column if not exists periodo text not null default 'mensal';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'assinaturas_pagamentos_periodo_check'
      and conrelid = 'public.assinaturas_pagamentos'::regclass
  ) then
    alter table public.assinaturas_pagamentos
      add constraint assinaturas_pagamentos_periodo_check
      check (periodo in ('mensal', 'anual'));
  end if;
end
$$;

update public.assinaturas_pagamentos
set periodo = 'anual'
where dias_ciclo >= 360
  and periodo = 'mensal';
