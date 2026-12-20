"""
Testes do backend self-service (webhook Kiwify -> token -> loja -> painel)
+ regressão do cartão fidelidade antigo.

Rodar:  python -m unittest test_selfservice -v
Usa Flask test_client, SQLite temporário novo por teste e envs de teste.
Nenhum e-mail real é enviado (outbox) e nada toca a Kiwify.
"""
import hashlib
import hmac
import json
import os
import sqlite3
import sys
import tempfile
import types
import unittest
from unittest import mock

# Envs ANTES de importar o app.
_TMP = tempfile.mkdtemp(prefix="fidelidade-test-")
os.environ["DATABASE_PATH"] = os.path.join(_TMP, "inicial.db")
os.environ["KIWIFY_WEBHOOK_TOKEN"] = "token-webhook-de-teste"
os.environ["KIWIFY_WEBHOOK_DEBUG_TOKEN"] = "1"  # só teste: token na resposta
os.environ["PAINEL_SECRET"] = "segredo-painel-de-teste-com-mais-de-32-bytes"
os.environ["LOJA_PIN"] = "1234"
# Testes rodam SEMPRE no fallback local: nunca tocar o SQLite Cloud real.
# O teste de seleção define uma env fictícia temporária com driver mockado.
os.environ.pop("SQLITE_CLOUD_CONNECTION_STRING", None)

import database  # noqa: E402
import selfservice  # noqa: E402
from app import app  # noqa: E402

WEBHOOK_TOKEN = os.environ["KIWIFY_WEBHOOK_TOKEN"]


def assinar(corpo_bytes, chave=WEBHOOK_TOKEN):
    return hmac.new(chave.encode(), corpo_bytes, hashlib.sha1).hexdigest()


