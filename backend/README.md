# Plataforma Loja Global — sistema único (backend Flask)
Um serviço Python só serve API + páginas (`/setup`, oferta em `/` e
`/comprar`, `/obrigado`, `/admin/configuracoes`) + os frontends
compilados (`/admin`, `/ativar/<token>`, `/painel`, `/<slug>`,
`/<slug>/cartao`). Deploy oficial: `render.yaml` da raiz do repo.
- Rodar local: `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/python app.py` (porta 5000), depois abra `/setup`.
- **Nenhuma env obrigatória.** Primeiro acesso em `/setup`: usuário +
  senha do administrador e, opcional, o banco na nuvem: URL + token
  do Turso (recomendado) ou connection string do SQLite Cloud. Configuração e segredos internos (gerados pelo sistema)
  vivem na tabela `config` (`config_sistema.py`); páginas em
  `paginas.py`. Envs antigas seguem aceitas só por compatibilidade.
- PIN de cada loja: aleatório (6 dígitos), gerado na criação, no
  banco; visível no admin e no painel do lojista, regenerável pelo
  admin. `LOJA_PIN`/`1234` vale só para as lojas demo estáticas.
- Banco: Turso (`libsql://...` + token, cliente oficial `libsql`) ou
  SQLite Cloud, se informado no `/setup` (configuração mora lá; disco
  local guarda só o ponteiro); sem isso, SQLite local efêmero (pode
  zerar em redeploy no Render).
- Google Wallet: aguardando conta de emissor. Apple Wallet: requer Apple Developer.

## Google Wallet (passe nativo)
Endpoint `GET /api/cartoes/<codigo>/wallet/google` gera o link "Salvar no Google Wallet"
(JWT RS256 com LoyaltyClass/LoyaltyObject: loja, selos, prêmio, QR e locations/geofence).
Sem as envs abaixo responde 503 listando o que falta — não é limitação de hospedagem:
- `GOOGLE_WALLET_ISSUER_ID` — ID do emissor no Google Pay & Wallet Console
- `GOOGLE_WALLET_SERVICE_ACCOUNT_JSON` — JSON do service account (ou base64 dele)
- `GOOGLE_WALLET_LOJA_LOCATIONS_JSON` (opcional) — `{"slug":[lat,lng]}` para o passe
  aparecer na tela bloqueada quando o cliente estiver perto da loja
Apple Wallet segue exigindo certificado Apple Developer pago; no iPhone o caminho
atual é "Adicionar à Tela de Início" (PWA) nos apps.

## Self-service (Kiwify -> token de cadastro -> loja dinâmica -> painel)

Produto Kiwify de R$ 100 único; primeiros 30 sem mensalidade, depois
R$ 29,90/mês. Implementação em `selfservice.py` (importado por `app.py`;
os endpoints do cartão fidelidade não mudam). Fluxo: compra aprovada ->
webhook assinado ocupa vaga e gera token de uso único (7 dias, só o hash
SHA-256 no banco) -> lojista cadastra a loja em `/ativar/<token>` nos apps
-> loja dinâmica entra no ar na hora no sublink `/<slug>` com cartão em
`/<slug>/cartao`. Reembolso/chargeback desativa a loja, invalida o token
e libera a vaga. Pix/boleto gerado só registra, não libera nada.

### Endpoints
- `POST /api/webhooks/kiwify?signature=<hmac-sha1-hex>` — webhook da Kiwify
  (idempotente por `order_id` + `webhook_event_type`)
- `GET /api/vagas` — `{ocupadas, total: 30, restantes, sem_mensalidade_disponivel}`
  contando só pedidos aprovados ativos
- `GET /api/ativar/<token>` — `status: valido|expirado|usado|invalido`,
  e-mail mascarado e expiração (rate limit 30/min por IP)
- `POST /api/ativar/<token>/concluir` — cria a loja (nicho
  `roupa|hamburgueria`, slug, cor com contraste garantido, WhatsApp
  normalizado com 55, prêmio/meta, senha do painel, 1–50 produtos) e
  queima o token; slug repetido = 409, inválido/reservado = 400
- `GET /api/lojas-dinamicas/<slug>` — público, só loja ativa (inativa = 404
  "loja indisponível"); devolve loja + produtos para o frontend renderizar
- `POST /api/painel/login` `{slug, email, senha}` — JWT HS256 de 7 dias
  (rate limit 30/min por IP)
- `GET|PUT /api/painel/loja` com `Authorization: Bearer <jwt>` — ver/editar
  nome, cidade, cor, WhatsApp, Instagram, prêmio, meta e produtos
  (a lista de produtos enviada substitui a atual, validada)

