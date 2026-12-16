# Guia de Implantação & Onboarding — PetDelivery SaaS (Multi-Tenant)

Este guia descreve:
1. **Onboarding de um Novo Cliente Lojista (< 5 minutos)** sem precisar clonar código nem fazer novo deploy.
2. **Implantação da Plataforma SaaS do Zero (< 30 minutos)** caso esteja subindo um novo ambiente próprio.

---

## Parte 1 — Onboarding de Novo Lojista (< 5 min, Zero Deploy Novo)

Como a plataforma é **Multi-Tenant**, todos os lojistas rodam na mesma aplicação publicada na Vercel, isolados por `loja_id` no Supabase (`?loja=slug` ou domínio próprio).

### Opção A — Auto-Cadastro (Self-Service pelo Lojista)
1. Envie o link da página comercial da plataforma: `https://SEU-DOMINIO/vender` (ou `/planos`, ou a própria raiz `/` sem `?loja=`).
2. O lojista escolhe o plano (**Básico**, **Pro** ou **Enterprise**) no ciclo **Mensal (30 dias)** ou **Anual (365 dias com 2 meses grátis)** e cai em `/admin?modo=cadastro&plano=...&periodo=...`.
3. Ele cria e-mail/senha, preenche o onboarding da loja (nome, slug `?loja=`, WhatsApp, cidade, taxa de motoboy e pedido mínimo) e paga a primeira assinatura via Mercado Pago Checkout Pro.
4. Assim que o pagamento é aprovado (`/api/webhook-saas-mp` ou retorno imediato no `/admin`), a vitrine `https://SEU-DOMINIO/?loja=slug` é liberada automaticamente.

### Opção B — Criação Assistida pelo Dono do SaaS (`/superadmin`)
1. Acesse `https://SEU-DOMINIO/superadmin` com um e-mail listado em `SUPERADMIN_EMAILS`.
2. Clique em **+ Nova Loja**, informe e-mail, senha inicial, nome, slug, WhatsApp, cidade e plano.
3. A loja nasce ativa com as 7 categorias padrão de Casa de Ração (`Rações Cães`, `Rações Gatos`, `Petiscos`, `Higiene & Banho`, `Acessórios`, `Farmácia Pet`, `Aves & Roedores`).
4. Nos cards das lojas, você pode usar **✅ +30 dias** ou **🎁 +1 ano (365d)** caso receba o pagamento via Pix direto por fora.

### Recursos por Plano
- **Plano Básico:** até 50 produtos, variações de peso/granel, entrega motoboy / retirada grátis, pagamento na entrega (dinheiro com troco ou maquininha), login + histórico do cliente, sinalizador de novos pedidos em 12s, Dashboard com resumo + calendário financeiro.
- **Plano Pro:** tudo do Básico + produtos ilimitados + **Mercado Pago Online** (Pix/Cartão direto na conta do lojista) + **Domínio Próprio** + **Cupons de Desconto** + **Dashboard Avançado** (Top Produtos, Top Bairros, Alerta de Estoque Baixo e Exportar CSV).
- **Plano Enterprise:** tudo do Pro + notificações push instantâneas no app **ntfy** + **Radar e Web Push de Recompra** (baseado nos dias de duração da ração) + **Suporte 24h Prioritário**.

### Conectar Domínio Próprio do Lojista (Pro e Enterprise)
1. Na **Vercel** (projeto principal) → **Settings → Domains**, adicione o domínio do cliente (ex.: `racoessilva.com.br`).
2. No provedor de DNS do lojista (Registro.br, Cloudflare, GoDaddy):
   - Registro `@` (raiz): tipo **`A`** apontando para **`76.76.21.21`**.
   - Registro `www`: tipo **`CNAME`** apontando para **`cname.vercel-dns.com`**.
3. No painel `/admin` → **Minha Loja & Mercado Pago** (ou via `/superadmin`), preencha **Domínio Próprio** com `racoessilva.com.br`.
4. Ao acessar `https://racoessilva.com.br`, `js/store-context.js` identifica automaticamente a loja correta sem precisar de `?loja=`.

