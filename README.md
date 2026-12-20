# Plataforma Loja Global — Layon Dev (sistema único)

Um aplicativo Python só, com tudo dentro: página de venda com
checkout, liberação automática do cadastro após o pagamento, lojas
de roupas e hamburguerias, cartão fidelidade, painel do lojista e
painel do administrador. **Sem um monte de chaves: a configuração
do administrador geral são só 4 variáveis de ambiente no Render**
(`ADMIN_USUARIO`, `ADMIN_SENHA`, `TURSO_URL`, `TURSO_TOKEN`) e o
sistema sobe configurado sozinho após qualquer redeploy, sem
`/setup`. Cada dono de loja tem seu container isolado: produtos,
pedidos, clientes, financeiro e painel de uma loja nunca aparecem
para outra.

## Como o João usa (primeiro acesso → pronto)

1. **Publique um serviço só no Render** a partir deste repositório
   (o `render.yaml` da raiz já descreve tudo: instala o Python,
   compila os dois frontends e sobe o Flask servindo tudo).
2. **Cadastre as 4 variáveis do admin geral no Render** (serviço
   `plataforma-loja-global` → **Environment** → **Add Environment
   Variable**, uma por vez, depois **Save, rebuild, and deploy**):
   - `ADMIN_USUARIO` — login do administrador geral (ex.: `DuJao22`)
   - `ADMIN_SENHA` — senha do administrador geral
   - `TURSO_URL` — link do banco (`libsql://seu-banco.turso.io`)
   - `TURSO_TOKEN` — token do banco Turso

   Pronto: o sistema sobe configurado sozinho, **sem `/setup`**, e
   todo redeploy reconecta no mesmo banco sem apagar nada. Os
   segredos internos são gerados pelo próprio sistema e guardados
   no banco na nuvem. (Sem as variáveis, o `/setup` continua
   funcionando como alternativa manual — mas o ponteiro salvo só
   nele fica no disco do Render, que um redeploy pode zerar.)
3. **Única cola externa:** na tela que aparece (e depois em
   `/admin/configuracoes`, com botão copiar), pegue a URL e o token
   do webhook e cadastre na Kiwify, no produto. É isso que faz o
   pagamento aprovado liberar o link de cadastro sozinho.
4. **Venda:** a página de oferta fica em `/` e `/comprar`, com botão
   para o checkout da Kiwify (R$ 100). Pagou e aprovou → o cliente
   pega o link único de cadastro em `/obrigado`, digitando o e-mail
   da compra. O mesmo link aparece para o João no painel do admin
   (`GET /api/admin/links-cadastro`), e ele também pode gerar link
   manual por lá (cliente que pagou por fora).
5. **Loja criada:** entra no ar em `/<slug>`, cartão em
   `/<slug>/cartao`, painel do lojista em `/painel`. O **PIN de cada
   loja é aleatório**, gerado pelo sistema na criação — visível no
   painel do admin e no painel do lojista, e o admin pode regenerar.
6. **Admin único** em `/admin` (lojas, links, PINs, vagas dos 30,
   auditoria) e `/admin/configuracoes` (token do webhook, trocar
   senha/usuário, connection string do banco).

Se o Render redeployar e zerar o disco local, com as 4 variáveis
cadastradas nada se perde: o sistema reconecta no Turso e o admin
geral continua o mesmo. Sem as variáveis, basta abrir `/setup` de
novo e informar a mesma URL + token do Turso: o sistema reconhece
a configuração que já existe lá e reconecta sem apagar nada.

## Oferta

- **Primeiros 30 clientes: R$ 100,00 único, sem mensalidade.**
- A partir do 31º cliente: **R$ 29,90/mês**.
- Checkout oficial (Kiwify): https://pay.kiwify.com.br/v9oeSLZ