### Variáveis de ambiente
- `SQLITE_CLOUD_CONNECTION_STRING` — alternativa ao `/setup`: URL+token
  do Turso (`libsql://...?authToken=...`) ou connection string do
  SQLite Cloud. Valor colado pelo próprio João, nunca no repo/chat.
  Ausente e sem `/setup` = SQLite local efêmero. Ver "Banco na nuvem".
- `KIWIFY_WEBHOOK_TOKEN` — legado/opcional: sem ela vale o token gerado
  pelo sistema no `/setup` (exibido em `/admin/configuracoes` para
  colar na Kiwify). Assinatura errada = 401; sem setup = 503.
  Guardar só no Render, nunca no repo/chat.
- `PAINEL_SECRET` — segredo do JWT do painel (32+ caracteres). Sem ela, é
  derivado do `KIWIFY_WEBHOOK_TOKEN`; sem nenhuma das duas, login = 503.
- `LOJA_PIN` — PIN de carimbo/resgate do cartão (padrão demo `1234`, trocar).
- `DATABASE_PATH` — caminho do SQLite **local de fallback** (padrão:
  `fidelidade.db` ao lado do app; no Render, `/tmp/fidelidade.db`). Só é
  usado quando `SQLITE_CLOUD_CONNECTION_STRING` não está definida.
- `KIWIFY_WEBHOOK_DEBUG_TOKEN=1` — **só teste local**: inclui o token de
  cadastro na resposta do webhook. Nunca ligar em produção.
- `VITRINE_URL` / `CARDAPIO_URL` (opcionais) — bases dos apps usadas nos
  links de ativação/loja/cartão (padrão: os domínios demo atuais na Vercel).
- Google Wallet (opcionais, ver seção acima): `GOOGLE_WALLET_ISSUER_ID`,
  `GOOGLE_WALLET_SERVICE_ACCOUNT_JSON`, `GOOGLE_WALLET_LOJA_LOCATIONS_JSON`.

### Cadastrar o webhook na Kiwify
1. Definir `KIWIFY_WEBHOOK_TOKEN` (token longo aleatório) e `PAINEL_SECRET`
   nas envs do serviço no Render e fazer o deploy.
2. Na Kiwify: **Apps -> Webhooks -> Criar webhook**.
3. URL: `https://<servico>.onrender.com/api/webhooks/kiwify`
4. Selecionar o produto de R$ 100 e os gatilhos: **compra aprovada**,
   **compra reembolsada**, **chargeback**, **Pix gerado** e **boleto gerado**
   (assinatura/mensalidade entra quando o produto pós-30 existir).
5. Colar o **mesmo token** do passo 1 no campo de token do webhook.
6. Usar **Testar Webhook** no painel e conferir a resposta 200; a Kiwify não
   tem sandbox, então a primeira venda real também deve ser conferida no
   dashboard antes de anunciar automação total.

## Admin Master (visão geral da plataforma)

Painel geral do João sobre todas as lojas/compras, em `admin_master.py`
(importado por `app.py`; não muda o fluxo do lojista). Suspender usa a
mesma coluna `ativa` que a loja pública e o painel já respeitam: loja
suspensa = 404 na pública, 403 no login e na sessão do painel; reativar
restaura na hora. Toda ação admin grava auditoria em `admin_acoes`
(ação, alvo, motivo, detalhes sem segredo, IP, data).

### Auth e variáveis de ambiente
Sem as envs abaixo, **todo** `/api/admin/*` responde 503 honesto listando
os nomes que faltam (nunca valores). Nenhum segredo fica no código/repo.
O login é **usuário + senha**:
- `ADMIN_MASTER_USERNAME` — usuário do login admin. Opcional: sem ela, o
  padrão é `DuJao22`. A comparação ignora maiúsculas/minúsculas e espaços
  nas pontas.
- `ADMIN_MASTER_PASSWORD` — senha do admin em texto, definida pelo João
  só no painel do Render (Environment do serviço da API; declarada no
  `render.yaml` com `sync: false`). Nunca é logada nem devolvida: em
  memória, o backend gera uma vez o hash werkzeug dela e o login compara
  contra esse hash.
- `ADMIN_MASTER_PASSWORD_HASH` — alternativa: hash werkzeug (pbkdf2) da
  senha do admin. Gerar localmente sem a senha aparecer no chat/repo:
  `python3 -c "import getpass; from werkzeug.security import generate_password_hash; print(generate_password_hash(getpass.getpass()))"`
  e colar só o hash resultante no painel do Render (declarada no
  `render.yaml` com `sync: false`). O hash contém `$`: colar como está no
  painel; num `.env` local, colocar entre aspas simples.
