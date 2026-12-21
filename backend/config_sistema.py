"""
Configuração do sistema único — Layon Dev (pedido de João, 2026-12-20).

Um sistema só, sem um monte de chaves: no primeiro acesso (/setup) o
João define apenas usuário administrador, senha do administrador e,
se quiser, a connection string do banco na nuvem (Turso/libSQL
ou SQLite Cloud). Tudo fica na tabela
`config` do próprio banco (senha só como hash werkzeug).

Os segredos internos (assinatura dos tokens de sessão, token do
webhook da Kiwify e chave que cifra o link de cadastro guardado) são
gerados AUTOMATICAMENTE pelo sistema na instalação e ficam no banco —
o João nunca vê nem cola chave nenhuma. A única cola externa
inevitável é o token do webhook, exibido na tela de Configurações
(/admin/configuracoes) para ele colar uma vez na Kiwify.

Configuração do ADMIN GERAL por variáveis de ambiente (ajuste de
João, 2026-12-20): exatamente 4 variáveis no Render —
ADMIN_USUARIO (login), ADMIN_SENHA (senha), TURSO_URL (link do
banco) e TURSO_TOKEN (token do banco; as duas últimas em
database.py). Com as 4, o sistema sobe configurado sozinho após
qualquer redeploy, sem /setup: o administrador é instalado/
sincronizado no banco na nuvem na inicialização (senha só como
hash) e os segredos internos persistem lá dentro.

Compatibilidade: envs antigas (KIWIFY_WEBHOOK_TOKEN, PAINEL_SECRET,
ADMIN_MASTER_*, BANCO_URL) continuam valendo se definidas. Sem env
e sem setup, nada é inventado: webhook/painel/admin respondem 503
pedindo o /setup.
"""
import base64
import hashlib
import os
import secrets
from datetime import datetime, timezone

from werkzeug.security import check_password_hash, generate_password_hash

CHECKOUT_KIWIFY_PADRAO = "https://pay.kiwify.com.br/v9oeSLZ"

# Chaves da tabela config.
K_USUARIO = "admin_usuario"
K_SENHA_HASH = "admin_senha_hash"
K_SETUP_EM = "setup_concluido_em"
K_SEGREDO_ADMIN = "segredo_admin"
K_SEGREDO_PAINEL = "segredo_painel"
K_SEGREDO_CRIPTO = "segredo_cripto"
K_WEBHOOK_TOKEN = "webhook_token"
K_CHECKOUT_URL = "checkout_url"
# Valor histórico da chave mantido: guarda Turso ou SQLite Cloud.
K_CONNECTION_STRING = "sqlite_cloud_connection_string"


def _agora():
    return datetime.now(timezone.utc).isoformat()


def garantir_tabela_config(conn):
    conn.execute(
        """CREATE TABLE IF NOT EXISTS config (
            chave TEXT PRIMARY KEY,
            valor TEXT NOT NULL DEFAULT '',
            atualizado_em TEXT NOT NULL DEFAULT ''
        )"""
    )


def garantir_coluna(conn, tabela, coluna, tipo="TEXT"):
    """ALTER TABLE idempotente (migração leve, local e nuvem)."""
    try:
        colunas = [r[1] for r in conn.execute(f"PRAGMA table_info({tabela})")]
    except Exception:
        colunas = []
    if colunas and coluna not in colunas:
        conn.execute(f"ALTER TABLE {tabela} ADD COLUMN {coluna} {tipo}")


def config_get(conn, chave, padrao=None):
    garantir_tabela_config(conn)
    row = conn.execute(
        "SELECT valor FROM config WHERE chave=?", (chave,)
    ).fetchone()
    if row is None:
        return padrao
    return row[0]


def config_set(conn, chave, valor):
    garantir_tabela_config(conn)
    conn.execute(
        "INSERT INTO config (chave, valor, atualizado_em) VALUES (?,?,?) "
        "ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor, "
        "atualizado_em=excluded.atualizado_em",
        (chave, str(valor), _agora()),
    )


def admin_env():
    """(usuario, senha) do admin geral vindos das envs, ou (None, None).

    ADMIN_USUARIO + ADMIN_SENHA são 2 das 4 variáveis do admin geral
    no Render (as outras são TURSO_URL + TURSO_TOKEN). A senha nunca
    é logada nem devolvida em resposta.
    """
    usuario = os.environ.get("ADMIN_USUARIO", "").strip()
    senha = os.environ.get("ADMIN_SENHA", "")
    if usuario and senha:
        return usuario, senha
    return None, None


def setup_concluido(conn):
    return bool(config_get(conn, K_SENHA_HASH))


def sistema_configurado(conn):
    """Configurado = setup no banco OU admin geral definido por env."""
    if setup_concluido(conn):
        return True
    usuario, _senha = admin_env()
    return bool(usuario)


def _gerar_segredo():
    return secrets.token_urlsafe(48)


def garantir_segredos(conn):
    """Gera os segredos internos que faltarem (só após o setup).

    Chamado na instalação e de forma preguiçosa: se um segredo sumir do
    banco, o sistema gera outro sozinho — o João nunca cola chave.
    """
    if not setup_concluido(conn):
        return {}
    segredos = {}
    for chave in (K_SEGREDO_ADMIN, K_SEGREDO_PAINEL, K_SEGREDO_CRIPTO,
                  K_WEBHOOK_TOKEN):
        valor = config_get(conn, chave)
        if not valor:
            valor = _gerar_segredo()
            config_set(conn, chave, valor)
        segredos[chave] = valor
    conn.commit()
    return segredos


