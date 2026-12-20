"""
Testes do sistema único (setup -> checkout/webhook -> link dentro do
sistema -> loja com PIN aleatório), SEM nenhuma env de segredo.

Rodar:  python -m unittest test_sistema -v
"""
import hashlib
import hmac
import json
import os
import tempfile
import unittest

_TMP = tempfile.mkdtemp(prefix="sistema-test-")
os.environ["DATABASE_PATH"] = os.path.join(_TMP, "inicial.db")
for _env in ("KIWIFY_WEBHOOK_TOKEN", "PAINEL_SECRET", "ADMIN_MASTER_SECRET",
             "ADMIN_MASTER_PASSWORD", "ADMIN_MASTER_PASSWORD_HASH",
             "ADMIN_MASTER_TOKEN", "ADMIN_MASTER_USERNAME", "LOJA_PIN",
             "SQLITE_CLOUD_CONNECTION_STRING", "KIWIFY_WEBHOOK_DEBUG_TOKEN"):
    os.environ.pop(_env, None)

import selfservice  # noqa: E402
from app import app  # noqa: E402

ENVS_SEGREDO = ("KIWIFY_WEBHOOK_TOKEN", "PAINEL_SECRET", "ADMIN_MASTER_SECRET",
                "ADMIN_MASTER_PASSWORD", "ADMIN_MASTER_PASSWORD_HASH",
                "ADMIN_MASTER_TOKEN", "ADMIN_MASTER_USERNAME", "LOJA_PIN",
                "SQLITE_CLOUD_CONNECTION_STRING", "KIWIFY_WEBHOOK_DEBUG_TOKEN")


