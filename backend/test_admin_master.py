"""
Testes do Admin Master (admin_master.py) sobre o self-service.

Rodar:  python -m unittest test_admin_master -v
        python -m unittest test_selfservice test_admin_master -v
Flask test_client + SQLite temporário novo por teste + envs de teste.
Nada toca a Kiwify nem o SQLite Cloud; nenhum segredo real aqui.
"""
import hashlib
import hmac
import json
import os
import sqlite3
import tempfile
import unittest

# Envs ANTES de importar o app (mesmos valores de teste do self-service,
# para os dois arquivos rodarem juntos no mesmo processo).
_TMP = tempfile.mkdtemp(prefix="fidelidade-admin-test-")
os.environ["DATABASE_PATH"] = os.path.join(_TMP, "inicial.db")
os.environ["KIWIFY_WEBHOOK_TOKEN"] = "token-webhook-de-teste"
os.environ["KIWIFY_WEBHOOK_DEBUG_TOKEN"] = "1"  # só teste: token na resposta
os.environ["PAINEL_SECRET"] = "segredo-painel-de-teste-com-mais-de-32-bytes"
os.environ["LOJA_PIN"] = "1234"
os.environ.pop("SQLITE_CLOUD_CONNECTION_STRING", None)

from werkzeug.security import generate_password_hash  # noqa: E402

SENHA_ADMIN = "senha-admin-de-teste"
# pbkdf2 com poucas iterações só para o teste ser rápido; em produção
# usar o padrão do werkzeug (ver README).
HASH_ADMIN = generate_password_hash(SENHA_ADMIN, method="pbkdf2:sha256:1000")
os.environ["ADMIN_MASTER_PASSWORD_HASH"] = HASH_ADMIN
os.environ["ADMIN_MASTER_SECRET"] = "segredo-admin-de-teste-com-mais-de-32-bytes"
os.environ.pop("ADMIN_MASTER_TOKEN", None)
os.environ.pop("ADMIN_MASTER_USERNAME", None)  # padrão: DuJao22
os.environ.pop("ADMIN_MASTER_PASSWORD", None)

import admin_master  # noqa: E402,F401
import selfservice  # noqa: E402
from app import app  # noqa: E402

WEBHOOK_TOKEN = os.environ["KIWIFY_WEBHOOK_TOKEN"]


def assinar(corpo_bytes, chave=WEBHOOK_TOKEN):
    return hmac.new(chave.encode(), corpo_bytes, hashlib.sha1).hexdigest()


