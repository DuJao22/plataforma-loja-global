"""
Template padrão de loja — Layon Dev (pedido de João, 2026-12-20).

A loja de referência (visual dark profissional das demos) vira o
TEMPLATE PADRÃO único: toda loja nova nasce com a mesma estrutura,
seções e funcionalidades. O lojista muda só o pessoal — nome, cores,
logo/ícone, banner/fotos, informações da loja, produtos/itens e
WhatsApp. Estrutura não é editável por loja.

O admin pode trocar o template padrão (cores e seções ligadas/
desligadas por nicho) em /admin → aba Template; a troca reflete nas
lojas que usam o padrão: as seções valem para todas e as cores valem
para quem não escolheu cor própria (cor_personalizada=0).

Loja de referência/demo dentro do sistema: o admin cria com um clique
(POST /api/admin/lojas-referencia) uma loja demonstrativa por nicho
(slug referencia-roupa / referencia-cardapio), com produtos de
exemplo rotulados DEMO, para mostrar a clientes. Idempotente: clicar
de novo não duplica nem apaga. Demonstrativa nunca mistura com loja
real: flag própria, sem vaga dos 30, sem dono/senha utilizável.
"""
import copy
import json
import re
import secrets
from datetime import datetime, timezone

from flask import jsonify, request
from werkzeug.security import generate_password_hash

import config_sistema as cfg

COR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
URL_RE = re.compile(r"^https?://\S+$")
ROLE_ADMIN = "admin_master"  # mesmo papel do JWT de admin_master.py

CAMPOS_PESSOAIS = [
    "nome", "cidade", "cor", "logo_url", "banner_url", "descricao",
    "endereco", "horario", "whatsapp", "instagram", "premio",
    "meta_selos", "produtos",
]

FUNCIONALIDADES = [
    "catalogo", "busca_filtros", "sacola_pedido_whatsapp",
    "cartao_fidelidade", "painel_lojista", "pedidos", "crm",
    "cupons", "equipe", "financeiro",
]

# Estrutura padrão = a das lojas de referência já criadas (demos dark).
TEMPLATES_PADRAO = {
    "roupa": {
        "id": "template-roupa",
        "nicho": "roupa",
        "versao": 1,
        "nome": "Template padrão — Vitrine de roupas",
        "descricao": "Vitrine dark profissional: anúncio, cabeçalho, "
                     "hero com destaques, cartão fidelidade, "
                     "benefícios, catálogo com filtros, como funciona "
                     "e rodapé. Pedido direto no WhatsApp.",
        "cores": {"accent": "#f97316", "canvas": "#0a0a0a"},
        "secoes": [
            {"id": "anuncio", "titulo": "Barra de anúncio", "ativo": True},
            {"id": "cabecalho", "titulo": "Cabeçalho com busca e sacola",
             "ativo": True},
            {"id": "hero", "titulo": "Hero com destaques", "ativo": True},
            {"id": "fidelidade", "titulo": "Cartão fidelidade",
             "ativo": True},
            {"id": "beneficios", "titulo": "Faixa de benefícios",
             "ativo": True},
            {"id": "catalogo", "titulo": "Catálogo com filtros",
             "ativo": True},
            {"id": "como-funciona", "titulo": "Como funciona",
             "ativo": True},
            {"id": "rodape", "titulo": "Rodapé", "ativo": True},
        ],
        "funcionalidades": list(FUNCIONALIDADES),
        "campos_pessoais": list(CAMPOS_PESSOAIS),
        "premio_padrao": "Prêmio da loja na última visita",
        "meta_selos_padrao": 8,
    },
    "hamburgueria": {
        "id": "template-hamburgueria",
        "nicho": "hamburgueria",
        "versao": 1,
        "nome": "Template padrão — Cardápio digital",
        "descricao": "Cardápio dark profissional: cabeçalho, hero com "
                     "destaques, categorias, itens com detalhe, "
                     "carrinho e pedido direto no WhatsApp, com "
                     "cartão fidelidade.",
        "cores": {"accent": "#f97316", "canvas": "#0a0a0a"},
        "secoes": [
            {"id": "cabecalho", "titulo": "Cabeçalho", "ativo": True},
            {"id": "hero", "titulo": "Hero com destaques", "ativo": True},
            {"id": "fidelidade", "titulo": "Cartão fidelidade",
             "ativo": True},
            {"id": "categorias", "titulo": "Categorias do cardápio",
             "ativo": True},
            {"id": "catalogo", "titulo": "Itens do cardápio",
             "ativo": True},
            {"id": "carrinho", "titulo": "Carrinho e pedido no WhatsApp",
             "ativo": True},
            {"id": "rodape", "titulo": "Rodapé", "ativo": True},
        ],
        "funcionalidades": list(FUNCIONALIDADES),
        "campos_pessoais": list(CAMPOS_PESSOAIS),
        "premio_padrao": "Um item da casa na última visita",
        "meta_selos_padrao": 8,
    },
}

