# Memória Arquitetural & Roadmap V2 — PetDelivery SaaS (Multi-Tenant)

> **Como retomar este projeto no futuro (em qualquer nova conversa):**
> *"Leia `GEMINI.md` e `MEMORIA-PROJETO-V2.md` para retomar o contexto completo do PetDelivery SaaS."*

- **Repositório GitHub:** `https://github.com/testeorgan-ai/new-racao-2027.git` (branch `main`)
- **Último estado consolidado antes desta memória:** V1 + Pacote 1 da V2 em produção/commit `8f1ee6a`

---

## 1. Stack e Regras Inegociáveis do Projeto

- **Modo Somente Leitura por Padrão (`GEMINI.md`):** em qualquer solicitação de auditoria, revisão ou correção de bug, entregar primeiro o diagnóstico completo + plano antes de editar código (só editar após aprovação explícita do usuário).
- **Front-end Zero-Build:** HTML5 + CSS3 + Vanilla JS puro (sem React, Next.js, Vite ou bundlers).
- **CSS 100% por Variáveis (`css/theme.css`):** `css/style.css`, `css/admin.css` e `css/landing.css` consomem apenas tokens `:root` de `css/theme.css` — **zero `#hex` e zero `rgb()`/`rgba()` literais**.
- **Back-end Serverless:** funções em `api/*.js` hospedadas na Vercel, lendo segredos exclusivamente via `process.env`.
- **Banco & Auth:** Supabase PostgreSQL + Auth + Storage (`product-images` com conversão automática de fotos no front-end para **WebP**) + **RLS restritivo** por `loja_id` e `owner_id`.
- **Integridade de Valores:** preços, variações de peso/granel, taxas de entrega (fixa ou por bairro) e cupons são sempre validados e recalculados no servidor (`api/create-order.js`, `api/saas-checkout.js`, `api/validate-coupon.js`).

---

## 2. Rotas e Arquitetura Multi-Tenant

| Rota | Função | Arquivos Principais |
| --- | --- | --- |
| `/` (no host da plataforma, sem `?loja=`) | Redireciona automaticamente para `/vender` (mantém vitrine para `?loja=slug`, domínios próprios, `?p=` e `?recuperar_senha=1`) | `js/store-context.js`, `index.html` |
| `/vender` e `/planos` | Página comercial de captação com planos ao vivo do Supabase, alternador Mensal/Anual e destaque do Trial Grátis | `vender.html`, `js/landing.js`, `css/landing.css` |
| `/?loja=slug` ou `https://dominio-proprio.com.br` | Vitrine multi-tenant da loja (identificada por `dominio_customizado` ou `?loja=slug` via view segura `lojas_publicas`) | `index.html`, `js/store-context.js`, `js/shipping.js`, `js/app.js`, `sw.js` |
| `/p/:id` | Página de produto com meta tags Open Graph/Schema.org renderizadas no servidor para crawlers (WhatsApp/Instagram/Google) | `api/product-page.js` |
| `/sitemap.xml` | Sitemap dinâmico multi-tenant | `api/sitemap.js` |
| `/admin` | Painel administrativo do lojista (onboarding, produtos, pedidos, dashboard, bairros, cupons, radar de recompra, assinatura SaaS) | `admin.html`, `js/admin.js`, `css/admin.css` |
| `/superadmin` | Painel Master do Dev (controle global do SaaS, lojas, planos, faturas, trial grátis) | `superadmin.html`, `js/superadmin.js`, `api/superadmin.js` |

---

## 3. Planos, Anualidade (2 Meses Grátis) e Teste Grátis

### Regra de Cobrança Mensal vs. Anual (`api/saas-checkout.js`)
- **Mensal (`30 dias`):** cobra `preco_mensal` configurado em `public.planos_saas`.
- **Anual (`365 dias`):** válido para **qualquer plano** — cobra `preco_mensal * 10` (**paga 10 meses, ganha 2 meses grátis**) e libera **365 dias** automaticamente na aprovação do Mercado Pago (`api/webhook-saas-mp.js` + `activateSaasInvoiceAndExtendStore` em `api/_lib/utils.js`).
- A UI abre selecionada em **Anual** por padrão tanto em `/vender` quanto em `/admin`.