A compra aprovada na Kiwify dispara o webhook do backend, que ocupa
uma vaga, gera um token de ativação de uso único (validade de 7 dias;
no banco fica só o hash SHA-256) e libera o cadastro da loja.
Reembolso ou chargeback desativa a loja, invalida o token e libera a
vaga. Pix/boleto apenas gerado não libera nada — só o pagamento
aprovado.

### Banco grátis no Turso — passo a passo (recomendado)

O SQLite Cloud bloqueou a criação de projetos novos, então o banco
durável agora é o **Turso** (grátis, compatível com SQLite). O João
faz só isto, uma vez:

1. Entrar em **https://turso.tech** e criar a conta grátis (pode
   entrar com GitHub ou Google — ele mesmo digita login/senha lá).
2. No painel (app.turso.tech), clicar em **Create Database**, dar o
   nome `plataforma-loja-global`, escolher a região mais perto
   (América do Sul, se aparecer) e criar.
3. Na lista de bancos, abrir o menu do banco criado e clicar em
   **Copy URL** — é algo como `libsql://plataforma-loja-global-....turso.io`.
4. No mesmo menu, clicar em **Create Token** (token com permissão de
   escrita/leitura, sem expiração) e copiar o token — ele aparece uma
   vez só.
5. No **Render** (serviço `plataforma-loja-global` →
   **Environment**), cadastrar as **4 variáveis do admin geral**:
   `ADMIN_USUARIO`, `ADMIN_SENHA`, `TURSO_URL` (a URL copiada) e
   `TURSO_TOKEN` (o token copiado). Clicar em **Save, rebuild, and
   deploy**.
6. Conferir `GET /api/health`: deve responder `"banco": "turso"` e
   `"configurado": true` — sem precisar abrir o `/setup`.

**Senha e token vão só no Render — nunca no chat, nunca no
repositório.** O sistema nunca mostra o token de volta. Com as 4
variáveis, todo redeploy reconecta no mesmo banco e nada é apagado.
Legado aceito: `BANCO_URL` (URL+token juntos) no lugar de
`TURSO_URL`/`TURSO_TOKEN`.

Também continua aceito o SQLite Cloud (`sqlitecloud://...`), se um
dia a criação de projetos liberar.

## Arquitetura multi-loja

```
                        ┌─────────────────────────────┐
   Cliente final ──────▶│  frontend-vitrine  (roupas) │──┐
   (celular, PWA)       │  frontend-cardapio (comida) │  │
                        └─────────────────────────────┘  │ HTTPS / JSON
   Lojista ────────────▶  /ativar/<token>  ·  /painel   │
                                                         ▼
   Kiwify ──webhook──▶  ┌──────────────────────────────────────┐
   (compra aprovada)    │  backend único (Flask, no Render)    │
                        │  self-service · painel · fidelidade  │
                        └──────────────┬───────────────────────┘
                                       │ connection string via env
                                       ▼
                        ┌──────────────────────────────────────┐
                        │  SQLite Cloud (banco durável, fora   │
                        │  do Render)                          │
                        └──────────────────────────────────────┘
```

### Loja global, cliente em container isolado

Existe **uma loja global** (a plataforma) e, dentro dela, **cada
cliente é um container isolado**, identificado pelo seu `slug`
(sublink próprio). O isolamento é lógico, garantido no backend:

- **Produtos próprios** — cada loja cadastra de 1 a 50 produtos; a
  vitrine/cardápio público (`/<slug>`) só mostra os produtos daquela
  loja, buscados em `GET /api/lojas-dinamicas/<slug>`.
- **Admin próprio** — cada lojista tem login do painel
  (`POST /api/painel/login`, JWT de 7 dias) e só enxerga e edita a
  própria loja: nome, cidade, cor, WhatsApp, Instagram, prêmio, meta
  e produtos (`GET|PUT /api/painel/loja`).
- **Link próprio** — a loja vive no sublink `/<slug>` do app do seu
  nicho (roupas na vitrine, comida no cardápio), pronta para a bio do
  Instagram e para compartilhar no WhatsApp.
