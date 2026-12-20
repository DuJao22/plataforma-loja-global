"""
Backend SaaS completo — Layon Dev (plataforma de lojas/restaurantes).

Camada sobre o self-service existente (lojas_dinamicas/produtos_dinamicos):
planos/assinaturas, vitrine pública com pedidos, conta do cliente,
painel completo do lojista (produtos/variações/estoque/pedidos/CRM/
financeiro/equipe/cupons/configuração/IA) e admin SaaS (planos,
assinaturas, status do lojista, cupons da plataforma, MRR, exportação).

Auth (nenhum segredo novo no código):
  - Lojista dono: JWT HS256 do painel (cfg.segredo_painel), claims
    sub=slug, email — o mesmo token de /api/painel/login.
  - Equipe: POST /api/lojista/equipe/login -> JWT do painel com
    role='equipe', sub=slug, perfil e permissões (conferidas no banco
    a cada requisição, não só no token).
  - Cliente da loja: JWT do painel com role='cliente',
    sub=str(cliente_id), slug da loja.
  - Admin: JWT cfg.segredo_admin com role=admin_master (admin_master.py;
    'admin' também é aceito).
Sem setup/env de segredo, as rotas autenticadas respondem 503 honesto.

Pagamento: nenhum gateway é inventado. O pedido guarda o método
(whatsapp|pix|cartao|entrega) e devolve o link_pagamento que o próprio
lojista configurou (ou null) + whatsapp_url com o resumo do pedido.
IA: sem chave configurada pelo admin (config ia_chave), responde 503
{erro, configurada:false}; com chave, chama o Gemini via urllib.

Banco Turso/SQLite Cloud/SQLite local: só SQL compatível, tabelas com
CREATE TABLE IF NOT EXISTS via executescript e colunas novas com
cfg.garantir_coluna. Isolamento total por loja_slug em todas as rotas
do lojista/cliente.
"""
import csv
import io
import json
import re
import sqlite3
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from flask import Response, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

import config_sistema as cfg
import template_loja as tpl

try:
    from admin_master import ROLE_ADMIN
except Exception:  # pragma: no cover - admin_master sempre existe aqui
    ROLE_ADMIN = "admin_master"

_initialized_paths = set()

SESSAO_DIAS = 7

# Planos seed: preco 0 = o admin define depois (PUT /api/admin/planos/<id>).
PLANOS_SEED = [
    # id, nome, preco_mensal, preco_anual, limite_produtos, limite_usuarios,
    # dominio_proprio, recursos
    ("basico", "Básico", 0, 0, 50, 1, 0,
     ["vitrine", "pedidos_whatsapp", "cartao_fidelidade"]),
    ("profissional", "Profissional", 0, 0, 500, 3, 0,
     ["vitrine", "pedidos", "cupons", "equipe", "financeiro", "ia"]),
    ("premium", "Premium", 0, 0, None, 10, 1,
     ["vitrine", "pedidos", "cupons", "equipe", "financeiro", "ia",
      "dominio_proprio", "produtos_ilimitados"]),
]

PERMISSOES = [
    "dashboard", "produtos", "produtos_leitura", "estoque", "categorias",
    "cupons", "pedidos", "pedidos_leitura", "clientes", "financeiro",
    "despesas", "equipe", "configuracao", "notificacoes", "plano", "ia",
]
PERMISSOES_PADRAO = {
    "proprietario": ["*"],
    "administrador": list(PERMISSOES),
    "vendedor": ["dashboard", "produtos_leitura", "pedidos", "clientes",
                 "notificacoes"],
    "estoquista": ["dashboard", "produtos", "estoque", "categorias"],
    "financeiro": ["dashboard", "financeiro", "despesas", "pedidos_leitura"],
    "atendimento": ["dashboard", "pedidos", "clientes", "notificacoes"],
}
PERFIS = set(PERMISSOES_PADRAO)

STATUS_PEDIDO = {
    "novo", "aguardando_pagamento", "pago", "confirmado", "preparando",
    "pronto", "enviado", "entregue", "cancelado",
}
TRANSICOES_PEDIDO = {
    "aguardando_pagamento": {"pago", "cancelado"},
    "novo": {"confirmado", "preparando", "cancelado"},
    "pago": {"confirmado", "preparando", "cancelado"},
    "confirmado": {"preparando", "cancelado"},
    "preparando": {"pronto", "enviado", "cancelado"},
    "pronto": {"enviado", "entregue", "cancelado"},
    "enviado": {"entregue"},
    "entregue": set(),
    "cancelado": set(),
}
# Status que contam como receita aprovada (dinheiro confirmado no fluxo).
STATUS_APROVADOS = {"pago", "confirmado", "preparando", "pronto",
                    "enviado", "entregue"}
STATUS_LOJA = {"ativa", "suspensa", "bloqueada", "inadimplente"}
STATUS_ASSINATURA = {"ativa", "inadimplente", "suspensa", "cancelada",
                     "trial"}
METODOS_PAGAMENTO = {"whatsapp", "pix", "cartao", "entrega"}

CONFIG_LOJA_PADRAO = {
    "logo_url": "", "banner_url": "", "cor": "", "fonte": "",
    "frete_fixo": 0, "frete_gratis_acima": None, "link_pagamento": "",
    "pixel_meta": "", "google_analytics": "", "seo_titulo": "",
    "seo_descricao": "", "dominio_proprio": "", "whatsapp_mensagem": "",
}
CONFIG_LOJA_CAMPOS = set(CONFIG_LOJA_PADRAO)

IA_MODELO_PADRAO = "gemini-2.5-flash"


def _agora_dt():
    return datetime.now(timezone.utc)


def _agora():
    return _agora_dt().isoformat()


def _erro(msg, status=400, **extra):
    corpo = {"erro": msg}
    corpo.update(extra)
    return jsonify(corpo), status


def _get(row, chave, padrao=None):
    if row is None:
        return padrao
    try:
        valor = row[chave]
    except Exception:
        return padrao
    return padrao if valor is None else valor


def _json_lista(valor):
    if isinstance(valor, list):
        return valor
    try:
        parsed = json.loads(valor or "[]")
        return parsed if isinstance(parsed, list) else []
    except (TypeError, ValueError):
        return []


def _json_dict(valor):
    if isinstance(valor, dict):
        return valor
    try:
        parsed = json.loads(valor or "{}")
        return parsed if isinstance(parsed, dict) else {}
    except (TypeError, ValueError):
        return {}


def _num(valor, padrao=None):
    if isinstance(valor, bool) or valor is None or valor == "":
        return padrao
    if isinstance(valor, (int, float)):
        return float(valor)
    texto = str(valor).strip().replace("R$", "").strip()
    if "," in texto:
        texto = texto.replace(".", "").replace(",", ".")
    try:
        return float(texto)
    except ValueError:
        return padrao


def _inteiro(valor, padrao=None):
    numero = _num(valor, None)
    return padrao if numero is None else int(numero)


def _dinheiro(valor):
    return round(float(valor or 0), 2)


def _texto(valor, limite=500):
    return str(valor or "").strip()[:limite]


def _email(valor):
    return str(valor or "").strip().lower()[:160]


def _slugify(texto):
    normalizado = unicodedata.normalize("NFKD", str(texto or ""))
    ascii_texto = normalizado.encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_texto.lower()).strip("-")
    return slug[:60] or "item"


def _body():
    corpo = request.get_json(silent=True)
    return corpo if isinstance(corpo, dict) else {}