### Regra de Teste Grátis (Configurável no `/superadmin`)
- Colunas `saas_config.dias_teste_gratis` (padrão `7`; `0` desativa) e `saas_config.plano_teste_gratis` (padrão `'pro'`).
- Aplicado no trigger `enforce_lojas_prepaid_insert()`: quando `dias_teste_gratis > 0` e for a **primeira loja** daquele `owner_id` *(trava anti-abuso)*, a loja já nasce `ativo = true`, `status_assinatura = 'trial'` e liberada até `hoje + X dias`. Ao expirar `assinatura_valida_ate`, `is_loja_ativa()` e `lojas_publicas` bloqueiam a vitrine até o pagamento.

### Matriz Comparativa dos Planos

| Recurso | Básico (`R$ 49,90/mês` • `R$ 499,00/ano`) | Pro (`R$ 89,90/mês` • `R$ 899,00/ano`) | Enterprise (`R$ 149,90/mês` • `R$ 1.499,00/ano`) |
| --- | :---: | :---: | :---: |
| Produtos cadastrados | Até **50** | Ilimitados | Ilimitados |
| Variações de peso / granel + WebP | Sim | Sim | Sim |
| Entrega local (taxa fixa) + Retirada | Sim | Sim | Sim |
| Pagamento na entrega (Dinheiro c/ troco + Maquininha) | Sim | Sim | Sim |
| Login do cliente + Histórico + Recompra 1 clique | Sim | Sim | Sim |
| Esqueci minha senha (`/admin` e Vitrine) | Sim | Sim | Sim |
| Sinalizador sonoro de pedidos (12s) + Impressão Térmica 80mm/58mm | Sim | Sim | Sim |
| Aba inicial ao logar no `/admin` | `Produtos` | `Dashboard` | `Dashboard` |
| Dashboard: Resumo (Hoje/7d/Mês) + Gráfico + Caixa + Calendário | Sim | Sim | Sim |
| Dashboard Avançado (Top 5 Produtos/Bairros, Estoque Baixo, Exportar CSV) | Não | **Sim** | **Sim** |
| Domínio Próprio (`sualoja.com.br`) | Não | **Sim** | **Sim** |
| Mercado Pago Online (Checkout Bricks Pix/Cartão na conta do lojista) | Não | **Sim** | **Sim** |
| Taxa de Entrega por Bairro (`bairros_entrega` + bloqueio de área + ViaCEP) | Não | **Sim** | **Sim** |
| Cupons de Desconto (% ou R$ fixo) | Não | **Sim** | **Sim** |
| Notificações push no App `ntfy` por loja | Não | Não | **Sim** |
| Radar de Recompra (WhatsApp + Web Push nativo VAPID + cron diário) | Não | Não | **Sim** |
| Calendário com marcação de recompras previstas | Não | Não | **Sim** |
| Suporte 24h Prioritário | Não | Não | **Sim** |

---

## 4. Tudo o que Já Foi Implementado (V1 + Pacote 1 da V2)