- **Cartão fidelidade próprio** — cada loja tem seu cartão de selos
  em `/<slug>/cartao`, com prêmio e meta configurados pelo lojista;
  carimbo e resgate são protegidos pelo PIN da loja. O cliente final
  acompanha os selos pelo celular (PWA, "Adicionar à Tela de Início")
  e, quando o emissor estiver ativo, pelo Google Wallet.

Loja desativada (reembolso/chargeback) responde 404 "loja
indisponível" no link público e o login do painel é barrado — sem
afetar nenhuma outra loja da plataforma.

### Backend único no Render

Um só serviço Flask atende todas as lojas e os dois frontends:
webhook da Kiwify, vagas, ativação, painel do lojista, cartão
fidelidade (selos, QR Code, resgate, Google Wallet) e health check.
Nada de um servidor por cliente: escalar é adicionar linhas no banco,
não infraestrutura.

### Banco na nuvem: Turso (recomendado) ou SQLite Cloud

O banco durável fica **fora do Render** — o disco do Render gratuito
é efêmero e zeraria pedidos, tokens e lojas a cada redeploy. A URL +
token são colados pelo João no `/setup` (ou em
`/admin/configuracoes`) e ficam guardados no banco local de partida
como ponteiro; nenhuma env é obrigatória. A camada
`backend/database.py` detecta o formato:

- `libsql://...turso.io` + token → **Turso** (cliente oficial
  `libsql`, conexão remota direta). Aceita tudo junto
  (`libsql://...?authToken=...`) ou URL e token em campos separados.
- `sqlitecloud://...` → SQLite Cloud (driver oficial `sqlitecloud`).
- Vazio → SQLite local efêmero (`DATABASE_PATH`), apenas para
  desenvolvimento e transição. **Nunca operar cliente pagante assim.**

As tabelas são criadas com `CREATE TABLE IF NOT EXISTS` na primeira
conexão. `GET /api/health` informa qual backend está ativo
(`"banco": "turso"`, `"sqlite-cloud"` ou `"sqlite3-local"`) sem
expor URL nem token.

### Admin geral (João)

A administração geral da plataforma é do João e fica acima dos
painéis individuais dos lojistas:

- **Admin Master (`/admin`)** — painel web geral, na rota `/admin`
  dos **dois** frontends (mesmo componente `AdminMaster.tsx`, mesmo
  backend: o João entra de qualquer um dos domínios). Login por
  usuário + senha (usuário padrão `DuJao22`, senha definida só nas
  variáveis de ambiente do Render), dashboard com números reais da
  API (lojas, vagas dos 30,
  tokens, compras), lista de lojas com busca e filtros, detalhe
  expansível, ativar/suspender loja, reemitir link de cadastro,
  liberar vaga e últimas ações de auditoria — tudo com confirmação
  e motivo registrado. O token de sessão fica só no
  `sessionStorage` do navegador. Backend em
  `backend/admin_master.py` (`/api/admin/*`); sem as variáveis
  `ADMIN_MASTER_*` no servidor, a API responde 503 e a tela mostra
  o estado honesto, sem número inventado.

- **Vendas e vagas** — dashboard da Kiwify (pedidos, reembolsos) e
  `GET /api/vagas` (vagas ocupadas/restantes dos primeiros 30).
- **Serviço e segredos** — painel do Render (deploy, logs e variáveis
  de ambiente; os valores vivem só lá, nunca no repositório).
- **Banco** — painel do Turso (URL, token e dados de todas as lojas).
- **Frontends** — projetos na Vercel (vitrine e cardápio).

O slug `admin` é reservado no cadastro e não pode ser usado por
nenhuma loja — é a rota do Admin Master acima. O painel de cada
lojista (`/painel`) segue isolado por loja, separado do admin
geral.

## Estrutura do repositório

