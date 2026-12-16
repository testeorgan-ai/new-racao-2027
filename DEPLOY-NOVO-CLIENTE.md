# Deploy de Novo Cliente — Checklist Master White-Label (< 1 hora)

Este guia descreve o passo a passo exato para clonar o **Template Master White-Label** e colocar uma nova loja no ar (modo **Delivery Local por Bairro** ou **E-commerce Nacional via Melhor Envio**) em menos de 1 hora.

---

## Resumo do Tempo Estimado

| Etapa | Ação Principal | Tempo |
| :--- | :--- | :---: |
| 1 | Clonar o repositório do Template Master | ~5 min |
| 2 | Criar projeto no Supabase e rodar `supabase/schema-master.sql` | ~10 min |
| 3 | Trocar tema visual (`css/theme.css`), logo e favicons | ~10 min |
| 4 | Configurar nicho, textos e chaves em `js/config.js` | ~10 min |
| 5 | Atualizar `manifest.json`, meta tags Open Graph (`index.html`) e `robots.txt` | ~5 min |
| 6 | Subir na Vercel, configurar Env Vars, Webhook MP e `ntfy` | ~10 min |
| 7 | Cadastrar bairros/produtos no `/admin.html` e validar Go-Live | ~10 min |

---

## Passo 1 — Clonar o Template Master (~5 min)

1. Crie uma nova cópia / repositório para o cliente a partir deste template.
2. Abra a pasta do novo cliente localmente no seu editor.
3. Confirme que não existem arquivos `.env` de clientes anteriores na pasta raiz.

---

## Passo 2 — Banco de Dados Supabase (`supabase/schema-master.sql`) (~10 min)

