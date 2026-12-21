"""
Backend Admin Master — Layon Dev (visão geral da plataforma de lojas).

Painel geral do João sobre o self-service (selfservice.py): resumo da
operação, lista/detalhe das lojas, suspender/ativar loja, reemitir o
link de cadastro e liberar vaga dos 30 — tudo com auditoria em
`admin_acoes`. Não altera o fluxo do lojista: suspender usa a mesma
coluna `lojas_dinamicas.ativa` que a loja pública e o painel já
respeitam (suspensa = 404 na pública, 403 no login/sessão do painel).

Auth (nenhum segredo no código; sem env, todo /api/admin/* = 503):
  ADMIN_MASTER_USERNAME       usuário do login admin; se não definida,
                              o padrão é "DuJao22" (comparação sem
                              diferenciar maiúsculas/minúsculas)
  ADMIN_MASTER_PASSWORD       senha do admin em texto, definida pelo
                              João só no painel do Render; nunca é
                              logada nem devolvida — em memória ela é
                              convertida uma vez para hash werkzeug e
                              o login compara contra esse hash
  ADMIN_MASTER_PASSWORD_HASH  alternativa: hash werkzeug da senha
                              (gerar com getpass, ver README)
  ADMIN_MASTER_TOKEN          alternativa: token longo comparado em
                              tempo constante com o campo `senha`
                              (qualquer credencial de senha definida
                              que conferir entra, sempre com o usuário)
  ADMIN_MASTER_SECRET         segredo HS256 do JWT admin (preferido)
  PAINEL_SECRET               fallback do segredo: o JWT admin é assinado
                              com sha256("admin-master:" + PAINEL_SECRET),
                              chave derivada distinta da do painel do
                              lojista — token de lojista não valida aqui
                              (e a claim role=admin_master é exigida).
Login POST /api/admin/login {usuario, senha} -> JWT HS256 de 12h com
claim role=admin_master, rate limit 10/min por IP e erro genérico
(usuário errado e senha errada respondem igual).
"""
import hashlib
import hmac
import json
import os
import secrets
from datetime import timedelta

from flask import jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

import config_sistema as cfg
import template_loja as tpl
import database

from selfservice import (
    TOKEN_VALIDADE_DIAS,
    TOTAL_VAGAS,
    _agora,
    _agora_dt,
    _cardapio_url,
    _hash_token,
    _mascarar_email,
    _parse_dt,
    _rate_limit_ok,
    _serializar_loja,
    _serializar_produtos,
    _urls_loja,
    _vitrine_url,
)

SESSAO_ADMIN_HORAS = 12
ROLE_ADMIN = "admin_master"
USUARIO_ADMIN_PADRAO = "DuJao22"

_initialized_paths = set()


def _erro(msg, status=400, campo=None):
    corpo = {"erro": msg}
    if campo:
        corpo["campo"] = campo
    return jsonify(corpo), status


def _config_admin():
    """Config do login admin a partir das envs (dict).

    faltando lista só NOMES de env (nunca valores), para o 503 honesto.
    """
    usuario = (
        os.environ.get("ADMIN_USUARIO", "").strip()
        or os.environ.get("ADMIN_MASTER_USERNAME", "").strip()
        or USUARIO_ADMIN_PADRAO
    )
    # ADMIN_SENHA: senha do admin geral (2 das 4 variáveis do Render).
    senha_texto = (
        os.environ.get("ADMIN_SENHA", "")
        or os.environ.get("ADMIN_MASTER_PASSWORD", "").strip()
    )
    senha_hash = os.environ.get("ADMIN_MASTER_PASSWORD_HASH", "").strip()
    token = os.environ.get("ADMIN_MASTER_TOKEN", "").strip()
    segredo = os.environ.get("ADMIN_MASTER_SECRET", "").strip()
    if not segredo:
        painel = os.environ.get("PAINEL_SECRET", "").strip()
        if painel:
            # Chave derivada com separação de domínio: o JWT do lojista
            # (assinado com o PAINEL_SECRET cru) nunca valida no admin.
            segredo = hashlib.sha256(
                ("admin-master:" + painel).encode("utf-8")
            ).hexdigest()
    faltando = []
    if not senha_texto and not senha_hash and not token:
        faltando.append(
            "ADMIN_SENHA ou ADMIN_MASTER_PASSWORD_HASH"
            " ou ADMIN_MASTER_TOKEN"
        )
    if not segredo:
        faltando.append("ADMIN_MASTER_SECRET ou PAINEL_SECRET")
    return {
        "usuario": usuario,
        "senha_texto": senha_texto,
        "senha_hash": senha_hash,
        "token": token,
        "segredo": segredo,
        "faltando": faltando,
    }


# Hash em memória da senha em texto (ADMIN_MASTER_PASSWORD): gerado uma
# única vez por valor de env e reaproveitado nos logins seguintes, para
# a comparação ser sempre contra hash werkzeug. A chave do cache é o
# SHA-256 da senha (nunca a senha em claro como chave/valor logável) e
# só a entrada atual é mantida — trocar a env troca o hash.
_hash_senha_texto_cache = {}


def _hash_da_senha_texto(senha_texto):
    chave = hashlib.sha256(senha_texto.encode("utf-8")).hexdigest()
    if chave not in _hash_senha_texto_cache:
        _hash_senha_texto_cache.clear()
        _hash_senha_texto_cache[chave] = generate_password_hash(senha_texto)
    return _hash_senha_texto_cache[chave]