- `ADMIN_MASTER_TOKEN` — alternativa: token longo e aleatório
  comparado em tempo constante com o campo `senha` do login. Se mais de
  uma credencial de senha estiver definida, qualquer uma que conferir
  entra — sempre junto do usuário correto.
- `ADMIN_MASTER_SECRET` — segredo HS256 do JWT admin (32+ caracteres,
  `sync: false` no `render.yaml`). Sem ela, o JWT admin é assinado com
  `sha256("admin-master:" + PAINEL_SECRET)`: chave derivada distinta da do
  painel do lojista, então token de lojista nunca valida no admin (e a
  claim `role=admin_master` é exigida). Sem nenhuma das duas, admin = 503.
- `ADMIN_ORIGIN` (opcional) — origem exata do frontend admin para o CORS
  (ex.: `https://admin.exemplo.com`), quando ele tiver domínio próprio.
  `localhost` já é aceito em dev.

Login: `POST /api/admin/login` `{"usuario": "DuJao22", "senha": "..."}`
→ JWT HS256 de 12h (`role=admin_master`), rate limit 10/min por IP, erro
genérico 401 ("credenciais inválidas" — usuário errado e senha errada
respondem igual). Os demais endpoints pedem `Authorization: Bearer <jwt>`.

### Endpoints
- `POST /api/admin/login` `{usuario, senha}` → `{ok, token, role, usuario, expira_em}`
- `GET /api/admin/resumo` → `{lojas:{total,ativas,suspensas},
  vagas:{total:30,ocupadas,livres,restantes,sem_mensalidade_disponivel},
  tokens:{pendentes,usados,expirados,invalidados,total},
  compras:{aprovadas,reembolsos,chargebacks,aguardando_pagamento,
  recusadas,total}, gerado_em}` — vagas ocupadas contam só compra
  aprovada com vaga dos 30 (pós-30 entra em `compras.aprovadas`)
- `GET /api/admin/lojas?busca=&nicho=roupa|hamburgueria&status=ativa|suspensa&limite=&offset=`
  → `{ok,total,limite,offset,lojas:[{slug,nome,nicho,cidade,status,ativa,
  vaga,apos_30,order_id,compra_status,admin_email_mascarado,criada_em,
  num_produtos}]}` (busca em slug/nome/e-mail/cidade; e-mail só mascarado
  na lista)
- `GET /api/admin/lojas/<slug>` → detalhe: loja + produtos,
  `admin:{email,email_mascarado}` (e-mail completo só aqui, autenticado,
  para contato/reemissão), `cartao_resumo:{total_cartoes,selos_dados,
  premios_disponiveis,premios_resgatados,meta_selos,premio}`,
  `compra:{order_id,status,vaga_numero,apos_30,email_mascarado,...}|null`,
  `vaga_numero`, `token_status: valido|usado|expirado|invalido|sem_token`,
  `urls`
- `POST /api/admin/lojas/<slug>/suspender` e `/ativar` `{motivo?}` →
  `{ok,slug,ativa,status,ja_estava}` (idempotente, auditado)
- `POST /api/admin/compras/<order_id>/reemitir-link` `{motivo?}` — invalida
  o link anterior não usado, gera token novo de 7 dias (só o hash no
  banco), registra no `outbox_emails` e devolve
  `{ok,order_id,email_mascarado,vaga_numero,apos_30,token,links:{vitrine,
  cardapio},expira_em,outbox_registrado,aviso}`. O token em claro só
  aparece nesta resposta autenticada (e no outbox, como no webhook) para
  entrega manual enquanto o e-mail transacional não existe — tratar como
  segredo. Compra reembolsada/chargeback ou que já cadastrou loja = 409.
- `POST /api/admin/compras/reemitir-link` `{email|slug|order_id, motivo}` —
  mesmo efeito identificando por e-mail/slug; se a compra ainda não existe
  no sistema (webhook perdido/venda manual), cria a compra manual aprovada
  ocupando vaga se houver — **motivo obrigatório** nesse caso (400 sem).
- `POST /api/admin/vagas/liberar` `{vaga|order_id, motivo, suspender_loja?,
  invalidar_token?}` — **motivo obrigatório** (400 sem). Libera a vaga dos
  30 (a compra vira pós-30) para a próxima compra reaproveitar; por padrão
  a loja segue no ar e o token válido — suspender/invalidar só se as flags
  vierem `true`. → `{ok,order_id,vaga_liberada,loja_suspensa,
  token_invalidado,vagas:{...}}`