class SistemaUnicoTest(unittest.TestCase):
    def setUp(self):
        # Guarda/restaura envs para não afetar os outros arquivos de teste.
        self._envs_salvas = {k: os.environ.get(k) for k in ENVS_SEGREDO}
        for k in ENVS_SEGREDO:
            os.environ.pop(k, None)
        fd, caminho = tempfile.mkstemp(prefix="sistema-", suffix=".db", dir=_TMP)
        os.close(fd)
        os.unlink(caminho)
        os.environ["DATABASE_PATH"] = caminho
        self.db_path = caminho
        selfservice._rate_limits.clear()
        self.client = app.test_client()

    def tearDown(self):
        for k, v in self._envs_salvas.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    # -- helpers -------------------------------------------------------------
    def fazer_setup(self, usuario="DuJao22", senha="senha-do-joao-teste"):
        resp = self.client.post("/api/setup", json={
            "usuario": usuario, "senha": senha, "connection_string": ""})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        return resp.get_json()

    def login_admin(self, usuario="DuJao22", senha="senha-do-joao-teste"):
        return self.client.post("/api/admin/login",
                                json={"usuario": usuario, "senha": senha})

    def webhook_aprovado(self, token_webhook, order_id="pedido-1",
                         email="dona@loja.com.br"):
        corpo = json.dumps({
            "webhook_event_type": "order_approved",
            "order_id": order_id, "order_status": "paid",
            "Customer": {"email": email},
        }).encode()
        sig = hmac.new(token_webhook.encode(), corpo, hashlib.sha1).hexdigest()
        return self.client.post(f"/api/webhooks/kiwify?signature={sig}",
                                data=corpo, content_type="application/json")

    # -- testes ---------------------------------------------------------------
    def test_setup_primeiro_acesso_e_fechamento(self):
        status = self.client.get("/api/setup/status").get_json()
        self.assertFalse(status["configurado"])
        # Antes do setup, admin/webhook pedem o /setup (sem lista de chaves).
        self.assertEqual(self.login_admin().status_code, 503)

        dados = self.fazer_setup()
        self.assertTrue(dados["webhook_token"])  # gerado pelo sistema
        self.assertIn("/api/webhooks/kiwify", dados["webhook_url"])

        status = self.client.get("/api/setup/status").get_json()
        self.assertTrue(status["configurado"])
        # /setup fecha depois de configurado.
        resp = self.client.post("/api/setup", json={
            "usuario": "outro", "senha": "outra-senha-teste"})
        self.assertEqual(resp.status_code, 409)
        # Login admin com o usuário/senha do setup.
        self.assertEqual(self.login_admin().status_code, 200)
        self.assertEqual(self.login_admin(senha="errada-123").status_code, 401)

    def test_fluxo_completo_sem_env(self):
        dados = self.fazer_setup()
        token_webhook = dados["webhook_token"]

        # Pagamento aprovado libera o cadastro dentro do sistema.
        resp = self.webhook_aprovado(token_webhook)
        self.assertEqual(resp.status_code, 200, resp.get_json())

        # Cliente pega o link na página de obrigado, pelo e-mail da compra.
        resp = self.client.post("/api/obrigado/consultar",
                                json={"email": "dona@loja.com.br"})
        corpo = resp.get_json()
        self.assertEqual(corpo["status"], "aprovado")
        self.assertIn("/ativar/", corpo["url_cadastro"])
        token = corpo["url_cadastro"].rsplit("/", 1)[1]

        # Admin também vê o link no painel.
        jwt_admin = self.login_admin().get_json()["token"]
        links = self.client.get(
            "/api/admin/links-cadastro",
            headers={"Authorization": f"Bearer {jwt_admin}"}).get_json()
        self.assertEqual(links["total"], 1)
        self.assertIn(token, links["links"][0]["url_cadastro"])

        # Cadastro da loja gera PIN aleatório de 6 dígitos.
        resp = self.client.post(f"/api/ativar/{token}/concluir", json={
            "nicho": "roupa", "nome": "Boutique Teste", "slug": "boutique-teste",
            "cidade": "Contagem", "cor": "#7c3aed",
            "whatsapp": "31999991234", "senha": "senha-lojista-teste",
            "produtos": [{"nome": "Vestido", "preco": 99.9}],
        })
        self.assertEqual(resp.status_code, 201, resp.get_json())
        pin = resp.get_json()["pin"]
        self.assertRegex(pin, r"^\d{6}$")

        # Cartão fidelidade: carimbo só com o PIN daquela loja.
        cartao = self.client.post("/api/cartoes", json={
            "loja_slug": "boutique-teste", "loja_nome": "Boutique Teste",
            "nome": "Cliente", "whatsapp": "31988887777"}).get_json()
        codigo = cartao["codigo"]
        self.assertEqual(self.client.post(
            f"/api/cartoes/{codigo}/carimbo",
            json={"pin": "000000"}).status_code, 403)
        resp = self.client.post(f"/api/cartoes/{codigo}/carimbo",
                                json={"pin": pin})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.assertEqual(resp.get_json()["selos"], 1)

        # Painel do lojista mostra o PIN; admin pode regenerar.
        login = self.client.post("/api/painel/login", json={
            "slug": "boutique-teste", "email": "dona@loja.com.br",
            "senha": "senha-lojista-teste"})
        self.assertEqual(login.status_code, 200, login.get_json())
        painel = self.client.get(
            "/api/painel/loja",
            headers={"Authorization": f"Bearer {login.get_json()['token']}"}
        ).get_json()
        self.assertEqual(painel["pin"], pin)

        detalhe = self.client.get(
            "/api/admin/lojas/boutique-teste",
            headers={"Authorization": f"Bearer {jwt_admin}"}).get_json()
        self.assertEqual(detalhe["pin"], pin)
        novo = self.client.post(
            "/api/admin/lojas/boutique-teste/pin/regenerar",
            headers={"Authorization": f"Bearer {jwt_admin}"}).get_json()
        self.assertRegex(novo["pin"], r"^\d{6}$")

    def test_configuracoes_e_troca_de_senha(self):
        dados = self.fazer_setup()
        jwt_admin = self.login_admin().get_json()["token"]
        headers = {"Authorization": f"Bearer {jwt_admin}"}
        config = self.client.get("/api/admin/configuracoes",
                                 headers=headers).get_json()
        self.assertEqual(config["webhook_token"], dados["webhook_token"])
        self.assertIn("pay.kiwify.com.br/v9oeSLZ", config["checkout_url"])

        resp = self.client.put("/api/admin/configuracoes", headers=headers,
                               json={"senha_atual": "senha-do-joao-teste",
                                     "nova_senha": "nova-senha-teste-1"})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.assertEqual(self.login_admin().status_code, 401)
        self.assertEqual(
            self.login_admin(senha="nova-senha-teste-1").status_code, 200)

    def test_paginas_do_sistema(self):
        oferta = self.client.get("/comprar")
        self.assertEqual(oferta.status_code, 200)
        self.assertIn(b"pay.kiwify.com.br/v9oeSLZ", oferta.data)
        self.assertIn(b"R$ 100", oferta.data)
        self.assertEqual(self.client.get("/setup").status_code, 200)
        self.assertEqual(self.client.get("/obrigado").status_code, 200)
        self.assertEqual(
            self.client.get("/admin/configuracoes").status_code, 200)
        health = self.client.get("/api/health").get_json()
        self.assertTrue(health["ok"])
        self.assertFalse(health["configurado"])


if __name__ == "__main__":
    unittest.main()