def _comparar_texto(a, b):
    # compare_digest com str só aceita ASCII; bytes aceitam qualquer
    # entrada do usuário sem levantar exceção.
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def _credenciais_admin_ok(usuario, senha, config):
    """Usuário + senha conferem? Erro genérico fora daqui.

    Usuário compara sem diferenciar maiúsculas/minúsculas. A senha é
    conferida contra todas as credenciais definidas (texto via hash em
    memória, hash da env, token) mesmo se o usuário estiver errado,
    para o tempo de resposta não entregar qual parte falhou.
    """
    if not senha:
        return False
    usuario_ok = _comparar_texto(
        (usuario or "").strip().casefold(), config["usuario"].casefold()
    )
    senha_ok = False
    if config["senha_texto"]:
        try:
            if check_password_hash(
                _hash_da_senha_texto(config["senha_texto"]), senha
            ):
                senha_ok = True
        except Exception:
            pass  # nunca logar a senha; cai para as outras credenciais
    if config["senha_hash"]:
        try:
            if check_password_hash(config["senha_hash"], senha):
                senha_ok = True
        except Exception:
            pass  # hash malformado na env: cai para o token/erro genérico
    if config["token"] and _comparar_texto(senha, config["token"]):
        senha_ok = True
    return usuario_ok and senha_ok


def _ip():
    return request.headers.get(
        "X-Forwarded-For", request.remote_addr or "?"
    ).split(",")[0].strip()


def _status_loja(row):
    return "ativa" if row["ativa"] else "suspensa"


def _status_token_row(row):
    if row is None:
        return "sem_token"
    if row["invalidado"]:
        return "invalido"
    if row["usado_em"]:
        return "usado"
    expira = _parse_dt(row["expira_em"])
    if expira is None or expira <= _agora_dt():
        return "expirado"
    return "valido"