def register_saas(app, get_db, database_identity):
    """Mesma assinatura de register_selfservice/admin_master:
    (app, db, identity)."""

    def conn():
        c = get_db()
        chave = database_identity()
        if chave not in _initialized_paths:
            # Tabelas base repetidas (mesmas definições do selfservice)
            # para o SaaS funcionar mesmo se for a primeira rota chamada
            # num banco novo; depois as tabelas novas do SaaS.
            c.executescript(
                """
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
                CREATE TABLE IF NOT EXISTS planos (
                    id TEXT PRIMARY KEY,
                    nome TEXT NOT NULL,
                    preco_mensal REAL NOT NULL DEFAULT 0,
                    preco_anual REAL NOT NULL DEFAULT 0,
                    limite_produtos INTEGER,
                    limite_usuarios INTEGER,
                    dominio_proprio INTEGER NOT NULL DEFAULT 0,
                    recursos TEXT NOT NULL DEFAULT '[]',
                    ativo INTEGER NOT NULL DEFAULT 1
                );
                CREATE TABLE IF NOT EXISTS assinaturas (
                    loja_slug TEXT PRIMARY KEY,
                    plano_id TEXT NOT NULL DEFAULT 'basico',
                    status TEXT NOT NULL DEFAULT 'ativa',
                    vencimento TEXT,
                    criado_em TEXT NOT NULL,
                    atualizado_em TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS categorias_loja (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    loja_slug TEXT NOT NULL,
                    nome TEXT NOT NULL,
                    slug TEXT NOT NULL,
                    ordem INTEGER NOT NULL DEFAULT 0,
                    imagem_url TEXT NOT NULL DEFAULT ''
                );
                CREATE TABLE IF NOT EXISTS variacoes_produto (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    produto_id INTEGER NOT NULL,
                    loja_slug TEXT NOT NULL,
                    tamanho TEXT NOT NULL DEFAULT '',
                    cor TEXT NOT NULL DEFAULT '',
                    sku TEXT NOT NULL DEFAULT '',
                    preco REAL,
                    estoque INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS movimentacoes_estoque (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    loja_slug TEXT NOT NULL,
                    produto_id INTEGER,
                    variacao_id INTEGER,
                    tipo TEXT NOT NULL,
                    quantidade INTEGER NOT NULL DEFAULT 0,
                    motivo TEXT NOT NULL DEFAULT '',
                    criado_em TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS pedidos_loja (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    numero TEXT NOT NULL DEFAULT '',
                    loja_slug TEXT NOT NULL,
                    cliente_id INTEGER,
                    status TEXT NOT NULL DEFAULT 'novo',
                    subtotal REAL NOT NULL DEFAULT 0,
                    desconto REAL NOT NULL DEFAULT 0,
                    frete REAL NOT NULL DEFAULT 0,
                    total REAL NOT NULL DEFAULT 0,
                    cupom_codigo TEXT NOT NULL DEFAULT '',
                    metodo_pagamento TEXT NOT NULL DEFAULT 'whatsapp',
                    link_pagamento TEXT,
                    entrega_tipo TEXT NOT NULL DEFAULT 'retirada',
                    endereco TEXT NOT NULL DEFAULT '{}',
                    observacao TEXT NOT NULL DEFAULT '',
                    criado_em TEXT NOT NULL,
                    atualizado_em TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS itens_pedido_loja (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    pedido_id INTEGER NOT NULL,
                    produto_id INTEGER,
                    variacao_id INTEGER,
                    nome TEXT NOT NULL DEFAULT '',
                    tamanho TEXT NOT NULL DEFAULT '',
                    cor TEXT NOT NULL DEFAULT '',
                    preco_unitario REAL NOT NULL DEFAULT 0,
                    quantidade INTEGER NOT NULL DEFAULT 1
                );
                CREATE TABLE IF NOT EXISTS clientes_loja (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    loja_slug TEXT NOT NULL,
                    nome TEXT NOT NULL DEFAULT '',
                    email TEXT NOT NULL,
                    telefone TEXT NOT NULL DEFAULT '',
                    cpf TEXT NOT NULL DEFAULT '',
                    senha_hash TEXT NOT NULL DEFAULT '',
                    observacao TEXT NOT NULL DEFAULT '',
                    vip INTEGER NOT NULL DEFAULT 0,
                    criado_em TEXT NOT NULL,
                    ultima_compra TEXT,
                    total_gasto REAL NOT NULL DEFAULT 0,
                    pedidos_count INTEGER NOT NULL DEFAULT 0,
                    UNIQUE(loja_slug, email)
                );
                CREATE TABLE IF NOT EXISTS enderecos_cliente (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    cliente_id INTEGER NOT NULL,
                    loja_slug TEXT NOT NULL,
                    rotulo TEXT NOT NULL DEFAULT '',
                    cep TEXT NOT NULL DEFAULT '',
                    rua TEXT NOT NULL DEFAULT '',
                    numero TEXT NOT NULL DEFAULT '',
                    complemento TEXT NOT NULL DEFAULT '',
                    bairro TEXT NOT NULL DEFAULT '',
                    cidade TEXT NOT NULL DEFAULT '',
                    uf TEXT NOT NULL DEFAULT ''
                );
                CREATE TABLE IF NOT EXISTS favoritos_cliente (
                    cliente_id INTEGER NOT NULL,
                    produto_id INTEGER NOT NULL,
                    loja_slug TEXT NOT NULL,
                    PRIMARY KEY (cliente_id, produto_id)
                );
                CREATE TABLE IF NOT EXISTS cupons_loja (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    loja_slug TEXT NOT NULL,
                    codigo TEXT NOT NULL,
                    tipo TEXT NOT NULL DEFAULT 'percentual',
                    valor REAL NOT NULL DEFAULT 0,
                    minimo REAL NOT NULL DEFAULT 0,
                    ativo INTEGER NOT NULL DEFAULT 1,
                    validade TEXT,
                    usos_max INTEGER,
                    usos INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS cupons_plataforma (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    codigo TEXT NOT NULL,
                    tipo TEXT NOT NULL DEFAULT 'percentual',
                    valor REAL NOT NULL DEFAULT 0,
                    ativo INTEGER NOT NULL DEFAULT 1,
                    validade TEXT
                );
                CREATE TABLE IF NOT EXISTS equipe_loja (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    loja_slug TEXT NOT NULL,
                    nome TEXT NOT NULL DEFAULT '',
                    email TEXT NOT NULL,
                    senha_hash TEXT NOT NULL DEFAULT '',
                    perfil TEXT NOT NULL DEFAULT 'atendimento',
                    permissoes TEXT NOT NULL DEFAULT '[]',
                    ativo INTEGER NOT NULL DEFAULT 1,
                    criado_em TEXT NOT NULL,
                    UNIQUE(loja_slug, email)
                );
                CREATE TABLE IF NOT EXISTS despesas_loja (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    loja_slug TEXT NOT NULL,
                    descricao TEXT NOT NULL DEFAULT '',
                    categoria TEXT NOT NULL DEFAULT 'Geral',
                    valor REAL NOT NULL DEFAULT 0,
                    data TEXT NOT NULL DEFAULT ''
                );
                CREATE TABLE IF NOT EXISTS notificacoes_loja (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    loja_slug TEXT NOT NULL,
                    tipo TEXT NOT NULL DEFAULT 'geral',
                    titulo TEXT NOT NULL DEFAULT '',
                    mensagem TEXT NOT NULL DEFAULT '',
                    lida INTEGER NOT NULL DEFAULT 0,
                    criado_em TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS avaliacoes_produto (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    loja_slug TEXT NOT NULL,
                    produto_id INTEGER NOT NULL,
                    nome TEXT NOT NULL DEFAULT '',
                    nota INTEGER NOT NULL DEFAULT 5,
                    comentario TEXT NOT NULL DEFAULT '',
                    criado_em TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS configuracao_loja (
                    loja_slug TEXT PRIMARY KEY,
                    dados TEXT NOT NULL DEFAULT '{}',
                    atualizado_em TEXT NOT NULL DEFAULT ''
                );
                CREATE TABLE IF NOT EXISTS auditoria_saas (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ator TEXT NOT NULL DEFAULT '',
                    loja_slug TEXT NOT NULL DEFAULT '',
                    acao TEXT NOT NULL DEFAULT '',
                    detalhes TEXT NOT NULL DEFAULT '{}',
                    criado_em TEXT NOT NULL
                );
                """
            )
            cfg.garantir_tabela_config(c)
            cfg.garantir_coluna(c, "lojas_dinamicas", "pin")
            cfg.garantir_coluna(c, "lojas_dinamicas", "status_loja")
            tpl.garantir_colunas_loja(c)
            for coluna, tipo in (("sku", "TEXT"), ("custo", "REAL"),
                                 ("estoque", "INTEGER"), ("status", "TEXT"),
                                 ("destaque", "INTEGER"), ("marca", "TEXT")):
                cfg.garantir_coluna(c, "produtos_dinamicos", coluna, tipo)
            for (pid, nome, mensal, anual, lim_prod, lim_users, dominio,
                 recursos) in PLANOS_SEED:
                c.execute(
                    "INSERT OR IGNORE INTO planos (id,nome,preco_mensal,"
                    "preco_anual,limite_produtos,limite_usuarios,"
                    "dominio_proprio,recursos,ativo) VALUES (?,?,?,?,?,?,?,?,1)",
                    (pid, nome, mensal, anual, lim_prod, lim_users, dominio,
                     json.dumps(recursos)),
                )
            c.commit()
            _initialized_paths.add(chave)
        return c

    # ------------------------------------------------------------------
    # serializadores / consultas compartilhadas
    # ------------------------------------------------------------------
    def _loja_row(c, slug):
        return c.execute(
            "SELECT * FROM lojas_dinamicas WHERE slug=?",
            (str(slug or "").strip().lower(),),
        ).fetchone()

    def _status_loja(row):
        status = _get(row, "status_loja", "") or ""
        if status in STATUS_LOJA:
            return status
        return "ativa" if _get(row, "ativa", 1) else "suspensa"

    def _loja_publica(c, slug):
        """Row da loja se ela está no ar; None se suspensa/bloqueada/
        inadimplente/inexistente (vitrine responde 404)."""
        row = _loja_row(c, slug)
        if row is None or not _get(row, "ativa", 0):
            return None
        if _status_loja(row) != "ativa":
            return None
        return row

    def _serializar_loja(row, template=None):
        loja = {
            "slug": row["slug"], "nicho": row["nicho"], "nome": row["nome"],
            "cidade": row["cidade"], "cor": row["cor_accent"],
            "cor_accent": row["cor_accent"], "cor_canvas": row["cor_canvas"],
            "whatsapp": row["whatsapp"], "instagram": row["instagram"] or "",
            "premio": row["premio"], "meta_selos": row["meta_selos"],
            "meta": row["meta_selos"], "ativa": bool(row["ativa"]),
            "status_loja": _status_loja(row), "criado_em": row["criado_em"],
        }
        if template is not None:
            tpl.aplicar_template(loja, row, template)
        else:
            loja["demonstrativa"] = bool(_get(row, "demonstrativa", 0))
            loja["logo_url"] = _get(row, "logo_url", "") or ""
            loja["banner_url"] = _get(row, "banner_url", "") or ""
            loja["descricao"] = _get(row, "descricao", "") or ""
            loja["endereco"] = _get(row, "endereco", "") or ""
            loja["horario"] = _get(row, "horario", "") or ""
        return loja

    def _serializar_plano(row):
        if row is None:
            return None
        return {
            "id": row["id"], "nome": row["nome"],
            "preco_mensal": _dinheiro(row["preco_mensal"]),
            "preco_anual": _dinheiro(row["preco_anual"]),
            "limite_produtos": row["limite_produtos"],
            "limite_usuarios": row["limite_usuarios"],
            "dominio_proprio": bool(row["dominio_proprio"]),
            "recursos": _json_lista(row["recursos"]),
            "ativo": bool(row["ativo"]),
        }

    def _plano_da_loja(c, slug):
        """(plano_dict, assinatura_dict). Loja sem assinatura = basico
        ativa implicitamente."""
        assinatura = c.execute(
            "SELECT * FROM assinaturas WHERE loja_slug=?", (slug,)
        ).fetchone()
        plano_id = assinatura["plano_id"] if assinatura else "basico"
        plano = c.execute(
            "SELECT * FROM planos WHERE id=?", (plano_id,)
        ).fetchone()
        if plano is None:  # plano apagado: cai para o básico seed
            plano = c.execute(
                "SELECT * FROM planos WHERE id='basico'").fetchone()
            plano_id = "basico"
        return _serializar_plano(plano), {
            "loja_slug": slug, "plano_id": plano_id,
            "status": assinatura["status"] if assinatura else "ativa",
            "vencimento": assinatura["vencimento"] if assinatura else None,
            "implicita": assinatura is None,
            "criado_em": assinatura["criado_em"] if assinatura else None,
            "atualizado_em": (assinatura["atualizado_em"]
                              if assinatura else None),
        }

    def _configuracao(c, slug):
        row = c.execute(
            "SELECT dados FROM configuracao_loja WHERE loja_slug=?", (slug,)
        ).fetchone()
        dados = dict(CONFIG_LOJA_PADRAO)
        if row is not None:
            for chave, valor in _json_dict(row["dados"]).items():
                if chave in CONFIG_LOJA_CAMPOS:
                    dados[chave] = valor
        return dados

    def _variacoes(c, slug, produto_id=None):
        if produto_id is None:
            rows = c.execute(
                "SELECT * FROM variacoes_produto WHERE loja_slug=? ORDER BY id",
                (slug,),
            ).fetchall()
        else:
            rows = c.execute(
                "SELECT * FROM variacoes_produto WHERE loja_slug=? "
                "AND produto_id=? ORDER BY id",
                (slug, produto_id),
            ).fetchall()
        agrupadas = {}
        for r in rows:
            agrupadas.setdefault(r["produto_id"], []).append({
                "id": r["id"], "produto_id": r["produto_id"],
                "tamanho": r["tamanho"], "cor": r["cor"], "sku": r["sku"],
                "preco": (_dinheiro(r["preco"])
                          if r["preco"] is not None else None),
                "estoque": int(r["estoque"] or 0),
            })
        return agrupadas

    def _avaliacoes_resumo(c, slug):
        resumo = {}
        for r in c.execute(
            "SELECT produto_id, COUNT(*) n, AVG(nota) media "
            "FROM avaliacoes_produto WHERE loja_slug=? GROUP BY produto_id",
            (slug,),
        ):
            resumo[r["produto_id"]] = {
                "quantidade": r["n"],
                "media": round(float(r["media"] or 0), 2),
            }
        return resumo

    def _serializar_produto(row, variacoes=None, avaliacoes=None):
        variacoes = variacoes or []
        if variacoes:
            estoque = sum(v["estoque"] for v in variacoes)
        else:
            # NULL = produto legado sem controle de estoque.
            estoque = _get(row, "estoque", None)
            estoque = int(estoque) if estoque is not None else None
        return {
            "id": row["id"], "loja_slug": row["loja_slug"],
            "nome": row["nome"], "preco": _dinheiro(row["preco"]),
            "preco_antigo": (_dinheiro(row["preco_antigo"])
                             if row["preco_antigo"] is not None else None),
            "categoria": row["categoria"], "descricao": row["descricao"],
            "imagem_url": row["imagem_url"],
            "tamanhos": _json_lista(row["tamanhos"]),
            "cores": _json_lista(row["cores"]),
            "ordem": row["ordem"],
            "sku": _get(row, "sku", "") or "",
            "custo": (_dinheiro(_get(row, "custo"))
                      if _get(row, "custo") is not None else None),
            "estoque": estoque,
            "status": _get(row, "status", "") or "ativo",
            "destaque": bool(_get(row, "destaque", 0)),
            "marca": _get(row, "marca", "") or "",
            "variacoes": variacoes,
            "avaliacoes": avaliacoes or {"quantidade": 0, "media": None},
        }

    def _produtos_da_loja(c, slug, somente_ativos=False):
        rows = c.execute(
            "SELECT * FROM produtos_dinamicos WHERE loja_slug=? "
            "ORDER BY ordem, id",
            (slug,),
        ).fetchall()
        variacoes = _variacoes(c, slug)
        avaliacoes = _avaliacoes_resumo(c, slug)
        produtos = []
        for r in rows:
            produto = _serializar_produto(
                r, variacoes.get(r["id"], []), avaliacoes.get(r["id"]))
            if somente_ativos and produto["status"] != "ativo":
                continue
            produtos.append(produto)
        return produtos

    def _categorias(c, slug):
        return [{
            "id": r["id"], "loja_slug": r["loja_slug"], "nome": r["nome"],
            "slug": r["slug"], "ordem": r["ordem"],
            "imagem_url": r["imagem_url"],
        } for r in c.execute(
            "SELECT * FROM categorias_loja WHERE loja_slug=? "
            "ORDER BY ordem, id", (slug,))]

    def _serializar_cliente(row):
        return {
            "id": row["id"], "loja_slug": row["loja_slug"],
            "nome": row["nome"], "email": row["email"],
            "telefone": row["telefone"], "cpf": row["cpf"],
            "observacao": row["observacao"], "vip": bool(row["vip"]),
            "criado_em": row["criado_em"],
            "ultima_compra": row["ultima_compra"],
            "total_gasto": _dinheiro(row["total_gasto"]),
            "pedidos_count": int(row["pedidos_count"] or 0),
            "tem_conta": bool(row["senha_hash"]),
        }

    def _serializar_pedido(c, row):
        itens = [{
            "id": r["id"], "produto_id": r["produto_id"],
            "variacao_id": r["variacao_id"], "nome": r["nome"],
            "tamanho": r["tamanho"], "cor": r["cor"],
            "preco_unitario": _dinheiro(r["preco_unitario"]),
            "quantidade": int(r["quantidade"]),
            "subtotal": _dinheiro(r["preco_unitario"] * r["quantidade"]),
        } for r in c.execute(
            "SELECT * FROM itens_pedido_loja WHERE pedido_id=? ORDER BY id",
            (row["id"],))]
        cliente = None
        if row["cliente_id"]:
            crow = c.execute(
                "SELECT * FROM clientes_loja WHERE id=?",
                (row["cliente_id"],)).fetchone()
            if crow is not None:
                cliente = _serializar_cliente(crow)
        return {
            "id": row["id"], "numero": row["numero"],
            "loja_slug": row["loja_slug"], "cliente_id": row["cliente_id"],
            "cliente": cliente, "status": row["status"],
            "subtotal": _dinheiro(row["subtotal"]),
            "desconto": _dinheiro(row["desconto"]),
            "frete": _dinheiro(row["frete"]), "total": _dinheiro(row["total"]),
            "cupom_codigo": row["cupom_codigo"],
            "metodo_pagamento": row["metodo_pagamento"],
            "link_pagamento": row["link_pagamento"],
            "entrega_tipo": row["entrega_tipo"],
            "endereco": _json_dict(row["endereco"]),
            "observacao": row["observacao"], "itens": itens,
            "criado_em": row["criado_em"],
            "atualizado_em": row["atualizado_em"],
        }

    def _auditar(c, ator, slug, acao, detalhes=None):
        # Nunca gravar senha/chave em detalhes — só metadados.
        c.execute(
            "INSERT INTO auditoria_saas (ator,loja_slug,acao,detalhes,"
            "criado_em) VALUES (?,?,?,?,?)",
            (ator, slug or "", acao,
             json.dumps(detalhes or {}, ensure_ascii=False), _agora()),
        )

    def _notificar(c, slug, tipo, titulo, mensagem):
        c.execute(
            "INSERT INTO notificacoes_loja (loja_slug,tipo,titulo,mensagem,"
            "lida,criado_em) VALUES (?,?,?,?,0,?)",
            (slug, tipo, titulo, mensagem, _agora()),
        )

    def _movimentar(c, slug, produto_id, variacao_id, tipo, quantidade,
                    motivo):
        c.execute(
            "INSERT INTO movimentacoes_estoque (loja_slug,produto_id,"
            "variacao_id,tipo,quantidade,motivo,criado_em) "
            "VALUES (?,?,?,?,?,?,?)",
            (slug, produto_id, variacao_id, tipo, int(quantidade),
             _texto(motivo, 300), _agora()),
        )

    # ------------------------------------------------------------------
    # auth
    # ------------------------------------------------------------------
    def _claims(segredo):
        cabecalho = request.headers.get("Authorization", "")
        if not cabecalho.startswith("Bearer "):
            return None
        import jwt

        try:
            return jwt.decode(cabecalho[7:].strip(), segredo,
                              algorithms=["HS256"])
        except Exception:
            return None

    def _emitir_token(segredo, claims):
        import jwt

        agora = _agora_dt()
        payload = dict(claims)
        payload["iat"] = int(agora.timestamp())
        payload["exp"] = int((agora + timedelta(days=SESSAO_DIAS)).timestamp())
        return jwt.encode(payload, segredo, algorithm="HS256")

    def _exigir_admin():
        c = conn()
        segredo = cfg.segredo_admin(c)
        if not segredo:
            return _erro("sistema ainda não configurado: faça o primeiro "
                         "acesso em /setup", 503)
        claims = _claims(segredo)
        if not claims or claims.get("role") not in (ROLE_ADMIN, "admin"):
            return _erro("sessão admin inválida ou expirada; faça login "
                         "de novo", 401)
        return None

    def _exigir_lojista(*permissoes):
        """(ctx, erro). Dono (token do painel) ou equipe ativa da loja,
        com as permissões exigidas conferidas no banco."""
        c = conn()
        segredo = cfg.segredo_painel(c)
        if not segredo:
            return None, _erro("sistema ainda não configurado: faça o "
                               "primeiro acesso em /setup", 503)
        claims = _claims(segredo)
        if not claims:
            return None, _erro("sessão ausente ou inválida; faça login "
                               "no painel", 401)
        if claims.get("role") == "cliente":
            return None, _erro("sessão de cliente não acessa o painel "
                               "do lojista", 403)
        slug = str(claims.get("sub", "")).strip().lower()
        row = _loja_row(c, slug)
        if row is None:
            return None, _erro("loja não encontrada", 404)
        if not _get(row, "ativa", 0) or _status_loja(row) == "bloqueada":
            return None, _erro("loja indisponível", 403)
        if claims.get("role") == "equipe":
            membro = c.execute(
                "SELECT * FROM equipe_loja WHERE id=? AND loja_slug=?",
                (_inteiro(claims.get("equipe_id"), -1), slug),
            ).fetchone()
            if membro is None or not membro["ativo"]:
                return None, _erro("acesso de equipe desativado", 403)
            perfil = membro["perfil"]
            permissoes_membro = _json_lista(membro["permissoes"]) or list(
                PERMISSOES_PADRAO.get(perfil, []))
            ctx = {"slug": slug, "loja": row, "perfil": perfil,
                   "permissoes": permissoes_membro,
                   "equipe_id": membro["id"], "email": membro["email"],
                   "ator": f"equipe:{membro['email']}"}
        else:
            email = _email(claims.get("email"))
            if email and email != _email(row["email_dono"]):
                return None, _erro("sessão inválida; faça login de novo", 401)
            ctx = {"slug": slug, "loja": row, "perfil": "proprietario",
                   "permissoes": ["*"], "equipe_id": None,
                   "email": row["email_dono"], "ator": f"lojista:{slug}"}
        if permissoes and "*" not in ctx["permissoes"]:
            if not any(p in ctx["permissoes"] for p in permissoes):
                return None, _erro(
                    "sem permissão para esta ação no seu perfil "
                    f"({ctx['perfil']})", 403)
        return ctx, None

    def _exigir_cliente(slug):
        c = conn()
        segredo = cfg.segredo_painel(c)
        if not segredo:
            return None, _erro("sistema ainda não configurado", 503)
        claims = _claims(segredo)
        if not claims or claims.get("role") != "cliente":
            return None, _erro("sessão de cliente ausente ou inválida", 401)
        if str(claims.get("slug", "")).lower() != slug.lower():
            return None, _erro("sessão de outra loja", 403)
        cliente_id = _inteiro(claims.get("cliente_id"), None)
        if cliente_id is None:
            cliente_id = _inteiro(claims.get("sub"), -1)
        row = c.execute(
            "SELECT * FROM clientes_loja WHERE id=? AND loja_slug=?",
            (cliente_id, slug.lower()),
        ).fetchone()
        if row is None or not row["senha_hash"]:
            return None, _erro("conta não encontrada", 401)
        return row, None

    # ==================================================================
    # PÚBLICO — vitrine, pedidos, conta do cliente, avaliações
    # ==================================================================
    @app.get("/api/vitrine/<slug>")
    def saas_vitrine(slug):
        c = conn()
        row = _loja_publica(c, slug)
        if row is None:
            return _erro("loja indisponível", 404)
        template = tpl.obter_template(c, row["nicho"])
        return jsonify(
            loja=_serializar_loja(row, template=template),
            template=template,
            secoes_ativas=tpl.secoes_ativas(template),
            configuracao=_configuracao(c, row["slug"]),
            categorias=_categorias(c, row["slug"]),
            produtos=_produtos_da_loja(c, row["slug"], somente_ativos=True),
        )

    @app.get("/api/vitrine/<slug>/produtos")
    def saas_vitrine_produtos(slug):
        c = conn()
        row = _loja_publica(c, slug)
        if row is None:
            return _erro("loja indisponível", 404)
        produtos = _produtos_da_loja(c, row["slug"], somente_ativos=True)
        q = _texto(request.args.get("q"), 120).lower()
        categoria = _texto(request.args.get("categoria"), 80).lower()
        tamanho = _texto(request.args.get("tamanho"), 40).lower()
        cor = _texto(request.args.get("cor"), 40).lower()
        preco_max = _num(request.args.get("preco_max"), None)
        ordenar = _texto(request.args.get("ordenar"), 20)

        def mantem(p):
            if q and q not in (p["nome"] + " " + p["descricao"] + " "
                               + p["categoria"] + " " + p["marca"]).lower():
                return False
            if categoria and categoria not in (
                    p["categoria"].lower(), _slugify(p["categoria"])):
                return False
            if tamanho and tamanho not in (
                    [t.lower() for t in p["tamanhos"]]
                    + [v["tamanho"].lower() for v in p["variacoes"]]):
                return False
            if cor and cor not in (
                    [t.lower() for t in p["cores"]]
                    + [v["cor"].lower() for v in p["variacoes"]]):
                return False
            if preco_max is not None and p["preco"] > preco_max:
                return False
            return True

        produtos = [p for p in produtos if mantem(p)]
        if ordenar == "preco_asc":
            produtos.sort(key=lambda p: p["preco"])
        elif ordenar == "preco_desc":
            produtos.sort(key=lambda p: -p["preco"])
        elif ordenar == "nome":
            produtos.sort(key=lambda p: p["nome"].lower())
        return jsonify(produtos=produtos, total=len(produtos))

    @app.get("/api/vitrine/<slug>/produtos/<int:produto_id>")
    def saas_vitrine_produto(slug, produto_id):
        c = conn()
        row = _loja_publica(c, slug)
        if row is None:
            return _erro("loja indisponível", 404)
        for produto in _produtos_da_loja(c, row["slug"], somente_ativos=True):
            if produto["id"] == produto_id:
                avaliacoes = [{
                    "id": r["id"], "nome": r["nome"], "nota": r["nota"],
                    "comentario": r["comentario"],
                    "criado_em": r["criado_em"],
                } for r in c.execute(
                    "SELECT * FROM avaliacoes_produto WHERE loja_slug=? "
                    "AND produto_id=? ORDER BY id DESC LIMIT 50",
                    (row["slug"], produto_id))]
                return jsonify(produto=produto, avaliacoes=avaliacoes)
        return _erro("produto não encontrado", 404)

    @app.post("/api/vitrine/<slug>/pedidos")
    def saas_vitrine_criar_pedido(slug):
        c = conn()
        loja = _loja_publica(c, slug)
        if loja is None:
            return _erro("loja indisponível", 404)
        slug = loja["slug"]
        body = _body()
        cliente_body = body.get("cliente") if isinstance(
            body.get("cliente"), dict) else {}
        nome = _texto(cliente_body.get("nome"), 120)
        email = _email(cliente_body.get("email"))
        telefone = _texto(cliente_body.get("telefone"), 30)
        cpf = _texto(cliente_body.get("cpf"), 20)
        if not nome or "@" not in email:
            return _erro("cliente.nome e cliente.email válido são "
                         "obrigatórios", 400)
        itens_body = body.get("itens")
        if not isinstance(itens_body, list) or not itens_body:
            return _erro("itens deve ser uma lista com pelo menos 1 item", 400)
        entrega = body.get("entrega") if isinstance(
            body.get("entrega"), dict) else {}
        entrega_tipo = _texto(entrega.get("tipo") or "retirada", 20).lower()
        if entrega_tipo not in ("retirada", "entrega"):
            return _erro("entrega.tipo deve ser retirada ou entrega", 400)
        endereco = entrega.get("endereco") if isinstance(
            entrega.get("endereco"), dict) else {}
        if entrega_tipo == "entrega" and not (
                _texto(endereco.get("rua")) and _texto(endereco.get("cidade"))):
            return _erro("endereço de entrega incompleto (rua e cidade)", 400)
        pagamento = body.get("pagamento") if isinstance(
            body.get("pagamento"), dict) else {}
        metodo = _texto(pagamento.get("metodo") or "whatsapp", 20).lower()
        if metodo not in METODOS_PAGAMENTO:
            return _erro("pagamento.metodo deve ser whatsapp, pix, cartao "
                         "ou entrega", 400)
        cupom_codigo = _texto(body.get("cupom"), 60).upper()
        observacao = _texto(body.get("observacao"), 500)
        config = _configuracao(c, slug)

        # Agrupa itens repetidos (mesmo produto/variação) p/ validar estoque.
        agrupados = {}
        for item in itens_body:
            if not isinstance(item, dict):
                return _erro("item do pedido inválido", 400)
            produto_id = _inteiro(item.get("produto_id"), None)
            variacao_id = _inteiro(item.get("variacao_id"), None)
            quantidade = _inteiro(item.get("quantidade"), 0)
            if produto_id is None or quantidade < 1 or quantidade > 999:
                return _erro("item precisa de produto_id e quantidade "
                             "de 1 a 999", 400)
            chave = (produto_id, variacao_id)
            agrupados[chave] = agrupados.get(chave, 0) + quantidade

        try:
            c.execute("BEGIN IMMEDIATE")
            linhas = []
            subtotal = 0.0
            for (produto_id, variacao_id), quantidade in agrupados.items():
                produto = c.execute(
                    "SELECT * FROM produtos_dinamicos WHERE id=? "
                    "AND loja_slug=?", (produto_id, slug)).fetchone()
                if produto is None or (
                        (_get(produto, "status", "") or "ativo") != "ativo"):
                    c.rollback()
                    return _erro(f"produto {produto_id} indisponível", 400)
                variacao = None
                preco = float(produto["preco"])
                tamanho = cor = ""
                if variacao_id is not None:
                    variacao = c.execute(
                        "SELECT * FROM variacoes_produto WHERE id=? "
                        "AND produto_id=? AND loja_slug=?",
                        (variacao_id, produto_id, slug)).fetchone()
                    if variacao is None:
                        c.rollback()
                        return _erro("variação não encontrada para o "
                                     "produto", 400)
                    if variacao["preco"] is not None:
                        preco = float(variacao["preco"])
                    tamanho, cor = variacao["tamanho"], variacao["cor"]
                    if int(variacao["estoque"] or 0) < quantidade:
                        c.rollback()
                        return _erro(
                            f"estoque insuficiente de {produto['nome']}",
                            409)
                elif _get(produto, "estoque") is not None and int(
                        produto["estoque"]) < quantidade:
                    c.rollback()
                    return _erro(f"estoque insuficiente de "
                                 f"{produto['nome']}", 409)
                subtotal += preco * quantidade
                linhas.append((produto, variacao, quantidade, preco,
                               tamanho, cor))
            subtotal = _dinheiro(subtotal)

            desconto = 0.0
            cupom = None
            if cupom_codigo:
                cupom = c.execute(
                    "SELECT * FROM cupons_loja WHERE loja_slug=? "
                    "AND UPPER(codigo)=?", (slug, cupom_codigo)).fetchone()
                hoje = _agora_dt().date().isoformat()
                valido = (
                    cupom is not None and cupom["ativo"]
                    and (not cupom["validade"]
                         or str(cupom["validade"])[:10] >= hoje)
                    and (cupom["usos_max"] is None
                         or int(cupom["usos"] or 0) < int(cupom["usos_max"]))
                    and subtotal >= float(cupom["minimo"] or 0)
                )
                if not valido:
                    c.rollback()
                    return _erro("cupom inválido, expirado ou abaixo do "
                                 "valor mínimo", 400)
                if cupom["tipo"] == "percentual":
                    desconto = subtotal * float(cupom["valor"]) / 100.0
                else:
                    desconto = float(cupom["valor"])
                desconto = _dinheiro(min(desconto, subtotal))

            frete = 0.0
            if entrega_tipo == "entrega":
                frete = float(_num(config.get("frete_fixo"), 0) or 0)
                gratis_acima = _num(config.get("frete_gratis_acima"), None)
                if (gratis_acima is not None and gratis_acima > 0
                        and (subtotal - desconto) >= gratis_acima):
                    frete = 0.0
            frete = _dinheiro(frete)
            total = _dinheiro(subtotal - desconto + frete)
            status = ("aguardando_pagamento" if metodo in ("pix", "cartao")
                      else "novo")
            link_pagamento = _texto(config.get("link_pagamento"), 1000) or None

            # CRM: upsert por e-mail dentro da loja.
            cliente = c.execute(
                "SELECT * FROM clientes_loja WHERE loja_slug=? AND email=?",
                (slug, email)).fetchone()
            if cliente is None:
                cursor = c.execute(
                    "INSERT INTO clientes_loja (loja_slug,nome,email,"
                    "telefone,cpf,criado_em,ultima_compra,total_gasto,"
                    "pedidos_count) VALUES (?,?,?,?,?,?,?,?,1)",
                    (slug, nome, email, telefone, cpf, _agora(), _agora(),
                     total))
                cliente_id = cursor.lastrowid
            else:
                cliente_id = cliente["id"]
                c.execute(
                    "UPDATE clientes_loja SET nome=?, "
                    "telefone=CASE WHEN ?<>'' THEN ? ELSE telefone END, "
                    "cpf=CASE WHEN ?<>'' THEN ? ELSE cpf END, "
                    "ultima_compra=?, total_gasto=total_gasto+?, "
                    "pedidos_count=pedidos_count+1 WHERE id=?",
                    (nome, telefone, telefone, cpf, cpf, _agora(), total,
                     cliente_id))

            cursor = c.execute(
                "INSERT INTO pedidos_loja (numero,loja_slug,cliente_id,"
                "status,subtotal,desconto,frete,total,cupom_codigo,"
                "metodo_pagamento,link_pagamento,entrega_tipo,endereco,"
                "observacao,criado_em,atualizado_em) "
                "VALUES ('',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (slug, cliente_id, status, subtotal, desconto, frete, total,
                 cupom_codigo, metodo, link_pagamento, entrega_tipo,
                 json.dumps(endereco, ensure_ascii=False), observacao,
                 _agora(), _agora()))
            pedido_id = cursor.lastrowid
            numero = f"PED-{pedido_id:06d}"
            c.execute("UPDATE pedidos_loja SET numero=? WHERE id=?",
                      (numero, pedido_id))

            for produto, variacao, quantidade, preco, tamanho, cor in linhas:
                c.execute(
                    "INSERT INTO itens_pedido_loja (pedido_id,produto_id,"
                    "variacao_id,nome,tamanho,cor,preco_unitario,quantidade)"
                    " VALUES (?,?,?,?,?,?,?,?)",
                    (pedido_id, produto["id"],
                     variacao["id"] if variacao else None, produto["nome"],
                     tamanho, cor, _dinheiro(preco), quantidade))
                # Baixa de estoque + movimentação (produto legado com
                # estoque NULL não tem controle: não bloqueia nem baixa).
                if variacao is not None:
                    c.execute(
                        "UPDATE variacoes_produto SET estoque=estoque-? "
                        "WHERE id=?", (quantidade, variacao["id"]))
                    _movimentar(c, slug, produto["id"], variacao["id"],
                                "saida", -quantidade,
                                f"pedido {numero}")
                elif _get(produto, "estoque") is not None:
                    c.execute(
                        "UPDATE produtos_dinamicos SET estoque=estoque-? "
                        "WHERE id=?", (quantidade, produto["id"]))
                    _movimentar(c, slug, produto["id"], None, "saida",
                                -quantidade, f"pedido {numero}")
            if cupom is not None:
                c.execute("UPDATE cupons_loja SET usos=usos+1 WHERE id=?",
                          (cupom["id"],))
            _notificar(
                c, slug, "pedido", f"Novo pedido {numero}",
                f"{nome} fez um pedido de R$ {total:.2f} "
                f"({metodo}, {entrega_tipo}).")
            pedido_row = c.execute(
                "SELECT * FROM pedidos_loja WHERE id=?",
                (pedido_id,)).fetchone()
            pedido = _serializar_pedido(c, pedido_row)
            c.commit()
        except sqlite3.IntegrityError:
            c.rollback()
            return _erro("não foi possível registrar o pedido", 409)
        except Exception:
            c.rollback()
            raise

        resumo_linhas = [f"Olá, {loja['nome']}! Fiz o pedido {numero}:"]
        for item in pedido["itens"]:
            detalhe = " ".join(x for x in (item["tamanho"], item["cor"]) if x)
            resumo_linhas.append(
                f"- {item['quantidade']}x {item['nome']}"
                + (f" ({detalhe})" if detalhe else "")
                + f" — R$ {item['subtotal']:.2f}")
        if pedido["desconto"]:
            resumo_linhas.append(
                f"Cupom {cupom_codigo}: -R$ {pedido['desconto']:.2f}")
        resumo_linhas.append(
            f"Frete: R$ {pedido['frete']:.2f} ({entrega_tipo})")
        resumo_linhas.append(f"Total: R$ {pedido['total']:.2f}")
        resumo_linhas.append(f"Pagamento: {metodo}")
        resumo_linhas.append(f"Nome: {nome}")
        if observacao:
            resumo_linhas.append(f"Obs.: {observacao}")
        whatsapp = "".join(ch for ch in str(loja["whatsapp"]) if ch.isdigit())
        if len(whatsapp) in (10, 11):
            whatsapp = "55" + whatsapp
        whatsapp_url = (
            f"https://wa.me/{whatsapp}?text="
            + urllib.parse.quote("\n".join(resumo_linhas))
        ) if whatsapp else None
        return jsonify(ok=True, pedido=pedido, whatsapp_url=whatsapp_url,
                       link_pagamento=link_pagamento), 201

    # -- conta do cliente -------------------------------------------------
    def _token_cliente(c, slug, cliente_id):
        segredo = cfg.segredo_painel(c)
        if not segredo:
            return None
        return _emitir_token(segredo, {
            "role": "cliente", "sub": str(cliente_id),
            "cliente_id": int(cliente_id), "slug": slug,
        })

    @app.post("/api/vitrine/<slug>/clientes/cadastro")
    def saas_cliente_cadastro(slug):
        c = conn()
        loja = _loja_publica(c, slug)
        if loja is None:
            return _erro("loja indisponível", 404)
        body = _body()
        nome = _texto(body.get("nome"), 120)
        email = _email(body.get("email"))
        senha = str(body.get("senha", ""))
        if not nome or "@" not in email:
            return _erro("nome e e-mail válido são obrigatórios", 400)
        if len(senha) < 8:
            return _erro("senha deve ter pelo menos 8 caracteres", 400)
        existente = c.execute(
            "SELECT * FROM clientes_loja WHERE loja_slug=? AND email=?",
            (loja["slug"], email)).fetchone()
        if existente is not None and existente["senha_hash"]:
            return _erro("já existe conta com este e-mail nesta loja", 409)
        if existente is None:
            cursor = c.execute(
                "INSERT INTO clientes_loja (loja_slug,nome,email,telefone,"
                "cpf,senha_hash,criado_em) VALUES (?,?,?,?,?,?,?)",
                (loja["slug"], nome, email, _texto(body.get("telefone"), 30),
                 _texto(body.get("cpf"), 20), generate_password_hash(senha),
                 _agora()))
            cliente_id = cursor.lastrowid
        else:
            # Cliente do CRM (comprou sem conta) assume a própria conta.
            cliente_id = existente["id"]
            c.execute(
                "UPDATE clientes_loja SET nome=?, senha_hash=?, "
                "telefone=CASE WHEN ?<>'' THEN ? ELSE telefone END, "
                "cpf=CASE WHEN ?<>'' THEN ? ELSE cpf END WHERE id=?",
                (nome, generate_password_hash(senha),
                 _texto(body.get("telefone"), 30),
                 _texto(body.get("telefone"), 30),
                 _texto(body.get("cpf"), 20), _texto(body.get("cpf"), 20),
                 cliente_id))
        c.commit()
        token = _token_cliente(c, loja["slug"], cliente_id)
        if not token:
            return _erro("sistema ainda não configurado", 503)
        row = c.execute("SELECT * FROM clientes_loja WHERE id=?",
                        (cliente_id,)).fetchone()
        return jsonify(ok=True, token=token,
                       cliente=_serializar_cliente(row)), 201

    @app.post("/api/vitrine/<slug>/clientes/login")
    def saas_cliente_login(slug):
        c = conn()
        loja = _loja_publica(c, slug)
        if loja is None:
            return _erro("loja indisponível", 404)
        body = _body()
        email = _email(body.get("email"))
        senha = str(body.get("senha", ""))
        row = c.execute(
            "SELECT * FROM clientes_loja WHERE loja_slug=? AND email=?",
            (loja["slug"], email)).fetchone()
        if (row is None or not row["senha_hash"]
                or not check_password_hash(row["senha_hash"], senha)):
            return _erro("e-mail ou senha incorretos", 401)
        token = _token_cliente(c, loja["slug"], row["id"])
        if not token:
            return _erro("sistema ainda não configurado", 503)
        return jsonify(ok=True, token=token,
                       cliente=_serializar_cliente(row))

    def _conta_dados(c, cliente):
        slug = cliente["loja_slug"]
        pedidos = [_serializar_pedido(c, r) for r in c.execute(
            "SELECT * FROM pedidos_loja WHERE loja_slug=? AND cliente_id=? "
            "ORDER BY id DESC", (slug, cliente["id"]))]
        favoritos_ids = [r["produto_id"] for r in c.execute(
            "SELECT produto_id FROM favoritos_cliente WHERE cliente_id=? "
            "AND loja_slug=?", (cliente["id"], slug))]
        produtos = {p["id"]: p for p in _produtos_da_loja(c, slug)}
        favoritos = [produtos[i] for i in favoritos_ids if i in produtos]
        enderecos = [dict(r) if isinstance(r, dict) else {
            chave: r[chave] for chave in r.keys()
        } for r in c.execute(
            "SELECT * FROM enderecos_cliente WHERE cliente_id=? "
            "AND loja_slug=? ORDER BY id", (cliente["id"], slug))]
        return pedidos, favoritos, enderecos

    @app.get("/api/vitrine/<slug>/conta")
    def saas_cliente_conta(slug):
        cliente, erro = _exigir_cliente(slug)
        if erro:
            return erro
        pedidos, favoritos, enderecos = _conta_dados(conn(), cliente)
        return jsonify(cliente=_serializar_cliente(cliente),
                       pedidos=pedidos, favoritos=favoritos,
                       enderecos=enderecos)

    @app.post("/api/vitrine/<slug>/conta/favoritos")
    def saas_cliente_favoritar(slug):
        cliente, erro = _exigir_cliente(slug)
        if erro:
            return erro
        produto_id = _inteiro(_body().get("produto_id"), None)
        c = conn()
        produto = c.execute(
            "SELECT id FROM produtos_dinamicos WHERE id=? AND loja_slug=?",
            (produto_id, slug.lower())).fetchone()
        if produto is None:
            return _erro("produto não encontrado nesta loja", 404)
        c.execute(
            "INSERT OR IGNORE INTO favoritos_cliente "
            "(cliente_id,produto_id,loja_slug) VALUES (?,?,?)",
            (cliente["id"], produto_id, slug.lower()))
        c.commit()
        return jsonify(ok=True, produto_id=produto_id), 201

    @app.delete("/api/vitrine/<slug>/conta/favoritos/<int:produto_id>")
    def saas_cliente_desfavoritar(slug, produto_id):
        cliente, erro = _exigir_cliente(slug)
        if erro:
            return erro
        c = conn()
        c.execute(
            "DELETE FROM favoritos_cliente WHERE cliente_id=? "
            "AND produto_id=? AND loja_slug=?",
            (cliente["id"], produto_id, slug.lower()))
        c.commit()
        return jsonify(ok=True)

    @app.post("/api/vitrine/<slug>/conta/enderecos")
    def saas_cliente_endereco(slug):
        cliente, erro = _exigir_cliente(slug)
        if erro:
            return erro
        body = _body()
        if not _texto(body.get("rua")) or not _texto(body.get("cidade")):
            return _erro("rua e cidade são obrigatórias", 400)
        c = conn()
        cursor = c.execute(
            "INSERT INTO enderecos_cliente (cliente_id,loja_slug,rotulo,"
            "cep,rua,numero,complemento,bairro,cidade,uf) "
            "VALUES (?,?,?,?,?,?,?,?,?,?)",
            (cliente["id"], slug.lower(), _texto(body.get("rotulo"), 60),
             _texto(body.get("cep"), 12), _texto(body.get("rua"), 160),
             _texto(body.get("numero"), 20),
             _texto(body.get("complemento"), 80),
             _texto(body.get("bairro"), 80), _texto(body.get("cidade"), 80),
             _texto(body.get("uf"), 2).upper()))
        c.commit()
        row = c.execute("SELECT * FROM enderecos_cliente WHERE id=?",
                        (cursor.lastrowid,)).fetchone()
        return jsonify(ok=True, endereco={
            chave: row[chave] for chave in row.keys()}), 201

    @app.get("/api/vitrine/<slug>/conta/exportar")
    def saas_cliente_exportar(slug):
        cliente, erro = _exigir_cliente(slug)
        if erro:
            return erro
        pedidos, favoritos, enderecos = _conta_dados(conn(), cliente)
        resposta = jsonify(
            cliente=_serializar_cliente(cliente), pedidos=pedidos,
            favoritos=favoritos, enderecos=enderecos,
            exportado_em=_agora())
        resposta.headers["Content-Disposition"] = (
            "attachment; filename=meus-dados.json")
        return resposta

    @app.post("/api/vitrine/<slug>/conta/excluir")
    def saas_cliente_excluir(slug):
        """LGPD: anonimiza a conta; pedidos ficam sem dados pessoais
        (registro fiscal da loja), endereços/favoritos são apagados."""
        cliente, erro = _exigir_cliente(slug)
        if erro:
            return erro
        c = conn()
        try:
            c.execute("BEGIN IMMEDIATE")
            c.execute(
                "UPDATE clientes_loja SET nome='Cliente excluído', "
                "email=?, telefone='', cpf='', senha_hash='', "
                "observacao='' WHERE id=?",
                (f"excluido-{cliente['id']}@anonimo.local", cliente["id"]))
            c.execute("DELETE FROM enderecos_cliente WHERE cliente_id=?",
                      (cliente["id"],))
            c.execute("DELETE FROM favoritos_cliente WHERE cliente_id=?",
                      (cliente["id"],))
            c.execute(
                "UPDATE pedidos_loja SET endereco='{}', observacao='' "
                "WHERE cliente_id=? AND loja_slug=?",
                (cliente["id"], slug.lower()))
            c.commit()
        except Exception:
            c.rollback()
            raise
        return jsonify(ok=True, mensagem="conta anonimizada (LGPD)")

    @app.post("/api/vitrine/<slug>/avaliacoes")
    def saas_vitrine_avaliar(slug):
        c = conn()
        loja = _loja_publica(c, slug)
        if loja is None:
            return _erro("loja indisponível", 404)
        body = _body()
        produto_id = _inteiro(body.get("produto_id"), None)
        nota = _inteiro(body.get("nota"), None)
        nome = _texto(body.get("nome"), 80)
        if produto_id is None or nota is None or not (1 <= nota <= 5):
            return _erro("produto_id e nota de 1 a 5 são obrigatórios", 400)
        produto = c.execute(
            "SELECT id FROM produtos_dinamicos WHERE id=? AND loja_slug=?",
            (produto_id, loja["slug"])).fetchone()
        if produto is None:
            return _erro("produto não encontrado nesta loja", 404)
        cursor = c.execute(
            "INSERT INTO avaliacoes_produto (loja_slug,produto_id,nome,"
            "nota,comentario,criado_em) VALUES (?,?,?,?,?,?)",
            (loja["slug"], produto_id, nome or "Cliente", nota,
             _texto(body.get("comentario"), 500), _agora()))
        c.commit()
        resumo = _avaliacoes_resumo(c, loja["slug"]).get(produto_id)
        return jsonify(ok=True, avaliacao={
            "id": cursor.lastrowid, "produto_id": produto_id,
            "nome": nome or "Cliente", "nota": nota,
            "comentario": _texto(body.get("comentario"), 500),
        }, resumo=resumo), 201

    # ==================================================================
    # LOJISTA — painel completo (dono ou equipe com permissão)
    # ==================================================================
    @app.post("/api/lojista/equipe/login")
    def saas_equipe_login():
        c = conn()
        segredo = cfg.segredo_painel(c)
        if not segredo:
            return _erro("sistema ainda não configurado: faça o primeiro "
                         "acesso em /setup", 503)
        body = _body()
        slug = _texto(body.get("slug"), 60).lower()
        email = _email(body.get("email"))
        senha = str(body.get("senha", ""))
        loja = _loja_row(c, slug)
        membro = c.execute(
            "SELECT * FROM equipe_loja WHERE loja_slug=? AND email=?",
            (slug, email)).fetchone()
        if (loja is None or membro is None or not membro["ativo"]
                or not membro["senha_hash"]
                or not check_password_hash(membro["senha_hash"], senha)):
            return _erro("slug, e-mail ou senha incorretos", 401)
        if not _get(loja, "ativa", 0):
            return _erro("loja indisponível", 403)
        permissoes = _json_lista(membro["permissoes"]) or list(
            PERMISSOES_PADRAO.get(membro["perfil"], []))
        token = _emitir_token(segredo, {
            "role": "equipe", "sub": slug, "equipe_id": membro["id"],
            "email": email, "perfil": membro["perfil"],
            "permissoes": permissoes,
        })
        return jsonify(ok=True, token=token, slug=slug,
                       perfil=membro["perfil"], permissoes=permissoes,
                       nome=membro["nome"])

    def _pedidos_da_loja(c, slug):
        return c.execute(
            "SELECT * FROM pedidos_loja WHERE loja_slug=? ORDER BY id DESC",
            (slug,)).fetchall()

    def _custo_mercadoria(c, slug, pedidos):
        """Custo estimado dos itens (custo atual do produto x qtd)."""
        custos = {r["id"]: float(_get(r, "custo", 0) or 0) for r in c.execute(
            "SELECT id, custo FROM produtos_dinamicos WHERE loja_slug=?",
            (slug,))}
        total = 0.0
        for pedido in pedidos:
            for item in c.execute(
                    "SELECT produto_id, quantidade FROM itens_pedido_loja "
                    "WHERE pedido_id=?", (pedido["id"],)):
                total += custos.get(item["produto_id"], 0) * item["quantidade"]
        return _dinheiro(total)

    @app.get("/api/lojista/dashboard")
    def saas_lojista_dashboard():
        ctx, erro = _exigir_lojista("dashboard")
        if erro:
            return erro
        c = conn()
        slug = ctx["slug"]
        pedidos = _pedidos_da_loja(c, slug)
        validos = [p for p in pedidos if p["status"] != "cancelado"]
        aprovados = [p for p in pedidos if p["status"] in STATUS_APROVADOS]
        hoje = _agora_dt().date().isoformat()
        semana = (_agora_dt() - timedelta(days=7)).isoformat()
        mes = _agora_dt().strftime("%Y-%m")

        def resumo_periodo(filtro):
            selecionados = [p for p in validos if filtro(p["criado_em"])]
            return {"pedidos": len(selecionados),
                    "valor": _dinheiro(sum(p["total"]
                                           for p in selecionados))}

        por_status = {}
        for p in pedidos:
            por_status[p["status"]] = por_status.get(p["status"], 0) + 1
        vendidos = {}
        for p in validos:
            for item in c.execute(
                    "SELECT * FROM itens_pedido_loja WHERE pedido_id=?",
                    (p["id"],)):
                entrada = vendidos.setdefault(item["produto_id"], {
                    "produto_id": item["produto_id"], "nome": item["nome"],
                    "quantidade": 0, "valor": 0.0})
                entrada["quantidade"] += int(item["quantidade"])
                entrada["valor"] += (float(item["preco_unitario"])
                                      * int(item["quantidade"]))
        mais_vendidos = sorted(
            vendidos.values(), key=lambda x: -x["quantidade"])[:10]
        for entrada in mais_vendidos:
            entrada["valor"] = _dinheiro(entrada["valor"])
        estoque_baixo = [
            {"produto_id": p["id"], "nome": p["nome"],
             "estoque": p["estoque"]}
            for p in _produtos_da_loja(c, slug)
            if p["estoque"] is not None and p["estoque"] <= 5
        ]
        clientes_novos = c.execute(
            "SELECT COUNT(*) n FROM clientes_loja WHERE loja_slug=? "
            "AND criado_em>=?",
            (slug, (_agora_dt() - timedelta(days=30)).isoformat())
        ).fetchone()["n"]
        receita_aprovada = _dinheiro(sum(p["total"] for p in aprovados))
        despesas = _dinheiro(c.execute(
            "SELECT COALESCE(SUM(valor),0) s FROM despesas_loja "
            "WHERE loja_slug=?", (slug,)).fetchone()["s"])
        lucro = _dinheiro(receita_aprovada - despesas
                          - _custo_mercadoria(c, slug, aprovados))
        return jsonify(
            vendas_hoje=resumo_periodo(lambda d: str(d)[:10] == hoje),
            vendas_semana=resumo_periodo(lambda d: str(d) >= semana),
            vendas_mes=resumo_periodo(lambda d: str(d)[:7] == mes),
            faturamento={
                "hoje": resumo_periodo(lambda d: str(d)[:10] == hoje)["valor"],
                "semana": resumo_periodo(lambda d: str(d) >= semana)["valor"],
                "mes": resumo_periodo(lambda d: str(d)[:7] == mes)["valor"],
                "total": _dinheiro(sum(p["total"] for p in validos)),
                "aprovado": receita_aprovada,
            },
            pedidos_por_status=por_status,
            total_pedidos=len(pedidos),
            mais_vendidos=mais_vendidos,
            estoque_baixo=estoque_baixo,
            clientes_novos=clientes_novos,
            total_clientes=c.execute(
                "SELECT COUNT(*) n FROM clientes_loja WHERE loja_slug=?",
                (slug,)).fetchone()["n"],
            total_produtos=c.execute(
                "SELECT COUNT(*) n FROM produtos_dinamicos "
                "WHERE loja_slug=?", (slug,)).fetchone()["n"],
            ticket_medio=(_dinheiro(sum(p["total"] for p in validos)
                                    / len(validos)) if validos else 0),
            lucro_estimado=lucro,
        )

    # -- produtos ---------------------------------------------------------
    def _validar_produto_body(body, parcial=False):
        dados = {}
        if not parcial or "nome" in body:
            nome = _texto(body.get("nome"), 120)
            if not nome:
                return None, "nome do produto é obrigatório"
            dados["nome"] = nome
        if not parcial or "preco" in body:
            preco = _num(body.get("preco"), None)
            if preco is None or preco < 0:
                return None, "preco deve ser um número maior ou igual a zero"
            dados["preco"] = _dinheiro(preco)
        if "preco_antigo" in body:
            antigo = _num(body.get("preco_antigo"), None)
            dados["preco_antigo"] = (_dinheiro(antigo)
                                     if antigo and antigo > 0 else None)
        elif not parcial:
            dados["preco_antigo"] = None
        for campo, limite, padrao in (
                ("categoria", 60, "Geral"), ("descricao", 1000, ""),
                ("imagem_url", 1000, ""), ("sku", 60, ""), ("marca", 80, "")):
            if campo in body:
                dados[campo] = _texto(body.get(campo), limite) or padrao
            elif not parcial:
                dados[campo] = padrao
        for campo in ("tamanhos", "cores"):
            if campo in body:
                valor = body.get(campo)
                if isinstance(valor, str):
                    valor = valor.split(",")
                if not isinstance(valor, list):
                    return None, f"{campo} deve ser uma lista"
                dados[campo] = [_texto(v, 40) for v in valor
                                if _texto(v, 40)][:30]
            elif not parcial:
                dados[campo] = []
        if "custo" in body:
            custo = _num(body.get("custo"), None)
            dados["custo"] = _dinheiro(custo) if custo is not None else None
        elif not parcial:
            dados["custo"] = None
        if "estoque" in body:
            estoque = _inteiro(body.get("estoque"), None)
            if estoque is None or estoque < 0:
                return None, "estoque deve ser um inteiro maior ou igual a 0"
            dados["estoque"] = estoque
        elif not parcial:
            dados["estoque"] = 0
        if "status" in body:
            status = _texto(body.get("status"), 20).lower()
            if status not in ("ativo", "inativo", "rascunho"):
                return None, "status deve ser ativo, inativo ou rascunho"
            dados["status"] = status
        elif not parcial:
            dados["status"] = "ativo"
        if "destaque" in body:
            dados["destaque"] = 1 if body.get("destaque") else 0
        elif not parcial:
            dados["destaque"] = 0
        if "ordem" in body:
            dados["ordem"] = _inteiro(body.get("ordem"), 0)
        elif not parcial:
            dados["ordem"] = 0
        variacoes = None
        if "variacoes" in body:
            bruto = body.get("variacoes")
            if not isinstance(bruto, list):
                return None, "variacoes deve ser uma lista"
            variacoes = []
            for v in bruto:
                if not isinstance(v, dict):
                    return None, "variação inválida"
                v_preco = _num(v.get("preco"), None)
                v_estoque = _inteiro(v.get("estoque"), 0)
                if v_estoque < 0:
                    return None, "estoque da variação não pode ser negativo"
                variacoes.append({
                    "tamanho": _texto(v.get("tamanho"), 40),
                    "cor": _texto(v.get("cor"), 40),
                    "sku": _texto(v.get("sku"), 60),
                    "preco": _dinheiro(v_preco) if v_preco is not None else None,
                    "estoque": v_estoque,
                })
        return (dados, variacoes), None

    def _gravar_variacoes(c, slug, produto_id, variacoes):
        c.execute("DELETE FROM variacoes_produto WHERE produto_id=? "
                  "AND loja_slug=?", (produto_id, slug))
        for v in variacoes:
            c.execute(
                "INSERT INTO variacoes_produto (produto_id,loja_slug,"
                "tamanho,cor,sku,preco,estoque) VALUES (?,?,?,?,?,?,?)",
                (produto_id, slug, v["tamanho"], v["cor"], v["sku"],
                 v["preco"], v["estoque"]))

    def _produto_serializado(c, slug, produto_id):
        row = c.execute(
            "SELECT * FROM produtos_dinamicos WHERE id=? AND loja_slug=?",
            (produto_id, slug)).fetchone()
        if row is None:
            return None
        return _serializar_produto(
            row, _variacoes(c, slug, produto_id).get(produto_id, []),
            _avaliacoes_resumo(c, slug).get(produto_id))

    @app.get("/api/lojista/produtos")
    def saas_lojista_produtos():
        ctx, erro = _exigir_lojista("produtos", "produtos_leitura")
        if erro:
            return erro
        produtos = _produtos_da_loja(conn(), ctx["slug"])
        return jsonify(produtos=produtos, total=len(produtos))

    @app.post("/api/lojista/produtos")
    def saas_lojista_criar_produto():
        ctx, erro = _exigir_lojista("produtos")
        if erro:
            return erro
        validado, msg = _validar_produto_body(_body())
        if msg:
            return _erro(msg, 400)
        dados, variacoes = validado
        c = conn()
        slug = ctx["slug"]
        plano, _assinatura = _plano_da_loja(c, slug)
        limite = plano["limite_produtos"] if plano else None
        if limite is not None:
            total = c.execute(
                "SELECT COUNT(*) n FROM produtos_dinamicos "
                "WHERE loja_slug=?", (slug,)).fetchone()["n"]
            if total >= limite:
                return _erro(
                    f"limite de {limite} produtos do plano "
                    f"{plano['nome']} atingido; faça upgrade do plano "
                    "para cadastrar mais produtos", 403)
        if variacoes and "estoque" not in _body():
            dados["estoque"] = sum(v["estoque"] for v in variacoes)
        cursor = c.execute(
            "INSERT INTO produtos_dinamicos (loja_slug,nome,preco,"
            "preco_antigo,categoria,descricao,imagem_url,tamanhos,cores,"
            "ordem,sku,custo,estoque,status,destaque,marca) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (slug, dados["nome"], dados["preco"], dados["preco_antigo"],
             dados["categoria"], dados["descricao"], dados["imagem_url"],
             json.dumps(dados["tamanhos"]), json.dumps(dados["cores"]),
             dados["ordem"], dados["sku"], dados["custo"], dados["estoque"],
             dados["status"], dados["destaque"], dados["marca"]))
        produto_id = cursor.lastrowid
        if variacoes:
            _gravar_variacoes(c, slug, produto_id, variacoes)
        c.commit()
        return jsonify(ok=True,
                       produto=_produto_serializado(c, slug, produto_id)), 201

    @app.put("/api/lojista/produtos/<int:produto_id>")
    def saas_lojista_editar_produto(produto_id):
        ctx, erro = _exigir_lojista("produtos")
        if erro:
            return erro
        c = conn()
        slug = ctx["slug"]
        if _produto_serializado(c, slug, produto_id) is None:
            return _erro("produto não encontrado nesta loja", 404)
        validado, msg = _validar_produto_body(_body(), parcial=True)
        if msg:
            return _erro(msg, 400)
        dados, variacoes = validado
        if dados:
            colunas = []
            valores = []
            for campo, valor in dados.items():
                colunas.append(f"{campo}=?")
                valores.append(json.dumps(valor)
                               if campo in ("tamanhos", "cores") else valor)
            c.execute(
                f"UPDATE produtos_dinamicos SET {', '.join(colunas)} "
                "WHERE id=? AND loja_slug=?",
                (*valores, produto_id, slug))
        if variacoes is not None:
            _gravar_variacoes(c, slug, produto_id, variacoes)
            if "estoque" not in dados:
                c.execute(
                    "UPDATE produtos_dinamicos SET estoque=? WHERE id=? "
                    "AND loja_slug=?",
                    (sum(v["estoque"] for v in variacoes), produto_id, slug))
        c.commit()
        return jsonify(ok=True,
                       produto=_produto_serializado(c, slug, produto_id))

    @app.delete("/api/lojista/produtos/<int:produto_id>")
    def saas_lojista_excluir_produto(produto_id):
        ctx, erro = _exigir_lojista("produtos")
        if erro:
            return erro
        c = conn()
        slug = ctx["slug"]
        if _produto_serializado(c, slug, produto_id) is None:
            return _erro("produto não encontrado nesta loja", 404)
        c.execute("DELETE FROM variacoes_produto WHERE produto_id=? "
                  "AND loja_slug=?", (produto_id, slug))
        c.execute("DELETE FROM favoritos_cliente WHERE produto_id=? "
                  "AND loja_slug=?", (produto_id, slug))
        c.execute("DELETE FROM produtos_dinamicos WHERE id=? "
                  "AND loja_slug=?", (produto_id, slug))
        c.commit()
        return jsonify(ok=True)

    # -- estoque ----------------------------------------------------------
    @app.post("/api/lojista/estoque/ajuste")
    def saas_lojista_estoque_ajuste():
        ctx, erro = _exigir_lojista("estoque", "produtos")
        if erro:
            return erro
        body = _body()
        produto_id = _inteiro(body.get("produto_id"), None)
        variacao_id = _inteiro(body.get("variacao_id"), None)
        quantidade = _inteiro(body.get("quantidade"), None)
        motivo = _texto(body.get("motivo") or "ajuste manual", 300)
        if produto_id is None or quantidade is None or quantidade == 0:
            return _erro("produto_id e quantidade (diferente de zero, "
                         "pode ser negativa) são obrigatórios", 400)
        c = conn()
        slug = ctx["slug"]
        produto = c.execute(
            "SELECT * FROM produtos_dinamicos WHERE id=? AND loja_slug=?",
            (produto_id, slug)).fetchone()
        if produto is None:
            return _erro("produto não encontrado nesta loja", 404)
        try:
            c.execute("BEGIN IMMEDIATE")
            if variacao_id is not None:
                variacao = c.execute(
                    "SELECT * FROM variacoes_produto WHERE id=? "
                    "AND produto_id=? AND loja_slug=?",
                    (variacao_id, produto_id, slug)).fetchone()
                if variacao is None:
                    c.rollback()
                    return _erro("variação não encontrada", 404)
                novo = int(variacao["estoque"] or 0) + quantidade
                if novo < 0:
                    c.rollback()
                    return _erro("estoque não pode ficar negativo", 409)
                c.execute("UPDATE variacoes_produto SET estoque=? "
                          "WHERE id=?", (novo, variacao_id))
            else:
                atual = _get(produto, "estoque", 0) or 0
                novo = int(atual) + quantidade
                if novo < 0:
                    c.rollback()
                    return _erro("estoque não pode ficar negativo", 409)
                c.execute("UPDATE produtos_dinamicos SET estoque=? "
                          "WHERE id=? AND loja_slug=?",
                          (novo, produto_id, slug))
            _movimentar(c, slug, produto_id, variacao_id, "ajuste",
                        quantidade, motivo)
            c.commit()
        except Exception:
            c.rollback()
            raise
        return jsonify(ok=True, produto_id=produto_id,
                       variacao_id=variacao_id, estoque=novo)

    @app.get("/api/lojista/estoque/movimentacoes")
    def saas_lojista_movimentacoes():
        ctx, erro = _exigir_lojista("estoque", "produtos", "produtos_leitura")
        if erro:
            return erro
        c = conn()
        rows = c.execute(
            "SELECT * FROM movimentacoes_estoque WHERE loja_slug=? "
            "ORDER BY id DESC LIMIT 200", (ctx["slug"],)).fetchall()
        return jsonify(movimentacoes=[{
            "id": r["id"], "produto_id": r["produto_id"],
            "variacao_id": r["variacao_id"], "tipo": r["tipo"],
            "quantidade": r["quantidade"], "motivo": r["motivo"],
            "criado_em": r["criado_em"],
        } for r in rows])

    # -- CRUDs simples do lojista ----------------------------------------
    def _crud_lojista(tabela, permissao, campos, validar, serializar,
                      chave_lista):
        """Registra GET/POST /api/lojista/<tabela> e PUT/DELETE /<id>,
        sempre filtrando por loja_slug (isolamento)."""

        @app.get(f"/api/lojista/{tabela}", endpoint=f"saas_crud_{tabela}_lista")
        def _lista():
            ctx, erro = _exigir_lojista(permissao)
            if erro:
                return erro
            c = conn()
            rows = c.execute(
                f"SELECT * FROM {tabela}_tabela WHERE loja_slug=? ORDER BY id"
                .replace(f"{tabela}_tabela", _TABELAS_CRUD[tabela]),
                (ctx["slug"],)).fetchall()
            return jsonify(**{chave_lista: [serializar(r) for r in rows],
                              "total": len(rows)})

        @app.post(f"/api/lojista/{tabela}",
                  endpoint=f"saas_crud_{tabela}_criar")
        def _criar():
            ctx, erro = _exigir_lojista(permissao)
            if erro:
                return erro
            dados, msg = validar(_body(), ctx, conn(), None)
            if msg:
                return _erro(msg[0], msg[1] if len(msg) > 1 else 400)
            c = conn()
            colunas = ["loja_slug"] + list(dados)
            cursor = c.execute(
                f"INSERT INTO {_TABELAS_CRUD[tabela]} "
                f"({','.join(colunas)}) VALUES "
                f"({','.join('?' * len(colunas))})",
                (ctx["slug"], *dados.values()))
            c.commit()
            row = c.execute(
                f"SELECT * FROM {_TABELAS_CRUD[tabela]} WHERE id=?",
                (cursor.lastrowid,)).fetchone()
            return jsonify(ok=True, item=serializar(row)), 201

        @app.put(f"/api/lojista/{tabela}/<int:item_id>",
                 endpoint=f"saas_crud_{tabela}_editar")
        def _editar(item_id):
            ctx, erro = _exigir_lojista(permissao)
            if erro:
                return erro
            c = conn()
            row = c.execute(
                f"SELECT * FROM {_TABELAS_CRUD[tabela]} WHERE id=? "
                "AND loja_slug=?", (item_id, ctx["slug"])).fetchone()
            if row is None:
                return _erro("item não encontrado nesta loja", 404)
            dados, msg = validar(_body(), ctx, c, row)
            if msg:
                return _erro(msg[0], msg[1] if len(msg) > 1 else 400)
            if dados:
                c.execute(
                    f"UPDATE {_TABELAS_CRUD[tabela]} SET "
                    + ", ".join(f"{campo}=?" for campo in dados)
                    + " WHERE id=? AND loja_slug=?",
                    (*dados.values(), item_id, ctx["slug"]))
                c.commit()
            row = c.execute(
                f"SELECT * FROM {_TABELAS_CRUD[tabela]} WHERE id=?",
                (item_id,)).fetchone()
            return jsonify(ok=True, item=serializar(row))

        @app.delete(f"/api/lojista/{tabela}/<int:item_id>",
                    endpoint=f"saas_crud_{tabela}_excluir")
        def _excluir(item_id):
            ctx, erro = _exigir_lojista(permissao)
            if erro:
                return erro
            c = conn()
            row = c.execute(
                f"SELECT id FROM {_TABELAS_CRUD[tabela]} WHERE id=? "
                "AND loja_slug=?", (item_id, ctx["slug"])).fetchone()
            if row is None:
                return _erro("item não encontrado nesta loja", 404)
            c.execute(
                f"DELETE FROM {_TABELAS_CRUD[tabela]} WHERE id=? "
                "AND loja_slug=?", (item_id, ctx["slug"]))
            c.commit()
            return jsonify(ok=True)

    _TABELAS_CRUD = {
        "categorias": "categorias_loja",
        "cupons": "cupons_loja",
        "despesas": "despesas_loja",
    }

    def _validar_categoria(body, ctx, c, atual):
        nome = _texto(body.get("nome") or (atual["nome"] if atual else ""), 80)
        if not nome:
            return None, ("nome da categoria é obrigatório",)
        slug_cat = _slugify(body.get("slug") or nome)
        base, sufixo = slug_cat, 2
        while True:
            conflito = c.execute(
                "SELECT id FROM categorias_loja WHERE loja_slug=? AND slug=?",
                (ctx["slug"], slug_cat)).fetchone()
            if conflito is None or (atual and conflito["id"] == atual["id"]):
                break
            slug_cat = f"{base}-{sufixo}"
            sufixo += 1
        return {
            "nome": nome, "slug": slug_cat,
            "ordem": _inteiro(body.get("ordem"),
                              atual["ordem"] if atual else 0),
            "imagem_url": _texto(
                body.get("imagem_url",
                         atual["imagem_url"] if atual else ""), 1000),
        }, None

    def _validar_cupom(body, ctx, c, atual):
        codigo = _texto(
            body.get("codigo") or (atual["codigo"] if atual else ""), 60
        ).upper()
        tipo = _texto(body.get("tipo")
                      or (atual["tipo"] if atual else "percentual"), 20).lower()
        valor = _num(body.get("valor"),
                     atual["valor"] if atual else None)
        if not codigo:
            return None, ("codigo do cupom é obrigatório",)
        if tipo not in ("percentual", "fixo"):
            return None, ("tipo deve ser percentual ou fixo",)
        if valor is None or valor <= 0 or (tipo == "percentual"
                                           and valor > 100):
            return None, ("valor do cupom inválido",)
        conflito = c.execute(
            "SELECT id FROM cupons_loja WHERE loja_slug=? AND UPPER(codigo)=?",
            (ctx["slug"], codigo)).fetchone()
        if conflito is not None and not (atual
                                         and conflito["id"] == atual["id"]):
            return None, ("já existe cupom com este código nesta loja", 409)
        usos_max = body.get("usos_max", atual["usos_max"] if atual else None)
        return {
            "codigo": codigo, "tipo": tipo, "valor": _dinheiro(valor),
            "minimo": _dinheiro(_num(
                body.get("minimo"), atual["minimo"] if atual else 0) or 0),
            "ativo": 1 if body.get("ativo", atual["ativo"] if atual else 1)
                     else 0,
            "validade": _texto(body.get(
                "validade", atual["validade"] if atual else ""), 30) or None,
            "usos_max": _inteiro(usos_max, None),
        }, None

    def _validar_despesa(body, ctx, c, atual):
        descricao = _texto(body.get("descricao")
                           or (atual["descricao"] if atual else ""), 160)
        valor = _num(body.get("valor"), atual["valor"] if atual else None)
        if not descricao:
            return None, ("descricao da despesa é obrigatória",)
        if valor is None or valor <= 0:
            return None, ("valor da despesa deve ser maior que zero",)
        return {
            "descricao": descricao,
            "categoria": _texto(body.get(
                "categoria", atual["categoria"] if atual else "Geral"), 60)
                or "Geral",
            "valor": _dinheiro(valor),
            "data": _texto(body.get(
                "data", atual["data"] if atual else ""), 30)
                or _agora_dt().date().isoformat(),
        }, None

    _crud_lojista(
        "categorias", "categorias", None, _validar_categoria,
        lambda r: {"id": r["id"], "nome": r["nome"], "slug": r["slug"],
                   "ordem": r["ordem"], "imagem_url": r["imagem_url"]},
        "categorias")
    _crud_lojista(
        "cupons", "cupons", None, _validar_cupom,
        lambda r: {"id": r["id"], "codigo": r["codigo"], "tipo": r["tipo"],
                   "valor": _dinheiro(r["valor"]),
                   "minimo": _dinheiro(r["minimo"]),
                   "ativo": bool(r["ativo"]), "validade": r["validade"],
                   "usos_max": r["usos_max"], "usos": int(r["usos"] or 0)},
        "cupons")
    _crud_lojista(
        "despesas", "despesas", None, _validar_despesa,
        lambda r: {"id": r["id"], "descricao": r["descricao"],
                   "categoria": r["categoria"],
                   "valor": _dinheiro(r["valor"]), "data": r["data"]},
        "despesas")

    # -- equipe (CRUD próprio: limite de usuários + senha) -----------------
    def _serializar_equipe(row):
        return {
            "id": row["id"], "nome": row["nome"], "email": row["email"],
            "perfil": row["perfil"],
            "permissoes": _json_lista(row["permissoes"]),
            "ativo": bool(row["ativo"]), "criado_em": row["criado_em"],
        }

    def _validar_permissoes(bruto, perfil):
        if bruto is None:
            return list(PERMISSOES_PADRAO.get(perfil, []))
        if not isinstance(bruto, list):
            return None
        permissoes = [str(p) for p in bruto]
        if any(p not in PERMISSOES and p != "*" for p in permissoes):
            return None
        return permissoes

    @app.get("/api/lojista/equipe")
    def saas_lojista_equipe():
        ctx, erro = _exigir_lojista("equipe")
        if erro:
            return erro
        rows = conn().execute(
            "SELECT * FROM equipe_loja WHERE loja_slug=? ORDER BY id",
            (ctx["slug"],)).fetchall()
        return jsonify(equipe=[_serializar_equipe(r) for r in rows],
                       total=len(rows))

    @app.post("/api/lojista/equipe")
    def saas_lojista_equipe_criar():
        ctx, erro = _exigir_lojista("equipe")
        if erro:
            return erro
        body = _body()
        nome = _texto(body.get("nome"), 120)
        email = _email(body.get("email"))
        senha = str(body.get("senha", ""))
        perfil = _texto(body.get("perfil") or "atendimento", 30).lower()
        if not nome or "@" not in email:
            return _erro("nome e e-mail válido são obrigatórios", 400)
        if len(senha) < 8:
            return _erro("senha deve ter pelo menos 8 caracteres", 400)
        if perfil not in PERFIS:
            return _erro("perfil inválido: " + ", ".join(sorted(PERFIS)), 400)
        permissoes = _validar_permissoes(body.get("permissoes"), perfil)
        if permissoes is None:
            return _erro("permissoes inválidas", 400)
        c = conn()
        slug = ctx["slug"]
        plano, _assinatura = _plano_da_loja(c, slug)
        limite = plano["limite_usuarios"] if plano else None
        if limite is not None:
            # O limite conta o proprietário: equipe máxima = limite - 1.
            total_equipe = c.execute(
                "SELECT COUNT(*) n FROM equipe_loja WHERE loja_slug=?",
                (slug,)).fetchone()["n"]
            if total_equipe + 1 >= limite:
                return _erro(
                    f"limite de {limite} usuários do plano {plano['nome']} "
                    "atingido (inclui o proprietário); faça upgrade do "
                    "plano para adicionar mais pessoas", 403)
        try:
            cursor = c.execute(
                "INSERT INTO equipe_loja (loja_slug,nome,email,senha_hash,"
                "perfil,permissoes,ativo,criado_em) VALUES (?,?,?,?,?,?,1,?)",
                (slug, nome, email, generate_password_hash(senha), perfil,
                 json.dumps(permissoes), _agora()))
            c.commit()
        except sqlite3.IntegrityError:
            c.rollback()
            return _erro("já existe pessoa da equipe com este e-mail", 409)
        row = c.execute("SELECT * FROM equipe_loja WHERE id=?",
                        (cursor.lastrowid,)).fetchone()
        return jsonify(ok=True, item=_serializar_equipe(row)), 201

    @app.put("/api/lojista/equipe/<int:membro_id>")
    def saas_lojista_equipe_editar(membro_id):
        ctx, erro = _exigir_lojista("equipe")
        if erro:
            return erro
        c = conn()
        row = c.execute(
            "SELECT * FROM equipe_loja WHERE id=? AND loja_slug=?",
            (membro_id, ctx["slug"])).fetchone()
        if row is None:
            return _erro("pessoa da equipe não encontrada nesta loja", 404)
        body = _body()
        perfil = _texto(body.get("perfil") or row["perfil"], 30).lower()
        if perfil not in PERFIS:
            return _erro("perfil inválido", 400)
        permissoes = _validar_permissoes(
            body.get("permissoes", _json_lista(row["permissoes"])), perfil)
        if permissoes is None:
            return _erro("permissoes inválidas", 400)
        senha_hash = row["senha_hash"]
        if body.get("senha"):
            if len(str(body["senha"])) < 8:
                return _erro("senha deve ter pelo menos 8 caracteres", 400)
            senha_hash = generate_password_hash(str(body["senha"]))
        try:
            c.execute(
                "UPDATE equipe_loja SET nome=?, email=?, senha_hash=?, "
                "perfil=?, permissoes=?, ativo=? WHERE id=? AND loja_slug=?",
                (_texto(body.get("nome") or row["nome"], 120),
                 _email(body.get("email") or row["email"]), senha_hash,
                 perfil, json.dumps(permissoes),
                 1 if body.get("ativo", row["ativo"]) else 0,
                 membro_id, ctx["slug"]))
            c.commit()
        except sqlite3.IntegrityError:
            c.rollback()
            return _erro("já existe pessoa da equipe com este e-mail", 409)
        row = c.execute("SELECT * FROM equipe_loja WHERE id=?",
                        (membro_id,)).fetchone()
        return jsonify(ok=True, item=_serializar_equipe(row))

    @app.delete("/api/lojista/equipe/<int:membro_id>")
    def saas_lojista_equipe_excluir(membro_id):
        ctx, erro = _exigir_lojista("equipe")
        if erro:
            return erro
        c = conn()
        row = c.execute(
            "SELECT id FROM equipe_loja WHERE id=? AND loja_slug=?",
            (membro_id, ctx["slug"])).fetchone()
        if row is None:
            return _erro("pessoa da equipe não encontrada nesta loja", 404)
        c.execute("DELETE FROM equipe_loja WHERE id=? AND loja_slug=?",
                  (membro_id, ctx["slug"]))
        c.commit()
        return jsonify(ok=True)

    # -- pedidos do lojista ----------------------------------------------
    @app.get("/api/lojista/pedidos")
    def saas_lojista_pedidos():
        ctx, erro = _exigir_lojista("pedidos", "pedidos_leitura")
        if erro:
            return erro
        c = conn()
        status = _texto(request.args.get("status"), 30).lower()
        pedidos = [_serializar_pedido(c, r)
                   for r in _pedidos_da_loja(c, ctx["slug"])
                   if not status or r["status"] == status]
        return jsonify(pedidos=pedidos, total=len(pedidos))

    @app.get("/api/lojista/pedidos/<int:pedido_id>")
    def saas_lojista_pedido(pedido_id):
        ctx, erro = _exigir_lojista("pedidos", "pedidos_leitura")
        if erro:
            return erro
        c = conn()
        row = c.execute(
            "SELECT * FROM pedidos_loja WHERE id=? AND loja_slug=?",
            (pedido_id, ctx["slug"])).fetchone()
        if row is None:
            return _erro("pedido não encontrado nesta loja", 404)
        return jsonify(pedido=_serializar_pedido(c, row))

    @app.patch("/api/lojista/pedidos/<int:pedido_id>")
    def saas_lojista_pedido_status(pedido_id):
        ctx, erro = _exigir_lojista("pedidos")
        if erro:
            return erro
        novo_status = _texto(_body().get("status"), 30).lower()
        if novo_status not in STATUS_PEDIDO:
            return _erro("status inválido: "
                         + ", ".join(sorted(STATUS_PEDIDO)), 400)
        c = conn()
        slug = ctx["slug"]
        row = c.execute(
            "SELECT * FROM pedidos_loja WHERE id=? AND loja_slug=?",
            (pedido_id, slug)).fetchone()
        if row is None:
            return _erro("pedido não encontrado nesta loja", 404)
        if novo_status == row["status"]:
            return jsonify(ok=True, pedido=_serializar_pedido(c, row))
        if novo_status not in TRANSICOES_PEDIDO.get(row["status"], set()):
            return _erro(
                f"transição inválida: {row['status']} -> {novo_status}",
                409)
        try:
            c.execute("BEGIN IMMEDIATE")
            atual = c.execute(
                "SELECT * FROM pedidos_loja WHERE id=? AND loja_slug=?",
                (pedido_id, slug)).fetchone()
            if atual["status"] != row["status"]:
                c.rollback()
                return _erro("pedido mudou de status; recarregue", 409)
            c.execute(
                "UPDATE pedidos_loja SET status=?, atualizado_em=? "
                "WHERE id=?", (novo_status, _agora(), pedido_id))
            if novo_status == "cancelado":
                # Devolve o estoque e o uso do cupom.
                for item in c.execute(
                        "SELECT * FROM itens_pedido_loja WHERE pedido_id=?",
                        (pedido_id,)):
                    if item["variacao_id"]:
                        c.execute(
                            "UPDATE variacoes_produto "
                            "SET estoque=estoque+? WHERE id=? "
                            "AND loja_slug=?",
                            (item["quantidade"], item["variacao_id"], slug))
                        _movimentar(c, slug, item["produto_id"],
                                    item["variacao_id"], "entrada",
                                    item["quantidade"],
                                    f"cancelamento {atual['numero']}")
                    elif item["produto_id"]:
                        produto = c.execute(
                            "SELECT estoque FROM produtos_dinamicos "
                            "WHERE id=? AND loja_slug=?",
                            (item["produto_id"], slug)).fetchone()
                        if produto is not None and _get(
                                produto, "estoque") is not None:
                            c.execute(
                                "UPDATE produtos_dinamicos "
                                "SET estoque=estoque+? WHERE id=?",
                                (item["quantidade"], item["produto_id"]))
                            _movimentar(c, slug, item["produto_id"], None,
                                        "entrada", item["quantidade"],
                                        f"cancelamento {atual['numero']}")
                if atual["cupom_codigo"]:
                    c.execute(
                        "UPDATE cupons_loja SET usos=CASE WHEN usos>0 "
                        "THEN usos-1 ELSE 0 END WHERE loja_slug=? "
                        "AND UPPER(codigo)=?",
                        (slug, atual["cupom_codigo"].upper()))
            c.commit()
        except Exception:
            c.rollback()
            raise
        row = c.execute("SELECT * FROM pedidos_loja WHERE id=?",
                        (pedido_id,)).fetchone()
        return jsonify(ok=True, pedido=_serializar_pedido(c, row))

    # -- clientes / financeiro / configuração / notificações / plano -----
    @app.get("/api/lojista/clientes")
    def saas_lojista_clientes():
        ctx, erro = _exigir_lojista("clientes")
        if erro:
            return erro
        q = _texto(request.args.get("q"), 80).lower()
        rows = conn().execute(
            "SELECT * FROM clientes_loja WHERE loja_slug=? "
            "ORDER BY total_gasto DESC, id", (ctx["slug"],)).fetchall()
        clientes = [_serializar_cliente(r) for r in rows
                    if not q or q in (r["nome"] + " " + r["email"]).lower()]
        return jsonify(clientes=clientes, total=len(clientes))

    @app.get("/api/lojista/clientes/<int:cliente_id>")
    def saas_lojista_cliente(cliente_id):
        ctx, erro = _exigir_lojista("clientes")
        if erro:
            return erro
        c = conn()
        row = c.execute(
            "SELECT * FROM clientes_loja WHERE id=? AND loja_slug=?",
            (cliente_id, ctx["slug"])).fetchone()
        if row is None:
            return _erro("cliente não encontrado nesta loja", 404)
        pedidos = [_serializar_pedido(c, r) for r in c.execute(
            "SELECT * FROM pedidos_loja WHERE loja_slug=? AND cliente_id=? "
            "ORDER BY id DESC", (ctx["slug"], cliente_id))]
        return jsonify(cliente=_serializar_cliente(row), pedidos=pedidos)

    @app.patch("/api/lojista/clientes/<int:cliente_id>")
    def saas_lojista_cliente_editar(cliente_id):
        ctx, erro = _exigir_lojista("clientes")
        if erro:
            return erro
        c = conn()
        row = c.execute(
            "SELECT * FROM clientes_loja WHERE id=? AND loja_slug=?",
            (cliente_id, ctx["slug"])).fetchone()
        if row is None:
            return _erro("cliente não encontrado nesta loja", 404)
        body = _body()
        c.execute(
            "UPDATE clientes_loja SET observacao=?, vip=? WHERE id=? "
            "AND loja_slug=?",
            (_texto(body.get("observacao", row["observacao"]), 500),
             1 if body.get("vip", row["vip"]) else 0,
             cliente_id, ctx["slug"]))
        c.commit()
        row = c.execute("SELECT * FROM clientes_loja WHERE id=?",
                        (cliente_id,)).fetchone()
        return jsonify(ok=True, cliente=_serializar_cliente(row))

    @app.get("/api/lojista/financeiro")
    def saas_lojista_financeiro():
        ctx, erro = _exigir_lojista("financeiro")
        if erro:
            return erro
        c = conn()
        slug = ctx["slug"]
        pedidos = _pedidos_da_loja(c, slug)
        validos = [p for p in pedidos if p["status"] != "cancelado"]
        aprovados = [p for p in pedidos if p["status"] in STATUS_APROVADOS]
        despesas_rows = c.execute(
            "SELECT * FROM despesas_loja WHERE loja_slug=?",
            (slug,)).fetchall()
        receita_bruta = _dinheiro(sum(p["total"] for p in validos))
        receita_aprovada = _dinheiro(sum(p["total"] for p in aprovados))
        despesas = _dinheiro(sum(r["valor"] for r in despesas_rows))
        custo = _custo_mercadoria(c, slug, aprovados)
        por_mes = {}
        for p in validos:
            mes = str(p["criado_em"])[:7]
            entrada = por_mes.setdefault(
                mes, {"mes": mes, "receita": 0.0, "despesas": 0.0})
            entrada["receita"] += float(p["total"])
        for r in despesas_rows:
            mes = str(r["data"])[:7]
            entrada = por_mes.setdefault(
                mes, {"mes": mes, "receita": 0.0, "despesas": 0.0})
            entrada["despesas"] += float(r["valor"])
        meses = []
        for mes in sorted(por_mes):
            entrada = por_mes[mes]
            meses.append({
                "mes": mes, "receita": _dinheiro(entrada["receita"]),
                "despesas": _dinheiro(entrada["despesas"]),
                "lucro": _dinheiro(entrada["receita"]
                                   - entrada["despesas"]),
            })
        return jsonify(
            receita_bruta=receita_bruta,
            receita_aprovada=receita_aprovada,
            despesas=despesas, custo_mercadoria=custo,
            lucro_estimado=_dinheiro(receita_aprovada - despesas - custo),
            por_mes=meses)

    @app.get("/api/lojista/configuracao")
    def saas_lojista_configuracao():
        ctx, erro = _exigir_lojista("configuracao")
        if erro:
            return erro
        return jsonify(configuracao=_configuracao(conn(), ctx["slug"]))

    @app.put("/api/lojista/configuracao")
    def saas_lojista_configuracao_salvar():
        ctx, erro = _exigir_lojista("configuracao")
        if erro:
            return erro
        body = _body()
        c = conn()
        slug = ctx["slug"]
        atual = _configuracao(c, slug)
        for campo in CONFIG_LOJA_CAMPOS:
            if campo not in body:
                continue
            valor = body[campo]
            if campo in ("frete_fixo", "frete_gratis_acima"):
                numero = _num(valor, None)
                if valor in (None, "") and campo == "frete_gratis_acima":
                    atual[campo] = None
                elif numero is None or numero < 0:
                    return _erro(f"{campo} deve ser um número maior ou "
                                 "igual a zero", 400)
                else:
                    atual[campo] = _dinheiro(numero)
            else:
                atual[campo] = _texto(valor, 1000)
        if atual.get("dominio_proprio"):
            plano, _assinatura = _plano_da_loja(c, slug)
            if not plano or not plano["dominio_proprio"]:
                return _erro(
                    "domínio próprio não está incluído no plano "
                    f"{plano['nome'] if plano else 'atual'}; faça upgrade "
                    "para usar um domínio próprio", 403)
            if not re.match(r"^[a-z0-9.-]+\.[a-z]{2,}$",
                            atual["dominio_proprio"].lower()):
                return _erro("dominio_proprio inválido (ex.: "
                             "minhaloja.com.br)", 400)
        c.execute(
            "INSERT INTO configuracao_loja (loja_slug,dados,atualizado_em) "
            "VALUES (?,?,?) ON CONFLICT(loja_slug) DO UPDATE SET "
            "dados=excluded.dados, atualizado_em=excluded.atualizado_em",
            (slug, json.dumps(atual, ensure_ascii=False), _agora()))
        c.commit()
        return jsonify(ok=True, configuracao=atual)

    @app.get("/api/lojista/notificacoes")
    def saas_lojista_notificacoes():
        ctx, erro = _exigir_lojista("notificacoes")
        if erro:
            return erro
        c = conn()
        rows = c.execute(
            "SELECT * FROM notificacoes_loja WHERE loja_slug=? "
            "ORDER BY id DESC LIMIT 100", (ctx["slug"],)).fetchall()
        return jsonify(
            notificacoes=[{
                "id": r["id"], "tipo": r["tipo"], "titulo": r["titulo"],
                "mensagem": r["mensagem"], "lida": bool(r["lida"]),
                "criado_em": r["criado_em"],
            } for r in rows],
            nao_lidas=sum(1 for r in rows if not r["lida"]))

    @app.post("/api/lojista/notificacoes/<int:notificacao_id>/ler")
    def saas_lojista_notificacao_ler(notificacao_id):
        ctx, erro = _exigir_lojista("notificacoes")
        if erro:
            return erro
        c = conn()
        row = c.execute(
            "SELECT id FROM notificacoes_loja WHERE id=? AND loja_slug=?",
            (notificacao_id, ctx["slug"])).fetchone()
        if row is None:
            return _erro("notificação não encontrada nesta loja", 404)
        c.execute("UPDATE notificacoes_loja SET lida=1 WHERE id=? "
                  "AND loja_slug=?", (notificacao_id, ctx["slug"]))
        c.commit()
        return jsonify(ok=True)

    @app.get("/api/lojista/plano")
    def saas_lojista_plano():
        ctx, erro = _exigir_lojista("plano")
        if erro:
            return erro
        c = conn()
        slug = ctx["slug"]
        plano, assinatura = _plano_da_loja(c, slug)
        return jsonify(
            plano=plano, assinatura=assinatura,
            uso={
                "produtos": c.execute(
                    "SELECT COUNT(*) n FROM produtos_dinamicos "
                    "WHERE loja_slug=?", (slug,)).fetchone()["n"],
                "limite_produtos": plano["limite_produtos"] if plano else None,
                "usuarios": 1 + c.execute(
                    "SELECT COUNT(*) n FROM equipe_loja WHERE loja_slug=?",
                    (slug,)).fetchone()["n"],
                "limite_usuarios": plano["limite_usuarios"] if plano else None,
            })

    @app.post("/api/lojista/ia/gerar")
    def saas_lojista_ia():
        ctx, erro = _exigir_lojista("ia")
        if erro:
            return erro
        body = _body()
        tipo = _texto(body.get("tipo"), 30).lower()
        dados = body.get("dados") if isinstance(body.get("dados"), dict) \
            else {}
        if tipo not in ("descricao", "preco", "promocao"):
            return _erro("tipo deve ser descricao, preco ou promocao", 400)
        c = conn()
        chave = (cfg.config_get(c, "ia_chave") or "").strip()
        if not chave:
            return jsonify(
                erro="IA ainda não configurada pelo administrador da "
                     "plataforma (falta a chave da IA)",
                configurada=False), 503
        modelo = (cfg.config_get(c, "ia_modelo") or "").strip() \
            or IA_MODELO_PADRAO
        instrucoes = {
            "descricao": "Escreva uma descrição de produto curta, honesta "
                         "e vendedora em português, sem inventar "
                         "características que não estejam nos dados.",
            "preco": "Sugira uma faixa de preço de venda em reais e "
                     "explique em 2-3 linhas, com base nos dados "
                     "(custo, categoria, concorrência informada).",
            "promocao": "Crie um texto curto de promoção para WhatsApp/"
                        "Instagram em português, sem promessas falsas "
                        "nem escassez inventada.",
        }
        prompt = (instrucoes[tipo] + "\nDados: "
                  + json.dumps(dados, ensure_ascii=False)[:4000])
        url = ("https://generativelanguage.googleapis.com/v1beta/models/"
               + urllib.parse.quote(modelo, safe="")
               + ":generateContent?key=" + urllib.parse.quote(chave))
        requisicao = urllib.request.Request(
            url,
            data=json.dumps({"contents": [{"parts": [{"text": prompt}]}]}
                            ).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST")
        try:
            with urllib.request.urlopen(requisicao, timeout=30) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except Exception:
            # Nunca expor a chave nem fingir resultado.
            return _erro("falha ao chamar o serviço de IA; tente de novo "
                         "em instantes", 502, configurada=True)
        try:
            texto = payload["candidates"][0]["content"]["parts"][0]["text"]
        except Exception:
            return _erro("o serviço de IA respondeu sem texto utilizável",
                         502, configurada=True)
        return jsonify(ok=True, tipo=tipo, modelo=modelo,
                       resultado=str(texto).strip(), configurada=True)

    # ==================================================================
    # ADMIN SaaS
    # ==================================================================
    @app.get("/api/admin/saas/resumo")
    def saas_admin_resumo():
        erro = _exigir_admin()
        if erro:
            return erro
        c = conn()
        lojas = c.execute("SELECT * FROM lojas_dinamicas").fetchall()
        contagem_status = {"total": len(lojas), "ativas": 0,
                           "suspensas": 0, "bloqueadas": 0,
                           "inadimplentes": 0}
        for loja in lojas:
            status = _status_loja(loja)
            chave = {"ativa": "ativas", "suspensa": "suspensas",
                     "bloqueada": "bloqueadas",
                     "inadimplente": "inadimplentes"}[status]
            contagem_status[chave] += 1
        planos_contagem = {}
        for loja in lojas:
            plano, _assinatura = _plano_da_loja(c, loja["slug"])
            pid = plano["id"] if plano else "basico"
            planos_contagem[pid] = planos_contagem.get(pid, 0) + 1
        mrr = c.execute(
            "SELECT COALESCE(SUM(p.preco_mensal),0) s FROM assinaturas a "
            "JOIN planos p ON p.id=a.plano_id WHERE a.status='ativa'"
        ).fetchone()["s"]
        volume = c.execute(
            "SELECT COALESCE(SUM(total),0) s FROM pedidos_loja "
            "WHERE status<>'cancelado'").fetchone()["s"]
        return jsonify(
            lojistas=contagem_status,
            produtos=c.execute(
                "SELECT COUNT(*) n FROM produtos_dinamicos"
            ).fetchone()["n"],
            pedidos=c.execute(
                "SELECT COUNT(*) n FROM pedidos_loja").fetchone()["n"],
            volume=_dinheiro(volume),
            mrr=_dinheiro(mrr),
            planos_contagem=planos_contagem,
        )

    def _validar_plano(body, atual=None):
        nome = _texto(body.get("nome")
                      or (atual["nome"] if atual else ""), 80)
        if not nome:
            return None, "nome do plano é obrigatório"
        dados = {"nome": nome}
        for campo in ("preco_mensal", "preco_anual"):
            valor = _num(body.get(campo),
                         atual[campo] if atual else 0)
            if valor is None or valor < 0:
                return None, f"{campo} deve ser maior ou igual a zero"
            dados[campo] = _dinheiro(valor)
        for campo in ("limite_produtos", "limite_usuarios"):
            if campo in body:
                if body[campo] in (None, ""):
                    dados[campo] = None  # ilimitado
                else:
                    limite = _inteiro(body[campo], None)
                    if limite is None or limite < 1:
                        return None, (f"{campo} deve ser um inteiro "
                                      "positivo ou null (ilimitado)")
                    dados[campo] = limite
            else:
                dados[campo] = atual[campo] if atual else None
        dados["dominio_proprio"] = 1 if body.get(
            "dominio_proprio",
            atual["dominio_proprio"] if atual else 0) else 0
        recursos = body.get(
            "recursos",
            _json_lista(atual["recursos"]) if atual else [])
        if not isinstance(recursos, list):
            return None, "recursos deve ser uma lista"
        dados["recursos"] = json.dumps(
            [_texto(r, 60) for r in recursos if _texto(r, 60)])
        dados["ativo"] = 1 if body.get(
            "ativo", atual["ativo"] if atual else 1) else 0
        return dados, None

    @app.get("/api/admin/planos")
    def saas_admin_planos():
        erro = _exigir_admin()
        if erro:
            return erro
        rows = conn().execute(
            "SELECT * FROM planos ORDER BY preco_mensal, id").fetchall()
        return jsonify(planos=[_serializar_plano(r) for r in rows],
                       total=len(rows))

    @app.post("/api/admin/planos")
    def saas_admin_plano_criar():
        erro = _exigir_admin()
        if erro:
            return erro
        body = _body()
        dados, msg = _validar_plano(body)
        if msg:
            return _erro(msg, 400)
        plano_id = _slugify(body.get("id") or dados["nome"])
        c = conn()
        if c.execute("SELECT 1 FROM planos WHERE id=?",
                     (plano_id,)).fetchone():
            return _erro("já existe plano com este id", 409)
        c.execute(
            "INSERT INTO planos (id,nome,preco_mensal,preco_anual,"
            "limite_produtos,limite_usuarios,dominio_proprio,recursos,"
            "ativo) VALUES (?,?,?,?,?,?,?,?,?)",
            (plano_id, dados["nome"], dados["preco_mensal"],
             dados["preco_anual"], dados["limite_produtos"],
             dados["limite_usuarios"], dados["dominio_proprio"],
             dados["recursos"], dados["ativo"]))
        _auditar(c, "admin", "", "plano_criado", {"plano_id": plano_id})
        c.commit()
        row = c.execute("SELECT * FROM planos WHERE id=?",
                        (plano_id,)).fetchone()
        return jsonify(ok=True, plano=_serializar_plano(row)), 201

    @app.put("/api/admin/planos/<plano_id>")
    def saas_admin_plano_editar(plano_id):
        erro = _exigir_admin()
        if erro:
            return erro
        c = conn()
        atual = c.execute("SELECT * FROM planos WHERE id=?",
                          (plano_id,)).fetchone()
        if atual is None:
            return _erro("plano não encontrado", 404)
        dados, msg = _validar_plano(_body(), atual)
        if msg:
            return _erro(msg, 400)
        c.execute(
            "UPDATE planos SET nome=?, preco_mensal=?, preco_anual=?, "
            "limite_produtos=?, limite_usuarios=?, dominio_proprio=?, "
            "recursos=?, ativo=? WHERE id=?",
            (dados["nome"], dados["preco_mensal"], dados["preco_anual"],
             dados["limite_produtos"], dados["limite_usuarios"],
             dados["dominio_proprio"], dados["recursos"], dados["ativo"],
             plano_id))
        _auditar(c, "admin", "", "plano_editado", {"plano_id": plano_id})
        c.commit()
        row = c.execute("SELECT * FROM planos WHERE id=?",
                        (plano_id,)).fetchone()
        return jsonify(ok=True, plano=_serializar_plano(row))

    @app.delete("/api/admin/planos/<plano_id>")
    def saas_admin_plano_excluir(plano_id):
        erro = _exigir_admin()
        if erro:
            return erro
        c = conn()
        if c.execute("SELECT 1 FROM planos WHERE id=?",
                     (plano_id,)).fetchone() is None:
            return _erro("plano não encontrado", 404)
        if plano_id == "basico":
            return _erro("o plano básico é o padrão de toda loja sem "
                         "assinatura e não pode ser excluído", 409)
        em_uso = c.execute(
            "SELECT COUNT(*) n FROM assinaturas WHERE plano_id=?",
            (plano_id,)).fetchone()["n"]
        if em_uso:
            return _erro(f"plano em uso por {em_uso} assinatura(s); "
                         "migre as lojas antes de excluir", 409)
        c.execute("DELETE FROM planos WHERE id=?", (plano_id,))
        _auditar(c, "admin", "", "plano_excluido", {"plano_id": plano_id})
        c.commit()
        return jsonify(ok=True)

    @app.get("/api/admin/assinaturas")
    def saas_admin_assinaturas():
        erro = _exigir_admin()
        if erro:
            return erro
        c = conn()
        assinaturas = []
        for loja in c.execute(
                "SELECT * FROM lojas_dinamicas ORDER BY slug"):
            plano, assinatura = _plano_da_loja(c, loja["slug"])
            assinaturas.append({
                **assinatura, "loja_nome": loja["nome"],
                "status_loja": _status_loja(loja),
                "plano_nome": plano["nome"] if plano else None,
                "preco_mensal": plano["preco_mensal"] if plano else 0,
            })
        return jsonify(assinaturas=assinaturas, total=len(assinaturas))

    @app.put("/api/admin/assinaturas/<slug>")
    def saas_admin_assinatura_salvar(slug):
        erro = _exigir_admin()
        if erro:
            return erro
        c = conn()
        loja = _loja_row(c, slug)
        if loja is None:
            return _erro("loja não encontrada", 404)
        body = _body()
        _plano_atual, assinatura_atual = _plano_da_loja(c, loja["slug"])
        plano_id = _texto(body.get("plano_id")
                          or assinatura_atual["plano_id"], 60)
        status = _texto(body.get("status")
                        or assinatura_atual["status"], 30).lower()
        if status not in STATUS_ASSINATURA:
            return _erro("status deve ser ativa, inadimplente, suspensa, "
                         "cancelada ou trial", 400)
        if c.execute("SELECT 1 FROM planos WHERE id=?",
                     (plano_id,)).fetchone() is None:
            return _erro("plano não encontrado", 404)
        vencimento = _texto(
            body.get("vencimento", assinatura_atual["vencimento"] or ""),
            30) or None
        c.execute(
            "INSERT INTO assinaturas (loja_slug,plano_id,status,"
            "vencimento,criado_em,atualizado_em) VALUES (?,?,?,?,?,?) "
            "ON CONFLICT(loja_slug) DO UPDATE SET "
            "plano_id=excluded.plano_id, status=excluded.status, "
            "vencimento=excluded.vencimento, "
            "atualizado_em=excluded.atualizado_em",
            (loja["slug"], plano_id, status, vencimento, _agora(),
             _agora()))
        _auditar(c, "admin", loja["slug"], "assinatura_atualizada",
                 {"plano_id": plano_id, "status": status,
                  "vencimento": vencimento})
        c.commit()
        plano, assinatura = _plano_da_loja(c, loja["slug"])
        return jsonify(ok=True, assinatura=assinatura, plano=plano)

    @app.post("/api/admin/lojistas/<slug>/status")
    def saas_admin_lojista_status(slug):
        erro = _exigir_admin()
        if erro:
            return erro
        status = _texto(_body().get("status"), 30).lower()
        if status not in STATUS_LOJA:
            return _erro("status deve ser ativa, suspensa, bloqueada ou "
                         "inadimplente", 400)
        c = conn()
        loja = _loja_row(c, slug)
        if loja is None:
            return _erro("loja não encontrada", 404)
        c.execute(
            "UPDATE lojas_dinamicas SET ativa=?, status_loja=? "
            "WHERE slug=?",
            (1 if status == "ativa" else 0, status, loja["slug"]))
        _auditar(c, "admin", loja["slug"], "status_lojista",
                 {"status": status})
        c.commit()
        return jsonify(ok=True, slug=loja["slug"], status=status,
                       ativa=status == "ativa")

    # -- cupons da plataforma ---------------------------------------------
    def _serializar_cupom_plataforma(row):
        return {"id": row["id"], "codigo": row["codigo"],
                "tipo": row["tipo"], "valor": _dinheiro(row["valor"]),
                "ativo": bool(row["ativo"]), "validade": row["validade"]}

    def _validar_cupom_plataforma(body, atual=None):
        codigo = _texto(body.get("codigo")
                        or (atual["codigo"] if atual else ""), 60).upper()
        tipo = _texto(body.get("tipo")
                      or (atual["tipo"] if atual else "percentual"),
                      20).lower()
        valor = _num(body.get("valor"), atual["valor"] if atual else None)
        if not codigo:
            return None, "codigo do cupom é obrigatório"
        if tipo not in ("percentual", "fixo"):
            return None, "tipo deve ser percentual ou fixo"
        if valor is None or valor <= 0 or (tipo == "percentual"
                                           and valor > 100):
            return None, "valor do cupom inválido"
        return {
            "codigo": codigo, "tipo": tipo, "valor": _dinheiro(valor),
            "ativo": 1 if body.get(
                "ativo", atual["ativo"] if atual else 1) else 0,
            "validade": _texto(body.get(
                "validade", atual["validade"] if atual else ""), 30) or None,
        }, None

    @app.get("/api/admin/cupons-plataforma")
    def saas_admin_cupons_plataforma():
        erro = _exigir_admin()
        if erro:
            return erro
        rows = conn().execute(
            "SELECT * FROM cupons_plataforma ORDER BY id").fetchall()
        return jsonify(
            cupons=[_serializar_cupom_plataforma(r) for r in rows],
            total=len(rows))

    @app.post("/api/admin/cupons-plataforma")
    def saas_admin_cupom_plataforma_criar():
        erro = _exigir_admin()
        if erro:
            return erro
        dados, msg = _validar_cupom_plataforma(_body())
        if msg:
            return _erro(msg, 400)
        c = conn()
        cursor = c.execute(
            "INSERT INTO cupons_plataforma (codigo,tipo,valor,ativo,"
            "validade) VALUES (?,?,?,?,?)",
            (dados["codigo"], dados["tipo"], dados["valor"],
             dados["ativo"], dados["validade"]))
        _auditar(c, "admin", "", "cupom_plataforma_criado",
                 {"codigo": dados["codigo"]})
        c.commit()
        row = c.execute("SELECT * FROM cupons_plataforma WHERE id=?",
                        (cursor.lastrowid,)).fetchone()
        return jsonify(ok=True,
                       cupom=_serializar_cupom_plataforma(row)), 201

    @app.put("/api/admin/cupons-plataforma/<int:cupom_id>")
    def saas_admin_cupom_plataforma_editar(cupom_id):
        erro = _exigir_admin()
        if erro:
            return erro
        c = conn()
        atual = c.execute("SELECT * FROM cupons_plataforma WHERE id=?",
                          (cupom_id,)).fetchone()
        if atual is None:
            return _erro("cupom não encontrado", 404)
        dados, msg = _validar_cupom_plataforma(_body(), atual)
        if msg:
            return _erro(msg, 400)
        c.execute(
            "UPDATE cupons_plataforma SET codigo=?, tipo=?, valor=?, "
            "ativo=?, validade=? WHERE id=?",
            (dados["codigo"], dados["tipo"], dados["valor"],
             dados["ativo"], dados["validade"], cupom_id))
        c.commit()
        row = c.execute("SELECT * FROM cupons_plataforma WHERE id=?",
                        (cupom_id,)).fetchone()
        return jsonify(ok=True, cupom=_serializar_cupom_plataforma(row))

    @app.delete("/api/admin/cupons-plataforma/<int:cupom_id>")
    def saas_admin_cupom_plataforma_excluir(cupom_id):
        erro = _exigir_admin()
        if erro:
            return erro
        c = conn()
        if c.execute("SELECT 1 FROM cupons_plataforma WHERE id=?",
                     (cupom_id,)).fetchone() is None:
            return _erro("cupom não encontrado", 404)
        c.execute("DELETE FROM cupons_plataforma WHERE id=?", (cupom_id,))
        _auditar(c, "admin", "", "cupom_plataforma_excluido",
                 {"cupom_id": cupom_id})
        c.commit()
        return jsonify(ok=True)

    @app.get("/api/admin/financeiro-plataforma")
    def saas_admin_financeiro():
        erro = _exigir_admin()
        if erro:
            return erro
        c = conn()
        # Sem gateway inventado: MRR = assinaturas ativas x preço mensal
        # contratado do plano (o admin define os preços dos planos).
        mrr = c.execute(
            "SELECT COALESCE(SUM(p.preco_mensal),0) s FROM assinaturas a "
            "JOIN planos p ON p.id=a.plano_id WHERE a.status='ativa'"
        ).fetchone()["s"]
        por_plano = []
        for row in c.execute(
                "SELECT p.id, p.nome, p.preco_mensal, COUNT(a.loja_slug) n "
                "FROM planos p LEFT JOIN assinaturas a "
                "ON a.plano_id=p.id AND a.status='ativa' "
                "GROUP BY p.id, p.nome, p.preco_mensal ORDER BY p.id"):
            por_plano.append({
                "plano_id": row["id"], "plano_nome": row["nome"],
                "assinaturas_ativas": row["n"],
                "preco_mensal": _dinheiro(row["preco_mensal"]),
                "mrr": _dinheiro(row["preco_mensal"] * row["n"]),
            })
        volume = c.execute(
            "SELECT COALESCE(SUM(total),0) s FROM pedidos_loja "
            "WHERE status<>'cancelado'").fetchone()["s"]
        return jsonify(
            mrr=_dinheiro(mrr),
            receita_mensal_estimada=_dinheiro(mrr),
            receita_anual_estimada=_dinheiro(float(mrr) * 12),
            assinaturas_ativas=c.execute(
                "SELECT COUNT(*) n FROM assinaturas WHERE status='ativa'"
            ).fetchone()["n"],
            assinaturas_inadimplentes=c.execute(
                "SELECT COUNT(*) n FROM assinaturas "
                "WHERE status='inadimplente'").fetchone()["n"],
            lojistas=c.execute(
                "SELECT COUNT(*) n FROM lojas_dinamicas").fetchone()["n"],
            pedidos_lojas=c.execute(
                "SELECT COUNT(*) n FROM pedidos_loja").fetchone()["n"],
            volume_lojas=_dinheiro(volume),
            por_plano=por_plano)

    @app.get("/api/admin/exportar-lojistas.csv")
    def saas_admin_exportar_lojistas():
        erro = _exigir_admin()
        if erro:
            return erro
        c = conn()
        saida = io.StringIO()
        escritor = csv.writer(saida)
        escritor.writerow(["slug", "nome", "nicho", "cidade", "email_dono",
                           "whatsapp", "instagram", "status", "plano",
                           "assinatura_status", "produtos", "pedidos",
                           "criado_em"])
        for loja in c.execute(
                "SELECT * FROM lojas_dinamicas ORDER BY slug"):
            plano, assinatura = _plano_da_loja(c, loja["slug"])
            escritor.writerow([
                loja["slug"], loja["nome"], loja["nicho"], loja["cidade"],
                loja["email_dono"], loja["whatsapp"], loja["instagram"],
                _status_loja(loja), plano["id"] if plano else "",
                assinatura["status"],
                c.execute("SELECT COUNT(*) n FROM produtos_dinamicos "
                          "WHERE loja_slug=?",
                          (loja["slug"],)).fetchone()["n"],
                c.execute("SELECT COUNT(*) n FROM pedidos_loja "
                          "WHERE loja_slug=?",
                          (loja["slug"],)).fetchone()["n"],
                loja["criado_em"],
            ])
        return Response(
            saida.getvalue(), mimetype="text/csv",
            headers={"Content-Disposition":
                     "attachment; filename=lojistas.csv"})

    @app.get("/api/admin/configuracao-saas")
    def saas_admin_configuracao():
        erro = _exigir_admin()
        if erro:
            return erro
        c = conn()
        return jsonify(
            nome_plataforma=cfg.config_get(c, "nome_plataforma")
            or "Layon Dev",
            ia_modelo=cfg.config_get(c, "ia_modelo") or IA_MODELO_PADRAO,
            ia_configurada=bool((cfg.config_get(c, "ia_chave")
                                 or "").strip()),
        )

    @app.put("/api/admin/configuracao-saas")
    def saas_admin_configuracao_salvar():
        erro = _exigir_admin()
        if erro:
            return erro
        body = _body()
        c = conn()
        if "nome_plataforma" in body:
            nome = _texto(body.get("nome_plataforma"), 80)
            if not nome:
                return _erro("nome_plataforma não pode ser vazio", 400)
            cfg.config_set(c, "nome_plataforma", nome)
        if "ia_modelo" in body:
            modelo = _texto(body.get("ia_modelo"), 80)
            if not modelo:
                return _erro("ia_modelo não pode ser vazio", 400)
            cfg.config_set(c, "ia_modelo", modelo)
        if "ia_chave" in body:
            # Write-only: grava (vazio limpa) e nunca devolve o valor.
            cfg.config_set(c, "ia_chave",
                           str(body.get("ia_chave") or "").strip())
        _auditar(c, "admin", "", "configuracao_saas",
                 {"campos": sorted(body.keys())})
        c.commit()
        return jsonify(
            ok=True,
            nome_plataforma=cfg.config_get(c, "nome_plataforma")
            or "Layon Dev",
            ia_modelo=cfg.config_get(c, "ia_modelo") or IA_MODELO_PADRAO,
            ia_configurada=bool((cfg.config_get(c, "ia_chave")
                                 or "").strip()),
        )