# Produtos de exemplo da loja de referência — rotulados DEMO no nome e
# na descrição, preço de exemplo, sem foto (placa editorial do template).
PRODUTOS_REFERENCIA = {
    "roupa": [
        ("Vestido envelope (DEMO)", 149.90, 189.90, "Vestidos",
         "Peça de demonstração do template padrão — na sua loja entram "
         "as suas peças, fotos e preços.", ["P", "M", "G", "GG"],
         ["Preto", "Vinho"]),
        ("Blusa de tricô (DEMO)", 89.90, None, "Blusas",
         "Peça de demonstração do template padrão.", ["P", "M", "G"],
         ["Bege", "Preto"]),
        ("Calça reta alfaiataria (DEMO)", 159.90, 199.90, "Calças",
         "Peça de demonstração do template padrão.", ["P", "M", "G", "GG"],
         ["Preto", "Marinho"]),
        ("Conjunto fluido (DEMO)", 179.90, None, "Conjuntos",
         "Peça de demonstração do template padrão.", ["P", "M", "G"],
         ["Terracota", "Verde"]),
        ("Camisa estruturada (DEMO)", 119.90, None, "Novidades",
         "Peça de demonstração do template padrão.", ["P", "M", "G", "GG"],
         ["Branco", "Azul"]),
        ("Saia midi (DEMO)", 99.90, 129.90, "Vestidos",
         "Peça de demonstração do template padrão.", ["P", "M", "G"],
         ["Rosa", "Preto"]),
    ],
    "hamburgueria": [
        ("Smash da casa (DEMO)", 29.90, 36.90, "Lanches",
         "Item de demonstração do template padrão — na sua "
         "hamburgueria entram os seus itens, fotos e preços.", [], []),
        ("Burger artesanal (DEMO)", 39.90, None, "Lanches",
         "Item de demonstração do template padrão.", [], []),
        ("Pizza de forno a lenha (DEMO)", 59.90, None, "Pizzas",
         "Item de demonstração do template padrão.", [], []),
        ("Bruschetta de entrada (DEMO)", 24.90, None, "Entradas",
         "Item de demonstração do template padrão.", [], []),
        ("Bebida artesanal (DEMO)", 12.90, None, "Bebidas",
         "Item de demonstração do template padrão.", [], []),
        ("Sobremesa da casa (DEMO)", 19.90, 24.90, "Sobremesas",
         "Item de demonstração do template padrão.", [], []),
    ],
}

REFERENCIAS = {
    "roupa": {"slug": "referencia-roupa", "nome": "LOJA DE REFERÊNCIA"},
    "hamburgueria": {"slug": "referencia-cardapio",
                     "nome": "CARDÁPIO DE REFERÊNCIA"},
}

_initialized_paths = set()


def _agora():
    return datetime.now(timezone.utc).isoformat()


def _chave_config(nicho):
    return f"template_padrao_{nicho}"


def garantir_colunas_loja(conn):
    """Colunas do pessoal/template em lojas_dinamicas (idempotente)."""
    for coluna, tipo in (
        ("logo_url", "TEXT"), ("banner_url", "TEXT"),
        ("descricao", "TEXT"), ("endereco", "TEXT"),
        ("horario", "TEXT"),
        ("demonstrativa", "INTEGER DEFAULT 0"),
        ("usa_template_padrao", "INTEGER DEFAULT 1"),
        ("cor_personalizada", "INTEGER DEFAULT 0"),
    ):
        cfg.garantir_coluna(conn, "lojas_dinamicas", coluna, tipo)


