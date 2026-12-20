"""
Backend self-service — Layon Dev (lojas de roupas e hamburguerias).

Fluxo: checkout Kiwify R$ 100 (primeiros 30 sem mensalidade; depois
R$ 29,90/mês) -> webhook assinado -> token de cadastro de uso único
(7 dias, só o hash no banco) -> lojista monta a loja sozinho ->
loja dinâmica publicada na hora + cartão fidelidade no mesmo slug.
Reembolso/chargeback desativa a loja, invalida o token e libera a vaga.

Sem envio real de e-mail por enquanto: o link de ativação é gravado em
`outbox_emails` para o provedor transacional futuro (não fingir envio).

Banco: SQLite Cloud durável (fora do Render) quando a env
SQLITE_CLOUD_CONNECTION_STRING está definida; sem ela, SQLite local
efêmero de dev/transição. Camada/adaptador em database.py — este módulo
só usa execute/fetchone/fetchall/BEGIN IMMEDIATE/commit/rollback e
captura sqlite3.IntegrityError (o adaptador traduz o erro do driver).

Envs:
  SQLITE_CLOUD_CONNECTION_STRING  connection string do SQLite Cloud,
                              colada pelo João no painel do Render
                              (nunca no código/chat; sem ela = local)
  KIWIFY_WEBHOOK_TOKEN        token do webhook cadastrado na Kiwify
                              (chave do HMAC-SHA1; sem ela, webhook = 503)
  KIWIFY_WEBHOOK_DEBUG_TOKEN  "1" só em teste local: devolve o token na
                              resposta do webhook (NUNCA em produção)
  PAINEL_SECRET               segredo HS256 da sessão do painel
                              (fallback: derivado do token do webhook)
  VITRINE_URL / CARDAPIO_URL  bases dos apps (links de ativação/loja)
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from datetime import datetime, timedelta, timezone

from flask import jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

import config_sistema as cfg
import template_loja as tpl

TOTAL_VAGAS = 30
TOKEN_VALIDADE_DIAS = 7
SESSAO_VALIDADE_DIAS = 7

VITRINE_URL_PADRAO = "https://layon-vitrine-roupas-demo.vercel.app"
CARDAPIO_URL_PADRAO = "https://layon-cardapio-digital-demo.vercel.app"

SLUGS_BLOQUEADOS = {
    "ativar", "painel", "api", "admin", "login", "cartao",
    "setup", "comprar", "obrigado", "configuracoes",
    # slugs das demos atuais (vitrine/cardápio estáticos)
    "arca-grifes", "arcanjos-burger", "atelie-demo", "baiano-lanches",
    "brecho-agora-e-seu", "burgueria-qg55", "duchef-prime", "edy-jeans",
    "evidencia", "expresso-burger", "flavia-oliveira", "g-fashion-closet",
    "gata-mineira", "gorillas-hamburgueria", "homsi-burguer", "loja-da-beth",
    "miuka-fashion", "nida-brecho-e-costura", "peca-rara-eldorado",
    "pintou-novidades-eldorado", "sabor-demo", "shop-25-contagem",
    "toronto-hamburgueria", "zeppelin-hamburgueria",
}

SLUG_RE = re.compile(r"^[a-z0-9-]{3,40}$")
COR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
INSTAGRAM_RE = re.compile(r"^[A-Za-z0-9._]{1,30}$")

EVENTOS_APROVADO = {"order_approved", "paid", "compra_aprovada", "order_paid"}
EVENTOS_REEMBOLSO = {"order_refunded", "refunded", "compra_reembolsada"}
EVENTOS_CHARGEBACK = {"chargeback", "chargedback"}
EVENTOS_AGUARDANDO = {"pix_created", "billet_created", "pix_gerado", "boleto_gerado"}
EVENTOS_RECUSADO = {"order_rejected", "refused", "compra_recusada"}

_rate_limits = {}  # (bucket, ip) -> [timestamps]
_initialized_paths = set()


# ---------------------------------------------------------------------------
# utilidades
# ---------------------------------------------------------------------------
def _agora_dt():
    return datetime.now(timezone.utc)


def _agora():
    return _agora_dt().isoformat()


def _parse_dt(valor):
    try:
        dt = datetime.fromisoformat(str(valor))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def _base_sistema():
    """Sistema único: em produção os links são da própria origem.
    Env SISTEMA_URL força a base; localhost (testes/dev) mantém os
    domínios antigos das demos."""
    env = os.environ.get("SISTEMA_URL", "").strip().rstrip("/")
    if env:
        return env
    try:
        host = request.host_url.rstrip("/")
    except Exception:
        return None
    if "localhost" in host or "127.0.0.1" in host:
        return None
    return host


def _vitrine_url():
    return (os.environ.get("VITRINE_URL", "").strip().rstrip("/")
            or _base_sistema() or VITRINE_URL_PADRAO)


def _cardapio_url():
    return (os.environ.get("CARDAPIO_URL", "").strip().rstrip("/")
            or _base_sistema() or CARDAPIO_URL_PADRAO)


def _base_url(nicho):
    return _cardapio_url() if nicho == "hamburgueria" else _vitrine_url()


def _hash_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _mascarar_email(email):
    email = str(email or "")
    if "@" not in email:
        return "***"
    local, dominio = email.split("@", 1)
    return f"{local[:1]}***@{dominio}"


def _rate_limit_ok(bucket, limite=30, janela=60):
    ip = request.headers.get("X-Forwarded-For", request.remote_addr or "?").split(",")[0].strip()
    chave = (bucket, ip)
    agora = time.time()
    hits = [t for t in _rate_limits.get(chave, []) if agora - t < janela]
    if len(hits) >= limite:
        _rate_limits[chave] = hits
        return False
    hits.append(agora)
    _rate_limits[chave] = hits
    return True


def _erro(msg, status=400, campo=None):
    corpo = {"erro": msg}
    if campo:
        corpo["campo"] = campo
    return jsonify(corpo), status


# --- cor: luminância relativa (WCAG) e ajuste de contraste -----------------
def _hex_para_rgb(cor):
    return tuple(int(cor[i:i + 2], 16) for i in (1, 3, 5))


def _rgb_para_hex(rgb):
    return "#" + "".join(f"{max(0, min(255, round(c))):02x}" for c in rgb)


def _luminancia(rgb):
    def canal(c):
        c = c / 255.0
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (canal(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _misturar(rgb, alvo, fator):
    return tuple(c + (a - c) * fator for c, a in zip(rgb, alvo))


def ajustar_cor(cor):
    """Garante accent legível sobre o canvas escuro do template.

    Cor escura demais some no fundo; clara demais vira branco lavado.
    Ajusta misturando com branco/preto até a luminância ficar em
    [0.05, 0.70]. Retorna (cor_accent, cor_canvas, foi_ajustada).
    """
    rgb = _hex_para_rgb(cor)
    original = rgb
    for _ in range(40):
        lum = _luminancia(rgb)
        if lum < 0.05:
            rgb = _misturar(rgb, (255, 255, 255), 0.18)
        elif lum > 0.70:
            rgb = _misturar(rgb, (0, 0, 0), 0.18)
        else:
            break
    accent = _rgb_para_hex(rgb)
    canvas = _rgb_para_hex(_misturar(rgb, (11, 11, 16), 0.90))
    return accent, canvas, accent != cor.lower()


# --- validações de cadastro/edição -----------------------------------------
def _validar_slug(slug):
    if not SLUG_RE.match(slug or ""):
        return "slug deve ter 3–40 caracteres: letras minúsculas, números e hífen"
    if slug in SLUGS_BLOQUEADOS:
        return "este slug é reservado; escolha outro"
    if slug.startswith("-") or slug.endswith("-") or "--" in slug:
        return "slug não pode começar/terminar com hífen nem ter hífen duplo"
    return None


def _normalizar_whatsapp(bruto):
    digitos = "".join(c for c in str(bruto or "") if c.isdigit())
    if digitos.startswith("0"):
        digitos = digitos.lstrip("0")
    if len(digitos) in (10, 11):
        digitos = "55" + digitos
    if len(digitos) not in (12, 13) or not digitos.startswith("55"):
        return None
    return digitos


def _normalizar_nicho(bruto):
    nicho = str(bruto or "").strip().lower()
    return {
        "roupa": "roupa", "roupas": "roupa", "loja": "roupa",
        "hamburgueria": "hamburgueria", "hamburguer": "hamburgueria",
        "lanchonete": "hamburgueria", "burger": "hamburgueria",
    }.get(nicho)


def _preco(valor):
    if isinstance(valor, bool):
        return None
    if isinstance(valor, (int, float)):
        return float(valor)
    texto = str(valor or "").strip().replace("R$", "").strip()
    if "," in texto:
        texto = texto.replace(".", "").replace(",", ".")
    try:
        return float(texto)
    except ValueError:
        return None


def _lista_texto(valor):
    if valor is None:
        return []
    if isinstance(valor, str):
        itens = valor.split(",")
    elif isinstance(valor, list):
        itens = valor
    else:
        return None
    return [str(i).strip()[:40] for i in itens if str(i).strip()][:20]


def _validar_produtos(bruto):
    """Retorna (produtos, erro)."""
    if not isinstance(bruto, list) or not (1 <= len(bruto) <= 50):
        return None, "produtos deve ser uma lista com 1 a 50 itens"
    produtos = []
    for i, item in enumerate(bruto):
        if not isinstance(item, dict):
            return None, f"produto {i + 1} inválido"
        nome = str(item.get("nome", "")).strip()
        if not nome or len(nome) > 120:
            return None, f"produto {i + 1}: nome obrigatório (até 120 caracteres)"
        preco = _preco(item.get("preco"))
        if preco is None or preco <= 0:
            return None, f"produto {i + 1}: preço deve ser maior que zero"
        preco_antigo = item.get("preco_antigo")
        if preco_antigo in (None, "", 0):
            preco_antigo = None
        else:
            preco_antigo = _preco(preco_antigo)
            if preco_antigo is None or preco_antigo <= 0:
                return None, f"produto {i + 1}: preço antigo inválido"
        imagem = str(item.get("imagem_url", "") or "").strip()
        if imagem and not re.match(r"^https?://[^\s]+$", imagem):
            return None, f"produto {i + 1}: imagem_url deve ser http(s) ou vazia"
        tamanhos = _lista_texto(item.get("tamanhos"))
        cores = _lista_texto(item.get("cores"))
        if tamanhos is None or cores is None:
            return None, f"produto {i + 1}: tamanhos/cores devem ser listas"
        produtos.append({
            "nome": nome,
            "preco": round(preco, 2),
            "preco_antigo": round(preco_antigo, 2) if preco_antigo else None,
            "categoria": str(item.get("categoria", "") or "").strip()[:60] or "Geral",
            "descricao": str(item.get("descricao", "") or "").strip()[:500],
            "imagem_url": imagem[:1000],
            "tamanhos": tamanhos,
            "cores": cores,
            "ordem": i,
        })
    return produtos, None


def _validar_campos_loja(body, parcial=False):
    """Valida campos editáveis da loja. Retorna (dados, erro, campo)."""
    dados = {}

    def presente(campo, *aliases):
        for nome in (campo,) + aliases:
            if nome in body and body[nome] is not None:
                return True, body[nome]
        return False, None

    tem, valor = presente("nome")
    if tem or not parcial:
        nome = str(valor or "").strip()
        if not (2 <= len(nome) <= 80):
            return None, "nome da loja deve ter 2–80 caracteres", "nome"
        dados["nome"] = nome

    tem, valor = presente("cidade")
    if tem or not parcial:
        cidade = str(valor or "").strip()
        if not cidade or len(cidade) > 80:
            return None, "cidade é obrigatória", "cidade"
        dados["cidade"] = cidade

    # Cor é pessoal e OPCIONAL: sem cor, a loja nasce com a cor do
    # template padrão (e acompanha a troca do admin). Com cor, é dela.
    tem, valor = presente("cor", "cor_accent", "cor_principal")
    if tem and str(valor or "").strip():
        cor = str(valor or "").strip()
        if not COR_RE.match(cor):
            return None, "cor deve ser hexadecimal no formato #RRGGBB", "cor"
        accent, canvas, ajustada = ajustar_cor(cor)
        dados["cor_accent"] = accent
        dados["cor_ajustada"] = ajustada
        dados["cor_personalizada"] = 1
        tem_canvas, canvas_bruto = presente("cor_canvas")
        if tem_canvas and COR_RE.match(str(canvas_bruto).strip()):
            dados["cor_canvas"] = str(canvas_bruto).strip().lower()
        else:
            dados["cor_canvas"] = canvas
    elif not parcial:
        dados["cor_ajustada"] = False
        dados["cor_personalizada"] = 0

    # Campos pessoais do template (logo/ícone, banner/foto, informações).
    for campo, limite in (("logo_url", 1000), ("banner_url", 1000)):
        tem, valor = presente(campo)
        if tem:
            url = str(valor or "").strip()
            if url and not tpl.URL_RE.match(url):
                return None, f"{campo} deve ser um link http(s) ou vazio", campo
            dados[campo] = url
        elif not parcial:
            dados[campo] = ""
    for campo, limite in (("descricao", 500), ("endereco", 200),
                          ("horario", 120)):
        tem, valor = presente(campo)
        if tem:
            dados[campo] = str(valor or "").strip()[:limite]
        elif not parcial:
            dados[campo] = ""

    tem, valor = presente("whatsapp")
    if tem or not parcial:
        whatsapp = _normalizar_whatsapp(valor)
        if not whatsapp:
            return None, "whatsapp inválido: informe DDD + número (10–13 dígitos)", "whatsapp"
        dados["whatsapp"] = whatsapp

    tem, valor = presente("instagram")
    if tem:
        instagram = str(valor or "").strip().lstrip("@")
        if instagram and not INSTAGRAM_RE.match(instagram):
            return None, "instagram inválido", "instagram"
        dados["instagram"] = instagram
    elif not parcial:
        dados["instagram"] = ""

    tem, valor = presente("premio")
    if tem:
        dados["premio"] = str(valor or "").strip()[:160] or "Prêmio da loja na última visita"
    elif not parcial:
        dados["premio"] = "Prêmio da loja na última visita"

    tem, valor = presente("meta_selos", "meta")
    if tem:
        try:
            meta = int(valor)
        except (TypeError, ValueError):
            return None, "meta_selos deve ser um número de 1 a 30", "meta_selos"
        if not (1 <= meta <= 30):
            return None, "meta_selos deve ser de 1 a 30", "meta_selos"
        dados["meta_selos"] = meta
    elif not parcial:
        dados["meta_selos"] = 8

    return dados, None, None


def _serializar_loja(row, produtos=None, template=None):
    loja = {
        "slug": row["slug"],
        "nicho": row["nicho"],
        "nome": row["nome"],
        "cidade": row["cidade"],
        "cor": row["cor_accent"],
        "cor_accent": row["cor_accent"],
        "cor_canvas": row["cor_canvas"],
        "whatsapp": row["whatsapp"],
        "instagram": row["instagram"] or "",
        "premio": row["premio"],
        "meta_selos": row["meta_selos"],
        "meta": row["meta_selos"],
        "ativa": bool(row["ativa"]),
        "criado_em": row["criado_em"],
    }
    if template is not None:
        # Estrutura/seções do template padrão + campos pessoais; cor do
        # template para quem não escolheu cor própria.
        tpl.aplicar_template(loja, row, template)
    if produtos is not None:
        loja["produtos"] = produtos
    return loja


def _serializar_produtos(conn, slug):
    rows = conn.execute(
        "SELECT * FROM produtos_dinamicos WHERE loja_slug=? ORDER BY ordem, id", (slug,)
    ).fetchall()
    return [{
        "id": r["id"],
        "nome": r["nome"],
        "preco": r["preco"],
        "preco_antigo": r["preco_antigo"],
        "categoria": r["categoria"],
        "descricao": r["descricao"],
        "imagem_url": r["imagem_url"],
        "tamanhos": json.loads(r["tamanhos"] or "[]"),
        "cores": json.loads(r["cores"] or "[]"),
        "ordem": r["ordem"],
    } for r in rows]


def _urls_loja(slug, nicho):
    base = _base_url(nicho)
    return {
        "loja": f"{base}/{slug}",
        "vitrine": f"{_vitrine_url()}/{slug}" if nicho == "roupa" else None,
        "cardapio": f"{_cardapio_url()}/{slug}" if nicho == "hamburgueria" else None,
        "cartao": f"{base}/{slug}/cartao",
        "painel": f"{base}/painel",
    }


# ---------------------------------------------------------------------------
# registro das rotas
# ---------------------------------------------------------------------------
def register_selfservice(app, get_db, database_identity):
    """database_identity: callable com a chave de inicialização das
    tabelas ("sqlite-cloud" no cloud; caminho do arquivo no local)."""

    def conn():
        c = get_db()
        chave = database_identity()
        if chave not in _initialized_paths:
            c.executescript(
                """
                CREATE TABLE IF NOT EXISTS pedidos_kiwify (
                    order_id TEXT PRIMARY KEY,
                    email TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'registrado',
                    ultimo_evento TEXT NOT NULL DEFAULT '',
                    vaga_numero INTEGER,
                    apos_30 INTEGER NOT NULL DEFAULT 0,
                    criado_em TEXT NOT NULL,
                    atualizado_em TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS webhook_eventos_processados (
                    order_id TEXT NOT NULL,
                    webhook_event_type TEXT NOT NULL,
                    processado_em TEXT NOT NULL,
                    PRIMARY KEY (order_id, webhook_event_type)
                );
                CREATE TABLE IF NOT EXISTS tokens_cadastro (
                    token_hash TEXT PRIMARY KEY,
                    order_id TEXT NOT NULL,
                    email TEXT NOT NULL DEFAULT '',
                    expira_em TEXT NOT NULL,
                    usado_em TEXT,
                    invalidado INTEGER NOT NULL DEFAULT 0,
                    criado_em TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS outbox_emails (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    order_id TEXT NOT NULL DEFAULT '',
                    email TEXT NOT NULL,
                    assunto TEXT NOT NULL,
                    corpo TEXT NOT NULL,
                    criado_em TEXT NOT NULL,
                    enviado_em TEXT
                );
                CREATE TABLE IF NOT EXISTS lojas_dinamicas (
                    slug TEXT PRIMARY KEY,
                    nicho TEXT NOT NULL CHECK (nicho IN ('roupa','hamburgueria')),
                    nome TEXT NOT NULL,
                    cidade TEXT NOT NULL DEFAULT '',
                    cor_accent TEXT NOT NULL,
                    cor_canvas TEXT NOT NULL,
                    whatsapp TEXT NOT NULL,
                    instagram TEXT NOT NULL DEFAULT '',
                    premio TEXT NOT NULL,
                    meta_selos INTEGER NOT NULL DEFAULT 8,
                    ativa INTEGER NOT NULL DEFAULT 1,
                    order_id TEXT NOT NULL DEFAULT '',
                    email_dono TEXT NOT NULL DEFAULT '',
                    senha_hash TEXT NOT NULL,
                    criado_em TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS produtos_dinamicos (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    loja_slug TEXT NOT NULL REFERENCES lojas_dinamicas(slug),
                    nome TEXT NOT NULL,
                    preco REAL NOT NULL,
                    preco_antigo REAL,
                    categoria TEXT NOT NULL DEFAULT 'Geral',
                    descricao TEXT NOT NULL DEFAULT '',
                    imagem_url TEXT NOT NULL DEFAULT '',
                    tamanhos TEXT NOT NULL DEFAULT '[]',
                    cores TEXT NOT NULL DEFAULT '[]',
                    ordem INTEGER NOT NULL DEFAULT 0
                );
                """
            )
            cfg.garantir_tabela_config(c)
            cfg.garantir_coluna(c, "tokens_cadastro", "token_cifrado")
            cfg.garantir_coluna(c, "lojas_dinamicas", "pin")
            tpl.garantir_colunas_loja(c)
            c.commit()
            _initialized_paths.add(chave)
        return c

    def vagas_ocupadas(c):
        return c.execute(
            "SELECT COUNT(*) n FROM pedidos_kiwify WHERE status='aprovado'"
        ).fetchone()["n"]

    def menor_vaga_livre(c):
        usadas = {
            r["vaga_numero"]
            for r in c.execute(
                "SELECT vaga_numero FROM pedidos_kiwify "
                "WHERE status='aprovado' AND vaga_numero IS NOT NULL"
            )
        }
        for n in range(1, TOTAL_VAGAS + 1):
            if n not in usadas:
                return n
        return None

    # -- webhook Kiwify -----------------------------------------------------
    @app.post("/api/webhooks/kiwify")
    def webhook_kiwify():
        # Token gerado pelo sistema no /setup (tabela config); env antiga
        # continua aceita. Sem setup e sem env: 503 honesto.
        token_webhook = cfg.webhook_token(conn())
        if not token_webhook:
            return _erro(
                "sistema ainda não configurado: faça o primeiro acesso "
                "em /setup", 503
            )
        corpo_cru = request.get_data(cache=True) or b""
        esperado = hmac.new(
            token_webhook.encode("utf-8"), corpo_cru, hashlib.sha1
        ).hexdigest()
        assinatura = str(request.args.get("signature", "")).strip().lower()
        if not assinatura or not hmac.compare_digest(assinatura, esperado):
            return _erro("assinatura inválida", 401)
        try:
            dados = json.loads(corpo_cru.decode("utf-8")) if corpo_cru else {}
        except (ValueError, UnicodeDecodeError):
            return _erro("corpo não é JSON válido", 400)
        if not isinstance(dados, dict):
            return _erro("corpo não é um objeto JSON", 400)

        evento = str(
            dados.get("webhook_event_type") or dados.get("event_type")
            or dados.get("type") or ""
        ).strip().lower()
        order_status = str(
            dados.get("order_status") or dados.get("status") or ""
        ).strip().lower()
        order_id = dados.get("order_id") or dados.get("orderId") or dados.get("OrderId")
        if not order_id and isinstance(dados.get("order"), dict):
            order_id = dados["order"].get("id") or dados["order"].get("order_id")
        order_id = str(order_id or "").strip()
        if not order_id:
            return _erro("order_id ausente no webhook", 400)
        cliente = dados.get("Customer") or dados.get("customer") or {}
        email = ""
        if isinstance(cliente, dict):
            email = str(cliente.get("email") or cliente.get("Email") or "").strip().lower()
        if not email:
            email = str(dados.get("email") or "").strip().lower()

        if evento in EVENTOS_APROVADO or (not evento and order_status == "paid"):
            acao = "aprovado"
        elif evento in EVENTOS_REEMBOLSO or order_status == "refunded":
            acao = "reembolsado"
        elif evento in EVENTOS_CHARGEBACK or order_status in ("chargedback", "chargeback"):
            acao = "chargeback"
        elif evento in EVENTOS_AGUARDANDO or order_status == "waiting_payment":
            acao = "aguardando_pagamento"
        elif evento in EVENTOS_RECUSADO or order_status == "refused":
            acao = "recusado"
        else:
            acao = "registrado"
        evento_chave = evento or acao

        c = conn()
        try:
            c.execute("BEGIN IMMEDIATE")
            ja = c.execute(
                "SELECT 1 FROM webhook_eventos_processados "
                "WHERE order_id=? AND webhook_event_type=?",
                (order_id, evento_chave),
            ).fetchone()
            pedido = c.execute(
                "SELECT * FROM pedidos_kiwify WHERE order_id=?", (order_id,)
            ).fetchone()
            if ja:
                c.commit()
                return jsonify(
                    ok=True, duplicado=True, order_id=order_id,
                    status=pedido["status"] if pedido else acao,
                    vaga_numero=pedido["vaga_numero"] if pedido else None,
                    apos_30=bool(pedido["apos_30"]) if pedido else False,
                )
            c.execute(
                "INSERT INTO webhook_eventos_processados VALUES (?,?,?)",
                (order_id, evento_chave, _agora()),
            )
            if pedido is None:
                c.execute(
                    "INSERT INTO pedidos_kiwify (order_id,email,status,ultimo_evento,criado_em,atualizado_em)"
                    " VALUES (?,?,?,?,?,?)",
                    (order_id, email, "registrado", evento_chave, _agora(), _agora()),
                )
                pedido = c.execute(
                    "SELECT * FROM pedidos_kiwify WHERE order_id=?", (order_id,)
                ).fetchone()

            token_claro = None
            status_atual = pedido["status"]

            if acao == "aprovado" and status_atual != "aprovado":
                vaga = menor_vaga_livre(c)
                c.execute(
                    "UPDATE pedidos_kiwify SET status='aprovado', email=CASE WHEN ?<>'' THEN ? ELSE email END,"
                    " vaga_numero=?, apos_30=?, ultimo_evento=?, atualizado_em=? WHERE order_id=?",
                    (email, email, vaga, 0 if vaga else 1, evento_chave, _agora(), order_id),
                )
                tem_token = c.execute(
                    "SELECT 1 FROM tokens_cadastro WHERE order_id=?", (order_id,)
                ).fetchone()
                if not tem_token:
                    token_claro = secrets.token_urlsafe(32)
                    expira = _agora_dt() + timedelta(days=TOKEN_VALIDADE_DIAS)
                    c.execute(
                        "INSERT INTO tokens_cadastro (token_hash,order_id,email,expira_em,criado_em,token_cifrado)"
                        " VALUES (?,?,?,?,?,?)",
                        (_hash_token(token_claro), order_id, email or pedido["email"],
                         expira.isoformat(), _agora(),
                         cfg.cifrar_token(c, token_claro)),
                    )
                    destino = email or pedido["email"]
                    if destino:
                        corpo = (
                            "Pagamento confirmado! Monte sua loja pelo link único abaixo "
                            f"(válido por {TOKEN_VALIDADE_DIAS} dias, um único cadastro):\n\n"
                            f"Loja de roupas: {_vitrine_url()}/ativar/{token_claro}\n"
                            f"Hamburgueria: {_cardapio_url()}/ativar/{token_claro}\n\n"
                            "Separe nome da loja, cor, WhatsApp e os produtos/cardápio. "
                            "Ao concluir, sua loja entra no ar na hora."
                        )
                        c.execute(
                            "INSERT INTO outbox_emails (order_id,email,assunto,corpo,criado_em)"
                            " VALUES (?,?,?,?,?)",
                            (order_id, destino,
                             "Sua loja Layon Dev: link para montar e publicar", corpo, _agora()),
                        )
            elif acao in ("reembolsado", "chargeback"):
                c.execute(
                    "UPDATE pedidos_kiwify SET status=?, vaga_numero=NULL, apos_30=0,"
                    " ultimo_evento=?, atualizado_em=? WHERE order_id=?",
                    (acao, evento_chave, _agora(), order_id),
                )
                c.execute(
                    "UPDATE lojas_dinamicas SET ativa=0 WHERE order_id=?", (order_id,)
                )
                c.execute(
                    "UPDATE tokens_cadastro SET invalidado=1 "
                    "WHERE order_id=? AND usado_em IS NULL",
                    (order_id,),
                )
            elif acao in ("aguardando_pagamento", "recusado"):
                # Pix/boleto gerado ou recusa nunca rebaixa pedido já aprovado.
                if status_atual not in ("aprovado", "reembolsado", "chargeback"):
                    c.execute(
                        "UPDATE pedidos_kiwify SET status=?,"
                        " email=CASE WHEN ?<>'' THEN ? ELSE email END,"
                        " ultimo_evento=?, atualizado_em=? WHERE order_id=?",
                        (acao, email, email, evento_chave, _agora(), order_id),
                    )
            else:
                c.execute(
                    "UPDATE pedidos_kiwify SET ultimo_evento=?, atualizado_em=? WHERE order_id=?",
                    (evento_chave, _agora(), order_id),
                )

            pedido = c.execute(
                "SELECT * FROM pedidos_kiwify WHERE order_id=?", (order_id,)
            ).fetchone()
            c.commit()
        except Exception:
            c.rollback()
            raise

        resposta = {
            "ok": True,
            "duplicado": False,
            "order_id": order_id,
            "status": pedido["status"],
            "vaga_numero": pedido["vaga_numero"],
            "apos_30": bool(pedido["apos_30"]),
        }
        if token_claro and os.environ.get("KIWIFY_WEBHOOK_DEBUG_TOKEN") == "1":
            resposta["token_debug"] = token_claro
        return jsonify(resposta)

    # -- vagas --------------------------------------------------------------
    @app.get("/api/vagas")
    def vagas():
        ocupadas = vagas_ocupadas(conn())
        return jsonify(
            ocupadas=ocupadas,
            total=TOTAL_VAGAS,
            restantes=max(0, TOTAL_VAGAS - ocupadas),
            sem_mensalidade_disponivel=ocupadas < TOTAL_VAGAS,
        )

    # -- ativação -----------------------------------------------------------
    def _status_token(c, token):
        row = c.execute(
            "SELECT * FROM tokens_cadastro WHERE token_hash=?", (_hash_token(token),)
        ).fetchone()
        if row is None or row["invalidado"]:
            return "invalido", row
        if row["usado_em"]:
            return "usado", row
        expira = _parse_dt(row["expira_em"])
        if expira is None or expira <= _agora_dt():
            return "expirado", row
        return "valido", row

    @app.get("/api/ativar/<token>")
    def ativar_status(token):
        if not _rate_limit_ok("ativar"):
            return _erro("muitas tentativas; aguarde um minuto", 429)
        c = conn()
        status, row = _status_token(c, token)
        return jsonify(
            status=status,
            email_mascarado=_mascarar_email(row["email"]) if row else None,
            expira_em=row["expira_em"] if row else None,
            # Template padrão que a loja vai receber (prévia do cadastro:
            # estrutura fixa, só o pessoal muda).
            templates={n: tpl.obter_template(c, n)
                       for n in ("roupa", "hamburgueria")},
        )

    @app.post("/api/ativar/<token>/concluir")
    def ativar_concluir(token):
        if not _rate_limit_ok("ativar-concluir"):
            return _erro("muitas tentativas; aguarde um minuto", 429)
        body = request.get_json(silent=True) or {}
        c = conn()
        status, token_row = _status_token(c, token)
        if status == "invalido":
            return _erro("link de cadastro inválido", 404)
        if status == "usado":
            return _erro("este link já foi utilizado; entre pelo painel da loja", 409)
        if status == "expirado":
            return _erro("este link expirou; peça a reemissão pelo e-mail da compra", 410)

        nicho = _normalizar_nicho(body.get("nicho"))
        if not nicho:
            return _erro("nicho deve ser 'roupa' ou 'hamburgueria'", 400, "nicho")
        slug = str(body.get("slug", "")).strip().lower()
        erro_slug = _validar_slug(slug)
        if erro_slug:
            return _erro(erro_slug, 400, "slug")
        dados, erro, campo = _validar_campos_loja(body)
        if erro:
            return _erro(erro, 400, campo)
        senha = str(body.get("senha", ""))
        if len(senha) < 8:
            return _erro("senha do painel deve ter pelo menos 8 caracteres", 400, "senha")
        produtos, erro = _validar_produtos(body.get("produtos"))
        if erro:
            return _erro(erro, 400, "produtos")

        try:
            c.execute("BEGIN IMMEDIATE")
            # Revalida dentro da transação (token/slug podem ter mudado).
            status, token_row = _status_token(c, token)
            if status != "valido":
                c.rollback()
                return _erro("link de cadastro não está mais válido", 409)
            if c.execute(
                "SELECT 1 FROM lojas_dinamicas WHERE slug=?", (slug,)
            ).fetchone():
                c.rollback()
                return _erro("este slug já está em uso; escolha outro", 409, "slug")
            pin_loja = cfg.gerar_pin()  # aleatório, um por loja
            # Nasce do template padrão: sem cor pessoal, usa a cor do
            # template vigente (e acompanha trocas futuras do admin).
            template = tpl.obter_template(c, nicho)
            cor_accent = dados.get("cor_accent") or template["cores"]["accent"]
            cor_canvas = dados.get("cor_canvas") or template["cores"]["canvas"]
            c.execute(
                "INSERT INTO lojas_dinamicas (slug,nicho,nome,cidade,cor_accent,cor_canvas,"
                "whatsapp,instagram,premio,meta_selos,ativa,order_id,email_dono,senha_hash,criado_em,pin,"
                "logo_url,banner_url,descricao,endereco,horario,demonstrativa,"
                "usa_template_padrao,cor_personalizada)"
                " VALUES (?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,0,1,?)",
                (slug, nicho, dados["nome"], dados["cidade"], cor_accent,
                 cor_canvas, dados["whatsapp"], dados["instagram"],
                 dados["premio"], dados["meta_selos"], token_row["order_id"],
                 token_row["email"], generate_password_hash(senha), _agora(),
                 pin_loja, dados.get("logo_url", ""),
                 dados.get("banner_url", ""), dados.get("descricao", ""),
                 dados.get("endereco", ""), dados.get("horario", ""),
                 dados.get("cor_personalizada", 0)),
            )
            for p in produtos:
                c.execute(
                    "INSERT INTO produtos_dinamicos (loja_slug,nome,preco,preco_antigo,categoria,"
                    "descricao,imagem_url,tamanhos,cores,ordem) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (slug, p["nome"], p["preco"], p["preco_antigo"], p["categoria"],
                     p["descricao"], p["imagem_url"], json.dumps(p["tamanhos"]),
                     json.dumps(p["cores"]), p["ordem"]),
                )
            c.execute(
                "UPDATE tokens_cadastro SET usado_em=? WHERE token_hash=?",
                (_agora(), _hash_token(token)),
            )
            c.commit()
        except sqlite3.IntegrityError:
            c.rollback()
            return _erro("este slug já está em uso; escolha outro", 409, "slug")
        except Exception:
            c.rollback()
            raise

        urls = _urls_loja(slug, nicho)
        return jsonify(
            ok=True, slug=slug, nicho=nicho, pin=pin_loja,
            aviso_pin="Guarde o PIN da sua loja: é ele que carimba e "
                      "resgata o cartão fidelidade dos clientes.",
            cor_accent=cor_accent, cor_canvas=cor_canvas,
            cor_ajustada=dados["cor_ajustada"],
            cor_personalizada=bool(dados.get("cor_personalizada", 0)),
            template=template, secoes_ativas=tpl.secoes_ativas(template),
            urls=urls, url_loja=urls["loja"], url_cartao=urls["cartao"],
        ), 201

    # -- loja pública -------------------------------------------------------
    @app.get("/api/lojas-dinamicas/<slug>")
    def loja_publica(slug):
        c = conn()
        row = c.execute(
            "SELECT * FROM lojas_dinamicas WHERE slug=?", (slug.strip().lower(),)
        ).fetchone()
        if row is None or not row["ativa"]:
            return _erro("loja indisponível", 404)
        produtos = _serializar_produtos(c, row["slug"])
        loja = _serializar_loja(row, produtos,
                                template=tpl.obter_template(c, row["nicho"]))
        return jsonify(**loja, loja=loja, urls=_urls_loja(row["slug"], row["nicho"]))

    # -- painel do lojista --------------------------------------------------
    def _segredo_painel():
        # Gerado pelo sistema no /setup; env antiga continua aceita.
        return cfg.segredo_painel(conn())

    @app.post("/api/painel/login")
    def painel_login():
        if not _rate_limit_ok("painel-login"):
            return _erro("muitas tentativas; aguarde um minuto", 429)
        segredo = _segredo_painel()
        if not segredo:
            return _erro("sistema ainda não configurado: faça o primeiro acesso em /setup", 503)
        body = request.get_json(silent=True) or {}
        slug = str(body.get("slug", "")).strip().lower()
        email = str(body.get("email", "")).strip().lower()
        senha = str(body.get("senha", ""))
        row = conn().execute(
            "SELECT * FROM lojas_dinamicas WHERE slug=?", (slug,)
        ).fetchone()
        if (
            row is None
            or (row["email_dono"] or "").lower() != email
            or not check_password_hash(row["senha_hash"], senha)
        ):
            return _erro("slug, e-mail ou senha incorretos", 401)
        if not row["ativa"]:
            return _erro("loja indisponível", 403)
        import jwt  # PyJWT já está no requirements

        expira = _agora_dt() + timedelta(days=SESSAO_VALIDADE_DIAS)
        token = jwt.encode(
            {"sub": slug, "email": email, "iat": int(_agora_dt().timestamp()),
             "exp": int(expira.timestamp())},
            segredo, algorithm="HS256",
        )
        return jsonify(
            ok=True, token=token, slug=slug, expira_em=expira.isoformat(),
            urls=_urls_loja(slug, row["nicho"]),
        )

    def _loja_autenticada():
        """Retorna (row, erro_response)."""
        segredo = _segredo_painel()
        if not segredo:
            return None, _erro("sistema ainda não configurado: faça o primeiro acesso em /setup", 503)
        cabecalho = request.headers.get("Authorization", "")
        if not cabecalho.startswith("Bearer "):
            return None, _erro("sessão ausente; faça login no painel", 401)
        import jwt

        try:
            claims = jwt.decode(
                cabecalho[7:].strip(), segredo, algorithms=["HS256"]
            )
        except Exception:
            return None, _erro("sessão inválida ou expirada; faça login de novo", 401)
        row = conn().execute(
            "SELECT * FROM lojas_dinamicas WHERE slug=?", (str(claims.get("sub", "")),)
        ).fetchone()
        if row is None:
            return None, _erro("loja não encontrada", 404)
        if not row["ativa"]:
            return None, _erro("loja indisponível", 403)
        return row, None

    @app.get("/api/painel/loja")
    def painel_obter_loja():
        row, erro = _loja_autenticada()
        if erro:
            return erro
        c = conn()
        produtos = _serializar_produtos(c, row["slug"])
        loja = _serializar_loja(row, produtos,
                                template=tpl.obter_template(c, row["nicho"]))
        return jsonify(**loja, loja=loja, email_dono=row["email_dono"],
                       pin=row["pin"] if "pin" in row.keys() else None,
                       urls=_urls_loja(row["slug"], row["nicho"]))

    @app.put("/api/painel/loja")
    def painel_editar_loja():
        row, erro = _loja_autenticada()
        if erro:
            return erro
        body = request.get_json(silent=True) or {}
        dados, erro_msg, campo = _validar_campos_loja(body, parcial=True)
        if erro_msg:
            return _erro(erro_msg, 400, campo)
        produtos = None
        if "produtos" in body:
            produtos, erro_msg = _validar_produtos(body.get("produtos"))
            if erro_msg:
                return _erro(erro_msg, 400, "produtos")
        cor_ajustada = dados.pop("cor_ajustada", False)
        c = conn()
        try:
            c.execute("BEGIN IMMEDIATE")
            if dados:
                atribuicoes = ", ".join(f"{col}=?" for col in dados)
                c.execute(
                    f"UPDATE lojas_dinamicas SET {atribuicoes} WHERE slug=?",
                    (*dados.values(), row["slug"]),
                )
            if produtos is not None:
                c.execute(
                    "DELETE FROM produtos_dinamicos WHERE loja_slug=?", (row["slug"],)
                )
                for p in produtos:
                    c.execute(
                        "INSERT INTO produtos_dinamicos (loja_slug,nome,preco,preco_antigo,"
                        "categoria,descricao,imagem_url,tamanhos,cores,ordem)"
                        " VALUES (?,?,?,?,?,?,?,?,?,?)",
                        (row["slug"], p["nome"], p["preco"], p["preco_antigo"],
                         p["categoria"], p["descricao"], p["imagem_url"],
                         json.dumps(p["tamanhos"]), json.dumps(p["cores"]), p["ordem"]),
                    )
            c.commit()
        except Exception:
            c.rollback()
            raise
        row = c.execute(
            "SELECT * FROM lojas_dinamicas WHERE slug=?", (row["slug"],)
        ).fetchone()
        produtos = _serializar_produtos(c, row["slug"])
        loja = _serializar_loja(row, produtos,
                                template=tpl.obter_template(c, row["nicho"]))
        return jsonify(ok=True, cor_ajustada=cor_ajustada, **loja, loja=loja,
                       urls=_urls_loja(row["slug"], row["nicho"]))
