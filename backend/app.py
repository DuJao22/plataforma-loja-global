"""
API do Cartão Fidelidade — Layon Dev
Passe de carteira do celular com selos (estilo Apple/Google Wallet).
Hoje: cartão web + QR + estrutura pronta para o passe nativo.
Google Wallet: aguardando conta de emissor (gratuita, aprovação do Google).
Apple Wallet: requer Apple Developer (US$ 99/ano) para assinar passes.

PIN da loja (carimbo/resgate): variável de ambiente LOJA_PIN.
Padrão demo documentado: 1234 — TROCAR no Render antes de uso real.

Banco (decisão de João): serviço hospedado no Render, banco durável no
SQLite Cloud fora do Render. Com a env SQLITE_CLOUD_CONNECTION_STRING
definida (colada por ele no painel do Render) usa o SQLite Cloud; sem
ela, fallback SQLite local em DATABASE_PATH (dev/testes; no Render free
é efêmero). Camada e adaptador em database.py.
"""
import io
import os
import random
import string
from datetime import datetime, timezone

import qrcode
from flask import Flask, g, jsonify, request, send_file, send_from_directory

from database import backend_name as _backend_name
from database import connect as _connect_database
from database import identity as _database_identity

app = Flask(__name__)

DATABASE_PATH = os.environ.get("DATABASE_PATH", os.path.join(os.path.dirname(__file__), "fidelidade.db"))
LOJA_PIN = os.environ.get("LOJA_PIN", "1234")
PREMIO_PADRAO = "Prêmio da loja na última visita"
META_PADRAO = 8

ALLOWED_ORIGINS = {
    "https://layon-vitrine-roupas-demo.vercel.app",
    "https://layon-cardapio-digital-demo.vercel.app",
}


@app.after_request
def cors(resp):
    origin = request.headers.get("Origin", "")
    # ADMIN_ORIGIN (opcional): origem exata do frontend Admin Master,
    # quando ele tiver domínio próprio. Sem a env, nada muda.
    admin_origin = os.environ.get("ADMIN_ORIGIN", "").strip().rstrip("/")
    if origin in ALLOWED_ORIGINS or (admin_origin and origin == admin_origin) or origin.startswith("http://localhost") or origin.startswith("http://127.0.0.1"):
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        resp.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
    return resp


@app.route("/api/<path:_>", methods=["OPTIONS"])
def preflight(_):
    return ("", 204)


def db():
    if "db" not in g:
        # SQLite Cloud se SQLITE_CLOUD_CONNECTION_STRING estiver definida;
        # senão SQLite local (DATABASE_PATH). Linhas sempre tipo Row/dict.
        g.db = _connect_database(os.environ.get("DATABASE_PATH", DATABASE_PATH))
        g.db.execute(
            """CREATE TABLE IF NOT EXISTS cartoes (
                codigo TEXT PRIMARY KEY,
                loja_slug TEXT NOT NULL,
                loja_nome TEXT NOT NULL,
                nome TEXT NOT NULL,
                whatsapp TEXT NOT NULL,
                selos INTEGER NOT NULL DEFAULT 0,
                meta INTEGER NOT NULL DEFAULT 8,
                premio TEXT NOT NULL,
                premio_disponivel INTEGER NOT NULL DEFAULT 0,
                resgates INTEGER NOT NULL DEFAULT 0,
                criado_em TEXT NOT NULL,
                UNIQUE(loja_slug, whatsapp)
            )"""
        )
        g.db.execute(
            """CREATE TABLE IF NOT EXISTS eventos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                codigo TEXT NOT NULL,
                tipo TEXT NOT NULL,
                criado_em TEXT NOT NULL
            )"""
        )
        g.db.execute(
            """CREATE TABLE IF NOT EXISTS config (
                chave TEXT PRIMARY KEY,
                valor TEXT NOT NULL DEFAULT '',
                atualizado_em TEXT NOT NULL DEFAULT ''
            )"""
        )
        g.db.commit()
    return g.db