```
plataforma-loja-global/
├── backend/               # Flask: API única de todas as lojas
│   ├── app.py             #   cartão fidelidade, QR, Wallet, health
│   ├── selfservice.py     #   webhook Kiwify, ativação, painel, vagas
│   ├── admin_master.py    #   Admin Master (/api/admin/*): resumo, lojas, vagas, auditoria
│   ├── database.py        #   SQLite Cloud (env) ou SQLite local
│   ├── test_selfservice.py
│   ├── test_admin_master.py
│   ├── requirements.txt
│   ├── render.yaml        #   Blueprint do serviço no Render
│   └── README.md          #   detalhes e limites do backend
├── frontend-vitrine/      # React + Vite + Tailwind — lojas de roupas
│   ├── src/               #   catálogo, sacola, cartão, self-service
│   ├── public/            #   PWA (manifest, service worker, ícones)
│   └── vercel.json        #   rewrite de SPA (sublinks /<slug>)
├── frontend-cardapio/     # React + Vite + Tailwind — comida
│   ├── src/               #   cardápio, carrinho, cartão, self-service
│   ├── public/            #   PWA (manifest, service worker, ícones)
│   └── vercel.json
├── .gitignore
└── README.md              # este arquivo
```

Os dois frontends são apps independentes que consomem o mesmo
backend. Cada um tem sua loja demonstrativa (ATELIÊ DEMO na vitrine,
SABOR DEMO no cardápio) e renderiza as lojas dinâmicas dos clientes
pelo sublink `/<slug>`, além das telas `/ativar/<token>`, `/painel`
e `/admin` (Admin Master, componente idêntico nos dois apps).

## Como rodar local

Pré-requisitos: Python 3.12+ e Node.js 20+.

### Backend (porta 5000)

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python app.py
```

Sem nenhuma variável definida, o backend sobe com SQLite local
(`fidelidade.db` ao lado do app) — suficiente para desenvolver e
testar. Confira em http://localhost:5000/api/health.

### Frontends (porta 3000)

```bash
cd frontend-vitrine    # ou frontend-cardapio
npm install
npm run dev
```

Por padrão os apps chamam o backend publicado no Render. Para apontar
para o backend local, crie um `.env.local` na pasta do frontend
(nunca versionado) com:

```
VITE_FIDELIDADE_API=http://localhost:5000
```

Build de produção e checagem de tipos:

```bash
npm run build   # gera dist/
npm run lint    # tsc --noEmit
```

## Variáveis de ambiente

A configuração do **administrador geral** são só 4 variáveis no
Render (Environment). Com elas, o sistema sobe configurado sozinho
após qualquer redeploy, sem `/setup`. Sem elas, o `/setup` manual
continua funcionando (usuário, senha e segredos internos na tabela
`config` do banco), mas o ponteiro do banco fica no disco efêmero
do Render. Nenhum valor de segredo vive neste repositório.

### As 4 variáveis do admin geral (Render → Environment)

| Variável | Uso |
| --- | --- |
| `ADMIN_USUARIO` | Login do administrador geral (ex.: `DuJao22`). |
| `ADMIN_SENHA` | Senha do administrador geral, colada pelo João só no Render (nunca no repo/chat). No banco fica só o hash. |
| `TURSO_URL` | Link do banco Turso (`libsql://seu-banco.turso.io`). |
| `TURSO_TOKEN` | Token do banco Turso (leitura/escrita, sem expiração). |

### Compatibilidade e opções avançadas