class AdminMasterTest(unittest.TestCase):
    def setUp(self):
        fd, caminho = tempfile.mkstemp(prefix="fidelidade-admin-", suffix=".db", dir=_TMP)
        os.close(fd)
        os.unlink(caminho)
        os.environ["DATABASE_PATH"] = caminho
        self.db_path = caminho
        selfservice._rate_limits.clear()
        # Restaura a config admin padrão a cada teste.
        os.environ["ADMIN_MASTER_PASSWORD_HASH"] = HASH_ADMIN
        os.environ["ADMIN_MASTER_SECRET"] = "segredo-admin-de-teste-com-mais-de-32-bytes"
        os.environ["PAINEL_SECRET"] = "segredo-painel-de-teste-com-mais-de-32-bytes"
        os.environ.pop("ADMIN_MASTER_TOKEN", None)
        os.environ.pop("ADMIN_MASTER_USERNAME", None)
        os.environ.pop("ADMIN_MASTER_PASSWORD", None)
        self.client = app.test_client()
        self._seq = 0

    # -- helpers ------------------------------------------------------------
    def webhook(self, evento, order_id=None, email="dona@loja.com.br", status=None):
        self._seq += 1
        payload = {
            "webhook_event_type": evento,
            "order_id": order_id or f"pedido-{self._seq}",
            "order_status": status or "",
            "Customer": {"email": email, "full_name": "Dona da Loja"},
        }
        corpo = json.dumps(payload).encode()
        return self.client.post(
            f"/api/webhooks/kiwify?signature={assinar(corpo)}",
            data=corpo, content_type="application/json",
        )

    def aprovar(self, order_id=None, email="dona@loja.com.br"):
        resp = self.webhook("order_approved", order_id=order_id,
                            email=email, status="paid")
        self.assertEqual(resp.status_code, 200, resp.get_json())
        return resp.get_json()

    def cadastrar_loja(self, token, slug="boutique-da-dona", nicho="roupa",
                       nome="Boutique da Dona"):
        resp = self.client.post(f"/api/ativar/{token}/concluir", json={
            "nicho": nicho, "nome": nome, "slug": slug, "cidade": "Contagem",
            "cor": "#7c3aed", "whatsapp": "(31) 99999-1234",
            "premio": "10% de desconto", "meta_selos": 8,
            "senha": "senha-forte-123",
            "produtos": [{"nome": "Vestido Floral", "preco": 89.9,
                          "categoria": "Vestidos"}],
        })
        self.assertEqual(resp.status_code, 201, resp.get_json())
        return resp.get_json()

    def loja_pronta(self, order_id="ped-1", email="dona@loja.com.br",
                    slug="boutique-da-dona", nicho="roupa", nome="Boutique da Dona"):
        dados = self.aprovar(order_id=order_id, email=email)
        self.cadastrar_loja(dados["token_debug"], slug=slug, nicho=nicho, nome=nome)
        return dados

    def login_admin(self, senha=SENHA_ADMIN, usuario="DuJao22"):
        return self.client.post(
            "/api/admin/login", json={"usuario": usuario, "senha": senha})

    def headers_admin(self):
        resp = self.login_admin()
        self.assertEqual(resp.status_code, 200, resp.get_json())
        return {"Authorization": f"Bearer {resp.get_json()['token']}"}

    def sql(self, consulta, params=()):
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        try:
            linhas = conn.execute(consulta, params).fetchall()
            conn.commit()
            return linhas
        finally:
            conn.close()

    # -- auth ---------------------------------------------------------------
    def test_login_certo_devolve_jwt_admin(self):
        resp = self.login_admin()
        self.assertEqual(resp.status_code, 200, resp.get_json())
        dados = resp.get_json()
        self.assertTrue(dados["ok"])
        self.assertEqual(dados["role"], "admin_master")
        self.assertEqual(dados["usuario"], "DuJao22")
        self.assertTrue(dados["token"])
        self.assertTrue(dados["expira_em"])
        # E o JWT abre os endpoints admin.
        headers = {"Authorization": f"Bearer {dados['token']}"}
        self.assertEqual(
            self.client.get("/api/admin/resumo", headers=headers).status_code, 200)

    def test_login_errado_401_generico(self):
        for senha in ("errada", "", None):
            resp = self.login_admin(senha=senha)
            self.assertEqual(resp.status_code, 401)
            self.assertEqual(resp.get_json()["erro"], "credenciais inválidas")
        # Usuário errado/ausente responde igual (não entrega qual falhou),
        # mesmo com a senha certa; maiúsculas/minúsculas não importam.
        for usuario in ("outro-usuario", "", None):
            resp = self.login_admin(usuario=usuario)
            self.assertEqual(resp.status_code, 401)
            self.assertEqual(resp.get_json()["erro"], "credenciais inválidas")
        resp = self.client.post("/api/admin/login", json={"senha": SENHA_ADMIN})
        self.assertEqual(resp.status_code, 401)
        self.assertEqual(self.login_admin(usuario="dujao22").status_code, 200)
        self.assertEqual(self.login_admin(usuario=" DUJAO22 ").status_code, 200)

    def test_login_usuario_e_senha_em_texto_env(self):
        # Só ADMIN_MASTER_PASSWORD (sem hash/token): usuário padrão DuJao22.
        os.environ.pop("ADMIN_MASTER_PASSWORD_HASH")
        os.environ["ADMIN_MASTER_PASSWORD"] = "senha-texto-de-teste"
        resp = self.login_admin(senha="senha-texto-de-teste")
        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.assertEqual(resp.get_json()["usuario"], "DuJao22")
        # A senha em texto nunca volta na resposta.
        self.assertNotIn("senha-texto-de-teste", json.dumps(resp.get_json()))
        headers = {"Authorization": f"Bearer {resp.get_json()['token']}"}
        self.assertEqual(
            self.client.get("/api/admin/resumo", headers=headers).status_code, 200)
        self.assertEqual(
            self.login_admin(senha="senha-texto-de-teste",
                             usuario="outro").status_code, 401)
        self.assertEqual(self.login_admin(senha="errada").status_code, 401)
        # A senha antiga do hash não entra mais sem a env do hash.
        self.assertEqual(self.login_admin().status_code, 401)

    def test_login_usuario_customizado_env(self):
        os.environ.pop("ADMIN_MASTER_PASSWORD_HASH")
        os.environ["ADMIN_MASTER_USERNAME"] = "joao.admin"
        os.environ["ADMIN_MASTER_PASSWORD"] = "senha-texto-de-teste"
        resp = self.login_admin(senha="senha-texto-de-teste",
                                usuario="joao.admin")
        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.assertEqual(resp.get_json()["usuario"], "joao.admin")
        # O padrão deixa de valer quando a env define outro usuário.
        self.assertEqual(
            self.login_admin(senha="senha-texto-de-teste").status_code, 401)

    def test_sem_env_admin_503_honesto(self):
        # Sistema único: sem setup e sem envs antigas, o admin responde
        # 503 pedindo o primeiro acesso em /setup (sem lista de chaves).
        os.environ.pop("ADMIN_MASTER_PASSWORD_HASH")
        os.environ.pop("ADMIN_MASTER_TOKEN", None)
        os.environ.pop("ADMIN_MASTER_PASSWORD", None)
        os.environ.pop("ADMIN_MASTER_SECRET", None)
        os.environ.pop("PAINEL_SECRET", None)
        resp = self.login_admin()
        self.assertEqual(resp.status_code, 503)
        self.assertIn("/setup", resp.get_json()["erro"])
        # Sem config, nem com Bearer qualquer os endpoints abrem.
        resp = self.client.get(
            "/api/admin/resumo", headers={"Authorization": "Bearer qualquer"})
        self.assertEqual(resp.status_code, 503)

    def test_login_com_token_env(self):
        os.environ.pop("ADMIN_MASTER_PASSWORD_HASH")
        os.environ["ADMIN_MASTER_TOKEN"] = "token-admin-longo-de-teste"
        self.assertEqual(self.login_admin(senha="token-admin-longo-de-teste").status_code, 200)
        self.assertEqual(self.login_admin(senha="outro").status_code, 401)

    def test_sem_jwt_ou_jwt_lojista_401(self):
        self.loja_pronta()
        self.assertEqual(self.client.get("/api/admin/resumo").status_code, 401)
        self.assertEqual(
            self.client.get("/api/admin/lojas",
                            headers={"Authorization": "Bearer lixo"}).status_code,
            401)
        # JWT do painel do lojista NÃO abre o admin (segredo derivado + role).
        resp = self.client.post("/api/painel/login", json={
            "slug": "boutique-da-dona", "email": "dona@loja.com.br",
            "senha": "senha-forte-123"})
        self.assertEqual(resp.status_code, 200)
        jwt_lojista = resp.get_json()["token"]
        self.assertEqual(
            self.client.get("/api/admin/resumo",
                            headers={"Authorization": f"Bearer {jwt_lojista}"}).status_code,
            401)
        # E o JWT admin não abre o painel do lojista.
        headers = self.headers_admin()
        self.assertEqual(
            self.client.get("/api/painel/loja", headers=headers).status_code, 401)

    def test_login_rate_limit(self):
        for _ in range(10):
            self.assertEqual(self.login_admin(senha="errada").status_code, 401)
        self.assertEqual(self.login_admin(senha="errada").status_code, 429)

    # -- resumo -------------------------------------------------------------
    def test_resumo_contagens(self):
        self.loja_pronta(order_id="ped-1")                       # loja ativa, vaga 1, token usado
        self.aprovar(order_id="ped-2", email="pendente@loja.com.br")  # token pendente, vaga 2
        dados3 = self.aprovar(order_id="ped-3", email="expirado@loja.com.br")
        self.sql("UPDATE tokens_cadastro SET expira_em='2020-01-01T00:00:00+00:00'"
                 " WHERE order_id='ped-3'")
        self.aprovar(order_id="ped-4", email="reembolsado@loja.com.br")
        self.webhook("order_refunded", order_id="ped-4",
                     email="reembolsado@loja.com.br", status="refunded")

        resumo = self.client.get("/api/admin/resumo",
                                 headers=self.headers_admin()).get_json()
        self.assertEqual(resumo["lojas"], {"total": 1, "ativas": 1, "suspensas": 0})
        self.assertEqual(resumo["vagas"]["total"], 30)
        self.assertEqual(resumo["vagas"]["ocupadas"], 3)  # ped-1,2,3 (reembolso liberou)
        self.assertEqual(resumo["vagas"]["livres"], 27)
        self.assertTrue(resumo["vagas"]["sem_mensalidade_disponivel"])
        self.assertEqual(resumo["tokens"]["usados"], 1)
        self.assertEqual(resumo["tokens"]["pendentes"], 1)
        self.assertEqual(resumo["tokens"]["expirados"], 1)
        self.assertEqual(resumo["tokens"]["invalidados"], 1)  # token do reembolso
        self.assertEqual(resumo["compras"]["aprovadas"], 3)
        self.assertEqual(resumo["compras"]["reembolsos"], 1)
        self.assertEqual(resumo["compras"]["chargebacks"], 0)
        self.assertTrue(dados3["token_debug"])

    # -- lista / busca / filtro ---------------------------------------------
    def test_lista_busca_e_filtros(self):
        self.loja_pronta(order_id="ped-1", email="dona@loja.com.br",
                         slug="boutique-da-dona", nome="Boutique da Dona")
        self.loja_pronta(order_id="ped-2", email="chef@burger.com.br",
                         slug="burger-do-chef", nicho="hamburgueria",
                         nome="Burger do Chef")
        headers = self.headers_admin()
        # Suspende a hamburgueria para testar o filtro de status.
        resp = self.client.post("/api/admin/lojas/burger-do-chef/suspender",
                                headers=headers, json={"motivo": "teste"})
        self.assertEqual(resp.status_code, 200)

        dados = self.client.get("/api/admin/lojas", headers=headers).get_json()
        self.assertEqual(dados["total"], 2)
        boutique = [l for l in dados["lojas"] if l["slug"] == "boutique-da-dona"][0]
        self.assertEqual(boutique["status"], "ativa")
        self.assertEqual(boutique["vaga"], 1)
        self.assertEqual(boutique["num_produtos"], 1)
        self.assertEqual(boutique["admin_email_mascarado"], "d***@loja.com.br")
        # E-mail completo não vaza na lista.
        self.assertNotIn("dona@loja.com.br", json.dumps(dados))

        busca = self.client.get("/api/admin/lojas?busca=burger",
                                headers=headers).get_json()
        self.assertEqual([l["slug"] for l in busca["lojas"]], ["burger-do-chef"])
        busca_email = self.client.get("/api/admin/lojas?busca=chef@",
                                      headers=headers).get_json()
        self.assertEqual(busca_email["total"], 1)

        nicho = self.client.get("/api/admin/lojas?nicho=roupa",
                                headers=headers).get_json()
        self.assertEqual([l["slug"] for l in nicho["lojas"]], ["boutique-da-dona"])

        suspensas = self.client.get("/api/admin/lojas?status=suspensa",
                                    headers=headers).get_json()
        self.assertEqual([l["slug"] for l in suspensas["lojas"]], ["burger-do-chef"])
        ativas = self.client.get("/api/admin/lojas?status=ativa",
                                 headers=headers).get_json()
        self.assertEqual([l["slug"] for l in ativas["lojas"]], ["boutique-da-dona"])

        self.assertEqual(
            self.client.get("/api/admin/lojas?nicho=padaria",
                            headers=headers).status_code, 400)
        self.assertEqual(
            self.client.get("/api/admin/lojas?status=voando",
                            headers=headers).status_code, 400)

    def test_detalhe_loja(self):
        self.loja_pronta(order_id="ped-1")
        # Um cartão fidelidade para o resumo do cartão.
        resp = self.client.post("/api/cartoes", json={
            "loja_slug": "boutique-da-dona", "loja_nome": "Boutique da Dona",
            "nome": "Maria", "whatsapp": "31988887777"})
        self.assertEqual(resp.status_code, 201)

        headers = self.headers_admin()
        dados = self.client.get("/api/admin/lojas/boutique-da-dona",
                                headers=headers).get_json()
        loja = dados["loja"]
        self.assertEqual(loja["status"], "ativa")
        self.assertEqual(loja["admin"]["email"], "dona@loja.com.br")
        self.assertEqual(loja["admin"]["email_mascarado"], "d***@loja.com.br")
        self.assertEqual(len(loja["produtos"]), 1)
        self.assertEqual(loja["cartao_resumo"]["total_cartoes"], 1)
        self.assertEqual(loja["compra"]["order_id"], "ped-1")
        self.assertEqual(loja["compra"]["status"], "aprovado")
        self.assertEqual(loja["vaga_numero"], 1)
        self.assertEqual(loja["token_status"], "usado")

        self.assertEqual(
            self.client.get("/api/admin/lojas/nao-existe",
                            headers=headers).status_code, 404)

    # -- suspender / reativar -------------------------------------------------
    def test_suspender_e_reativar_reflete_publica_e_painel(self):
        self.loja_pronta(order_id="ped-1")
        headers = self.headers_admin()
        # Sessão do lojista aberta antes da suspensão.
        resp = self.client.post("/api/painel/login", json={
            "slug": "boutique-da-dona", "email": "dona@loja.com.br",
            "senha": "senha-forte-123"})
        jwt_lojista = {"Authorization": f"Bearer {resp.get_json()['token']}"}
        self.assertEqual(
            self.client.get("/api/lojas-dinamicas/boutique-da-dona").status_code, 200)

        resp = self.client.post("/api/admin/lojas/boutique-da-dona/suspender",
                                headers=headers, json={"motivo": "inadimplência"})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.assertEqual(resp.get_json()["status"], "suspensa")
        self.assertFalse(resp.get_json()["ja_estava"])
        # Pública indisponível, login e sessão do painel barrados.
        self.assertEqual(
            self.client.get("/api/lojas-dinamicas/boutique-da-dona").status_code, 404)
        self.assertEqual(self.client.post("/api/painel/login", json={
            "slug": "boutique-da-dona", "email": "dona@loja.com.br",
            "senha": "senha-forte-123"}).status_code, 403)
        self.assertEqual(
            self.client.get("/api/painel/loja", headers=jwt_lojista).status_code, 403)
        resumo = self.client.get("/api/admin/resumo", headers=headers).get_json()
        self.assertEqual(resumo["lojas"]["suspensas"], 1)

        resp = self.client.post("/api/admin/lojas/boutique-da-dona/ativar",
                                headers=headers, json={})
        self.assertEqual(resp.get_json()["status"], "ativa")
        self.assertEqual(
            self.client.get("/api/lojas-dinamicas/boutique-da-dona").status_code, 200)
        self.assertEqual(
            self.client.get("/api/painel/loja", headers=jwt_lojista).status_code, 200)

        # Idempotente + 404 + auditoria registrada.
        resp = self.client.post("/api/admin/lojas/boutique-da-dona/ativar",
                                headers=headers, json={})
        self.assertTrue(resp.get_json()["ja_estava"])
        self.assertEqual(
            self.client.post("/api/admin/lojas/nao-existe/suspender",
                             headers=headers, json={}).status_code, 404)
        acoes = self.sql("SELECT acao, alvo_id, motivo FROM admin_acoes ORDER BY id")
        self.assertEqual([a["acao"] for a in acoes],
                         ["suspender_loja", "ativar_loja", "ativar_loja"])
        self.assertEqual(acoes[0]["motivo"], "inadimplência")

    # -- reemissão ------------------------------------------------------------
    def test_reemitir_link_invalida_anterior(self):
        dados = self.aprovar(order_id="ped-1", email="dona@loja.com.br")
        token_antigo = dados["token_debug"]
        headers = self.headers_admin()

        resp = self.client.post("/api/admin/compras/ped-1/reemitir-link",
                                headers=headers, json={"motivo": "link perdido"})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        novo = resp.get_json()
        self.assertNotEqual(novo["token"], token_antigo)
        self.assertIn(f"/ativar/{novo['token']}", novo["links"]["vitrine"])
        self.assertIn(f"/ativar/{novo['token']}", novo["links"]["cardapio"])
        self.assertTrue(novo["outbox_registrado"])
        self.assertEqual(novo["email_mascarado"], "d***@loja.com.br")

        # Antigo invalidado, novo válido e utilizável uma única vez.
        self.assertEqual(
            self.client.get(f"/api/ativar/{token_antigo}").get_json()["status"],
            "invalido")
        self.assertEqual(
            self.client.get(f"/api/ativar/{novo['token']}").get_json()["status"],
            "valido")
        # Outbox ganhou o novo link (webhook + reemissão).
        outbox = self.sql("SELECT corpo FROM outbox_emails ORDER BY id")
        self.assertEqual(len(outbox), 2)
        self.assertIn(novo["token"], outbox[1]["corpo"])
        # Só o hash do novo token está em tokens_cadastro.
        hashes = [r["token_hash"] for r in self.sql("SELECT token_hash FROM tokens_cadastro")]
        self.assertNotIn(novo["token"], hashes)
        self.assertIn(hashlib.sha256(novo["token"].encode()).hexdigest(), hashes)
        # Auditoria sem token em claro.
        acoes = self.sql("SELECT acao, detalhes FROM admin_acoes")
        self.assertEqual([a["acao"] for a in acoes], ["reemitir_link"])
        self.assertNotIn(novo["token"], acoes[0]["detalhes"])

        self.cadastrar_loja(novo["token"])
        # Compra que já cadastrou loja não ganha novo link.
        resp = self.client.post("/api/admin/compras/ped-1/reemitir-link",
                                headers=headers, json={})
        self.assertEqual(resp.status_code, 409)

    def test_reemitir_por_email_sem_compra_exige_motivo(self):
        headers = self.headers_admin()
        # Sem compra e sem motivo: recusado, nada criado.
        resp = self.client.post("/api/admin/compras/reemitir-link",
                                headers=headers,
                                json={"email": "manual@loja.com.br"})
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(len(self.sql("SELECT * FROM pedidos_kiwify")), 0)
        # Sem compra e sem e-mail: 404 orientando.
        resp = self.client.post("/api/admin/compras/nao-existe/reemitir-link",
                                headers=headers, json={})
        self.assertEqual(resp.status_code, 404)

        resp = self.client.post(
            "/api/admin/compras/reemitir-link", headers=headers,
            json={"email": "manual@loja.com.br",
                  "motivo": "venda manual confirmada no Pix"})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        dados = resp.get_json()
        self.assertTrue(dados["compra_manual_criada"])
        self.assertEqual(dados["vaga_numero"], 1)
        self.assertEqual(
            self.client.get(f"/api/ativar/{dados['token']}").get_json()["status"],
            "valido")
        # Reemitir de novo pelo mesmo e-mail reaproveita a compra manual.
        resp = self.client.post("/api/admin/compras/reemitir-link",
                                headers=headers,
                                json={"email": "manual@loja.com.br"})
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(resp.get_json()["compra_manual_criada"])
        self.assertEqual(resp.get_json()["order_id"], dados["order_id"])

    def test_reemitir_compra_reembolsada_409(self):
        self.aprovar(order_id="ped-1")
        self.webhook("order_refunded", order_id="ped-1", status="refunded")
        resp = self.client.post("/api/admin/compras/ped-1/reemitir-link",
                                headers=self.headers_admin(), json={})
        self.assertEqual(resp.status_code, 409)

    # -- liberar vaga ---------------------------------------------------------
    def test_liberar_vaga_sem_motivo_recusado(self):
        self.aprovar(order_id="ped-1")
        headers = self.headers_admin()
        for corpo in ({"vaga": 1}, {"order_id": "ped-1"},
                      {"vaga": 1, "motivo": "  "}):
            resp = self.client.post("/api/admin/vagas/liberar",
                                    headers=headers, json=corpo)
            self.assertEqual(resp.status_code, 400, corpo)
        # Vaga continua ocupada e nada foi auditado.
        self.assertEqual(self.client.get("/api/vagas").get_json()["ocupadas"], 1)
        self.assertEqual(len(self.sql("SELECT * FROM admin_acoes")), 0)

    def test_liberar_vaga_com_motivo_e_auditoria(self):
        self.loja_pronta(order_id="ped-1")
        self.aprovar(order_id="ped-2", email="outra@loja.com.br")
        headers = self.headers_admin()

        resp = self.client.post(
            "/api/admin/vagas/liberar", headers=headers,
            json={"vaga": 1, "motivo": "compra de teste do João"})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        dados = resp.get_json()
        self.assertEqual(dados["order_id"], "ped-1")
        self.assertEqual(dados["vaga_liberada"], 1)
        self.assertEqual(dados["vagas"]["ocupadas"], 1)
        self.assertEqual(dados["vagas"]["livres"], 29)
        # Por padrão a loja segue no ar (só a vaga foi liberada).
        self.assertFalse(dados["loja_suspensa"])
        self.assertEqual(
            self.client.get("/api/lojas-dinamicas/boutique-da-dona").status_code, 200)

        # A próxima compra aprovada reaproveita a vaga 1.
        nova = self.aprovar(order_id="ped-3", email="nova@loja.com.br")
        self.assertEqual(nova["vaga_numero"], 1)

        # Auditoria com motivo; endpoint de ações lista.
        acoes = self.client.get("/api/admin/acoes", headers=headers).get_json()
        self.assertEqual(acoes["total"], 1)
        self.assertEqual(acoes["acoes"][0]["acao"], "liberar_vaga")
        self.assertEqual(acoes["acoes"][0]["motivo"], "compra de teste do João")
        self.assertEqual(acoes["acoes"][0]["detalhes"]["vaga_liberada"], 1)

        # Liberar de novo a mesma compra (sem vaga) = 409; vaga vazia = 404.
        self.assertEqual(self.client.post(
            "/api/admin/vagas/liberar", headers=headers,
            json={"order_id": "ped-1", "motivo": "de novo"}).status_code, 409)
        self.assertEqual(self.client.post(
            "/api/admin/vagas/liberar", headers=headers,
            json={"vaga": 25, "motivo": "ninguém"}).status_code, 404)
        self.assertEqual(self.client.post(
            "/api/admin/vagas/liberar", headers=headers,
            json={"motivo": "sem alvo"}).status_code, 400)


if __name__ == "__main__":
    unittest.main()