class SelfServiceTest(unittest.TestCase):
    def setUp(self):
        # Banco novo por teste (app lê DATABASE_PATH dinamicamente).
        fd, caminho = tempfile.mkstemp(prefix="fidelidade-", suffix=".db", dir=_TMP)
        os.close(fd)
        os.unlink(caminho)
        os.environ["DATABASE_PATH"] = caminho
        self.db_path = caminho
        selfservice._rate_limits.clear()
        self.client = app.test_client()
        self._seq = 0

    # -- helpers ------------------------------------------------------------
    def webhook(self, evento, order_id=None, email="dona@loja.com.br",
                status=None, chave=WEBHOOK_TOKEN, assinatura=None):
        self._seq += 1
        payload = {
            "webhook_event_type": evento,
            "order_id": order_id or f"pedido-{self._seq}",
            "order_status": status or "",
            "Customer": {"email": email, "full_name": "Dona da Loja"},
        }
        corpo = json.dumps(payload).encode()
        sig = assinatura if assinatura is not None else assinar(corpo, chave)
        return self.client.post(
            f"/api/webhooks/kiwify?signature={sig}",
            data=corpo, content_type="application/json",
        )

    def aprovar(self, order_id=None, email="dona@loja.com.br"):
        resp = self.webhook("order_approved", order_id=order_id,
                            email=email, status="paid")
        self.assertEqual(resp.status_code, 200, resp.get_json())
        return resp

    def token_aprovado(self, order_id=None, email="dona@loja.com.br"):
        dados = self.aprovar(order_id=order_id, email=email).get_json()
        self.assertIn("token_debug", dados)
        return dados["token_debug"], dados

    def corpo_cadastro(self, **extra):
        corpo = {
            "nicho": "roupa",
            "nome": "Boutique da Dona",
            "slug": "boutique-da-dona",
            "cidade": "Contagem",
            "cor": "#7c3aed",
            "whatsapp": "(31) 99999-1234",
            "instagram": "@boutique.dadona",
            "premio": "10% de desconto",
            "meta_selos": 8,
            "senha": "senha-forte-123",
            "produtos": [
                {"nome": "Vestido Floral", "preco": 89.9, "preco_antigo": 129.9,
                 "categoria": "Vestidos", "descricao": "Leve e fresco",
                 "imagem_url": "https://exemplo.com/vestido.jpg",
                 "tamanhos": ["P", "M", "G"], "cores": ["azul", "rosa"]},
                {"nome": "Blusa Básica", "preco": "39,90", "categoria": "Blusas"},
            ],
        }
        corpo.update(extra)
        return corpo

    def cadastrar(self, token, **extra):
        return self.client.post(
            f"/api/ativar/{token}/concluir", json=self.corpo_cadastro(**extra)
        )

    def sql(self, consulta, params=()):
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        try:
            linhas = conn.execute(consulta, params).fetchall()
            conn.commit()
            return linhas
        finally:
            conn.close()

    # -- webhook ------------------------------------------------------------
    def test_webhook_assinatura_invalida_401(self):
        resp = self.webhook("order_approved", assinatura="0" * 40)
        self.assertEqual(resp.status_code, 401)
        resp = self.webhook("order_approved", chave="chave-errada")
        self.assertEqual(resp.status_code, 401)
        self.assertEqual(self.client.get("/api/vagas").get_json()["ocupadas"], 0)

    def test_webhook_sem_env_503_honesto(self):
        guardado = os.environ.pop("KIWIFY_WEBHOOK_TOKEN")
        try:
            resp = self.webhook("order_approved")
            self.assertEqual(resp.status_code, 503)
        finally:
            os.environ["KIWIFY_WEBHOOK_TOKEN"] = guardado

    def test_webhook_valido_cria_token_e_vaga(self):
        token, dados = self.token_aprovado(order_id="ped-1")
        self.assertEqual(dados["status"], "aprovado")
        self.assertEqual(dados["vaga_numero"], 1)
        self.assertFalse(dados["apos_30"])
        # Só o hash fica no banco; token em claro não aparece.
        linhas = self.sql("SELECT token_hash, email FROM tokens_cadastro")
        self.assertEqual(len(linhas), 1)
        self.assertNotEqual(linhas[0]["token_hash"], token)
        self.assertEqual(
            linhas[0]["token_hash"], hashlib.sha256(token.encode()).hexdigest()
        )
        # Outbox (sem envio real) com link /ativar/ nos dois domínios.
        outbox = self.sql("SELECT email, corpo, enviado_em FROM outbox_emails")
        self.assertEqual(len(outbox), 1)
        self.assertEqual(outbox[0]["email"], "dona@loja.com.br")
        self.assertIn(f"/ativar/{token}", outbox[0]["corpo"])
        self.assertIn("layon-vitrine-roupas-demo.vercel.app", outbox[0]["corpo"])
        self.assertIn("layon-cardapio-digital-demo.vercel.app", outbox[0]["corpo"])
        self.assertIsNone(outbox[0]["enviado_em"])
        vagas = self.client.get("/api/vagas").get_json()
        self.assertEqual(vagas, {"ocupadas": 1, "total": 30, "restantes": 29,
                                 "sem_mensalidade_disponivel": True})

    def test_webhook_sem_debug_nao_vaza_token(self):
        os.environ["KIWIFY_WEBHOOK_DEBUG_TOKEN"] = "0"
        try:
            dados = self.aprovar(order_id="ped-sem-debug").get_json()
            self.assertNotIn("token_debug", dados)
        finally:
            os.environ["KIWIFY_WEBHOOK_DEBUG_TOKEN"] = "1"

    def test_webhook_duplicado_idempotente(self):
        self.aprovar(order_id="ped-dup")
        resp = self.webhook("order_approved", order_id="ped-dup", status="paid")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()["duplicado"])
        self.assertEqual(len(self.sql("SELECT * FROM pedidos_kiwify")), 1)
        self.assertEqual(len(self.sql("SELECT * FROM tokens_cadastro")), 1)
        self.assertEqual(len(self.sql("SELECT * FROM outbox_emails")), 1)
        self.assertEqual(self.client.get("/api/vagas").get_json()["ocupadas"], 1)

    def test_pix_e_boleto_nao_liberam(self):
        for evento in ("pix_created", "billet_created"):
            resp = self.webhook(evento, order_id=f"ped-{evento}",
                                status="waiting_payment")
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.get_json()["status"], "aguardando_pagamento")
            self.assertIsNone(resp.get_json()["vaga_numero"])
        self.assertEqual(len(self.sql("SELECT * FROM tokens_cadastro")), 0)
        self.assertEqual(self.client.get("/api/vagas").get_json()["ocupadas"], 0)
        # Pix gerado -> depois aprovado no mesmo pedido: libera uma vez só.
        token, dados = self.token_aprovado(order_id="ped-pix_created")
        self.assertEqual(dados["vaga_numero"], 1)
        self.assertTrue(token)

    def test_apos_30_sem_vaga_mas_com_token(self):
        self.client.get("/api/vagas")  # garante tabelas
        conn = sqlite3.connect(self.db_path)
        for i in range(1, 31):
            conn.execute(
                "INSERT INTO pedidos_kiwify (order_id,email,status,vaga_numero,criado_em,atualizado_em)"
                " VALUES (?,?, 'aprovado', ?, '2026-12-20', '2026-12-20')",
                (f"antigo-{i}", "a@b.com", i),
            )
        conn.commit()
        conn.close()
        token, dados = self.token_aprovado(order_id="ped-31")
        self.assertIsNone(dados["vaga_numero"])
        self.assertTrue(dados["apos_30"])
        self.assertTrue(token)
        vagas = self.client.get("/api/vagas").get_json()
        self.assertEqual(vagas["ocupadas"], 31)
        self.assertFalse(vagas["sem_mensalidade_disponivel"])

    # -- ativação -----------------------------------------------------------
    def test_token_status(self):
        token, _ = self.token_aprovado()
        dados = self.client.get(f"/api/ativar/{token}").get_json()
        self.assertEqual(dados["status"], "valido")
        self.assertEqual(dados["email_mascarado"], "d***@loja.com.br")
        self.assertTrue(dados["expira_em"])
        dados = self.client.get("/api/ativar/token-que-nao-existe").get_json()
        self.assertEqual(dados["status"], "invalido")

    def test_concluir_cadastro_roupa_completo(self):
        token, _ = self.token_aprovado()
        resp = self.cadastrar(token)
        self.assertEqual(resp.status_code, 201, resp.get_json())
        dados = resp.get_json()
        self.assertEqual(dados["slug"], "boutique-da-dona")
        self.assertIn("/boutique-da-dona", dados["urls"]["vitrine"])
        self.assertIsNone(dados["urls"]["cardapio"])
        self.assertTrue(dados["url_cartao"].endswith("/boutique-da-dona/cartao"))
        # Token queimado.
        self.assertEqual(
            self.client.get(f"/api/ativar/{token}").get_json()["status"], "usado"
        )
        # Loja pública com produtos mapeáveis e whatsapp normalizado.
        loja = self.client.get("/api/lojas-dinamicas/boutique-da-dona")
        self.assertEqual(loja.status_code, 200)
        loja = loja.get_json()
        self.assertEqual(loja["nome"], "Boutique da Dona")
        self.assertEqual(loja["whatsapp"], "5531999991234")
        self.assertEqual(loja["instagram"], "boutique.dadona")
        self.assertEqual(len(loja["produtos"]), 2)
        self.assertEqual(loja["produtos"][0]["tamanhos"], ["P", "M", "G"])
        self.assertEqual(loja["produtos"][1]["preco"], 39.90)

    def test_concluir_cadastro_hamburgueria(self):
        token, _ = self.token_aprovado(email="chef@burger.com.br")
        resp = self.cadastrar(
            token, nicho="hamburgueria", nome="Burger do Chef",
            slug="burger-do-chef", cor="#f97316",
            produtos=[{"nome": "Smash Duplo", "preco": 32.9,
                       "categoria": "Burgers", "descricao": "2 blends"}],
        )
        self.assertEqual(resp.status_code, 201, resp.get_json())
        dados = resp.get_json()
        self.assertIn("layon-cardapio-digital-demo.vercel.app/burger-do-chef",
                      dados["urls"]["cardapio"])
        self.assertIsNone(dados["urls"]["vitrine"])
        loja = self.client.get("/api/lojas-dinamicas/burger-do-chef").get_json()
        self.assertEqual(loja["nicho"], "hamburgueria")
        self.assertEqual(loja["produtos"][0]["nome"], "Smash Duplo")

    def test_token_reusado_falha(self):
        token, _ = self.token_aprovado()
        self.assertEqual(self.cadastrar(token).status_code, 201)
        resp = self.cadastrar(token, slug="outra-loja")
        self.assertEqual(resp.status_code, 409)
        self.assertEqual(len(self.sql("SELECT * FROM lojas_dinamicas")), 1)

    def test_token_expirado_falha(self):
        token, _ = self.token_aprovado()
        self.sql("UPDATE tokens_cadastro SET expira_em='2020-01-01T00:00:00+00:00'")
        self.assertEqual(
            self.client.get(f"/api/ativar/{token}").get_json()["status"], "expirado"
        )
        self.assertEqual(self.cadastrar(token).status_code, 410)

    def test_slug_repetido_409(self):
        token1, _ = self.token_aprovado(order_id="ped-a")
        self.assertEqual(self.cadastrar(token1).status_code, 201)
        token2, _ = self.token_aprovado(order_id="ped-b", email="outra@loja.com.br")
        resp = self.cadastrar(token2)  # mesmo slug
        self.assertEqual(resp.status_code, 409)
        # Token não foi queimado pela tentativa recusada.
        self.assertEqual(
            self.client.get(f"/api/ativar/{token2}").get_json()["status"], "valido"
        )

    def test_slug_invalido_e_bloqueado(self):
        token, _ = self.token_aprovado()
        for slug in ("Loja Nova!", "ab", "ativar", "painel", "api", "cartao",
                     "atelie-demo", "-comeca-hifen"):
            resp = self.cadastrar(token, slug=slug)
            self.assertEqual(resp.status_code, 400, slug)
        self.assertEqual(
            self.client.get(f"/api/ativar/{token}").get_json()["status"], "valido"
        )

    def test_validacoes_cadastro(self):
        token, _ = self.token_aprovado()
        casos = [
            {"nicho": "padaria"},
            {"whatsapp": "123"},
            {"cor": "roxo"},
            {"senha": "curta"},
            {"meta_selos": 31},
            {"produtos": []},
            {"produtos": [{"nome": "X", "preco": 0}]},
            {"produtos": [{"nome": "X", "preco": 10,
                           "imagem_url": "javascript:alert(1)"}]},
        ]
        for extra in casos:
            resp = self.cadastrar(token, **extra)
            self.assertEqual(resp.status_code, 400, extra)

    def test_cor_extrema_e_ajustada(self):
        token, _ = self.token_aprovado()
        resp = self.cadastrar(token, cor="#000000")
        self.assertEqual(resp.status_code, 201, resp.get_json())
        dados = resp.get_json()
        self.assertTrue(dados["cor_ajustada"])
        self.assertNotEqual(dados["cor_accent"], "#000000")
        self.assertRegex(dados["cor_canvas"], r"^#[0-9a-f]{6}$")

    def test_loja_inexistente_404(self):
        resp = self.client.get("/api/lojas-dinamicas/nao-existe")
        self.assertEqual(resp.status_code, 404)
        self.assertIn("indisponível", resp.get_json()["erro"])

    # -- painel -------------------------------------------------------------
    def _loja_cadastrada(self):
        token, _ = self.token_aprovado()
        self.assertEqual(self.cadastrar(token).status_code, 201)

    def _login(self, senha="senha-forte-123"):
        return self.client.post("/api/painel/login", json={
            "slug": "boutique-da-dona", "email": "dona@loja.com.br",
            "senha": senha,
        })

    def test_login_e_edicao(self):
        self._loja_cadastrada()
        self.assertEqual(self._login(senha="errada-123").status_code, 401)
        resp = self._login()
        self.assertEqual(resp.status_code, 200, resp.get_json())
        jwt_token = resp.get_json()["token"]
        headers = {"Authorization": f"Bearer {jwt_token}"}

        loja = self.client.get("/api/painel/loja", headers=headers)
        self.assertEqual(loja.status_code, 200)
        self.assertEqual(loja.get_json()["email_dono"], "dona@loja.com.br")

        resp = self.client.put("/api/painel/loja", headers=headers, json={
            "nome": "Boutique Renomeada", "cor": "#16a34a",
            "premio": "Blusa grátis", "meta_selos": 10,
            "produtos": [{"nome": "Saia Midi", "preco": 59.9,
                          "categoria": "Saias", "tamanhos": ["M"]}],
        })
        self.assertEqual(resp.status_code, 200, resp.get_json())
        publica = self.client.get("/api/lojas-dinamicas/boutique-da-dona").get_json()
        self.assertEqual(publica["nome"], "Boutique Renomeada")
        self.assertEqual(publica["meta_selos"], 10)
        self.assertEqual([p["nome"] for p in publica["produtos"]], ["Saia Midi"])

    def test_painel_sem_token_401(self):
        self._loja_cadastrada()
        self.assertEqual(self.client.get("/api/painel/loja").status_code, 401)
        self.assertEqual(
            self.client.put("/api/painel/loja", json={"nome": "X"}).status_code, 401
        )
        self.assertEqual(
            self.client.get("/api/painel/loja",
                            headers={"Authorization": "Bearer lixo"}).status_code,
            401,
        )

    # -- reembolso / chargeback ---------------------------------------------
    def test_reembolso_desativa_loja_e_libera_vaga(self):
        token, _ = self.token_aprovado(order_id="ped-reembolso")
        self.assertEqual(self.cadastrar(token).status_code, 201)
        self.assertEqual(self.client.get("/api/vagas").get_json()["ocupadas"], 1)

        resp = self.webhook("order_refunded", order_id="ped-reembolso",
                            status="refunded")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.get_json()["status"], "reembolsado")
        self.assertIsNone(resp.get_json()["vaga_numero"])
        self.assertEqual(self.client.get("/api/vagas").get_json()["ocupadas"], 0)
        self.assertEqual(
            self.client.get("/api/lojas-dinamicas/boutique-da-dona").status_code, 404
        )
        # Login do painel também é barrado.
        self.assertEqual(self._login().status_code, 403)
        # Vaga liberada é reaproveitada pela próxima compra.
        _, dados = self.token_aprovado(order_id="ped-novo", email="novo@loja.com.br")
        self.assertEqual(dados["vaga_numero"], 1)

    def test_chargeback_invalida_token_nao_usado(self):
        token, _ = self.token_aprovado(order_id="ped-cb")
        resp = self.webhook("chargeback", order_id="ped-cb", status="chargedback")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.get_json()["status"], "chargeback")
        self.assertEqual(
            self.client.get(f"/api/ativar/{token}").get_json()["status"], "invalido"
        )
        self.assertEqual(self.cadastrar(token).status_code, 404)
        self.assertEqual(self.client.get("/api/vagas").get_json()["ocupadas"], 0)

    # -- regressão: cartão fidelidade antigo --------------------------------
    def test_cartao_fidelidade_antigo_continua(self):
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertTrue(health.get_json()["ok"])

        resp = self.client.post("/api/cartoes", json={
            "loja_slug": "boutique-da-dona", "loja_nome": "Boutique da Dona",
            "nome": "Maria", "whatsapp": "31988887777", "meta": 8,
            "premio": "10% de desconto",
        })
        self.assertEqual(resp.status_code, 201, resp.get_json())
        codigo = resp.get_json()["codigo"]
        resp = self.client.post(f"/api/cartoes/{codigo}/carimbo",
                                json={"pin": "1234"})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.get_json()["selos"], 1)
        resumo = self.client.get("/api/lojas/boutique-da-dona/resumo").get_json()
        self.assertEqual(resumo["total_cartoes"], 1)

    def test_cors_permite_authorization_e_put(self):
        resp = self.client.options(
            "/api/painel/loja",
            headers={"Origin": "https://layon-vitrine-roupas-demo.vercel.app"},
        )
        self.assertIn(resp.status_code, (200, 204))  # OPTIONS automático do Flask
        self.assertIn("Authorization",
                      resp.headers.get("Access-Control-Allow-Headers", ""))
        self.assertIn("PUT", resp.headers.get("Access-Control-Allow-Methods", ""))