# ---------------------------------------------------------------------------
# registro das rotas
# ---------------------------------------------------------------------------
def register_admin_master(app, get_db, database_identity):
    """Mesma assinatura de register_selfservice (app, db, identity)."""

    def conn():
        c = get_db()  # app.db() já cria cartoes/eventos
        chave = database_identity()
        if chave not in _initialized_paths:
            # CREATE IF NOT EXISTS idempotente. As tabelas do self-service
            # são repetidas aqui (mesmas definições de selfservice.py)
            # para o admin funcionar mesmo se for a primeira rota chamada
            # num banco novo; manter as definições em sincronia.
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
                CREATE TABLE IF NOT EXISTS admin_acoes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    acao TEXT NOT NULL,
                    alvo_tipo TEXT NOT NULL DEFAULT '',
                    alvo_id TEXT NOT NULL DEFAULT '',
                    motivo TEXT NOT NULL DEFAULT '',
                    detalhes TEXT NOT NULL DEFAULT '{}',
                    ip TEXT NOT NULL DEFAULT '',
                    criado_em TEXT NOT NULL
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

    def auditar(c, acao, alvo_tipo="", alvo_id="", motivo="", detalhes=None):
        """Grava a ação admin (dentro da transação do chamador).

        Nunca gravar token/senha em detalhes — só metadados da ação.
        """
        c.execute(
            "INSERT INTO admin_acoes (acao,alvo_tipo,alvo_id,motivo,detalhes,ip,criado_em)"
            " VALUES (?,?,?,?,?,?,?)",
            (acao, alvo_tipo, str(alvo_id or ""), str(motivo or "")[:500],
             json.dumps(detalhes or {}, ensure_ascii=False), _ip(), _agora()),
        )

    def _erro_nao_configurado():
        return jsonify(
            erro="sistema ainda não configurado — faça o /setup. Se o "
                 "banco já existe no Turso, ligue as variáveis TURSO_URL e "
                 "TURSO_TOKEN no Render (Environment) e faça o redeploy: o "
                 "sistema reconecta sozinho, sem apagar nada",
        ), 503

    def _erro_falha_amigavel(c=None):
        """Exceção inesperada vira erro claro em português (nunca 500
        genérico em HTML, que a tela mostra como 'algo deu errado')."""
        try:
            configurado = cfg.setup_concluido(c) if c is not None else False
        except Exception:
            configurado = False
        if not configurado:
            return _erro_nao_configurado()
        return jsonify(
            erro="não consegui concluir agora e nada foi alterado. "
                 "Confira se o banco está ligado (variáveis TURSO_URL e "
                 "TURSO_TOKEN no Render) e tente de novo",
        ), 500

    def exigir_admin():
        """Retorna None se autorizado, ou a resposta de erro (503/401)."""
        try:
            segredo = cfg.segredo_admin(conn())
        except Exception:
            # Banco inacessível (ex.: TURSO_URL errada ou nuvem fora
            # do ar): mensagem clara em vez de 500 genérico.
            return jsonify(
                erro="não consegui conectar no banco de dados; confira "
                     "as variáveis TURSO_URL e TURSO_TOKEN no Render e "
                     "faça o redeploy",
            ), 503
        if not segredo:
            return _erro_nao_configurado()
        cabecalho = request.headers.get("Authorization", "")
        if not cabecalho.startswith("Bearer "):
            return _erro("sessão admin ausente; faça login", 401)
        import jwt  # PyJWT já está no requirements

        try:
            claims = jwt.decode(
                cabecalho[7:].strip(), segredo, algorithms=["HS256"]
            )
        except Exception:
            return _erro("sessão admin inválida ou expirada; faça login de novo", 401)
        if claims.get("role") != ROLE_ADMIN:
            return _erro("sessão admin inválida ou expirada; faça login de novo", 401)
        return None

    def vagas_resumo(c):
        ocupadas = c.execute(
            "SELECT COUNT(*) n FROM pedidos_kiwify "
            "WHERE status='aprovado' AND vaga_numero IS NOT NULL"
        ).fetchone()["n"]
        livres = max(0, TOTAL_VAGAS - ocupadas)
        return {
            "total": TOTAL_VAGAS,
            "ocupadas": ocupadas,
            "livres": livres,
            "restantes": livres,
            "sem_mensalidade_disponivel": livres > 0,
        }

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

    # -- login --------------------------------------------------------------
    @app.post("/api/admin/login")
    def admin_login():
        if not _rate_limit_ok("admin-login", limite=10, janela=60):
            return _erro("muitas tentativas; aguarde um minuto", 429)
        body = request.get_json(silent=True) or {}
        usuario = str(body.get("usuario", "") or "")
        senha = str(body.get("senha", "") or "")
        try:
            c = conn()  # garante as tabelas (incl. admin_acoes) desde o login
            # Admin geral por env sobe configurado sozinho (sem /setup).
            cfg.garantir_configuracao(c)
            segredo = cfg.segredo_admin(c)
        except Exception:
            return jsonify(
                erro="não consegui conectar no banco de dados; confira "
                     "as variáveis TURSO_URL e TURSO_TOKEN no Render e "
                     "faça o redeploy",
            ), 503
        config = _config_admin()
        if not segredo:
            return _erro_nao_configurado()
        usuario_db, _hash_db = cfg.credenciais_admin(c)
        if usuario_db:
            # Sistema único: usuário/senha definidos no /setup.
            if not cfg.senha_admin_ok(c, usuario, senha):
                return _erro("credenciais inválidas", 401)
            usuario_final = usuario_db
        else:
            # Instalação antiga só com envs (compatibilidade/testes).
            if config["faltando"]:
                return _erro_nao_configurado()
            if not _credenciais_admin_ok(usuario, senha, config):
                return _erro("credenciais inválidas", 401)
            usuario_final = config["usuario"]
        import jwt

        expira = _agora_dt() + timedelta(hours=SESSAO_ADMIN_HORAS)
        jwt_token = jwt.encode(
            {"sub": ROLE_ADMIN, "role": ROLE_ADMIN,
             "usuario": usuario_final,
             "iat": int(_agora_dt().timestamp()),
             "exp": int(expira.timestamp())},
            segredo, algorithm="HS256",
        )
        return jsonify(
            ok=True, token=jwt_token, role=ROLE_ADMIN,
            usuario=usuario_final,
            expira_em=expira.isoformat(),
        )

    # -- resumo -------------------------------------------------------------
    @app.get("/api/admin/resumo")
    def admin_resumo():
        erro = exigir_admin()
        if erro:
            return erro
        c = conn()
        lojas_total = c.execute(
            "SELECT COUNT(*) n FROM lojas_dinamicas").fetchone()["n"]
        lojas_ativas = c.execute(
            "SELECT COUNT(*) n FROM lojas_dinamicas WHERE ativa=1"
        ).fetchone()["n"]

        tokens = {"pendentes": 0, "usados": 0, "expirados": 0,
                  "invalidados": 0, "total": 0}
        for row in c.execute("SELECT * FROM tokens_cadastro"):
            tokens["total"] += 1
            status = _status_token_row(row)
            if status == "valido":
                tokens["pendentes"] += 1
            elif status == "usado":
                tokens["usados"] += 1
            elif status == "expirado":
                tokens["expirados"] += 1
            else:
                tokens["invalidados"] += 1

        compras = {"aprovadas": 0, "reembolsos": 0, "chargebacks": 0,
                   "aguardando_pagamento": 0, "recusadas": 0, "total": 0}
        mapa_status = {
            "aprovado": "aprovadas",
            "reembolsado": "reembolsos",
            "chargeback": "chargebacks",
            "aguardando_pagamento": "aguardando_pagamento",
            "recusado": "recusadas",
        }
        for row in c.execute(
            "SELECT status, COUNT(*) n FROM pedidos_kiwify GROUP BY status"
        ):
            compras["total"] += row["n"]
            chave = mapa_status.get(row["status"])
            if chave:
                compras[chave] += row["n"]

        return jsonify(
            ok=True,
            lojas={
                "total": lojas_total,
                "ativas": lojas_ativas,
                "suspensas": lojas_total - lojas_ativas,
            },
            vagas=vagas_resumo(c),
            tokens=tokens,
            compras=compras,
            gerado_em=_agora(),
        )

    # -- lojas: lista -------------------------------------------------------
    @app.get("/api/admin/lojas")
    def admin_lojas():
        erro = exigir_admin()
        if erro:
            return erro
        busca = str(request.args.get("busca", "")).strip().lower()
        nicho = str(request.args.get("nicho", "")).strip().lower()
        status = str(request.args.get("status", "")).strip().lower()
        if nicho and nicho not in ("roupa", "hamburgueria"):
            return _erro("nicho deve ser 'roupa' ou 'hamburgueria'", 400, "nicho")
        status_ativa = {
            "": None, "todas": None, "todos": None,
            "ativa": 1, "ativo": 1, "ativas": 1,
            "suspensa": 0, "suspenso": 0, "suspensas": 0,
            "inativa": 0, "inativo": 0,
        }.get(status, "invalido")
        if status_ativa == "invalido":
            return _erro("status deve ser 'ativa' ou 'suspensa'", 400, "status")
        try:
            limite = max(1, min(500, int(request.args.get("limite", 100))))
            offset = max(0, int(request.args.get("offset", 0)))
        except (TypeError, ValueError):
            return _erro("limite/offset devem ser números", 400)

        condicoes, params = [], []
        if nicho:
            condicoes.append("l.nicho=?")
            params.append(nicho)
        if status_ativa is not None:
            condicoes.append("l.ativa=?")
            params.append(status_ativa)
        if busca:
            padrao = "%" + busca.replace("\\", "\\\\").replace(
                "%", "\\%").replace("_", "\\_") + "%"
            condicoes.append(
                "(LOWER(l.slug) LIKE ? ESCAPE '\\' OR LOWER(l.nome) LIKE ? ESCAPE '\\'"
                " OR LOWER(l.email_dono) LIKE ? ESCAPE '\\'"
                " OR LOWER(l.cidade) LIKE ? ESCAPE '\\')"
            )
            params.extend([padrao] * 4)
        onde = ("WHERE " + " AND ".join(condicoes)) if condicoes else ""

        c = conn()
        total = c.execute(
            f"SELECT COUNT(*) n FROM lojas_dinamicas l {onde}", params
        ).fetchone()["n"]
        rows = c.execute(
            "SELECT l.*, p.vaga_numero AS vaga_numero, p.apos_30 AS apos_30,"
            " p.status AS compra_status,"
            " (SELECT COUNT(*) FROM produtos_dinamicos pd"
            "  WHERE pd.loja_slug=l.slug) AS num_produtos"
            " FROM lojas_dinamicas l"
            " LEFT JOIN pedidos_kiwify p ON p.order_id=l.order_id"
            f" {onde} ORDER BY l.criado_em DESC, l.slug LIMIT ? OFFSET ?",
            (*params, limite, offset),
        ).fetchall()
        lojas = [{
            "slug": r["slug"],
            "nome": r["nome"],
            "nicho": r["nicho"],
            "cidade": r["cidade"],
            "status": _status_loja(r),
            "ativa": bool(r["ativa"]),
            "vaga": r["vaga_numero"],
            "vaga_numero": r["vaga_numero"],
            "apos_30": bool(r["apos_30"]) if r["apos_30"] is not None else None,
            "order_id": r["order_id"] or None,
            "compra_status": r["compra_status"],
            "admin_email_mascarado": _mascarar_email(r["email_dono"]),
            "email_mascarado": _mascarar_email(r["email_dono"]),
            "criada_em": r["criado_em"],
            "criado_em": r["criado_em"],
            "num_produtos": r["num_produtos"],
            "produtos_count": r["num_produtos"],
            "demonstrativa": bool(r["demonstrativa"])
            if "demonstrativa" in r.keys() and r["demonstrativa"] else False,
        } for r in rows]
        return jsonify(ok=True, total=total, limite=limite, offset=offset,
                       lojas=lojas)

    # -- lojas: detalhe -----------------------------------------------------
    def _detalhe_loja(c, slug):
        row = c.execute(
            "SELECT * FROM lojas_dinamicas WHERE slug=?", (slug,)
        ).fetchone()
        if row is None:
            return None
        produtos = _serializar_produtos(c, slug)
        loja = _serializar_loja(row, produtos,
                                template=tpl.obter_template(c, row["nicho"]))

        cartao = {
            "total_cartoes": c.execute(
                "SELECT COUNT(*) n FROM cartoes WHERE loja_slug=?", (slug,)
            ).fetchone()["n"],
            "selos_dados": c.execute(
                "SELECT COUNT(*) n FROM eventos e JOIN cartoes ct"
                " ON ct.codigo=e.codigo"
                " WHERE ct.loja_slug=? AND e.tipo='carimbo'", (slug,)
            ).fetchone()["n"],
            "premios_disponiveis": c.execute(
                "SELECT COUNT(*) n FROM cartoes"
                " WHERE loja_slug=? AND premio_disponivel=1", (slug,)
            ).fetchone()["n"],
            "premios_resgatados": c.execute(
                "SELECT COALESCE(SUM(resgates),0) n FROM cartoes"
                " WHERE loja_slug=?", (slug,)
            ).fetchone()["n"],
            "meta_selos": row["meta_selos"],
            "premio": row["premio"],
        }

        compra = None
        token_status = "sem_token"
        token_info = None
        if row["order_id"]:
            pedido = c.execute(
                "SELECT * FROM pedidos_kiwify WHERE order_id=?",
                (row["order_id"],),
            ).fetchone()
            if pedido is not None:
                compra = {
                    "order_id": pedido["order_id"],
                    "status": pedido["status"],
                    "vaga_numero": pedido["vaga_numero"],
                    "apos_30": bool(pedido["apos_30"]),
                    "email_mascarado": _mascarar_email(pedido["email"]),
                    "ultimo_evento": pedido["ultimo_evento"],
                    "criado_em": pedido["criado_em"],
                    "atualizado_em": pedido["atualizado_em"],
                }
            token_row = c.execute(
                "SELECT * FROM tokens_cadastro WHERE order_id=?"
                " ORDER BY criado_em DESC LIMIT 1", (row["order_id"],)
            ).fetchone()
            token_status = _status_token_row(token_row)
            if token_row is not None:
                token_info = {
                    "status": token_status,
                    "expira_em": token_row["expira_em"],
                    "usado_em": token_row["usado_em"],
                    "criado_em": token_row["criado_em"],
                }

        return {
            **loja,
            "status": _status_loja(row),
            "admin": {
                "email": row["email_dono"],
                "email_mascarado": _mascarar_email(row["email_dono"]),
            },
            "email_dono": row["email_dono"],
            "order_id": row["order_id"] or None,
            "vaga": compra["vaga_numero"] if compra else None,
            "vaga_numero": compra["vaga_numero"] if compra else None,
            "compra": compra,
            "token_status": token_status,
            "token": token_info,
            "cartao_resumo": cartao,
            "num_produtos": len(produtos),
            "pin": row["pin"] if "pin" in row.keys() else None,
            "urls": _urls_loja(slug, row["nicho"]),
        }

    @app.get("/api/admin/lojas/<slug>")
    def admin_loja_detalhe(slug):
        erro = exigir_admin()
        if erro:
            return erro
        detalhe = _detalhe_loja(conn(), slug.strip().lower())
        if detalhe is None:
            return _erro("loja não encontrada", 404)
        return jsonify(ok=True, loja=detalhe, **detalhe)

    # -- lojas: suspender / ativar ------------------------------------------
    def _alternar_loja(slug, ativa):
        erro = exigir_admin()
        if erro:
            return erro
        slug = slug.strip().lower()
        body = request.get_json(silent=True) or {}
        motivo = str(body.get("motivo", "") or "").strip()
        c = conn()
        try:
            c.execute("BEGIN IMMEDIATE")
            row = c.execute(
                "SELECT * FROM lojas_dinamicas WHERE slug=?", (slug,)
            ).fetchone()
            if row is None:
                c.rollback()
                return _erro("loja não encontrada", 404)
            ja_estava = bool(row["ativa"]) == ativa
            if not ja_estava:
                c.execute(
                    "UPDATE lojas_dinamicas SET ativa=? WHERE slug=?",
                    (1 if ativa else 0, slug),
                )
            auditar(
                c,
                "ativar_loja" if ativa else "suspender_loja",
                "loja", slug, motivo,
                {"ja_estava": ja_estava,
                 "status_anterior": _status_loja(row)},
            )
            c.commit()
        except Exception:
            try:
                c.rollback()
            except Exception:
                pass
            return _erro_falha_amigavel(c)
        return jsonify(
            ok=True, slug=slug, ativa=ativa,
            status="ativa" if ativa else "suspensa",
            ja_estava=ja_estava,
        )

    @app.post("/api/admin/lojas/<slug>/suspender")
    def admin_suspender_loja(slug):
        return _alternar_loja(slug, ativa=False)

    @app.post("/api/admin/lojas/<slug>/ativar")
    def admin_ativar_loja(slug):
        return _alternar_loja(slug, ativa=True)

    # -- compras: reemitir link de cadastro ---------------------------------
    def _reemitir_link(order_id=None):
        erro = exigir_admin()
        if erro:
            return erro
        body = request.get_json(silent=True) or {}
        order_id = str(order_id or body.get("order_id", "") or "").strip()
        email = str(body.get("email", "") or "").strip().lower()
        slug = str(body.get("slug", "") or "").strip().lower()
        motivo = str(body.get("motivo", "") or "").strip()

        c = conn()
        try:
            c.execute("BEGIN IMMEDIATE")
            pedido = None
            if order_id:
                pedido = c.execute(
                    "SELECT * FROM pedidos_kiwify WHERE order_id=?", (order_id,)
                ).fetchone()
            if pedido is None and slug:
                loja = c.execute(
                    "SELECT * FROM lojas_dinamicas WHERE slug=?", (slug,)
                ).fetchone()
                if loja is not None and loja["order_id"]:
                    pedido = c.execute(
                        "SELECT * FROM pedidos_kiwify WHERE order_id=?",
                        (loja["order_id"],),
                    ).fetchone()
                    order_id = loja["order_id"]
                    email = email or (loja["email_dono"] or "").lower()
            if pedido is None and email:
                pedido = c.execute(
                    "SELECT * FROM pedidos_kiwify WHERE LOWER(email)=?"
                    " ORDER BY (status='aprovado') DESC, criado_em DESC LIMIT 1",
                    (email,),
                ).fetchone()
                if pedido is not None:
                    order_id = pedido["order_id"]

            compra_manual = False
            if pedido is None:
                # Compra ainda não existe (webhook perdido/venda manual):
                # só cria com e-mail + motivo, ocupando vaga se houver.
                if not email:
                    c.rollback()
                    return _erro(
                        "compra não encontrada; informe o e-mail da compra"
                        " (e o motivo) para gerar o link manualmente", 404)
                if not motivo:
                    c.rollback()
                    return _erro(
                        "motivo é obrigatório para gerar link de compra"
                        " que ainda não existe no sistema", 400, "motivo")
                order_id = order_id or f"manual-{secrets.token_hex(6)}"
                vaga = menor_vaga_livre(c)
                c.execute(
                    "INSERT INTO pedidos_kiwify (order_id,email,status,"
                    "ultimo_evento,vaga_numero,apos_30,criado_em,atualizado_em)"
                    " VALUES (?,?, 'aprovado', 'admin_manual', ?, ?, ?, ?)",
                    (order_id, email, vaga, 0 if vaga else 1, _agora(), _agora()),
                )
                pedido = c.execute(
                    "SELECT * FROM pedidos_kiwify WHERE order_id=?", (order_id,)
                ).fetchone()
                compra_manual = True

            if pedido["status"] != "aprovado":
                c.rollback()
                return _erro(
                    f"compra com status '{pedido['status']}': link de cadastro"
                    " só é reemitido para compra aprovada", 409)
            loja_existente = c.execute(
                "SELECT slug FROM lojas_dinamicas WHERE order_id=?", (order_id,)
            ).fetchone()
            if loja_existente is not None:
                c.rollback()
                return _erro(
                    "esta compra já cadastrou a loja"
                    f" '{loja_existente['slug']}'; o acesso é pelo painel"
                    " do lojista, não por novo link de cadastro", 409)

            destino = email or (pedido["email"] or "").lower()
            # Invalida qualquer link anterior ainda não usado.
            c.execute(
                "UPDATE tokens_cadastro SET invalidado=1"
                " WHERE order_id=? AND usado_em IS NULL", (order_id,))
            token_claro = secrets.token_urlsafe(32)
            expira = _agora_dt() + timedelta(days=TOKEN_VALIDADE_DIAS)
            c.execute(
                "INSERT INTO tokens_cadastro (token_hash,order_id,email,"
                "expira_em,criado_em,token_cifrado) VALUES (?,?,?,?,?,?)",
                (_hash_token(token_claro), order_id, destino,
                 expira.isoformat(), _agora(),
                 cfg.cifrar_token(c, token_claro)),
            )
            links = {
                "vitrine": f"{_vitrine_url()}/ativar/{token_claro}",
                "cardapio": f"{_cardapio_url()}/ativar/{token_claro}",
            }
            outbox = False
            if destino:
                corpo = (
                    "Seu link de cadastro da loja Layon Dev foi reemitido "
                    f"(válido por {TOKEN_VALIDADE_DIAS} dias, um único cadastro;"
                    " o link anterior foi invalidado):\n\n"
                    f"Loja de roupas: {links['vitrine']}\n"
                    f"Hamburgueria: {links['cardapio']}\n\n"
                    "Separe nome da loja, cor, WhatsApp e os produtos/cardápio. "
                    "Ao concluir, sua loja entra no ar na hora."
                )
                c.execute(
                    "INSERT INTO outbox_emails (order_id,email,assunto,corpo,criado_em)"
                    " VALUES (?,?,?,?,?)",
                    (order_id, destino,
                     "Sua loja Layon Dev: novo link para montar e publicar",
                     corpo, _agora()),
                )
                outbox = True
            auditar(
                c, "reemitir_link", "compra", order_id, motivo,
                {"compra_manual_criada": compra_manual,
                 "vaga_numero": pedido["vaga_numero"],
                 "apos_30": bool(pedido["apos_30"]),
                 "email_mascarado": _mascarar_email(destino),
                 "outbox_registrado": outbox},
            )
            vaga_numero = pedido["vaga_numero"]
            apos_30 = bool(pedido["apos_30"])
            c.commit()
        except Exception:
            try:
                c.rollback()
            except Exception:
                pass
            return _erro_falha_amigavel(c)

        # O token em claro só aparece nesta resposta autenticada (e no
        # outbox, como no fluxo do webhook) para o João entregar o link
        # enquanto o e-mail transacional não existe. No banco, só o hash.
        return jsonify(
            ok=True, order_id=order_id,
            email_mascarado=_mascarar_email(destino),
            vaga_numero=vaga_numero, apos_30=apos_30,
            compra_manual_criada=compra_manual,
            token=token_claro, links=links,
            expira_em=expira.isoformat(),
            outbox_registrado=outbox,
            aviso=("e-mail ainda não é enviado de verdade: o link ficou no "
                   "outbox e nesta resposta para entrega manual"),
        )

    @app.post("/api/admin/compras/<order_id>/reemitir-link")
    def admin_reemitir_link(order_id):
        return _reemitir_link(order_id)

    @app.post("/api/admin/compras/reemitir-link")
    def admin_reemitir_link_sem_order():
        # Por e-mail/slug quando a compra ainda não existe no sistema.
        return _reemitir_link(None)

    # -- vagas: liberar ------------------------------------------------------
    @app.post("/api/admin/vagas/liberar")
    def admin_liberar_vaga():
        erro = exigir_admin()
        if erro:
            return erro
        body = request.get_json(silent=True) or {}
        motivo = str(body.get("motivo", "") or "").strip()
        if not motivo:
            return _erro("motivo é obrigatório para liberar vaga", 400, "motivo")
        order_id = str(body.get("order_id", "") or "").strip()
        vaga_bruta = body.get("vaga", body.get("vaga_numero"))
        vaga = None
        if vaga_bruta is not None and str(vaga_bruta).strip() != "":
            try:
                vaga = int(vaga_bruta)
            except (TypeError, ValueError):
                return _erro("vaga deve ser um número de 1 a 30", 400, "vaga")
            if not (1 <= vaga <= TOTAL_VAGAS):
                return _erro("vaga deve ser um número de 1 a 30", 400, "vaga")
        if not order_id and vaga is None:
            return _erro("informe 'vaga' ou 'order_id'", 400)
        suspender_loja = bool(body.get("suspender_loja"))
        invalidar_token = bool(body.get("invalidar_token"))

        c = conn()
        try:
            c.execute("BEGIN IMMEDIATE")
            if order_id:
                pedido = c.execute(
                    "SELECT * FROM pedidos_kiwify WHERE order_id=?", (order_id,)
                ).fetchone()
            else:
                pedido = c.execute(
                    "SELECT * FROM pedidos_kiwify"
                    " WHERE status='aprovado' AND vaga_numero=?", (vaga,)
                ).fetchone()
            if pedido is None:
                c.rollback()
                return _erro(
                    "compra não encontrada: nenhuma compra ocupa essa "
                    "vaga dos 30 (confira o número da vaga ou o "
                    "order_id)", 404)
            if pedido["status"] != "aprovado" or pedido["vaga_numero"] is None:
                c.rollback()
                return _erro(
                    "esta compra não ocupa vaga dos 30"
                    f" (status '{pedido['status']}')", 409)
            if vaga is not None and pedido["vaga_numero"] != vaga:
                c.rollback()
                return _erro(
                    "vaga informada não é a vaga desta compra", 409, "vaga")

            vaga_liberada = pedido["vaga_numero"]
            order_id = pedido["order_id"]
            c.execute(
                "UPDATE pedidos_kiwify SET vaga_numero=NULL, apos_30=1,"
                " atualizado_em=? WHERE order_id=?", (_agora(), order_id))
            loja_suspensa = False
            if suspender_loja:
                cursor = c.execute(
                    "UPDATE lojas_dinamicas SET ativa=0"
                    " WHERE order_id=? AND ativa=1", (order_id,))
                loja_suspensa = bool(cursor.rowcount)
            token_invalidado = False
            if invalidar_token:
                cursor = c.execute(
                    "UPDATE tokens_cadastro SET invalidado=1"
                    " WHERE order_id=? AND usado_em IS NULL AND invalidado=0",
                    (order_id,))
                token_invalidado = bool(cursor.rowcount)
            auditar(
                c, "liberar_vaga", "compra", order_id, motivo,
                {"vaga_liberada": vaga_liberada,
                 "suspender_loja": suspender_loja,
                 "loja_suspensa": loja_suspensa,
                 "invalidar_token": invalidar_token,
                 "token_invalidado": token_invalidado},
            )
            resumo_vagas = vagas_resumo(c)
            c.commit()
        except Exception:
            try:
                c.rollback()
            except Exception:
                pass
            return _erro_falha_amigavel(c)
        return jsonify(
            ok=True, order_id=order_id, vaga_liberada=vaga_liberada,
            loja_suspensa=loja_suspensa, token_invalidado=token_invalidado,
            vagas=resumo_vagas,
        )

    # -- auditoria -----------------------------------------------------------
    @app.get("/api/admin/acoes")
    def admin_acoes():
        erro = exigir_admin()
        if erro:
            return erro
        try:
            limite = max(1, min(500, int(request.args.get("limite", 100))))
        except (TypeError, ValueError):
            return _erro("limite deve ser um número", 400)
        rows = conn().execute(
            "SELECT * FROM admin_acoes ORDER BY id DESC LIMIT ?", (limite,)
        ).fetchall()
        acoes = []
        for r in rows:
            try:
                detalhes = json.loads(r["detalhes"] or "{}")
            except (TypeError, ValueError):
                detalhes = {}
            acoes.append({
                "id": r["id"], "acao": r["acao"],
                "alvo_tipo": r["alvo_tipo"], "alvo_id": r["alvo_id"],
                "motivo": r["motivo"], "detalhes": detalhes,
                "ip": r["ip"], "criado_em": r["criado_em"],
            })
        return jsonify(ok=True, total=len(acoes), acoes=acoes)

    # -- PIN da loja: regenerar ---------------------------------------------
    @app.post("/api/admin/lojas/<slug>/pin/regenerar")
    def admin_regenerar_pin(slug):
        erro = exigir_admin()
        if erro:
            return erro
        slug = slug.strip().lower()
        c = conn()
        row = c.execute(
            "SELECT slug FROM lojas_dinamicas WHERE slug=?", (slug,)
        ).fetchone()
        if row is None:
            return _erro("loja não encontrada", 404)
        novo_pin = cfg.gerar_pin()
        try:
            c.execute("BEGIN IMMEDIATE")
            c.execute("UPDATE lojas_dinamicas SET pin=? WHERE slug=?",
                      (novo_pin, slug))
            auditar(c, "regenerar_pin", "loja", slug, "", {})
            c.commit()
        except Exception:
            try:
                c.rollback()
            except Exception:
                pass
            return _erro_falha_amigavel(c)
        return jsonify(ok=True, slug=slug, pin=novo_pin)

    # -- links de cadastro (dentro do sistema) -------------------------------
    @app.get("/api/admin/links-cadastro")
    def admin_links_cadastro():
        erro = exigir_admin()
        if erro:
            return erro
        c = conn()
        base = request.host_url.rstrip("/")
        rows = c.execute(
            "SELECT t.*, p.status AS compra_status, p.vaga_numero "
            "FROM tokens_cadastro t "
            "LEFT JOIN pedidos_kiwify p ON p.order_id=t.order_id "
            "ORDER BY t.criado_em DESC LIMIT 100"
        ).fetchall()
        links = []
        for r in rows:
            status = _status_token_row(r)
            token = (cfg.decifrar_token(c, r["token_cifrado"])
                     if status == "valido" else None)
            links.append({
                "order_id": r["order_id"],
                "email": r["email"],
                "email_mascarado": _mascarar_email(r["email"]),
                "compra_status": r["compra_status"],
                "vaga_numero": r["vaga_numero"],
                "status": status,
                "expira_em": r["expira_em"],
                "usado_em": r["usado_em"],
                "criado_em": r["criado_em"],
                "url_cadastro": f"{base}/ativar/{token}" if token else None,
            })
        return jsonify(ok=True, total=len(links), links=links)

    @app.post("/api/admin/links-cadastro")
    def admin_gerar_link_manual():
        """Link de cadastro manual (ex.: cliente pagou por fora)."""
        return _reemitir_link(None)

    # -- configurações do sistema --------------------------------------------
    @app.get("/api/admin/configuracoes")
    def admin_configuracoes():
        erro = exigir_admin()
        if erro:
            return erro
        c = conn()
        usuario_db, _ = cfg.credenciais_admin(c)
        return jsonify(
            ok=True,
            usuario=usuario_db or _config_admin()["usuario"],
            banco=database.backend_name(),
            banco_por_env=database.banco_ligado_por_env(),
            connection_string_definida=bool(
                database.banco_ligado_por_env()
                or cfg.config_get(c, cfg.K_CONNECTION_STRING)
                or database._cs_do_bootstrap()),
            checkout_url=cfg.checkout_url(c),
            webhook_url=f"{request.host_url.rstrip('/')}/api/webhooks/kiwify",
            webhook_token=cfg.webhook_token(c),
            setup_em=cfg.config_get(c, cfg.K_SETUP_EM),
        )

    @app.put("/api/admin/configuracoes")
    def admin_configuracoes_put():
        erro = exigir_admin()
        if erro:
            return erro
        body = request.get_json(silent=True) or {}
        c = conn()
        resposta = {"ok": True}
        try:
            c.execute("BEGIN IMMEDIATE")
            if body.get("regenerar_webhook_token"):
                novo = secrets.token_urlsafe(48)
                cfg.config_set(c, cfg.K_WEBHOOK_TOKEN, novo)
                resposta["webhook_token"] = novo
                auditar(c, "regenerar_webhook_token", "config", "", "", {})
            if body.get("nova_senha"):
                nova = str(body["nova_senha"])
                if len(nova) < 8:
                    c.rollback()
                    return _erro("nova senha deve ter pelo menos 8 caracteres",
                                 400, "nova_senha")
                usuario_db, _ = cfg.credenciais_admin(c)
                if usuario_db and not cfg.senha_admin_ok(
                        c, usuario_db, str(body.get("senha_atual", ""))):
                    c.rollback()
                    return _erro("senha atual incorreta", 401)
                cfg.config_set(c, cfg.K_SENHA_HASH,
                               generate_password_hash(nova))
                auditar(c, "trocar_senha_admin", "config", "", "", {})
            if body.get("usuario"):
                novo_usuario = str(body["usuario"]).strip()
                if not (3 <= len(novo_usuario) <= 40):
                    c.rollback()
                    return _erro("usuário deve ter de 3 a 40 caracteres",
                                 400, "usuario")
                cfg.config_set(c, cfg.K_USUARIO, novo_usuario)
                resposta["usuario"] = novo_usuario
                auditar(c, "trocar_usuario_admin", "config", "", "", {})
            if body.get("checkout_url"):
                cfg.config_set(c, cfg.K_CHECKOUT_URL,
                               str(body["checkout_url"]).strip())
            c.commit()
        except Exception:
            try:
                c.rollback()
            except Exception:
                pass
            return _erro_falha_amigavel(c)
        if body.get("connection_string") is not None and str(
                body.get("connection_string")).strip():
            cs = database.normalizar_connection_string(
                str(body["connection_string"]),
                str(body.get("banco_token", "")))
            try:
                nuvem = database.connect_cloud(cs)
                cfg.garantir_tabela_config(nuvem)
                nuvem.close()
            except Exception:
                return _erro(
                    "não consegui conectar no banco com esses dados; "
                    "confira a URL e o token", 400, "connection_string")
            import os as _os
            database.salvar_pointer_cloud(
                cs, _os.environ.get("DATABASE_PATH") or None)
            resposta["banco"] = database.detectar_backend(cs)
            resposta["aviso_banco"] = (
                "Connection string salva. Os dados atuais não são "
                "copiados automaticamente para o novo banco.")
        return jsonify(resposta)