| Variável | Uso |
| --- | --- |
| `BANCO_URL` / `BANCO_TOKEN` | Legado: URL+token juntos (`libsql://...?authToken=...`) ou URL com token separado, no lugar de `TURSO_URL`/`TURSO_TOKEN`. |
| `SQLITE_CLOUD_CONNECTION_STRING` | Legado: URL+token do Turso ou connection string do SQLite Cloud. Sem nenhuma env e sem `/setup`, cai no SQLite local efêmero. |
| `KIWIFY_WEBHOOK_TOKEN` | Legado/opcional: sem ela, vale o token gerado pelo sistema no `/setup`. |
| `PAINEL_SECRET` | Segredo do JWT do painel do lojista (32+ caracteres). |
| `ADMIN_MASTER_USERNAME` | Usuário do login do Admin Master. Opcional: sem ela, o padrão é `DuJao22` (maiúsculas/minúsculas não importam). |
| `ADMIN_MASTER_PASSWORD` | Senha do Admin Master em texto, colada pelo João só no Render (nunca no repo/chat). Em memória, o backend compara contra um hash werkzeug dela. |
| `ADMIN_MASTER_PASSWORD_HASH` | Alternativa: hash (werkzeug) da senha do Admin Master. Sem nenhuma credencial de senha (`ADMIN_MASTER_PASSWORD`, esta ou `ADMIN_MASTER_TOKEN`), `/api/admin/*` responde 503. |
| `ADMIN_MASTER_SECRET` | Segredo do JWT admin (32+ caracteres). Sem ela, cai numa chave derivada do `PAINEL_SECRET`. |
| `ADMIN_ORIGIN` | Opcional: origem exata extra liberada no CORS para o frontend do Admin Master, se ele ganhar domínio próprio. |
| `LOJA_PIN` | Só para as lojas demo estáticas. Loja de cliente usa o PIN aleatório gerado na criação. |
| `DATABASE_PATH` | Caminho do SQLite local de fallback (dev/transição). |
| `VITRINE_URL` / `CARDAPIO_URL` | Bases públicas dos apps, usadas nos links de ativação, loja e cartão. |
| `GOOGLE_WALLET_ISSUER_ID` | Opcional: emissor do Google Wallet. |
| `GOOGLE_WALLET_SERVICE_ACCOUNT_JSON` | Opcional: service account do Google Wallet (JSON ou base64). |
| `GOOGLE_WALLET_LOJA_LOCATIONS_JSON` | Opcional: coordenadas por loja para o passe na tela bloqueada. |
| `KIWIFY_WEBHOOK_DEBUG_TOKEN` | Só desenvolvimento: nunca ligar em produção. |
| `PORT` | Definida pelo Render; localmente o padrão é 5000. |

### Frontends (Vercel → Environment Variables)

| Variável | Uso |
| --- | --- |
| `VITE_FIDELIDADE_API` | URL pública do backend. Não é segredo — variáveis `VITE_*` vão para o navegador; nunca coloque senha ou token nelas. |

## Como publicar

### 1. Backend no Render

O serviço é descrito em `backend/render.yaml` (Blueprint: runtime
Python, plano free, `pip install -r requirements.txt`, start com
gunicorn, health check em `/api/health`). A partir deste repositório
único, publique de uma destas formas:

- **Blueprint**: no Render, *New → Blueprint*, aponte para o
  repositório e informe o caminho `backend/render.yaml`; ou
- **Web Service manual**: *New → Web Service*, com **Root Directory**
  `backend`, build `pip install -r requirements.txt` e start
  `gunicorn app:app --bind 0.0.0.0:$PORT`.

Depois, em **Environment**, cadastre as variáveis da tabela acima
(as marcadas `sync: false` no `render.yaml` pedem o valor no painel).
Faça o redeploy e confira `GET /api/health` respondendo
`"banco": "turso"` (ou `"sqlite-cloud"`) antes de ter cliente pagante.

### 2. Frontends na Vercel

Crie **dois projetos** na Vercel a partir do mesmo repositório:

| Projeto | Root Directory | Framework |
| --- | --- | --- |
| Vitrine (roupas) | `frontend-vitrine` | Vite |
| Cardápio (comida) | `frontend-cardapio` | Vite |

Build `npm run build`, output `dist/` (padrão do Vite). O
`vercel.json` de cada app já faz o rewrite de SPA para os sublinks
`/<slug>`, `/<slug>/cartao`, `/ativar/<token>`, `/painel` e `/admin` funcionarem
ao recarregar a página. Defina `VITE_FIDELIDADE_API` com a URL do
backend no Render (ou deixe sem definir para usar o padrão do
código) e, se os domínios finais mudarem, atualize `VITRINE_URL` e
`CARDAPIO_URL` no backend.

