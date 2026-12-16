# Manual de Variáveis de Ambiente na Vercel — PetDelivery SaaS

Este guia lista **todas as variáveis de ambiente** usadas pelas funções serverless (`api/*.js`) da plataforma multi-tenant **PetDelivery SaaS**, onde obter cada chave e como configurá-las na Vercel.

> **Regra de ouro da Vercel:** sempre que criar ou alterar qualquer variável em **Settings → Environment Variables**, marque **Production** (e *Preview* se desejar) e faça um **Redeploy** (*Deployments → ⋮ → Redeploy*) para que a mudança entre em vigor.

---

## 1. Resumo das Variáveis de Ambiente

| Variável | Status | Exemplo de Valor | Para que serve |
| --- | --- | --- | --- |
| `SUPABASE_URL` | **Obrigatória** | `https://seuprojeto.supabase.co` | URL da API do seu projeto Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | **Obrigatória** | `eyJhbGciOiJI...` ou `sb_secret_...` | Chave secreta usada **exclusivamente no back-end** (`/api/*`) para criar pedidos, validar preços/cupons, ler tokens das lojas e liberar assinaturas |
| `SUPERADMIN_EMAILS` | **Obrigatória** | `dev@seudominio.com` | E-mail(s) autorizados a acessar `/superadmin` (separados por vírgula ou espaço) |
| `SAAS_MP_ACCESS_TOKEN` | **Obrigatória** (p/ cobrar planos) | `APP_USR-1234567890...` | Access Token da **sua** conta Mercado Pago para cobrar as assinaturas SaaS (Mensal e Anual) via Checkout Pro |
| `SAAS_MP_WEBHOOK_SECRET` | **Recomendada** | `a1b2c3d4e5f6...` | Assinatura secreta do Webhook do Mercado Pago do SaaS (`x-signature`) em `/api/webhook-saas-mp` |
| `SITE_URL` *(ou `PUBLIC_URL`)* | **Recomendada** | `https://seudominio.com.br` | Domínio oficial da plataforma (usado nos webhooks, links de retorno e sitemap quando `VERCEL_PROJECT_PRODUCTION_URL` não bastar) |
| `VAPID_PUBLIC_KEY` | Opcional (Enterprise Push) | `BEl62iUYgUivxIkv...` | Chave pública EC P-256 (65 bytes em base64url) para Web Push nativo de lembretes de recompra |
| `VAPID_PRIVATE_KEY` | Opcional (Enterprise Push) | `UUxI4O8-FbRouAev...` | Chave privada EC P-256 (32 bytes em base64url) para assinar notificações Web Push |
| `VAPID_SUBJECT` | Opcional (Enterprise Push) | `mailto:suporte@seudominio.com.br` | Contato administrativo exigido pelo protocolo VAPID |
| `SUPABASE_ANON_KEY` | Opcional | `eyJhbGciOiJI...` | Chave pública anon (caso não queira depender do fallback de `js/config.js` no servidor) |
| `MP_WEBHOOK_SECRET` | Opcional | `secreto_global_mp` | Segredo global alternativo de `x-signature` para `/api/webhook-mp` caso alguma loja não configure o próprio |
| `NTFY_TOPIC` | Opcional | `petdelivery-dev-fallback` | Tópico ntfy global de fallback caso alguma loja Enterprise não informe `ntfy_topic` próprio |

> **Variáveis automáticas da Vercel:** `VERCEL_PROJECT_PRODUCTION_URL` e `VERCEL_URL` são injetadas automaticamente pela Vercel e usadas como fallback quando `SITE_URL` não está definida.

---

## 2. Diferença entre Mercado Pago do SaaS e Mercado Pago do Lojista

A arquitetura é **100% multi-tenant**, separando as duas pontas financeiras:

1. **Assinaturas da Plataforma (Lojista → Você / Dono do SaaS):**
   - Usa **`SAAS_MP_ACCESS_TOKEN`** e **`SAAS_MP_WEBHOOK_SECRET`** configurados **na Vercel**.
   - Cobrança gerada por `/api/saas-checkout` (planos Mensal ou Anual com 2 meses grátis).
   - Webhook apontando para `https://SEU-DOMINIO-PRINCIPAL/api/webhook-saas-mp`.
2. **Pedidos dos Clientes Finais (Tutor → Lojista):**
   - Nos planos **Pro** e **Enterprise**, cada lojista informa **sua própria Public Key, Access Token e Webhook Secret** dentro de `/admin` → **Minha Loja & Mercado Pago**.
   - Esses tokens ficam salvos na tabela `public.lojas` (protegidos contra leitura pública no front-end e lidos apenas no servidor via `SUPABASE_SERVICE_ROLE_KEY`).
   - `/api/create-payment` envia automaticamente `notification_url` com `?loja_id=<ID_DA_LOJA>` para `/api/webhook-mp`.

---

## 3. Onde Obter Cada Chave