@app.teardown_appcontext
def fechar_db(_exc):
    conn = g.pop("db", None)
    if conn is not None:
        conn.close()


def agora():
    return datetime.now(timezone.utc).isoformat()


def gerar_codigo(conn):
    alfabeto = string.ascii_uppercase + string.digits
    for _ in range(50):
        codigo = "ML-" + "".join(random.choices(alfabeto, k=6))
        if not conn.execute("SELECT 1 FROM cartoes WHERE codigo=?", (codigo,)).fetchone():
            return codigo
    raise RuntimeError("não foi possível gerar código único")


def serializar(row):
    return {
        "codigo": row["codigo"],
        "loja_slug": row["loja_slug"],
        "loja_nome": row["loja_nome"],
        "nome": row["nome"],
        "selos": row["selos"],
        "meta": row["meta"],
        "premio": row["premio"],
        "premio_disponivel": bool(row["premio_disponivel"]),
        "resgates": row["resgates"],
        "criado_em": row["criado_em"],
    }


def buscar(codigo):
    return db().execute("SELECT * FROM cartoes WHERE codigo=?", (codigo.upper(),)).fetchone()


def pin_ok(body, loja_slug=None):
    """PIN aleatório da própria loja (gerado na criação, no banco).
    Loja demo/estática (sem cadastro dinâmico): PIN demo da env LOJA_PIN
    ou 1234 documentado — só para as demos, nunca para cliente real."""
    pin = str(body.get("pin", ""))
    if loja_slug:
        try:
            row = db().execute(
                "SELECT pin FROM lojas_dinamicas WHERE slug=?",
                (loja_slug.lower(),),
            ).fetchone()
        except Exception:
            row = None
        if row is not None and row["pin"]:
            return pin == str(row["pin"])
    return pin == os.environ.get("LOJA_PIN", LOJA_PIN)


@app.get("/api/health")
def health():
    # Só o nome do backend ("turso", "sqlite-cloud" ou
    # "sqlite3-local"); nenhum dado da connection string é exposto.
    import config_sistema as _cfg
    try:
        conn = db()
        # Com as 4 variáveis do admin geral (ADMIN_USUARIO,
        # ADMIN_SENHA, TURSO_URL, TURSO_TOKEN), sobe configurado
        # sozinho após qualquer redeploy, sem /setup.
        configurado = _cfg.garantir_configuracao(conn)
    except Exception:
        return jsonify(
            ok=False, servico="plataforma-loja-global",
            banco=_backend_name(), configurado=False,
            erro="não consegui conectar no banco de dados; confira "
                 "as variáveis TURSO_URL e TURSO_TOKEN no Render e "
                 "faça o redeploy"), 503
    return jsonify(ok=True, servico="plataforma-loja-global",
                   banco=_backend_name(),
                   configurado=configurado)


@app.post("/api/cartoes")
def criar_cartao():
    body = request.get_json(silent=True) or {}
    loja_slug = str(body.get("loja_slug", "")).strip().lower()
    loja_nome = str(body.get("loja_nome", "")).strip()
    nome = str(body.get("nome", "")).strip()
    whatsapp = "".join(c for c in str(body.get("whatsapp", "")) if c.isdigit())
    if not loja_slug or not nome or len(whatsapp) < 10:
        return jsonify(erro="loja_slug, nome e whatsapp válido são obrigatórios"), 400
    try:
        meta = max(1, min(30, int(body.get("meta", META_PADRAO))))
    except (TypeError, ValueError):
        meta = META_PADRAO
    premio = str(body.get("premio", "")).strip() or PREMIO_PADRAO

    conn = db()
    existente = conn.execute(
        "SELECT * FROM cartoes WHERE loja_slug=? AND whatsapp=?", (loja_slug, whatsapp)
    ).fetchone()
    if existente:
        return jsonify(**serializar(existente), ja_existia=True)

    codigo = gerar_codigo(conn)
    conn.execute(
        "INSERT INTO cartoes (codigo, loja_slug, loja_nome, nome, whatsapp, selos, meta, premio, criado_em)"
        " VALUES (?,?,?,?,?,0,?,?,?)",
        (codigo, loja_slug, loja_nome or loja_slug, nome, whatsapp, meta, premio, agora()),
    )
    conn.execute("INSERT INTO eventos (codigo, tipo, criado_em) VALUES (?,?,?)", (codigo, "criacao", agora()))
    conn.commit()
    return jsonify(**serializar(buscar(codigo)), ja_existia=False), 201