### 3. Webhook na Kiwify

1. Defina `KIWIFY_WEBHOOK_TOKEN` e `PAINEL_SECRET` no Render e faça
   o deploy.
2. Na Kiwify: **Apps → Webhooks → Criar webhook**.
3. URL: `https://<servico>.onrender.com/api/webhooks/kiwify`
4. Selecione o produto da oferta e os gatilhos: compra aprovada,
   compra reembolsada, chargeback, Pix gerado e boleto gerado.
5. Cole o mesmo token do passo 1 no campo de token do webhook.
6. Use **Testar Webhook** e confira a resposta 200. O webhook é
   idempotente: reenvio da Kiwify não duplica vaga nem token.

## Testes

```bash
cd backend
.venv/bin/python -m unittest discover -p 'test_*.py' -v
```

São 71 testes com Flask test_client, SQLite temporário e variáveis
de teste (sem rede): assinatura e idempotência do webhook, Pix sem
liberação, token (status, reuso e expiração), cadastro de loja de
roupas e de hamburgueria, regras de slug, loja pública, login e
edição do painel, reembolso/chargeback, vagas pós-30, regressão do
cartão fidelidade, seleção do backend de banco (local sem env;
SQLite Cloud com env fictícia e driver mockado, incluindo o health
sem vazar a connection string) e o Admin Master (login usuário +
senha via `ADMIN_MASTER_PASSWORD`/`_HASH`/`_TOKEN`, 503 sem env,
resumo, lista/busca/filtros, suspender/ativar, reemitir link,
liberar vaga e auditoria).

## Layon Vitrine — SaaS completo (especificação implementada)

A especificação completa está em
[`ESPECIFICACAO-LAYON-VITRINE.md`](ESPECIFICACAO-LAYON-VITRINE.md).
Sobre a mesma arquitetura (um Flask só, `/setup`, slug por loja),
o sistema ganhou os três ambientes do SaaS multi-lojista:

- **Super Admin SaaS** em `/admin/saas`: resumo com MRR, lojistas,
  pedidos e volume; planos Básico (50 produtos/1 usuário),
  Profissional (500/3) e Premium (ilimitado/10) com preços definidos
  pelo admin; assinaturas por loja; ativar/suspender/bloquear/marcar
  inadimplente; cupons da plataforma; exportação CSV; configuração
  da Layon AI (chave write-only, nunca devolvida).
- **Painel do lojista completo** em `/painel/completo` (dono ou
  equipe com perfil/permissões): dashboard de vendas/lucro,
  produtos com variações tamanho/cor, SKU, custo e estoque
  individual, movimentações e ajuste de estoque, categorias,
  pedidos com status `novo → aguardando_pagamento → aprovado →
  preparacao → enviado → entregue` (cancelar devolve estoque),
  CRM automático a partir dos pedidos, financeiro com despesas,
  cupons, equipe, personalização (logo/banner/cores/frete/link de
  pagamento/pixel/analytics/SEO), notificações, plano com limites
  aplicados no backend e Layon AI (descrição, preço, promoção —
  sem chave configurada, estado honesto de não ativada).
- **Loja pública nova** em `/<slug>/loja`: hero com a identidade da
  loja, busca e filtros, grade com estoque, variação tamanho/cor,
  carrinho, checkout (retirada/entrega, cupom, frete da
  configuração) com pagamento por WhatsApp, Pix, cartão ou na
  entrega — o pedido nasce no sistema, baixa o estoque, alimenta o
  CRM e gera o resumo no WhatsApp da loja; pagamento online usa o
  **link de pagamento configurável do lojista** (nenhum gateway
  inventado). **Área do cliente** em `/<slug>/conta`: cadastro,
  pedidos, favoritos, endereços, exportação e exclusão (LGPD).

