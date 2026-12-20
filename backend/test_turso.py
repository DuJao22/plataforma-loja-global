"""Turso/libSQL como banco durável alternativo (aprovado por João em
2026-12-20, SQLite Cloud bloqueado). Sem rede e sem segredo real: o
cliente oficial `libsql` é mockado sobre um SQLite em memória,
imitando o comportamento real dele (tuplas + description, violação
de constraint como ValueError, connect(url, auth_token=...)).
"""
import os
import sqlite3
import sys
import types
import unittest
from unittest import mock

# Nunca tocar banco real a partir dos testes.
os.environ.pop("SQLITE_CLOUD_CONNECTION_STRING", None)

import database  # noqa: E402

URL_FICTICIA = "libsql://banco-ficticio-de-teste.turso.io"
TOKEN_FICTICIO = "token-ficticio-de-teste-nao-real"


class _FakeCursor:
    def __init__(self, raw):
        self._raw = raw

    def execute(self, sql, params=()):
        try:
            self._raw.execute(sql, params)
        except sqlite3.IntegrityError as exc:
            # O libsql real levanta ValueError aqui.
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
    def __init__(self):
        self._raw = sqlite3.connect(":memory:")

    def execute(self, sql, params=()):
        return _FakeCursor(self._raw.cursor()).execute(sql, params)

    def executemany(self, sql, seq):
        return _FakeCursor(self._raw.cursor()).executemany(sql, seq)

    def cursor(self):
        return _FakeCursor(self._raw.cursor())

    def executescript(self, script):
        return self._raw.executescript(script)

    def commit(self):
        self._raw.commit()

    def rollback(self):
        self._raw.rollback()

    def close(self):
        self._raw.close()


def _libsql_fake(chamadas):
    modulo = types.ModuleType("libsql")

    def connect(url, auth_token=""):
        chamadas.append((url, auth_token))
        return _FakeConnection()

    modulo.connect = connect
    return modulo


class TursoParseTest(unittest.TestCase):
    def test_detecta_backends(self):
        self.assertEqual(database.detectar_backend(URL_FICTICIA), "turso")
        self.assertEqual(
            database.detectar_backend(
                "https://banco-ficticio.turso.io"), "turso")
        self.assertEqual(
            database.detectar_backend("sqlitecloud://host:8860/db"),
            "sqlite-cloud")
        self.assertIsNone(database.detectar_backend(""))
        self.assertIsNone(database.detectar_backend(None))

    def test_normaliza_url_mais_token_separado(self):
        cs = database.normalizar_connection_string(
            URL_FICTICIA, TOKEN_FICTICIO)
        self.assertEqual(
            cs, f"{URL_FICTICIA}?authToken={TOKEN_FICTICIO}")
        # Já junto: não duplica.
        self.assertEqual(
            database.normalizar_connection_string(cs, "outro"), cs)
        # SQLite Cloud passa intacto, token ignorado.
        self.assertEqual(
            database.normalizar_connection_string(
                "sqlitecloud://host/db", TOKEN_FICTICIO),
            "sqlitecloud://host/db")

    def test_parse_separa_url_e_token(self):
        url, token = database._parse_turso(
            f"{URL_FICTICIA}?authToken={TOKEN_FICTICIO}")
        self.assertEqual(url, URL_FICTICIA)
        self.assertEqual(token, TOKEN_FICTICIO)


class TursoConexaoTest(unittest.TestCase):
    def test_connect_cloud_turso_com_mock_sem_rede(self):
        chamadas = []
        cs = database.normalizar_connection_string(
            URL_FICTICIA, TOKEN_FICTICIO)
        with mock.patch.dict(sys.modules,
                             {"libsql": _libsql_fake(chamadas)}):
            conn = database.connect_cloud(cs)
            try:
                # URL limpa + token separado no auth_token do cliente.
                self.assertEqual(chamadas, [(URL_FICTICIA, TOKEN_FICTICIO)])
                conn.executescript(
                    "CREATE TABLE lojas (id INTEGER PRIMARY KEY, "
                    "slug TEXT UNIQUE);"
                    "CREATE TABLE config (chave TEXT PRIMARY KEY, "
                    "valor TEXT);")
                cursor = conn.execute(
                    "INSERT INTO lojas (slug) VALUES (?)", ("minha-loja",))
                self.assertEqual(cursor.lastrowid, 1)
                conn.commit()
                linha = conn.execute(
                    "SELECT id, slug FROM lojas").fetchone()
                self.assertEqual(linha["slug"], "minha-loja")
                self.assertEqual(linha[1], "minha-loja")
                # ValueError do libsql vira sqlite3.IntegrityError.
                with self.assertRaises(sqlite3.IntegrityError):
                    conn.execute(
                        "INSERT INTO lojas (slug) VALUES (?)",
                        ("minha-loja",))
                conn.rollback()
                # Transação explícita + rollback.
                conn.execute("BEGIN IMMEDIATE")
                conn.execute(
                    "INSERT INTO lojas (slug) VALUES (?)", ("outra",))
                conn.rollback()
                self.assertEqual(
                    conn.execute(
                        "SELECT COUNT(*) c FROM lojas").fetchone()["c"], 1)
            finally:
                conn.close()

    def test_backend_name_e_identity_turso_sem_vazar_token(self):
        cs = f"{URL_FICTICIA}?authToken={TOKEN_FICTICIO}"
        with mock.patch.dict(
                os.environ, {"SQLITE_CLOUD_CONNECTION_STRING": cs}):
            self.assertEqual(database.backend_name(), "turso")
            self.assertEqual(database.identity("/tmp/x.db"), "turso")
            self.assertNotIn(TOKEN_FICTICIO, database.backend_name())


if __name__ == "__main__":
    unittest.main()