### A) Supabase (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`)
1. Acesse o [Supabase Dashboard](https://supabase.com/dashboard) e abra seu projeto.
2. Vá em **Project Settings → API** (ou **API Keys**).
3. Copie:
   - **Project URL** → `SUPABASE_URL` na Vercel (e em [`js/config.js`](../js/config.js)).
   - **service_role / secret** → `SUPABASE_SERVICE_ROLE_KEY` **somente na Vercel** (nunca coloque em `js/config.js`).
   - **anon / publishable** → em `js/config.js` (e opcionalmente em `SUPABASE_ANON_KEY` na Vercel).

---

### B) Acesso do Dono da Plataforma (`SUPERADMIN_EMAILS`)
1. Cadastre o seu e-mail pessoal de administrador no **Supabase Auth** (*Authentication → Users → Add user*, marcando **Auto Confirm User**).
2. Na Vercel, crie `SUPERADMIN_EMAILS` com esse e-mail exato (ex.: `seuemail@gmail.com`).
3. Acesse `https://SEU-DOMINIO/superadmin` e faça login com esse e-mail e senha.

---

### C) Mercado Pago do SaaS (`SAAS_MP_ACCESS_TOKEN` e `SAAS_MP_WEBHOOK_SECRET`)
1. Entre no [Mercado Pago Developers](https://www.mercadopago.com.br/developers/panel) com a **sua** conta (quem recebe as mensalidades/anuidades).
2. Abra ou crie uma aplicação **Checkout Pro** e em **Credenciais de Produção** copie o **Access Token** → cole em `SAAS_MP_ACCESS_TOKEN`.
3. Garanta que exista uma **Chave Pix ativa** nessa conta do Mercado Pago.
4. Em **Webhooks → Configurar notificações**:
   - **URL de produção:** `https://SEU-DOMINIO-PRINCIPAL/api/webhook-saas-mp`
   - **Eventos:** marque **Pagamentos (`payment`)** e salve.
   - Copie a **Assinatura secreta** gerada → cole em `SAAS_MP_WEBHOOK_SECRET`.

---

### D) Chaves VAPID para Web Push Nativo de Recompra (`Plano Enterprise` — Opcional)
O sistema possui envio nativo de Web Push (`api/_lib/webpush.js`) sem dependências npm externas. Para ativar o envio no navegador/PWA do cliente final (além do Radar de WhatsApp em 1 clique, que funciona sempre):

1. Execute este comando único no terminal com Node.js para gerar seu par de chaves P-256 no formato exato (`65 bytes` pública / `32 bytes` privada em base64url):
   ```bash
   node -e "const c=require('crypto').createECDH('prime256v1');c.generateKeys();const enc=b=>b.toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');console.log('VAPID_PUBLIC_KEY='+enc(c.getPublicKey()));console.log('VAPID_PRIVATE_KEY='+enc(c.getPrivateKey()));"
   ```
2. Copie os valores gerados para `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` na Vercel e adicione `VAPID_SUBJECT=mailto:suporte@seudominio.com.br`.

---

## 4. Como Cadastrar na Vercel

1. Acesse [vercel.com](https://vercel.com) → selecione o projeto.
2. Entre em **Settings → Environment Variables**.
3. Para cada variável:
   - Digite o **Key** exatamente em MAIÚSCULAS, sem espaços.
   - Cole o **Value** sem aspas extras.
   - Marque **Production** e clique em **Save**.
4. Ao finalizar, vá em **Deployments**, clique em **⋮** no deploy mais recente e execute **Redeploy**.

---

## 5. Modelo Pronto para Referência

```env
# SUPABASE
SUPABASE_URL=https://seu-projeto.supabase.co
SUPABASE_SERVICE_ROLE_KEY=cole_aqui_a_service_role_key

# DONO DO SAAS (/superadmin)
SUPERADMIN_EMAILS=seuemail@gmail.com

# MERCADO PAGO DO SAAS (RECEBE ASSINATURAS MENSAL/ANUAL)
SAAS_MP_ACCESS_TOKEN=APP_USR-cole_aqui_o_access_token_saas
SAAS_MP_WEBHOOK_SECRET=cole_aqui_a_assinatura_secreta_do_webhook

# URL OFICIAL DA PLATAFORMA (OPCIONAL/RECOMENDADA)
SITE_URL=https://seu-dominio-principal.com.br

# WEB PUSH NATIVO ENTERPRISE (OPCIONAL)
VAPID_PUBLIC_KEY=cole_aqui_chave_publica_65_bytes_base64url
VAPID_PRIVATE_KEY=cole_aqui_chave_privada_32_bytes_base64url
VAPID_SUBJECT=mailto:suporte@seu-dominio-principal.com.br
```

---

## 6. Diagnóstico Rápido (Vercel → Logs)

| Sintoma | O que procurar nos Logs / Resposta | Como resolver |
| --- | --- | --- |
| Erro ao finalizar pedido ou assinar plano | `SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configurados` | Cadastrar `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` em Production e fazer **Redeploy** |
| Acesso negado ao `/superadmin` | `E-mail não autorizado em SUPERADMIN_EMAILS` | Conferir `SUPERADMIN_EMAILS` na Vercel com o exato e-mail logado e fazer **Redeploy** |
| Checkout da assinatura SaaS falha | `SAAS_MP_ACCESS_TOKEN não configurado` ou erro `401` | Conferir o Access Token de Produção da conta Mercado Pago do SaaS |
| Assinatura paga mas loja segue pendente | Webhook rejeitado ou `x-signature` inválido | Conferir `SAAS_MP_WEBHOOK_SECRET` e URL `/api/webhook-saas-mp` no painel do Mercado Pago; o botão **↻ Verificar Pagamento** no `/admin` também consulta a API manualmente |
| Pix de pedido do cliente dá erro | `without key` ou erro `401` | O lojista precisa cadastrar a **Public Key** e **Access Token** da mesma conta MP no `/admin` e ter uma Chave Pix ativa |
| Push de recompra retorna `vapid_unconfigured` | Logs de `/api/recompra-cron` | Gerar `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` conforme Seção 3D e salvar na Vercel |
