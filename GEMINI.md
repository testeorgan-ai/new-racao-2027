# Regras do Projeto — E-commerce (HTML/JS + Supabase + Mercado Pago + Melhor Envio)

## 1. Regra de Ouro: Modo Somente Leitura por Padrão
- **NUNCA** edite, crie, mova ou apague arquivos automaticamente sem autorização explícita.
- Em qualquer pedido de auditoria, revisão, melhoria ou correção de bug, entregue primeiro:
  1. O diagnóstico completo (apontando arquivo e linha exata).
  2. O plano de ação passo a passo e o trecho de código proposto.
- Aguarde a aprovação explícita do usuário (ex.: *"Pode aplicar o item 1"*) antes de executar qualquer alteração no repositório.

## 2. Arquitetura e Stack
- **Front-end:** HTML5, CSS3 e JavaScript puro (Vanilla JS), sem frameworks pesados. Mantenha a simplicidade e evite adicionar dependências desnecessárias.
- **Back-end / Serverless:** Rotas na pasta `/api` (hospedadas na Vercel).
- **Banco de Dados e Auth:** Supabase (PostgreSQL + RLS).
- **Pagamentos:** Mercado Pago (Checkout Transparente + Webhooks).
- **Frete:** Melhor Envio (API de cotação).

## 3. Diretrizes Obrigatórias de Segurança
- **Supabase:** Apenas a chave pública (`anon key`) pode existir no front-end. Nunca exponha `service_role` em código público ou repositórios. Toda tabela sensível deve possuir políticas de RLS (Row Level Security) restritivas.
- **Integridade de Valores:** O front-end nunca é fonte de verdade para preços, descontos ou valor de frete. Qualquer cálculo enviado ao Mercado Pago deve ser validado/recalculado no back-end (`/api`) consultando os valores reais no Supabase e no Melhor Envio.
- **Webhooks:** Todo webhook do Mercado Pago deve validar a assinatura (`x-signature` com o webhook secret) e consultar o status real do pagamento na API antes de atualizar pedidos ou baixar estoque.
- **Prevenção de XSS:** Evite inserir dados externos (inputs de usuário, parâmetros de URL ou textos vindos do banco) diretamente via `innerHTML` sem sanitização; prefira `textContent` ou funções seguras de criação de elementos.
- **Credenciais:** Tokens como `MELHOR_ENVIO_TOKEN`, `MP_ACCESS_TOKEN` e secrets devem vir exclusivamente de variáveis de ambiente (`process.env`).

## 4. Padrões de Código e Manutenibilidade
- **Modularização:** Centralize funções reutilizáveis (formatação de moeda em `BRL`, máscaras de CEP/CPF, cliente Supabase e tratamento de erros de `fetch`) em arquivos utilitários limpos, evitando duplicação.
- **Proteção de Fluxos Críticos:** Ao sugerir refatorações, garanta que os fluxos de carrinho, cálculo de frete, geração de pagamento (Pix/Cartão) e retorno de webhook continuem funcionando sem quebrar compatibilidade.
- **SEO e Compartilhamento:** Considere que crawlers (Google, WhatsApp, Instagram) não executam JS client-side; soluções de meta tags dinâmicas (`Open Graph`) devem respeitar a estrutura atual de HTML/JS + Serverless.

## 5. Formato de Resposta Preferido
- Seja direto, objetivo e organize relatórios por prioridade (**Crítica**, **Alta**, **Média**, **Baixa**).
- Ao propor alterações em banco de dados (SQL/RLS), forneça os comandos prontos para rodar no SQL Editor do Supabase e alerte caso alguma política possa bloquear operações administrativas.