---

## Parte 2 — Subir uma Nova Instância da Plataforma do Zero (< 30 min)

### Passo 1 — Banco de Dados no Supabase
1. Crie um projeto em [supabase.com/dashboard](https://supabase.com/dashboard).
2. No **SQL Editor → New Query**, execute todo o conteúdo de [`supabase/schema.sql`](supabase/schema.sql).
   - *Caso esteja apenas atualizando um banco antigo*, execute na ordem apenas as migrações pendentes:
     1. [`supabase/migration-superadmin-saas.sql`](supabase/migration-superadmin-saas.sql)
     2. [`supabase/migration-saas-billing.sql`](supabase/migration-saas-billing.sql)
     3. [`supabase/migration-plan-features.sql`](supabase/migration-plan-features.sql)
     4. [`supabase/migration-retention-coupons.sql`](supabase/migration-retention-coupons.sql)
     5. [`supabase/migration-annual-billing.sql`](supabase/migration-annual-billing.sql)
3. **Configurar Supabase Auth:**
   - Em **Authentication → Sign In / Providers → Email**, garanta que **Enable Email provider** esteja ativo.
   - Recomendado desativar **Confirm email** (ou configurar um SMTP próprio em *Project Settings → Authentication → SMTP Settings*) para que novos lojistas e clientes não fiquem bloqueados pelo limite padrão de e-mails gratuitos.
   - Em **Authentication → URL Configuration → Redirect URLs**, adicione `https://SEU-DOMINIO/**` para que o fluxo **Esqueci minha senha** (`/admin` e vitrine) redirecione corretamente.

### Passo 2 — Identidade e Credenciais Públicas
1. Edite [`js/config.js`](js/config.js):
   - `platformName` / `platformTagline`
   - `platformHosts` (se usar domínio próprio para a plataforma SaaS principal, ex.: `["app.seusaas.com.br"]`)
   - `credentials.supabaseUrl` e `credentials.supabaseAnonKey` (apenas a chave pública `anon`)
2. Ajuste cores padrão, fontes e raios em [`css/theme.css`](css/theme.css), além de favicons/logo em `assets/img/` e `manifest.json`.

### Passo 3 — Deploy na Vercel e Variáveis de Ambiente
1. Importe o repositório na [vercel.com](https://vercel.com) com **Framework Preset: Other** (zero-build).
2. Configure todas as variáveis obrigatórias e recomendadas seguindo o guia [`docs/MANUAL-VERCEL-ENV.md`](docs/MANUAL-VERCEL-ENV.md) (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPERADMIN_EMAILS`, `SAAS_MP_ACCESS_TOKEN`, `SAAS_MP_WEBHOOK_SECRET` e opcionalmente chaves `VAPID_*`).
3. Faça **Redeploy** e cadastre o webhook `https://SEU-DOMINIO/api/webhook-saas-mp` no Mercado Pago Developers.

---

## Checklist Final de Go-Live

- [ ] Acessar `https://SEU-DOMINIO/` sem `?loja=` e confirmar abertura da página comercial `/vender` com alternador **Mensal / Anual (2 meses grátis)**.
- [ ] Entrar em `/superadmin` com o e-mail de `SUPERADMIN_EMAILS` e verificar os planos e configurações globais.
- [ ] Criar uma loja teste no `/admin?modo=cadastro`, testar onboarding e geração de fatura no Mercado Pago (Mensal e Anual).
- [ ] No `/admin` (plano Pro/Enterprise), testar abertura no **📊 Dashboard**, calendário interativo, cadastro de produto com variações de peso + `dias_recompra` e criação de cupom.
- [ ] Abrir a vitrine `https://SEU-DOMINIO/?loja=slug-teste`, testar login do cliente, aplicação de cupom, envio de pedido (com sinalizador 12s tocando no `/admin`) e histórico com **Pedir Novamente**.
- [ ] Testar **Esqueci minha senha** no `/admin` e no modal de cliente da vitrine.