# ---------------------------------------------------------------------------
# Seleção de backend: SQLite Cloud (env definida) x SQLite local (fallback)
# ---------------------------------------------------------------------------
# Valor claramente fictício, só para o mock: não é uma connection string
# real, não aponta para host nenhum e não sai deste teste.
_ENV_FICTICIA = "CONNECTION-STRING-FICTICIA-DE-TESTE-NAO-REAL"


class _FakeIntegrityError(Exception):
    """Imita o IntegrityError próprio do driver (não é sqlite3.*)."""


class _FakeCursor:
    """Imita o cursor do driver oficial: tuplas + description."""

    def __init__(self, raw):
        self._raw = raw

    def execute(self, sql, params=()):
        try:
            self._raw.execute(sql, params)
        except sqlite3.IntegrityError as exc:
            raise _FakeIntegrityError(str(exc)) from exc
        return self

    def executemany(self, sql, seq):
        try:
            self._raw.executemany(sql, seq)
        except sqlite3.IntegrityError as exc:
            raise _FakeIntegrityError(str(exc)) from exc
        return self

    def fetchone(self):
        return self._raw.fetchone()

    def fetchall(self):
        return self._raw.fetchall()

    def fetchmany(self, size=None):
        return self._raw.fetchmany() if size is None else self._raw.fetchmany(size)

    @property
    def description(self):
        return self._raw.description

    @property
    def lastrowid(self):
        return self._raw.lastrowid

    @property
    def rowcount(self):
        return self._raw.rowcount

    def close(self):
        self._raw.close()