@app.get("/api/cartoes/<codigo>")
def obter_cartao(codigo):
    row = buscar(codigo)
    if not row:
        return jsonify(erro="cartão não encontrado"), 404
    return jsonify(serializar(row))


@app.post("/api/cartoes/<codigo>/carimbo")
def carimbar(codigo):
    body = request.get_json(silent=True) or {}
    row = buscar(codigo)
    if not row:
        return jsonify(erro="cartão não encontrado"), 404
    if not pin_ok(body, row["loja_slug"]):
        return jsonify(erro="PIN da loja incorreto"), 403
    if row["selos"] >= row["meta"]:
        return jsonify(**serializar(row), aviso="meta já completa; resgate o prêmio antes de carimbar")
    conn = db()
    selos = row["selos"] + 1
    conn.execute(
        "UPDATE cartoes SET selos=?, premio_disponivel=? WHERE codigo=?",
        (selos, 1 if selos >= row["meta"] else 0, row["codigo"]),
    )
    conn.execute("INSERT INTO eventos (codigo, tipo, criado_em) VALUES (?,?,?)", (row["codigo"], "carimbo", agora()))
    conn.commit()
    return jsonify(serializar(buscar(codigo)))


@app.post("/api/cartoes/<codigo>/resgatar")
def resgatar(codigo):
    body = request.get_json(silent=True) or {}
    row = buscar(codigo)
    if not row:
        return jsonify(erro="cartão não encontrado"), 404
    if not pin_ok(body, row["loja_slug"]):
        return jsonify(erro="PIN da loja incorreto"), 403
    if not row["premio_disponivel"]:
        return jsonify(erro="prêmio ainda não disponível", **serializar(row)), 409
    conn = db()
    conn.execute(
        "UPDATE cartoes SET selos=0, premio_disponivel=0, resgates=resgates+1 WHERE codigo=?",
        (row["codigo"],),
    )
    conn.execute("INSERT INTO eventos (codigo, tipo, criado_em) VALUES (?,?,?)", (row["codigo"], "resgate", agora()))
    conn.commit()
    return jsonify(serializar(buscar(codigo)))


@app.get("/api/cartoes/<codigo>/qr.png")
def qr_png(codigo):
    row = buscar(codigo)
    if not row:
        return jsonify(erro="cartão não encontrado"), 404
    img = qrcode.make(row["codigo"])
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return send_file(buf, mimetype="image/png")


@app.get("/api/lojas/<slug>/resumo")
def resumo_loja(slug):
    conn = db()
    slug = slug.lower()
    total = conn.execute("SELECT COUNT(*) c FROM cartoes WHERE loja_slug=?", (slug,)).fetchone()["c"]
    selos = conn.execute(
        "SELECT COUNT(*) c FROM eventos e JOIN cartoes c ON c.codigo=e.codigo WHERE c.loja_slug=? AND e.tipo='carimbo'",
        (slug,),
    ).fetchone()["c"]
    disponiveis = conn.execute(
        "SELECT COUNT(*) c FROM cartoes WHERE loja_slug=? AND premio_disponivel=1", (slug,)
    ).fetchone()["c"]
    resgatados = conn.execute(
        "SELECT COALESCE(SUM(resgates),0) c FROM cartoes WHERE loja_slug=?", (slug,)
    ).fetchone()["c"]
    return jsonify(
        loja_slug=slug,
        total_cartoes=total,
        selos_dados=selos,
        premios_disponiveis=disponiveis,
        premios_resgatados=resgatados,
    )


