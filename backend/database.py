"""
Camada de banco da fidelidade-api — decisão de João (2026-12-20):
serviço/produto hospedado no Render, banco durável fora do Render,
no SQLite Cloud.

Sistema único (2026-12-20): a connection string é informada pelo João
na tela de configuração inicial (/setup) e guardada na tabela `config`
do banco local de partida (bootstrap) — nenhuma env é obrigatória.

Durabilidade do ponteiro (correção 2026-12-20, após redeploy zerar o
disco e o sistema voltar "não configurado"): o ponteiro guardado só
no disco local NÃO sobrevive a redeploy no Render free. Por isso a
configuração do ADMIN GERAL são só 4 variáveis de ambiente no Render
(Environment), lidas na inicialização de cada processo:
  ADMIN_USUARIO   login do administrador geral
  ADMIN_SENHA     senha do administrador geral
  TURSO_URL       link do banco (libsql://<host>.turso.io)
  TURSO_TOKEN     token do banco Turso
Com as 4 definidas, todo redeploy sobe configurado sozinho, sem
/setup e sem apagar dados. Legado aceito: BANCO_URL (URL+token
juntos, ou URL com BANCO_TOKEN) e SQLITE_CLOUD_CONNECTION_STRING.
O ponteiro do /setup continua como fallback sem env.

Banco durável aceito (João aprovou o alternativo em 2026-12-20, porque
o SQLite Cloud bloqueou projetos novos):
- Turso/libSQL (recomendado agora): `libsql://<host>.turso.io` com
  token — colado junto (`libsql://...?authToken=<token>`) ou no campo
  de token separado da tela. Cliente oficial `libsql` (pip), conexão
  remota direta, sem arquivo local.
- SQLite Cloud: `sqlitecloud://...`, driver oficial `sqlitecloud`.

- Com connection string (setup ou env), toda a configuração e os dados
  vivem no banco na nuvem. Com BANCO_URL no Render, o redeploy
  reconecta sozinho; sem a env, se o disco local zerar num redeploy,
  basta repetir o /setup informando a mesma connection string: o
  sistema reconhece a configuração existente e reconecta sem apagar
  nada.
- Sem connection string, SQLite local em DATABASE_PATH — no Render
  free o disco é efêmero e pode zerar em redeploy.

A connection string nunca é logada, devolvida em resposta nem exposta no
health (que só diz "sqlite-cloud" ou "sqlite3-local").

Compatibilidade com o código atual (app.py/selfservice.py), que foi
escrito para o sqlite3 da stdlib:
- execute(sql, params).fetchone()/fetchall(), iteração no cursor;
- linhas acessíveis por nome (row["coluna"]) e por índice (row[0]),
  como sqlite3.Row — no cloud o adaptador normaliza as tuplas do driver
  para `Row` (subclasse de dict);
- commit()/rollback()/close(), transações explícitas com
  "BEGIN IMMEDIATE" via execute();
- cursor.lastrowid;
- executescript(): o driver oficial NÃO suporta (levanta
  NotSupportedError), então o adaptador quebra o script em comandos e
  executa um a um;
- IntegrityError do driver é traduzido para sqlite3.IntegrityError,
  que é o que o selfservice.py captura.

O import do driver é preguiçoso: sem a env, o serviço roda (e os testes
passam) mesmo sem o pacote instalado; com a env e sem o pacote, o erro
em runtime é claro e não expõe a connection string.
"""
import os
import sqlite3
from urllib.parse import parse_qsl, quote, urlsplit, urlunsplit

ENV_CONNECTION_STRING = "SQLITE_CLOUD_CONNECTION_STRING"
# Ponteiro durável (correção 2026-12-20): as 4 variáveis do admin
# geral no Render sobrevivem a redeploy — TURSO_URL + TURSO_TOKEN
# ligam o banco; ADMIN_USUARIO + ADMIN_SENHA (config_sistema.py)
# ligam o administrador. BANCO_URL/BANCO_TOKEN são legado aceito.
ENV_TURSO_URL = "TURSO_URL"
ENV_TURSO_TOKEN = "TURSO_TOKEN"
ENV_BANCO_URL = "BANCO_URL"
ENV_BANCO_TOKEN = "BANCO_TOKEN"