- `GET /api/admin/acoes?limite=` → auditoria recente
  `[{id,acao,alvo_tipo,alvo_id,motivo,detalhes,ip,criado_em}]`

Erros seguem o padrão da API: `{"erro": "...", "campo": "..."?}` com
400 validação, 401 sem sessão/credencial, 404 não encontrado,
409 conflito de estado, 429 rate limit, 503 admin não configurado.

## Banco na nuvem: Turso (recomendado) ou SQLite Cloud

O banco durável fica **fora do Render** (o disco do Render free é
efêmero e zeraria pedidos, tokens e lojas em redeploy). João aprovou
o Turso em 2026-12-20 porque o SQLite Cloud bloqueou a criação de
projetos novos. A camada em `database.py` detecta o formato colado
no `/setup` (ou em `/admin/configuracoes`, ou na env legada):

- `libsql://...turso.io` + token → Turso, cliente oficial `libsql`
  (pip), conexão remota direta sem arquivo local. Aceita tudo junto
  (`libsql://...?authToken=<token>`) ou URL e token em campos
  separados da tela; o sistema junta e guarda só o ponteiro no disco
  local. Violação de constraint do libsql (ValueError) é traduzida
  para `sqlite3.IntegrityError`.
- `sqlitecloud://...` → SQLite Cloud, driver oficial `sqlitecloud`.
- Vazio → SQLite local efêmero (`DATABASE_PATH`), só dev/transição.

A tela testa a conexão (`SELECT 1`) antes de aceitar; URL/token
nunca são logados, devolvidos em resposta nem expostos no health
(que só diz `"turso"`, `"sqlite-cloud"` ou `"sqlite3-local"`).

Passo exato para o João ligar o Turso (grátis, uma vez):

1. Entrar em https://turso.tech e criar a conta grátis (GitHub ou
   Google; ele mesmo digita login/senha lá).
2. No painel, **Create Database** → nome `plataforma-loja-global` →
   região mais perto → criar.
3. No menu do banco: **Copy URL**
   (`libsql://plataforma-loja-global-....turso.io`) e **Create
   Token** (escrita/leitura, sem expiração; aparece uma vez só).
4. Colar URL e token **só no `/setup`** do sistema (campos "Banco na
   nuvem" e "Token do Turso"), junto com usuário/senha do admin — ou
   em `/admin/configuracoes` se já estiver configurado. Nunca no
   chat, nunca no repo.
5. Conferir `GET /api/health` respondendo `"banco": "turso"`.

As tabelas são criadas com `CREATE TABLE IF NOT EXISTS` na primeira
conexão. Dados só no SQLite local efêmero **não** migram
automaticamente: ligar o Turso antes de ter cliente pagante. Se o
disco local zerar num redeploy, repetir o `/setup` com a mesma URL +
token reconecta sem apagar nada.

### Testes
`python -m unittest test_sistema test_turso test_selfservice test_admin_master -v` — Flask
test_client + SQLite temporário + envs de teste; cobre assinatura,
idempotência, Pix sem liberação, token (status/reuso/expiração), cadastro
roupa e hamburgueria, slug, loja pública, login/edição,
reembolso/chargeback, vagas pós-30, regressão do cartão fidelidade, a
seleção de backend (sem env = local; com env fictícia + driver mockado,
sem rede = sqlite-cloud, incluindo health sem vazar a env) e o Admin
Master (login certo/errado/sem env/por token, rate limit, JWT de lojista
recusado, resumo, lista/busca/filtros, detalhe, suspender/reativar
refletindo na pública e no painel, reemissão invalidando o token antigo,
compra manual por e-mail com motivo, liberar vaga sem motivo recusado e
auditoria).

### Limites honestos do gratuito
- **Sem banco na nuvem, o banco é efêmero:** no fallback local do
  Render free, redeploy pode zerar pedidos, tokens e lojas. Ligar o
  Turso (seção acima) antes de ter cliente pagante; até lá, tratar
  todo dado local como descartável.
- **E-mail ainda não é enviado de verdade:** o link de ativação é gravado em
  `outbox_emails` (com os links `/ativar/<token>` dos dois domínios) para o
  provedor transacional futuro. Até lá, entregar o link pela página de
  obrigado/WhatsApp assistido — não prometer e-mail automático.
- **Fotos de produto** são só URLs (`imagem_url` http/https ou vazia); upload
  com armazenamento permanente ainda não existe.
- **Render free hiberna:** o ping do UptimeRobot mitiga; o webhook é
  idempotente, então reenvio da Kiwify não duplica vaga nem token.