@app.get("/api/cartoes/<codigo>/wallet")
def wallet(codigo):
    row = buscar(codigo)
    if not row:
        return jsonify(erro="cartão não encontrado"), 404
    dados = serializar(row)
    return jsonify(
        google_wallet="aguardando conta de emissor",
        apple_wallet="requer Apple Developer",
        mensagem=(
            "O passe nativo ainda não está ativo: Google Wallet aguarda a conta de emissor "
            "e o iPhone requer Apple Developer. Por enquanto use este cartão web com QR."
        ),
        passe={
            "nome": dados["nome"],
            "loja": dados["loja_nome"],
            "loja_slug": dados["loja_slug"],
            "codigo": dados["codigo"],
            "selos": dados["selos"],
            "meta": dados["meta"],
            "premio": dados["premio"],
            "geofence": {
                "descricao": "Coordenadas da loja embutidas no passe; o celular do cliente detecta a proximidade e mostra o cartão na tela bloqueada.",
                "latitude": None,
                "longitude": None,
                "raio_metros": 50,
            },
        },
    )




# ---------------------------------------------------------------------------
# Google Wallet (passe nativo) — pronto para ligar, sem fingir.
# Exige conta de emissor aprovada no Google Pay & Wallet Console +
# service account com acesso à Google Wallet API. Sem as envs abaixo,
# responde 503 honesto listando o que falta. Nenhuma credencial no código.
#   GOOGLE_WALLET_ISSUER_ID            ex.: 3388000000022xxxxxx
#   GOOGLE_WALLET_SERVICE_ACCOUNT_JSON  JSON do service account (ou base64 dele)
#   GOOGLE_WALLET_LOJA_LOCATIONS_JSON   opcional: {"slug":[lat,lng], ...}
#                                       (geofence: o celular mostra o passe perto da loja)
# ---------------------------------------------------------------------------
import base64
import json
import re
import time


def _google_wallet_config():
    issuer = os.environ.get("GOOGLE_WALLET_ISSUER_ID", "").strip()
    bruto = os.environ.get("GOOGLE_WALLET_SERVICE_ACCOUNT_JSON", "").strip()
    faltando = []
    if not issuer:
        faltando.append("GOOGLE_WALLET_ISSUER_ID")
    if not bruto:
        faltando.append("GOOGLE_WALLET_SERVICE_ACCOUNT_JSON")
    if faltando:
        return None, faltando
    try:
        try:
            conta = json.loads(bruto)
        except json.JSONDecodeError:
            conta = json.loads(base64.b64decode(bruto))
        if not conta.get("client_email") or not conta.get("private_key"):
            raise ValueError("service account sem client_email/private_key")
    except Exception:
        return None, ["GOOGLE_WALLET_SERVICE_ACCOUNT_JSON inválido (JSON do service account ou base64 dele)"]
    return (issuer, conta), []