Backend em `backend/saas.py` (19 tabelas novas, isolamento por loja
em todas as consultas), telas em
`frontend-*/src/components/LayonVitrine.tsx` (idêntico nos dois
apps, mobile-first, referência visual dos componentes 21st.dev já
baixados). As rotas antigas (`/setup`, `/admin`, `/ativar`,
`/comprar`, `/obrigado`, `/<slug>`, `/<slug>/cartao`, `/painel`)
continuam funcionando.

Fica como configuração/futuro honesto: gateway de pagamento do
lojista com confirmação automática (hoje link configurável +
confirmação manual do status), domínio próprio por loja (campo
liberado por plano, DNS é externo), nota fiscal, API oficial do
WhatsApp Business, recorrência automática das assinaturas,
marketplace e app Android/iOS.

## Template padrão de loja (MVP de referência)

A loja de referência (visual dark profissional das demos) é o
**template padrão único**: toda loja nova nasce com a mesma estrutura,
seções e funcionalidades — anúncio/cabeçalho, hero com destaques,
cartão fidelidade, benefícios/categorias, catálogo com filtros,
como funciona/carrinho e rodapé, com pedido no WhatsApp. O lojista
muda só o **pessoal**: nome, cidade, cores, logo/ícone, banner/fotos,
descrição, endereço, horário, WhatsApp, Instagram, prêmio/meta do
cartão e os produtos/itens. Estrutura não é editável por loja.

- **Cadastro e painel** (`/ativar/<token>` e `/painel`): campos
  pessoais com prévia; a cor é opcional — sem cor, a loja usa a cor
  do template padrão e acompanha trocas futuras do admin; com cor
  própria, mantém a dela.
- **Admin troca o template** em `/admin` → aba **Template**: cores
  padrão e seções ligadas/desligadas por nicho (roupa/hamburgueria).
  A troca reflete na hora nas lojas que usam o padrão (seções para
  todas; cores para quem não escolheu cor própria).
- **Loja de referência/demo dentro do sistema**: na mesma aba, o
  botão "Criar loja de referência" cria (uma vez, sem duplicar)
  `/referencia-roupa` e `/referencia-cardapio`, com produtos de
  exemplo rotulados **DEMO** e aviso de demonstração, para mostrar a
  clientes. Não ocupa vaga dos 30, não tem dono nem login utilizável
  e aparece marcada como demonstrativa na lista do admin — nunca
  mistura com loja real.
- API: `GET /api/template/<nicho>` (público),
  `GET|PUT /api/admin/template/<nicho>`,
  `GET|POST /api/admin/lojas-referencia`. A loja pública
  (`GET /api/lojas-dinamicas/<slug>` e `GET /api/vitrine/<slug>`)
  devolve `template`, `secoes_ativas`, `demonstrativa` e os campos
  pessoais. Backend em `backend/template_loja.py`, testes em
  `backend/test_template.py`.

## Limites honestos

- **Banco efêmero sem banco na nuvem**: no fallback local do
  Render free, redeploy pode zerar pedidos, tokens e lojas. Ligar o
  Turso (passo a passo acima) antes do primeiro cliente pagante.
- **E-mail de ativação ainda não é enviado**: o link fica gravado na
  tabela `outbox_emails` para o provedor transacional futuro; até lá,
  entregar pela página de obrigado ou WhatsApp assistido.
- **Fotos de produto são URLs** (`imagem_url` http/https ou vazia);
  upload com armazenamento permanente ainda não existe.
- **Render free hiberna**: a primeira requisição após ociosidade
  demora; um ping periódico (ex.: UptimeRobot) mitiga.
- **Apple Wallet** exige conta Apple Developer paga; no iPhone o
  caminho atual é o PWA ("Adicionar à Tela de Início"). O Google
  Wallet está implementado e aguarda a conta de emissor.

Detalhes de endpoints, fluxo self-service e banco:
[`backend/README.md`](backend/README.md).