def _validar_template(nicho, dados, base):
    """Mescla/valida a edição do admin. Retorna (template, erro)."""
    template = copy.deepcopy(base)
    if not isinstance(dados, dict):
        return None, "template deve ser um objeto"
    if "nome" in dados:
        nome = str(dados["nome"] or "").strip()
        if not (2 <= len(nome) <= 120):
            return None, "nome do template deve ter 2–120 caracteres"
        template["nome"] = nome
    if "descricao" in dados:
        template["descricao"] = str(dados["descricao"] or "").strip()[:500]
    cores = dados.get("cores")
    if cores is not None:
        if not isinstance(cores, dict):
            return None, "cores deve ser um objeto {accent, canvas}"
        for campo in ("accent", "canvas"):
            if campo in cores:
                cor = str(cores[campo] or "").strip()
                if not COR_RE.match(cor):
                    return None, f"cor {campo} deve ser #RRGGBB"
                template["cores"][campo] = cor.lower()
    secoes = dados.get("secoes")
    if secoes is not None:
        if not isinstance(secoes, list):
            return None, "secoes deve ser uma lista"
        conhecidas = {s["id"]: s for s in template["secoes"]}
        novas = []
        vistos = set()
        for item in secoes:
            if not isinstance(item, dict):
                return None, "cada seção deve ser um objeto {id, ativo}"
            sid = str(item.get("id") or "").strip()
            if sid not in conhecidas:
                return None, f"seção desconhecida neste template: {sid}"
            if sid in vistos:
                return None, f"seção repetida: {sid}"
            vistos.add(sid)
            secao = dict(conhecidas[sid])
            if "ativo" in item:
                secao["ativo"] = bool(item["ativo"])
            novas.append(secao)
        # Seções não citadas continuam, no fim, como estavam: o admin
        # liga/desliga e reordena, nunca apaga estrutura do template.
        for secao in template["secoes"]:
            if secao["id"] not in vistos:
                novas.append(dict(secao))
        if not any(s["ativo"] for s in novas):
            return None, "pelo menos uma seção deve ficar ativa"
        template["secoes"] = novas
    return template, None


def obter_template(conn, nicho):
    """Template padrão vigente do nicho (override do admin ou padrão)."""
    padrao = copy.deepcopy(TEMPLATES_PADRAO[nicho])
    bruto = cfg.config_get(conn, _chave_config(nicho))
    if not bruto:
        return padrao
    try:
        salvo = json.loads(bruto)
    except (TypeError, ValueError):
        return padrao
    template, erro = _validar_template(nicho, salvo, padrao)
    if erro:
        return padrao
    template["versao"] = int(salvo.get("versao") or padrao["versao"])
    return template


def salvar_template(conn, nicho, dados):
    """Valida e grava a edição do admin; sobe a versão. (template, erro)"""
    atual = obter_template(conn, nicho)
    template, erro = _validar_template(nicho, dados, atual)
    if erro:
        return None, erro
    template["versao"] = int(atual["versao"]) + 1
    cfg.config_set(conn, _chave_config(nicho),
                   json.dumps(template, ensure_ascii=False))
    conn.commit()
    return template, None


def secoes_ativas(template):
    return [s["id"] for s in template["secoes"] if s["ativo"]]


def _get(row, chave, padrao=None):
    try:
        valor = row[chave]
    except Exception:
        return padrao
    return padrao if valor is None else valor