@app.get("/api/cartoes/<codigo>/wallet/google")
def wallet_google(codigo):
    row = buscar(codigo)
    if not row:
        return jsonify(erro="cartão não encontrado"), 404
    config, faltando = _google_wallet_config()
    if config is None:
        return jsonify(
            erro="Google Wallet ainda não ativado",
            faltando=faltando,
            como_ativar=(
                "Criar conta de emissor no Google Pay & Wallet Console, aguardar aprovação, "
                "criar service account com acesso à Google Wallet API e definir as envs no Render."
            ),
        ), 503
    issuer, conta = config
    dados = serializar(row)
    slug = re.sub(r"[^A-Za-z0-9_.-]", "-", dados["loja_slug"]) or "loja"
    class_id = f"{issuer}.{slug}"
    object_id = f"{issuer}.{dados['codigo']}"
    locations = []
    try:
        mapa = json.loads(os.environ.get("GOOGLE_WALLET_LOJA_LOCATIONS_JSON", "{}"))
        lat_lng = mapa.get(dados["loja_slug"])
        if lat_lng and len(lat_lng) == 2:
            locations = [{"latitude": float(lat_lng[0]), "longitude": float(lat_lng[1])}]
    except Exception:
        locations = []
    classe = {
        "id": class_id,
        "issuerName": dados["loja_nome"],
        "programName": f"Clube Fidelidade {dados['loja_nome']}",
        "reviewStatus": "UNDER_REVIEW",
        "locations": locations,
    }
    objeto = {
        "id": object_id,
        "classId": class_id,
        "state": "ACTIVE",
        "accountId": dados["codigo"],
        "accountName": dados["nome"],
        "loyaltyPoints": {
            "label": "Selos",
            "balance": {"int": dados["selos"]},
        },
        "barcode": {"type": "QR_CODE", "value": dados["codigo"], "alternateText": dados["codigo"]},
        "textModulesData": [
            {"header": "Prêmio", "body": dados["premio"], "id": "premio"},
            {"header": "Progresso", "body": f"{dados['selos']}/{dados['meta']} selos", "id": "progresso"},
        ],
        "locations": locations,
    }
    claims = {
        "iss": conta["client_email"],
        "aud": "google",
        "typ": "savetowallet",
        "iat": int(time.time()),
        "payload": {"loyaltyClasses": [classe], "loyaltyObjects": [objeto]},
    }
    try:
        import jwt  # PyJWT

        token = jwt.encode(claims, conta["private_key"], algorithm="RS256")
    except Exception:
        return jsonify(erro="falha ao assinar o passe (verifique a chave do service account)"), 503
    return jsonify(save_url=f"https://pay.google.com/gp/v/save/{token}")


# ---------------------------------------------------------------------------
# Self-service (webhook Kiwify -> token de cadastro -> loja dinâmica ->
# painel do lojista). Implementação em selfservice.py; os endpoints do
# cartão fidelidade acima não mudam.
# ---------------------------------------------------------------------------
from selfservice import register_selfservice as _register_selfservice

_register_selfservice(
    app,
    db,
    # Chave de inicialização das tabelas: "sqlite-cloud" no cloud,
    # caminho do arquivo no fallback local.
    lambda: _database_identity(os.environ.get("DATABASE_PATH", DATABASE_PATH)),
)


# ---------------------------------------------------------------------------
# Admin Master (visão geral do João: resumo, lojas, suspender/ativar,
# reemitir link, liberar vaga, auditoria). Implementação em
# admin_master.py; sem as envs ADMIN_MASTER_* responde 503 honesto.
# ---------------------------------------------------------------------------
from admin_master import register_admin_master as _register_admin_master

_register_admin_master(
    app,
    db,
    lambda: _database_identity(os.environ.get("DATABASE_PATH", DATABASE_PATH)),
)


# ---------------------------------------------------------------------------
# SaaS completo (planos/assinaturas, vitrine com pedidos, conta do
# cliente, painel completo do lojista, admin SaaS). Implementação em
# saas.py; mesmo padrão de registro do selfservice/admin_master.
# ---------------------------------------------------------------------------
from saas import register_saas as _register_saas

_register_saas(
    app,
    db,
    lambda: _database_identity(os.environ.get("DATABASE_PATH", DATABASE_PATH)),
)


# ---------------------------------------------------------------------------
# Template padrão de loja (estrutura única das lojas de referência;
# admin troca cores/seções, loja de referência/demo por seed).
# Implementação em template_loja.py.
# ---------------------------------------------------------------------------
from template_loja import register_template as _register_template

_register_template(
    app,
    db,
    lambda: _database_identity(os.environ.get("DATABASE_PATH", DATABASE_PATH)),
)


