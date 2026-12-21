"""
Admin geral por variáveis de ambiente (ajuste de João, 2026-12-20):
exatamente 4 variáveis no Render — ADMIN_USUARIO, ADMIN_SENHA,
TURSO_URL, TURSO_TOKEN. Com elas, o sistema sobe configurado sozinho
após qualquer redeploy (disco local zerado), sem /setup e sem apagar
dados. BANCO_URL continua aceito como legado.

Também cobre o erro amigável: liberar vaga/reemitir link sem
configuração ou sem a compra responde mensagem clara em português,
nunca 500 genérico.

Sem rede e sem segredo real: o cliente `libsql` é mockado sobre um
SQLite em memória compartilhado (o "banco na nuvem" do teste).

Rodar:  python -m unittest test_admin_geral_env -v
"""
import os
import sqlite3
import sys
import tempfile
import types
import unittest
from unittest import mock

_TMP = tempfile.mkdtemp(prefix="admin-geral-test-")
os.environ["DATABASE_PATH"] = os.path.join(_TMP, "inicial.db")
ENVS = ("ADMIN_USUARIO", "ADMIN_SENHA", "TURSO_URL", "TURSO_TOKEN",
        "BANCO_URL", "BANCO_TOKEN", "SQLITE_CLOUD_CONNECTION_STRING",
        "KIWIFY_WEBHOOK_TOKEN", "PAINEL_SECRET", "ADMIN_MASTER_SECRET",
        "ADMIN_MASTER_PASSWORD", "ADMIN_MASTER_PASSWORD_HASH",
        "ADMIN_MASTER_TOKEN", "ADMIN_MASTER_USERNAME", "LOJA_PIN",
        "KIWIFY_WEBHOOK_DEBUG_TOKEN")
for _env in ENVS:
    os.environ.pop(_env, None)

import config_sistema as cfg  # noqa: E402
import database  # noqa: E402
import selfservice  # noqa: E402
from app import app  # noqa: E402

URL_FICTICIA = "libsql://banco-ficticio-de-teste.turso.io"
TOKEN_FICTICIO = "token-ficticio-de-teste-nao-real"
SENHA_ADMIN = "senha-admin-geral-teste"


class _FakeCursor:
    def __init__(self, raw):
        self._raw = raw

    def execute(self, sql, params=()):
        try:
            self._raw.execute(sql, params)
        except sqlite3.IntegrityError as exc:
            raise ValueError(str(exc)) from exc
        return self

    def executemany(self, sql, seq):
        try:
            self._raw.executemany(sql, seq)
        except sqlite3.IntegrityError as exc:
            raise ValueError(str(exc)) from exc
        return self

    def fetchone(self):
        return self._raw.fetchone()

    def fetchall(self):
        return self._raw.fetchall()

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
        pass  # conexão compartilhada do teste não fecha de verdade


class _FakeConnection:
    """Conexão 'na nuvem': todas compartilham o mesmo SQLite."""

    def __init__(self, raw):
        self._raw = raw

    def execute(self, sql, params=()):
        return _FakeCursor(self._raw.cursor()).execute(sql, params)

    def executemany(self, sql, seq):
        return _FakeCursor(self._raw.cursor()).executemany(sql, seq)

    def cursor(self):
        return _FakeCursor(self._raw.cursor())

    def executescript(self, script):
        cursor = None
        for comando in database._quebrar_script(script):
            cursor = self.execute(comando)
        return cursor

    def commit(self):
        self._raw.commit()

    def rollback(self):
        self._raw.rollback()

    def close(self):
        pass


def _libsql_fake(raw_compartilhado, chamadas):
    modulo = types.ModuleType("libsql")

    def connect(url, auth_token=None):
        chamadas.append((url, auth_token))
        return _FakeConnection(raw_compartilhado)

    modulo.connect = connect
    return modulo