def aplicar_template(loja, row, template):
    """Reflete o template padrão numa loja serializada.

    Seções: sempre as do template vigente (estrutura padrão única).
    Cores: as do template para quem não escolheu cor própria — assim
    trocar a cor padrão no admin reflete nessas lojas na hora.
    """
    loja["logo_url"] = _get(row, "logo_url", "") or ""
    loja["banner_url"] = _get(row, "banner_url", "") or ""
    loja["descricao"] = _get(row, "descricao", "") or ""
    loja["endereco"] = _get(row, "endereco", "") or ""
    loja["horario"] = _get(row, "horario", "") or ""
    loja["demonstrativa"] = bool(_get(row, "demonstrativa", 0))
    loja["usa_template_padrao"] = bool(_get(row, "usa_template_padrao", 1))
    loja["cor_personalizada"] = bool(_get(row, "cor_personalizada", 0))
    if loja["usa_template_padrao"] and not loja["cor_personalizada"]:
        loja["cor"] = template["cores"]["accent"]
        loja["cor_accent"] = template["cores"]["accent"]
        loja["cor_canvas"] = template["cores"]["canvas"]
    loja["template"] = template
    loja["secoes_ativas"] = secoes_ativas(template)
    return loja


def _erro(msg, status=400, campo=None):
    corpo = {"erro": msg}
    if campo:
        corpo["campo"] = campo
    return jsonify(corpo), status