# ---------------------------------------------------------------------------
# Páginas do sistema único (/setup, oferta/checkout, /obrigado,
# /admin/configuracoes) — HTML do próprio Flask, sem build.
# ---------------------------------------------------------------------------
from paginas import register_paginas as _register_paginas

_register_paginas(app, db)


# ---------------------------------------------------------------------------
# Frontends compilados servidos pelo mesmo serviço (um só no Render).
# Build: frontend-vitrine/dist (base /vitrine-app/) e
# frontend-cardapio/dist (base /cardapio-app/) — ver render.yaml da raiz.
# Sem build (dev/testes), as páginas do sistema continuam funcionando e
# as rotas de loja respondem uma tela honesta com os links do sistema.
# ---------------------------------------------------------------------------
_RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_DISTS = {
    "vitrine": os.path.join(_RAIZ, "frontend-vitrine", "dist"),
    "cardapio": os.path.join(_RAIZ, "frontend-cardapio", "dist"),
}
_SLUGS_CARDAPIO = {
    "sabor-demo", "expresso-burger", "duchef-prime", "gorillas-hamburgueria",
    "homsi-burger", "baiano-lanches", "burgueria-qg55",
    "zeppelin-hamburgueria", "toronto-hamburgueria", "arcanjos-burger",
}
_RESERVADOS = {"api", "setup", "comprar", "obrigado", "admin", "ativar",
               "painel", "vitrine-app", "cardapio-app", "favicon.ico"}


def _servir_app(tipo):
    index = os.path.join(_DISTS[tipo], "index.html")
    if os.path.exists(index):
        return send_file(index)
    return (
        "<!doctype html><html lang='pt-BR'><meta charset='utf-8'>"
        "<meta name='viewport' content='width=device-width,initial-scale=1'>"
        "<title>Layon Dev</title><body style='font-family:system-ui;"
        "background:#0b0614;color:#f5f0ff;padding:32px 20px'>"
        "<h1>Layon Dev</h1><p>Esta tela faz parte do aplicativo da loja "
        "(build do frontend ainda não gerado neste ambiente).</p>"
        "<p><a style='color:#c4b5fd' href='/comprar'>Página de venda</a> · "
        "<a style='color:#c4b5fd' href='/setup'>Configuração inicial</a> · "
        "<a style='color:#c4b5fd' href='/admin/configuracoes'>"
        "Configurações</a></p></body></html>"
    )


@app.get("/vitrine-app/<path:caminho>")
def _static_vitrine(caminho):
    return send_from_directory(_DISTS["vitrine"], caminho)


@app.get("/cardapio-app/<path:caminho>")
def _static_cardapio(caminho):
    return send_from_directory(_DISTS["cardapio"], caminho)


@app.get("/admin")
@app.get("/painel")
@app.get("/ativar/<token>")
def _telas_sistema(token=None):
    return _servir_app("vitrine")


def _tipo_da_loja(slug):
    slug = slug.strip().lower()
    if slug in _SLUGS_CARDAPIO:
        return "cardapio"
    try:
        row = db().execute(
            "SELECT nicho FROM lojas_dinamicas WHERE slug=?", (slug,)
        ).fetchone()
    except Exception:
        row = None
    if row is not None:
        return "cardapio" if row["nicho"] == "hamburgueria" else "vitrine"
    return "vitrine"


@app.get("/admin/saas")
@app.get("/painel/completo")
def _telas_saas():
    return _servir_app("vitrine")


@app.get("/<slug>")
@app.get("/<slug>/cartao")
@app.get("/<slug>/loja")
@app.get("/<slug>/conta")
@app.get("/<slug>/checkout")
def _loja_publica_pagina(slug):
    if slug.strip().lower() in _RESERVADOS:
        return jsonify(erro="não encontrado"), 404
    return _servir_app(_tipo_da_loja(slug))


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