class AdminGeralEnvTest(unittest.TestCase):
    def setUp(self):
        self._envs_salvas = {k: os.environ.get(k) for k in ENVS}
        for k in ENVS:
            os.environ.pop(k, None)
        self._novo_disco_local()
        selfservice._rate_limits.clear()
        self.client = app.test_client()

    def tearDown(self):
        for k, v in self._envs_salvas.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def _novo_disco_local(self):
        """Simula redeploy: disco local zerado, ponteiro perdido."""
        fd, caminho = tempfile.mkstemp(prefix="disco-", suffix=".db",
                                       dir=_TMP)
        os.close(fd)
        os.unlink(caminho)
        os.environ["DATABASE_PATH"] = caminho
        return caminho

    def _envs_admin_geral(self):
        return {
            "ADMIN_USUARIO": "DuJao22",
            "ADMIN_SENHA": SENHA_ADMIN,
            "TURSO_URL": URL_FICTICIA,
            "TURSO_TOKEN": TOKEN_FICTICIO,
        }

    def test_boot_com_4_variaveis_reconecta_sem_setup_e_sem_apagar(self):
        # Banco na nuvem já tem configuração e dados de antes do
        # redeploy (admin com senha antiga + compra ocupando vaga 1).
        raw = sqlite3.connect(":memory:")
        nuvem = database._CloudConnection(_FakeConnection(raw), object())
        cfg.instalar_admin(nuvem, "DuJao22", "senha-antiga-teste")
        nuvem.execute(
            "CREATE TABLE IF NOT EXISTS pedidos_kiwify ("
            "order_id TEXT PRIMARY KEY, email TEXT NOT NULL DEFAULT '',"
            "status TEXT NOT NULL DEFAULT 'registrado',"
            "ultimo_evento TEXT NOT NULL DEFAULT '', vaga_numero INTEGER,"
            "apos_30 INTEGER NOT NULL DEFAULT 0,"
            "criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL)")
        nuvem.execute(
            "INSERT INTO pedidos_kiwify VALUES "
            "('pedido-1','dona@loja.com.br','aprovado','order_approved',"
            "1,0,'2026-12-20T00:00:00+00:00','2026-12-20T00:00:00+00:00')")
        nuvem.commit()

        chamadas = []
        with mock.patch.dict(sys.modules,
                             {"libsql": _libsql_fake(raw, chamadas)}), \
                mock.patch.dict(os.environ, self._envs_admin_geral()):
            # Disco local zerado (redeploy): health já sobe configurado.
            health = self.client.get("/api/health")
            self.assertEqual(health.status_code, 200, health.get_json())
            dados = health.get_json()
            self.assertEqual(dados["banco"], "turso")
            self.assertTrue(dados["configurado"])
            self.assertNotIn(TOKEN_FICTICIO, str(dados))
            # URL limpa + token separado foram para o cliente libsql.
            self.assertIn((URL_FICTICIA, TOKEN_FICTICIO), chamadas)
            # /setup não é necessário: status já diz configurado.
            status = self.client.get("/api/setup/status").get_json()
            self.assertTrue(status["configurado"])
            self.assertTrue(status["banco_por_env"])
            # Login do admin geral com ADMIN_USUARIO/ADMIN_SENHA
            # (a senha da env sincroniza a antiga do banco).
            login = self.client.post("/api/admin/login", json={
                "usuario": "DuJao22", "senha": SENHA_ADMIN})
            self.assertEqual(login.status_code, 200, login.get_json())
            headers = {"Authorization":
                       f"Bearer {login.get_json()['token']}"}
            # Dado de antes do redeploy continua lá: vaga 1 ocupada.
            resumo = self.client.get("/api/admin/resumo",
                                     headers=headers).get_json()
            self.assertEqual(resumo["vagas"]["ocupadas"], 1)
            # Liberar vaga funciona (era o erro genérico do print).
            resp = self.client.post("/api/admin/vagas/liberar",
                                    headers=headers, json={
                                        "vaga": 1,
                                        "motivo": "Cliente pediu teste"})
            self.assertEqual(resp.status_code, 200, resp.get_json())
            self.assertEqual(resp.get_json()["vaga_liberada"], 1)

            # Outro redeploy (disco zerado de novo): continua
            # configurado e a vaga liberada persiste no Turso.
            self._novo_disco_local()
            health = self.client.get("/api/health").get_json()
            self.assertTrue(health["configurado"])
            login = self.client.post("/api/admin/login", json={
                "usuario": "DuJao22", "senha": SENHA_ADMIN})
            self.assertEqual(login.status_code, 200, login.get_json())
            headers = {"Authorization":
                       f"Bearer {login.get_json()['token']}"}
            resumo = self.client.get("/api/admin/resumo",
                                     headers=headers).get_json()
            self.assertEqual(resumo["vagas"]["ocupadas"], 0)

    def test_banco_url_legado_continua_aceito(self):
        with mock.patch.dict(os.environ, {
                "BANCO_URL": f"{URL_FICTICIA}?authToken={TOKEN_FICTICIO}"}):
            self.assertTrue(database.banco_ligado_por_env())
            self.assertEqual(database.backend_name(), "turso")
        with mock.patch.dict(os.environ, {
                "BANCO_URL": URL_FICTICIA, "BANCO_TOKEN": TOKEN_FICTICIO}):
            self.assertEqual(
                database.banco_url_env(),
                f"{URL_FICTICIA}?authToken={TOKEN_FICTICIO}")
        # TURSO_URL/TURSO_TOKEN têm prioridade sobre o legado.
        with mock.patch.dict(os.environ, {
                "TURSO_URL": URL_FICTICIA, "TURSO_TOKEN": TOKEN_FICTICIO,
                "BANCO_URL": "sqlitecloud://host/db"}):
            self.assertEqual(database.backend_name(), "turso")

    def test_liberar_vaga_e_reemitir_sem_configuracao_erro_claro(self):
        # Sem env e sem /setup: nunca 500 genérico.
        for rota, corpo in (
                ("/api/admin/vagas/liberar",
                 {"vaga": 1, "motivo": "Cliente pediu teste"}),
                ("/api/admin/compras/reemitir-link",
                 {"email": "dona@loja.com.br", "motivo": "teste"})):
            resp = self.client.post(
                rota, headers={"Authorization": "Bearer token-qualquer"},
                json=corpo)
            self.assertEqual(resp.status_code, 503, resp.get_json())
            erro = resp.get_json()["erro"]
            self.assertIn("ainda não configurado", erro)
            self.assertIn("/setup", erro)
            self.assertIn("TURSO_URL", erro)

    def test_liberar_vaga_compra_nao_encontrada_erro_claro(self):
        resp = self.client.post("/api/setup", json={
            "usuario": "DuJao22", "senha": SENHA_ADMIN,
            "connection_string": ""})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        login = self.client.post("/api/admin/login", json={
            "usuario": "DuJao22", "senha": SENHA_ADMIN})
        headers = {"Authorization": f"Bearer {login.get_json()['token']}"}
        resp = self.client.post("/api/admin/vagas/liberar",
                                headers=headers, json={
                                    "vaga": 7,
                                    "motivo": "Cliente pediu teste"})
        self.assertEqual(resp.status_code, 404, resp.get_json())
        self.assertIn("compra não encontrada", resp.get_json()["erro"])
        # Reemitir sem compra e sem e-mail também é claro.
        resp = self.client.post("/api/admin/compras/pedido-x/reemitir-link",
                                headers=headers, json={})
        self.assertEqual(resp.status_code, 404, resp.get_json())
        self.assertIn("compra não encontrada", resp.get_json()["erro"])


if __name__ == "__main__":
    unittest.main()