CAMINHO_PADRAO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fidelidade.db")


def caminho_bootstrap(database_path=None):
    """Banco local de partida: guarda só o ponteiro p/ o banco na nuvem."""
    return (
        database_path
        or os.environ.get("DATABASE_PATH", "").strip()
        or CAMINHO_PADRAO
    )


def _cs_do_bootstrap(database_path=None):
    """Connection string guardada pelo /setup na config do banco local."""
    caminho = caminho_bootstrap(database_path)
    if not os.path.exists(caminho):
        return ""
    try:
        conn = sqlite3.connect(caminho)
        try:
            row = conn.execute(
                "SELECT valor FROM config WHERE chave=?",
                ("sqlite_cloud_connection_string",),
            ).fetchone()
        finally:
            conn.close()
    except sqlite3.Error:
        return ""
    return (row[0] or "").strip() if row else ""


def salvar_pointer_cloud(connection_string, database_path=None):
    """Guarda a connection string no banco local de partida (setup)."""
    conn = sqlite3.connect(caminho_bootstrap(database_path))
    try:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS config (
                chave TEXT PRIMARY KEY,
                valor TEXT NOT NULL DEFAULT '',
                atualizado_em TEXT NOT NULL DEFAULT ''
            )"""
        )
        conn.execute(
            "INSERT INTO config (chave, valor) VALUES (?,?) "
            "ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor",
            ("sqlite_cloud_connection_string", connection_string.strip()),
        )
        conn.commit()
    finally:
        conn.close()


def detectar_backend(connection_string):
    """'turso', 'sqlite-cloud' ou None (vazio), pelo formato colado."""
    cs = (connection_string or "").strip()
    if not cs:
        return None
    baixo = cs.lower()
    if baixo.startswith("libsql://"):
        return "turso"
    partes = urlsplit(cs)
    if partes.scheme in ("https", "http") and (
            partes.hostname or "").endswith(".turso.io"):
        return "turso"
    return "sqlite-cloud"


def normalizar_connection_string(connection_string, token=""):
    """Junta URL do Turso + token separado num valor só p/ guardar.

    Aceita: libsql://host?authToken=... (pronto), libsql://host com o
    token no campo separado, e a connection string do SQLite Cloud
    (devolvida como veio). O token nunca é logado.
    """
    cs = (connection_string or "").strip()
    token = (token or "").strip()
    if not cs or not token or detectar_backend(cs) != "turso":
        return cs
    if "authtoken=" in cs.lower():
        return cs
    separador = "&" if "?" in cs else "?"
    return f"{cs}{separador}authToken={quote(token, safe='')}"


def banco_url_env():
    """Connection string vinda de variável de ambiente (ou "").

    Prioridade: TURSO_URL + TURSO_TOKEN (as variáveis do admin
    geral); legado BANCO_URL (+ BANCO_TOKEN); e a antiga
    SQLITE_CLOUD_CONNECTION_STRING. É o ponteiro durável: definidas
    uma vez no Render (Environment), todo redeploy reconecta no
    mesmo banco na nuvem, sem apagar dados e sem repetir o /setup.
    Nunca logar o valor retornado.
    """
    turso_url = os.environ.get(ENV_TURSO_URL, "").strip()
    if turso_url:
        return normalizar_connection_string(
            turso_url, os.environ.get(ENV_TURSO_TOKEN, ""))
    url = os.environ.get(ENV_BANCO_URL, "").strip()
    if url:
        return normalizar_connection_string(
            url, os.environ.get(ENV_BANCO_TOKEN, ""))
    return os.environ.get(ENV_CONNECTION_STRING, "").strip()


def banco_ligado_por_env():
    """True se TURSO_URL/BANCO_URL (ou env antiga) liga o banco.

    Só o booleano vai para as telas/health — URL e token, nunca.
    """
    return bool(banco_url_env())


def _parse_turso(connection_string):
    """(url_sem_token, token) de uma connection string do Turso."""
    partes = urlsplit(connection_string.strip())
    token = ""
    resto = []
    for chave, valor in parse_qsl(partes.query, keep_blank_values=True):
        if chave.lower() == "authtoken":
            token = valor
        else:
            resto.append((chave, valor))
    query = "&".join(f"{k}={quote(v, safe='')}" for k, v in resto)
    url = urlunsplit((partes.scheme, partes.netloc, partes.path,
                      query, ""))
    return url, token



def _connection_string(database_path=None):
    # BANCO_URL (ponteiro durável no Render) tem prioridade; depois a
    # env antiga; por último, o ponteiro que o /setup guardou no disco
    # local (que um redeploy pode zerar — por isso a env existe).
    env = banco_url_env()
    if env:
        return env
    return _cs_do_bootstrap(database_path)


def backend_name():
    """Nome seguro do backend para o health — sem nenhum dado da env."""
    return detectar_backend(_connection_string()) or "sqlite3-local"


def identity(database_path=None):
    """Chave de inicialização das tabelas (selfservice).

    Na nuvem é o nome do backend ("turso"/"sqlite-cloud"; o caminho
    local não importa); no fallback é o caminho do arquivo, para cada
    banco de teste inicializar as próprias tabelas.
    """
    backend = detectar_backend(_connection_string(database_path))
    if backend:
        return backend
    return database_path or CAMINHO_PADRAO


def _carregar_driver():
    try:
        import sqlitecloud
    except ImportError as exc:
        raise RuntimeError(
            "A connection string do SQLite Cloud (BANCO_URL ou "
            "SQLITE_CLOUD_CONNECTION_STRING) está definida, mas o "
            "driver oficial 'sqlitecloud' não está instalado. Instale as "
            "dependências (pip install -r requirements.txt) e faça o "
            "redeploy. A connection string não foi exposta neste erro."
        ) from exc
    return sqlitecloud


def _carregar_libsql():
    try:
        import libsql
    except ImportError as exc:
        raise RuntimeError(
            "A URL do Turso (libsql://) foi informada, mas o cliente "
            "oficial 'libsql' não está instalado. Instale as "
            "dependências (pip install -r requirements.txt) e faça o "
            "redeploy. O token não foi exposto neste erro."
        ) from exc
    return libsql


def connect_cloud(connection_string):
    """Conexão explícita no banco na nuvem (teste do /setup).

    Turso: cliente oficial libsql, remoto direto (URL + auth_token).
    SQLite Cloud: driver oficial sqlitecloud. Nos dois casos executa
    um SELECT 1 para a tela de setup só aceitar conexão de verdade.
    """
    cs = connection_string.strip()
    if detectar_backend(cs) == "turso":
        libsql = _carregar_libsql()
        url, token = _parse_turso(cs)
        conn = _CloudConnection(
            libsql.connect(url, auth_token=token), libsql)
    else:
        driver = _carregar_driver()
        conn = _CloudConnection(driver.connect(cs), driver)
    try:
        conn.execute("SELECT 1").fetchone()
    except Exception:
        try:
            conn.close()
        except Exception:
            pass
        raise
    return conn


def connect_local(database_path=None):
    conn = sqlite3.connect(caminho_bootstrap(database_path))
    conn.row_factory = sqlite3.Row
    return conn


def connect(database_path=None):
    """Abre uma conexão nova no backend selecionado (setup ou env).

    Cloud: adaptador sobre o driver oficial. Local: sqlite3 da stdlib
    com row_factory=sqlite3.Row (comportamento idêntico ao anterior).
    """
    connection_string = _connection_string(database_path)
    if connection_string:
        return connect_cloud(connection_string)
    return connect_local(database_path)


class Row(dict):
    """Linha tipo sqlite3.Row: row["coluna"], row[0], dict(row), keys()."""

    def __init__(self, colunas, valores):
        super().__init__(zip(colunas, valores))
        self._colunas = list(colunas)
        self._valores = tuple(valores)

    def __getitem__(self, chave):
        if isinstance(chave, int):
            return self._valores[chave]
        try:
            return self._valores[self._colunas.index(chave)]
        except ValueError:
            raise KeyError(chave) from None

    def keys(self):
        return list(self._colunas)


def _quebrar_script(script):
    """Quebra um script SQL em comandos completos (executescript cloud).

    Testa complete_statement a cada ';' para separar também comandos na
    mesma linha; ';' dentro de string não fecha o comando.
    """
    comandos = []
    buffer = ""
    for caractere in script:
        buffer += caractere
        if caractere == ";" and sqlite3.complete_statement(buffer):
            comando = buffer.strip()
            if comando:
                comandos.append(comando)
            buffer = ""
    resto = buffer.strip()
    if resto:
        comandos.append(resto)
    return comandos


class _CloudCursor:
    def __init__(self, raw_cursor, integrity_error):
        self._raw = raw_cursor
        self._integrity_error = integrity_error

    def _executar(self, funcao, *args):
        try:
            return funcao(*args)
        except Exception as exc:
            if self._integrity_error and isinstance(exc, self._integrity_error):
                raise sqlite3.IntegrityError(str(exc)) from exc
            # O cliente libsql levanta ValueError p/ violação de
            # constraint; traduz pela mensagem p/ sqlite3.IntegrityError.
            mensagem = str(exc).lower()
            if "constraint failed" in mensagem or (
                    "constraint" in mensagem and "unique" in mensagem):
                raise sqlite3.IntegrityError(str(exc)) from exc
            raise

    def execute(self, sql, params=()):
        self._executar(self._raw.execute, sql, params)
        return self

    def executemany(self, sql, seq_of_params):
        self._executar(self._raw.executemany, sql, seq_of_params)
        return self

    def _colunas(self):
        descricao = self._raw.description
        return [col[0] for col in descricao] if descricao else []

    def _embrulhar(self, linha):
        if linha is None:
            return None
        if isinstance(linha, dict):
            return Row(list(linha.keys()), list(linha.values()))
        return Row(self._colunas(), linha)

    def fetchone(self):
        return self._embrulhar(self._raw.fetchone())

    def fetchall(self):
        return [self._embrulhar(linha) for linha in self._raw.fetchall()]

    def fetchmany(self, size=None):
        if size is None:
            linhas = self._raw.fetchmany()
        else:
            linhas = self._raw.fetchmany(size)
        return [self._embrulhar(linha) for linha in linhas]

    def __iter__(self):
        while True:
            linha = self.fetchone()
            if linha is None:
                return
            yield linha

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


class _CloudConnection:
    """Adaptador mínimo do driver sqlitecloud para a API do sqlite3.

    row_factory é aceito e guardado, mas as linhas sempre voltam como
    `Row` (dict + índice), que cobre sqlite3.Row e dict.
    """

    def __init__(self, raw_conn, driver):
        self._raw = raw_conn
        self._integrity_error = getattr(driver, "IntegrityError", None)
        self._row_factory = None

    @property
    def row_factory(self):
        return self._row_factory

    @row_factory.setter
    def row_factory(self, valor):
        self._row_factory = valor

    def cursor(self):
        return _CloudCursor(self._raw.cursor(), self._integrity_error)

    def execute(self, sql, params=()):
        cursor = _CloudCursor(None, self._integrity_error)
        cursor._raw = cursor._executar(self._raw.execute, sql, params)
        return cursor

    def executemany(self, sql, seq_of_params):
        cursor = _CloudCursor(None, self._integrity_error)
        cursor._raw = cursor._executar(
            self._raw.executemany, sql, seq_of_params
        )
        return cursor

    def executescript(self, script):
        # O driver oficial levanta NotSupportedError em executescript();
        # executar comando a comando tem o mesmo efeito para o DDL
        # idempotente (CREATE TABLE IF NOT EXISTS) usado aqui.
        cursor = None
        for comando in _quebrar_script(script):
            cursor = self.execute(comando)
        return cursor

    def commit(self):
        self._raw.commit()

    def rollback(self):
        self._raw.rollback()

    def close(self):
        self._raw.close()