class _FakeConnection:
    """Imita a conexão do driver oficial sobre um SQLite em memória.

    executescript levanta erro, igual ao driver real — o adaptador tem
    que quebrar o script em comandos.
    """

    def __init__(self):
        self._raw = sqlite3.connect(":memory:")  # tuplas, sem row_factory

    def execute(self, sql, params=()):
        return _FakeCursor(self._raw.cursor()).execute(sql, params)

    def executemany(self, sql, seq):
        return _FakeCursor(self._raw.cursor()).executemany(sql, seq)

    def cursor(self):
        return _FakeCursor(self._raw.cursor())

    def executescript(self, script):
        raise RuntimeError("executescript não suportado (como o driver real)")

    def commit(self):
        self._raw.commit()

    def rollback(self):
        self._raw.rollback()

    def close(self):
        self._raw.close()


def _driver_fake(chamadas):
    modulo = types.ModuleType("sqlitecloud")
    modulo.IntegrityError = _FakeIntegrityError

    def connect(connection_string):
        chamadas.append(connection_string)
        return _FakeConnection()

    modulo.connect = connect
    return modulo


class DatabaseBackendTest(unittest.TestCase):
    def setUp(self):
        os.environ.pop("SQLITE_CLOUD_CONNECTION_STRING", None)
        fd, caminho = tempfile.mkstemp(prefix="fidelidade-local-", suffix=".db", dir=_TMP)
        os.close(fd)
        os.unlink(caminho)
        os.environ["DATABASE_PATH"] = caminho
        self.db_path = caminho
        self.client = app.test_client()

    def test_sem_env_usa_sqlite_local_e_health(self):
        self.assertEqual(database.backend_name(), "sqlite3-local")
        self.assertEqual(database.identity(self.db_path), self.db_path)
        conn = database.connect(self.db_path)
        try:
            self.assertIsInstance(conn, sqlite3.Connection)
            conn.execute("CREATE TABLE t (id INTEGER PRIMARY KEY, nome TEXT)")
            conn.execute("INSERT INTO t (nome) VALUES (?)", ("local",))
            conn.commit()
            self.assertEqual(
                conn.execute("SELECT nome FROM t").fetchone()["nome"], "local"
            )
        finally:
            conn.close()
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.get_json()["banco"], "sqlite3-local")

    def test_com_env_fake_usa_sqlite_cloud_com_mock_sem_rede(self):
        chamadas = []
        with mock.patch.dict(sys.modules, {"sqlitecloud": _driver_fake(chamadas)}), \
                mock.patch.dict(
                    os.environ, {"SQLITE_CLOUD_CONNECTION_STRING": _ENV_FICTICIA}
                ):
            self.assertEqual(database.backend_name(), "sqlite-cloud")
            self.assertEqual(database.identity(self.db_path), "sqlite-cloud")

            conn = database.connect(self.db_path)  # caminho local ignorado
            try:
                self.assertEqual(chamadas, [_ENV_FICTICIA])
                # executescript quebrado em comandos pelo adaptador.
                conn.executescript(
                    "CREATE TABLE a (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT);"
                    "CREATE TABLE b (id INTEGER PRIMARY KEY, nome TEXT);"
                )
                cursor = conn.execute("INSERT INTO a (nome) VALUES (?)", ("um",))
                self.assertEqual(cursor.lastrowid, 1)
                conn.execute("INSERT INTO a (nome) VALUES (?)", ("dois",))
                conn.commit()

                linha = conn.execute(
                    "SELECT id, nome FROM a WHERE nome=?", ("um",)
                ).fetchone()
                self.assertEqual(linha["nome"], "um")   # acesso por nome
                self.assertEqual(linha[1], "um")        # acesso por índice
                self.assertEqual(dict(linha), {"id": 1, "nome": "um"})
                self.assertEqual(
                    [r["nome"] for r in conn.execute("SELECT nome FROM a ORDER BY id")],
                    ["um", "dois"],  # iteração no cursor
                )
                self.assertEqual(
                    len(conn.execute("SELECT * FROM a").fetchall()), 2
                )

                # Transação explícita + rollback.
                conn.execute("BEGIN IMMEDIATE")
                conn.execute("INSERT INTO a (nome) VALUES (?)", ("tres",))
                conn.rollback()
                self.assertEqual(
                    conn.execute("SELECT COUNT(*) c FROM a").fetchone()["c"], 2
                )

                # IntegrityError do driver vira sqlite3.IntegrityError.
                conn.execute("INSERT INTO b VALUES (1, 'x')")
                with self.assertRaises(sqlite3.IntegrityError):
                    conn.execute("INSERT INTO b VALUES (1, 'y')")
                conn.rollback()
            finally:
                conn.close()

            # Health indica sqlite-cloud sem expor nada da env.
            health = self.client.get("/api/health")
            self.assertEqual(health.status_code, 200)
            self.assertEqual(health.get_json()["banco"], "sqlite-cloud")
            self.assertNotIn(_ENV_FICTICIA, health.get_data(as_text=True))

    def test_env_definida_sem_driver_erro_claro_sem_expor_env(self):
        # None em sys.modules força ImportError no import preguiçoso.
        with mock.patch.dict(sys.modules, {"sqlitecloud": None}), \
                mock.patch.dict(
                    os.environ, {"SQLITE_CLOUD_CONNECTION_STRING": _ENV_FICTICIA}
                ):
            with self.assertRaises(RuntimeError) as ctx:
                database.connect(self.db_path)
            self.assertIn("sqlitecloud", str(ctx.exception))
            self.assertNotIn(_ENV_FICTICIA, str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