def instalar_admin(conn, usuario, senha):
    """Grava admin + segredos automáticos. Não commita (transação do chamador
    pode commitar; aqui commitamos para o setup ser atômico por si)."""
    config_set(conn, K_USUARIO, usuario.strip())
    config_set(conn, K_SENHA_HASH, generate_password_hash(senha))
    config_set(conn, K_SETUP_EM, _agora())
    if not config_get(conn, K_CHECKOUT_URL):
        config_set(conn, K_CHECKOUT_URL, CHECKOUT_KIWIFY_PADRAO)
    conn.commit()
    return garantir_segredos(conn)


def garantir_configuracao(conn):
    """Sobe configurado sozinho com as variáveis do admin geral.

    Com ADMIN_USUARIO + ADMIN_SENHA definidos, instala o
    administrador no banco (na nuvem, via TURSO_URL/TURSO_TOKEN) se
    ainda não existir, e sincroniza usuário/senha se as envs
    mudarem — os segredos internos já gerados são preservados.
    Sem as envs, só garante os segredos de um setup já feito.
    Retorna True se o sistema está configurado.
    """
    usuario_env, senha_env = admin_env()
    if usuario_env:
        usuario_db, hash_db = credenciais_admin(conn)
        sincronizado = (
            usuario_db
            and usuario_db.casefold() == usuario_env.casefold()
            and hash_db
            and _senha_confere(hash_db, senha_env)
        )
        if not sincronizado:
            instalar_admin(conn, usuario_env, senha_env)
        else:
            garantir_segredos(conn)
        return True
    if setup_concluido(conn):
        garantir_segredos(conn)
        return True
    return False


def _senha_confere(senha_hash, senha):
    try:
        return bool(senha) and check_password_hash(senha_hash, senha)
    except Exception:
        return False


def credenciais_admin(conn):
    """(usuario, senha_hash) do banco, ou (None, None) sem setup."""
    usuario = config_get(conn, K_USUARIO)
    senha_hash = config_get(conn, K_SENHA_HASH)
    if usuario and senha_hash:
        return usuario, senha_hash
    return None, None


def senha_admin_ok(conn, usuario, senha):
    if not senha:
        return False
    # Admin geral por env (ADMIN_USUARIO/ADMIN_SENHA) sempre entra,
    # mesmo se o hash gravado no banco for de uma senha anterior.
    usuario_env, senha_env = admin_env()
    if usuario_env and (usuario or "").strip().casefold() == \
            usuario_env.casefold() and senha == senha_env:
        return True
    usuario_db, hash_db = credenciais_admin(conn)
    if not usuario_db:
        return False
    if (usuario or "").strip().casefold() != usuario_db.casefold():
        # Confere o hash mesmo com usuário errado (tempo parecido).
        try:
            check_password_hash(hash_db, senha)
        except Exception:
            pass
        return False
    try:
        return check_password_hash(hash_db, senha)
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Segredos em uso (env antiga tem prioridade; senão, banco automático)
# ---------------------------------------------------------------------------
def webhook_token(conn):
    env = os.environ.get("KIWIFY_WEBHOOK_TOKEN", "").strip()
    if env:
        return env
    if garantir_configuracao(conn):
        return garantir_segredos(conn).get(K_WEBHOOK_TOKEN)
    return None


def segredo_painel(conn):
    env = os.environ.get("PAINEL_SECRET", "").strip()
    if env:
        return env
    token_env = os.environ.get("KIWIFY_WEBHOOK_TOKEN", "").strip()
    if token_env:
        return hashlib.sha256(("painel:" + token_env).encode()).hexdigest()
    if garantir_configuracao(conn):
        return garantir_segredos(conn).get(K_SEGREDO_PAINEL)
    return None


def segredo_admin(conn):
    env = os.environ.get("ADMIN_MASTER_SECRET", "").strip()
    if env:
        return env
    painel_env = os.environ.get("PAINEL_SECRET", "").strip()
    if painel_env:
        return hashlib.sha256(
            ("admin-master:" + painel_env).encode()).hexdigest()
    if garantir_configuracao(conn):
        return garantir_segredos(conn).get(K_SEGREDO_ADMIN)
    return None


def checkout_url(conn):
    return config_get(conn, K_CHECKOUT_URL) or CHECKOUT_KIWIFY_PADRAO


# ---------------------------------------------------------------------------
# Link de cadastro guardado cifrado (para /obrigado e painel do admin
# mostrarem o link dentro do sistema; no banco nunca fica em claro)
# ---------------------------------------------------------------------------
def _fernet(conn):
    from cryptography.fernet import Fernet

    segredo = None
    if garantir_configuracao(conn):
        segredo = garantir_segredos(conn).get(K_SEGREDO_CRIPTO)
    if not segredo:
        # Instalação antiga só com envs: deriva do token do webhook.
        base = os.environ.get("KIWIFY_WEBHOOK_TOKEN", "").strip()
        if not base:
            return None
        segredo = hashlib.sha256(("cripto:" + base).encode()).hexdigest()
    chave = base64.urlsafe_b64encode(hashlib.sha256(segredo.encode()).digest())
    return Fernet(chave)


def cifrar_token(conn, token_claro):
    fernet = _fernet(conn)
    if fernet is None or not token_claro:
        return None
    return fernet.encrypt(token_claro.encode()).decode()


def decifrar_token(conn, token_cifrado):
    if not token_cifrado:
        return None
    fernet = _fernet(conn)
    if fernet is None:
        return None
    try:
        return fernet.decrypt(token_cifrado.encode()).decode()
    except Exception:
        return None


def gerar_pin():
    """PIN aleatório de 6 dígitos, um por loja, gerado pelo sistema."""
    return "".join(secrets.choice("0123456789") for _ in range(6))