def register_template(app, get_db, database_identity):
    def conn():
        c = get_db()
        chave = database_identity()
        if chave not in _initialized_paths:
            # Tabelas mínimas para o seed funcionar mesmo se esta for a
            # primeira rota chamada (mesmas definições dos outros módulos).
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
                CREATE TABLE IF NOT EXISTS admin_acoes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    acao TEXT NOT NULL DEFAULT '',
                    alvo_tipo TEXT NOT NULL DEFAULT '',
                    alvo_id TEXT NOT NULL DEFAULT '',
                    motivo TEXT NOT NULL DEFAULT '',
                    detalhes TEXT NOT NULL DEFAULT '{}',
                    ip TEXT NOT NULL DEFAULT '',
                    criado_em TEXT NOT NULL DEFAULT ''
                );
                """
            )
            cfg.garantir_tabela_config(c)
            cfg.garantir_coluna(c, "lojas_dinamicas", "pin")
            garantir_colunas_loja(c)
            c.commit()
            _initialized_paths.add(chave)
        return c

    def exigir_admin():
        segredo = cfg.segredo_admin(conn())
        if not segredo:
            return _erro("sistema ainda não configurado: faça o primeiro "
                         "acesso em /setup", 503)
        cabecalho = request.headers.get("Authorization", "")
        if not cabecalho.startswith("Bearer "):
            return _erro("sessão admin ausente; faça login", 401)
        import jwt

        try:
            claims = jwt.decode(cabecalho[7:].strip(), segredo,
                                algorithms=["HS256"])
        except Exception:
            return _erro("sessão admin inválida ou expirada; faça login "
                         "de novo", 401)
        if claims.get("role") != ROLE_ADMIN:
            return _erro("sessão admin inválida ou expirada; faça login "
                         "de novo", 401)
        return None

    def auditar(c, acao, alvo_id, detalhes=None):
        try:
            c.execute(
                "INSERT INTO admin_acoes (acao,alvo_tipo,alvo_id,motivo,"
                "detalhes,ip,criado_em) VALUES (?,?,?,?,?,?,?)",
                (acao, "template", str(alvo_id or ""), "",
                 json.dumps(detalhes or {}, ensure_ascii=False),
                 request.headers.get("X-Forwarded-For", "")
                 .split(",")[0].strip() or (request.remote_addr or ""),
                 _agora()),
            )
        except Exception:
            pass  # auditoria nunca derruba a ação

    def _nicho_ou_erro(nicho):
        nicho = str(nicho or "").strip().lower()
        if nicho not in TEMPLATES_PADRAO:
            return None, _erro("nicho deve ser 'roupa' ou 'hamburgueria'",
                               400, "nicho")
        return nicho, None

    # -- público: o template que toda loja nova recebe ---------------------
    @app.get("/api/template/<nicho>")
    def template_publico(nicho):
        nicho, erro = _nicho_ou_erro(nicho)
        if erro:
            return erro
        return jsonify(template=obter_template(conn(), nicho))

    # -- admin: ver/trocar o template padrão -------------------------------
    @app.get("/api/admin/template/<nicho>")
    def admin_template_obter(nicho):
        erro = exigir_admin()
        if erro:
            return erro
        nicho, erro = _nicho_ou_erro(nicho)
        if erro:
            return erro
        return jsonify(template=obter_template(conn(), nicho))

    @app.put("/api/admin/template/<nicho>")
    def admin_template_salvar(nicho):
        erro = exigir_admin()
        if erro:
            return erro
        nicho, erro = _nicho_ou_erro(nicho)
        if erro:
            return erro
        body = request.get_json(silent=True) or {}
        c = conn()
        template, erro_msg = salvar_template(c, nicho, body)
        if erro_msg:
            return _erro(erro_msg, 400)
        auditar(c, "template_padrao_atualizado", nicho,
                {"versao": template["versao"]})
        c.commit()
        return jsonify(ok=True, template=template)

    # -- admin: loja de referência/demo (seed idempotente) ------------------
    def _referencia_dict(c, nicho):
        ref = REFERENCIAS[nicho]
        row = c.execute(
            "SELECT * FROM lojas_dinamicas WHERE slug=?", (ref["slug"],)
        ).fetchone()
        return {
            "nicho": nicho,
            "slug": ref["slug"],
            "nome": ref["nome"],
            "existe": row is not None,
            "demonstrativa": True,
            "url_loja": f"/{ref['slug']}",
            "url_cartao": f"/{ref['slug']}/cartao",
        }

    @app.get("/api/admin/lojas-referencia")
    def admin_referencias():
        erro = exigir_admin()
        if erro:
            return erro
        c = conn()
        return jsonify(referencias=[_referencia_dict(c, n)
                                    for n in ("roupa", "hamburgueria")])

    @app.post("/api/admin/lojas-referencia")
    def admin_criar_referencia():
        erro = exigir_admin()
        if erro:
            return erro
        body = request.get_json(silent=True) or {}
        nicho, erro = _nicho_ou_erro(body.get("nicho"))
        if erro:
            return erro
        c = conn()
        ref = REFERENCIAS[nicho]
        existente = c.execute(
            "SELECT slug FROM lojas_dinamicas WHERE slug=?", (ref["slug"],)
        ).fetchone()
        if existente:
            # Idempotente: já existe, não duplica nem apaga o que houver.
            return jsonify(ok=True, criada=False,
                           loja=_referencia_dict(c, nicho))
        template = obter_template(c, nicho)
        try:
            c.execute("BEGIN IMMEDIATE")
            c.execute(
                "INSERT INTO lojas_dinamicas (slug,nicho,nome,cidade,"
                "cor_accent,cor_canvas,whatsapp,instagram,premio,"
                "meta_selos,ativa,order_id,email_dono,senha_hash,"
                "criado_em,pin,logo_url,banner_url,descricao,endereco,"
                "horario,demonstrativa,usa_template_padrao,"
                "cor_personalizada) VALUES (?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,"
                "?,?,?,?,?,?,1,1,0)",
                (ref["slug"], nicho, ref["nome"], "Contagem/MG",
                 template["cores"]["accent"], template["cores"]["canvas"],
                 "5511999999999", "", template["premio_padrao"],
                 template["meta_selos_padrao"], "referencia-demo", "",
                 # Senha inutilizável: ninguém loga na loja de referência.
                 generate_password_hash(secrets.token_urlsafe(32)),
                 _agora(), cfg.gerar_pin(), "", "",
                 "Loja de demonstração do template padrão Layon Dev — "
                 "nome, cores e produtos de exemplo (DEMO).",
                 "", ""),
            )
            for ordem, (nome, preco, antigo, categoria, descricao,
                        tamanhos, cores) in enumerate(
                            PRODUTOS_REFERENCIA[nicho]):
                c.execute(
                    "INSERT INTO produtos_dinamicos (loja_slug,nome,preco,"
                    "preco_antigo,categoria,descricao,imagem_url,tamanhos,"
                    "cores,ordem) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (ref["slug"], nome, preco, antigo, categoria, descricao,
                     "", json.dumps(tamanhos), json.dumps(cores), ordem),
                )
            auditar(c, "loja_referencia_criada", ref["slug"],
                    {"nicho": nicho})
            c.commit()
        except Exception:
            c.rollback()
            raise
        return jsonify(ok=True, criada=True,
                       loja=_referencia_dict(c, nicho)), 201