- **Vitrine & Checkout:**
  - Tema dinâmico por loja (`--cor-primaria`, `--cor-secundaria`), logo, slogan, status Aberta/Fechada e pedido mínimo.
  - Variações de peso/embalagem/granel e atributos pet (`marca`, `espécie`, `idade`, `porte`, `sabor`) + conversão automática de upload de imagens para **WebP**.
  - Autenticação completa do cliente final (cadastro, login, **esqueci minha senha** / `PASSWORD_RECOVERY`, histórico de pedidos isolado por `cliente_user_id` e botão **Pedir Novamente** em 1 clique).
  - Cupons de desconto validados no servidor (`/api/validate-coupon` e `/api/create-order`).
  - Entrega local por taxa fixa **ou** por tabela de bairros (`Pro`/`Enterprise`) com match automático pelo ViaCEP e validação estrita no servidor (bloqueando áreas não atendidas).
  - Pagamento Híbrido: Mercado Pago Online (Checkout Bricks Pix/Cartão direto na conta do lojista) ou Pagamento na Entrega (Cartão na maquininha ou Dinheiro com cálculo de troco).
  - Opt-in de Web Push nativo (`sw.js` v10 + `/api/push-subscribe` + RFC 8291 `aes128gcm` em `api/_lib/webpush.js`) para clientes das lojas Enterprise.

- **Painel do Lojista (`/admin`):**
  - Autenticação Supabase Auth com **esqueci minha senha** + onboarding guiado com criação automática das 7 categorias Pet padrão.
  - **Sinalizador ao vivo de pedidos:** polling a cada `12 segundos`, badge pulsante, contador no título da aba do navegador e alarme sonoro via Web Audio API (com toggle Mudo/Ligado).
  - **Impressão Térmica 80mm / 58mm em 1 clique:** botão `🖨️ Imprimir Comanda` na aba Pedidos e no Extrato do Dia do Dashboard (HTML sanitizado via `escapeHTML` com instruções claras de cobrança/troco para o motoboy).
  - **Dashboard Financeiro + Calendário Interativo:** faixa rápida (`Hoje` / `7 dias` / `Mês Atual`), filtros (`Hoje`, `7 dias`, `Mês Atual`, `Mês Anterior`, `Personalizado`), KPIs com variação percentual, gráfico de barras, fechamento de caixa por pagamento/modalidade, calendário mensal heatmap com Extrato do Dia clicável e relatórios avançados (`Top 5 Produtos`, `Top 5 Bairros`, `Alerta de Estoque Baixo <= 5`, `Exportar CSV`).
  - **CRUD completo:** Produtos & Pesos (`dias_recompra`), Categorias, Bairros & Taxas (`Pro`+), Cupons (`Pro`+), Radar de Recompra (`Enterprise`), Configurações da Loja & Mercado Pago, Meu Plano & Assinatura (Mensal/Anual).

- **Painel Master do Dev (`/superadmin`):**
  - Protegido por JWT Supabase + lista `SUPERADMIN_EMAILS`.
  - KPIs globais (incluindo GMV, receita SaaS e lojas em trial), gerenciamento completo das lojas (`+30 dias`, `+1 ano (365d)`, editar tudo, suspender/reativar, abrir/fechar, excluir), `+ Nova Loja`, editor ao vivo dos 3 planos e flags, histórico de faturas, pedidos globais e configuração global (auto-cadastro, manutenção, aviso global, WhatsApp suporte, dias/plano de Teste Grátis).

---

## 5. Mapa de Arquivos & Banco de Dados

- **SQL em `supabase/`:**
  - `supabase/schema.sql` — Schema master completo para novas instalações do zero.
  - Ordem das migrações incrementais (caso atualize um banco antigo):
    1. `supabase/migration-custom-domain.sql`
    2. `supabase/migration-superadmin-saas.sql`
    3. `supabase/migration-saas-billing.sql`
    4. `supabase/migration-plan-features.sql`
    5. `supabase/migration-retention-coupons.sql`
    6. `supabase/migration-annual-billing.sql`
    7. `supabase/migration-v2-trial-bairros.sql` *(inclui conversão automática caso exista `bairros_entrega` legado sem `loja_id`)*
  - *(Arquivos legados mono-loja mantidos apenas para histórico: `supabase/schema-master.sql`, `supabase/migration-local-delivery.sql`, `database/setup-supabase.sql`.)*