1. Acesse [supabase.com](https://supabase.com/dashboard) e crie um **New Project**.
2. Vá em **SQL Editor → New Query**, cole todo o conteúdo de `supabase/schema-master.sql` e clique em **Run**.
   > *Nota:* Se estiver atualizando uma loja já existente que usava o schema antigo, rode `supabase/migration-local-delivery.sql` em vez do `schema-master.sql`.
3. **Blindagem de Autenticação (Obrigatório):**
   - Vá em **Authentication → Sign In / Providers → Email**.
   - **DESATIVE** a opção **"Allow new users to sign up"** (impede que estranhos criem contas e acessem o painel admin).
   - Vá em **Authentication → Users → Add user**, crie o e-mail e senha forte do lojista e marque **Auto Confirm User**.
4. Vá em **Project Settings → API** (ou **API Keys**) e anote:
   - `Project URL` (`SUPABASE_URL`)
   - `anon / publishable` (`SUPABASE_ANON_KEY`)
   - `service_role / secret` (`SUPABASE_SERVICE_ROLE_KEY` — **nunca** colocar no front-end)

---

## Passo 3 — Identidade Visual (`css/theme.css`) e Imagens/Favicon (~10 min)

1. Abra `css/theme.css` e ajuste as variáveis dentro de `:root`:
   - Fundos: `--bg-main`, `--bg-section-alt`, `--bg-footer`, `--bg-card`, `--bg-input`
   - Cores da marca: `--color-primary`, `--color-primary-hover`, `--color-accent`, `--color-glow`
   - Fontes e raios: `--font-heading`, `--font-body`, `--radius-sm`, `--radius-md`, `--radius-lg`
   - *Dica:* Há presets prontos comentados no rodapé de `css/theme.css` (Casa de Ração/Pet, Food/Hamburgueria, Farmácia/Empório e Boutique).
2. Substitua os arquivos de imagem em `assets/img/` mantendo exatamente os mesmos nomes e dimensões:
   - `assets/img/logo.png` (logotipo no cabeçalho da loja e admin)
   - `assets/img/favicon.ico`
   - `assets/img/favicon-16x16.png` (`16x16`)
   - `assets/img/favicon-32x32.png` (`32x32`)
   - `assets/img/apple-touch-icon.png` (`180x180`)
   - `assets/img/android-chrome-512x512.png` (`512x512` — usado também no PWA e como fallback de prévia Open Graph)

---

## Passo 4 — Configuração de Nicho e Credenciais (`js/config.js`) (~10 min)

Abra `js/config.js` e edite o objeto `STORE_CONFIG`:

1. **Modos de Operação:**
   - `nicho`: `'casa_racao'` | `'food'` | `'ecommerce'`
   - `shippingMode`: `'bairros'` (Delivery Local por Motoboy) ou `'melhor_envio'` (Frete Nacional)
   - `allowPickup`: `true` ou `false` (Retirar na loja grátis)
   - `paymentModes`:
     - `mercadoPagoOnline`: `true` / `false` (Pix e Cartão Online)
     - `payOnDelivery`: `true` / `false` (Cartão na Maquininha e Dinheiro com troco)
   - `features`:
     - `ageGate`: `false` (só `true` para lojas +18)
     - `discreetPackaging`: `false` (só `true` para envio discreto)
     - `repeatLastOrder`: `true` (botão "Pedir Novamente" em 1 clique)
     - `weightVariations`: `true` (opções de peso/embalagem como 1kg / 15kg)
2. **Identidade e Textos:**
   - Atualize `nome`, `nomeCurto`, `subtituloLogo`, `icone`, `slogan`, `whatsapp`, `whatsappExibicao`, `instagram`, `email`, `endereco`, `cidade`, `protocolPrefix` (ex: `RACAO`, `BURGER`, `LOJA`) e `storagePrefix` (ex: `racao_modelo`).
   - Ajuste `textosLegais` e `vitrine` (barra superior, hero, diferenciais, `categoriasPadrao` e `adminPlaceholders`).
3. **Credenciais Públicas (`credentials`):**
   - `supabaseUrl`: cole a `Project URL` do Supabase.
   - `supabaseAnonKey`: cole a chave pública `anon` / `sb_publishable_...`.
   - `mpPublicKey`: cole a **Public Key** do Mercado Pago (`APP_USR-...`).
   - `gtmId`: opcional (`GTM-XXXXXXX`) — deixe `""` se não usar Google Tag Manager.

---

## Passo 5 — PWA, SEO e Meta Tags Open Graph (~5 min)

> **Importante (SEO/WhatsApp/Instagram):** Crawlers de redes sociais **não executam JavaScript client-side** na página inicial. Por isso, as meta tags estáticas da home precisam estar atualizadas diretamente no `index.html`. Já os links individuais de produtos (`/p/<id>`) têm suas meta tags Open Graph geradas dinamicamente no servidor por `api/product-page.js`.

1. **`manifest.json`:**
   - Atualize `"name"`, `"short_name"`, `"description"`, `"background_color"` (igual ao `--bg-main`) e `"theme_color"` (igual ao `--color-primary`).
2. **`index.html`:**
   - Atualize `<title>`, `<meta name="theme-color">`, `<meta name="description">` e `<script id="storeJsonLd">`.
   - Atualize as tags **Open Graph**: `og:site_name`, `og:title`, `og:description`, `og:image` (use a URL absoluta `https://DOMINIO-DO-CLIENTE/assets/img/android-chrome-512x512.png` para garantir prévia no WhatsApp) e adicione `<meta property="og:url" content="https://DOMINIO-DO-CLIENTE/" />`.
   - Atualize as tags `twitter:title`, `twitter:description` e `twitter:image`.
3. **`robots.txt`:**
   - Adicione ao final a linha com o domínio final do cliente:
     `Sitemap: https://DOMINIO-DO-CLIENTE/sitemap.xml`

---

## Passo 6 — Deploy na Vercel, Variáveis de Ambiente, Webhook MP e `ntfy` (~10 min)

1. Importe o repositório na [vercel.com](https://vercel.com) (Framework Preset: **Other** / sem build command).
2. Em **Settings → Environment Variables**, cadastre em **Production**:

| Variável | Obrigatória? | Descrição / Exemplo |
| :--- | :---: | :--- |
| `SUPABASE_URL` | **Sim** | `https://seuprojeto.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | **Sim** | Chave secreta `service_role` do Supabase |
| `MP_ACCESS_TOKEN` | **Sim** (se MP ativo) | Access Token de Produção do Mercado Pago |
| `MP_WEBHOOK_SECRET` | **Recomendada** | Assinatura secreta do Webhook do Mercado Pago |
| `MP_STATEMENT_DESCRIPTOR` | Opcional | Nome curto exibido na fatura do cartão (até 13 chars) |
| `NTFY_TOPIC` | **Recomendada** | Tópico secreto no `ntfy.sh` (ex: `racao-silva-9k4m2p`) |
| `NTFY_SERVER` | Opcional | Servidor `ntfy` customizado (padrão `https://ntfy.sh`) |
| `SITE_URL` | **Recomendada** | Domínio oficial (ex: `https://racaosilva.com.br`) |
| `STORE_NAME` | Opcional | Nome da loja para meta tags SSR `/p/:id` |
| `ORDER_PROTOCOL_PREFIX` | Opcional | Prefixo do protocolo (sobrescreve `STORE_CONFIG.protocolPrefix`) |
| `MELHOR_ENVIO_TOKEN` | Só se `melhor_envio` | Token da API Melhor Envio |
| `MELHOR_ENVIO_ORIGIN_CEP` | Só se `melhor_envio` | CEP de origem (8 dígitos) |
| `MELHOR_ENVIO_SANDBOX` | Só se `melhor_envio` | `false` em produção |
| `MELHOR_ENVIO_USER_AGENT` | Só se `melhor_envio` | `NomeDaLoja (email@dominio.com)` |

3. Clique em **Deploy** (ou **Redeploy** após salvar as variáveis).
4. **Configurar Webhook no Mercado Pago:**
   - No painel Mercado Pago Developers → sua aplicação → **Webhooks → Configurar notificações**.
   - URL de produção: `https://DOMINIO-DO-CLIENTE/api/webhook-mp`.
   - Evento: marque **Pagamentos (`payment`)**, salve e copie a **Assinatura secreta** para `MP_WEBHOOK_SECRET` na Vercel (faça Redeploy se adicionar depois).
5. **Configurar App `ntfy` no celular do lojista:**
   - Instale o app **ntfy** (Android/iOS) e inscreva-se exatamente no tópico definido em `NTFY_TOPIC`.

---

## Passo 7 — Setup Inicial no Admin (`/admin.html`) & Checklist de Go-Live (~10 min)

1. Acesse `https://DOMINIO-DO-CLIENTE/admin.html` e faça login com o usuário criado no Passo 2.
2. **Aba Bairros & Taxas** *(se `shippingMode === 'bairros'`)*: cadastre todos os bairros atendidos com taxa, valor de frete grátis (opcional) e tempo estimado.
3. **Aba Produtos & Estoque**: cadastre os primeiros produtos (adicione variações de peso/tamanho quando aplicável, ex: `1kg`, `3kg`, `15kg`).
4. **Aba Configurações**: ajuste desconto Pix, parcelas máximas, texto de retirada, horário automático de funcionamento e mensagem de loja fechada.
5. **Teste de Ponta a Ponta (Go-Live):**
   - [ ] Abrir vitrine no celular e testar seleção de variações de peso (preço atualiza na hora).
   - [ ] Testar escolha de bairro + regra de frete grátis automático + opção Retirar na loja.
   - [ ] Testar o switch **Loja Aberta / Loja Fechada** no topo do Admin e confirmar que a vitrine exibe o banner e bloqueia pedidos quando fechada.
   - [ ] Reabrir a loja e fazer 1 pedido de teste **Dinheiro na Entrega (com troco)**: confirmar gravação como `Aguardando Preparo`, baixa de estoque e chegada imediata do push no `ntfy` com modalidade `MOTOBOY`, bairro e troco.
   - [ ] Fazer 1 pedido de teste **Pix Online**: confirmar geração do QR Code, pagamento, mudança automática para `Pago` via webhook e chegada do push no `ntfy`.
   - [ ] Testar o botão **"Pedir Novamente"** após concluir o pedido.