- **Serverless em `api/`:**
  - `api/_lib/utils.js`, `api/_lib/webpush.js`
  - `api/create-order.js`, `api/create-payment.js`, `api/webhook-mp.js`
  - `api/validate-coupon.js`, `api/push-subscribe.js`, `api/recompra-cron.js` (`cron 0 13 * * *`)
  - `api/saas-checkout.js`, `api/webhook-saas-mp.js`, `api/superadmin.js`
  - `api/product-page.js`, `api/sitemap.js`, `api/keep-alive.js` (`cron 0 12 * * *`)
- **Front-end e Guias:**
  - Páginas: `index.html`, `vender.html`, `admin.html`, `superadmin.html`
  - Scripts: `js/config.js`, `js/utils.js`, `js/notify.js`, `js/store-context.js`, `js/shipping.js`, `js/app.js`, `js/landing.js`, `js/admin.js`, `js/superadmin.js`
  - Estilos: `css/theme.css`, `css/style.css`, `css/landing.css`, `css/admin.css`
  - Documentação: `docs/MANUAL-VERCEL-ENV.md`, `DEPLOY-NOVO-CLIENTE.md`, `MEMORIA-PROJETO-V2.md`

---

## 6. Checklist Rápido ao Retomar o Projeto

1. Confirmar no **Supabase SQL Editor** que as migrações `migration-retention-coupons.sql`, `migration-annual-billing.sql` e `migration-v2-trial-bairros.sql` já foram executadas sem erro.
2. Conferir no **Supabase Auth**:
   - **Redirect URLs:** incluir `https://new-racao-2027.vercel.app/**` (e domínios próprios ativos) para o fluxo **Esqueci minha senha**.
   - **Confirm email:** manter desativado (ou usar SMTP próprio) para não travar novos lojistas/clientes.
3. Conferir na **Vercel (Environment Variables)**:
   - Obrigatórias: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPERADMIN_EMAILS`, `SAAS_MP_ACCESS_TOKEN`.
   - Recomendadas: `SAAS_MP_WEBHOOK_SECRET`, `SITE_URL`.
   - Opcionais (Web Push Enterprise): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.

---

## 7. Próximas Etapas da V2 (O Que Vamos Construir Quando Voltarmos)

Em ordem recomendada de prioridade:

1. **Etapa V2.2 — Catálogo Mestre de Rações ("Importar em 1 Clique" — último item da Trinca de Ouro):**
   - Tabela/catálogo compartilhado gerenciado pelo Dev no `/superadmin` com marcas líderes (*Golden, Premier, Special Dog, GranPlus, Whiskas, Bravecto*, etc.), fotos em WebP e variações padrão (`1kg`, `3kg`, `10.1kg`, `15kg`, `Granel`).
   - Tela no `/admin` para o novo lojista selecionar itens em lote, ajustar preço/estoque e publicar a loja em minutos.
2. **Etapa V2.3 — PDV Rápido de Balcão / Pedido via WhatsApp (`/admin`):**
   - Lançamento rápido de pedido manual pelo atendente dentro do `/admin`, dando baixa no estoque, gerando comanda 80mm e somando corretamente no **Dashboard Financeiro**.
3. **Etapa V2.4 — Assinatura Recorrente no Cartão (`preapproval` Mercado Pago) + Régua de Vencimento:**
   - Renovação automática mensal/anual no cartão via API de assinaturas do MP e aviso automático 3 dias antes do vencimento para assinantes no Pix.
4. **Etapa V2.5 — Cashback Simples da Loja + Perfil do Pet:**
   - Crédito percentual na própria loja ("saldo para próxima compra") para fidelizar o cliente final.
   - Cadastro do pet (nome, espécie, porte, idade, aniversário) com filtro rápido na vitrine e lista de aniversariantes no `/admin`.
5. **Etapa V2.6 — Rastreio Público Ao Vivo + Banho & Tosa:**
   - Link público de acompanhamento do pedido (`/?loja=slug&pedido=PET-...`).
   - Módulo opcional de agendamento de **Banho & Tosa** (pacotes mensais e agenda por porte) para agregar valor ao plano **Enterprise**.
