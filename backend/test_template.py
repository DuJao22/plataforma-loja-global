"""
Testes do template padrão de loja (pedido de João, 2026-12-20):
estrutura única das lojas de referência, loja nova nasce do template
mudando só o pessoal, admin troca cores/seções e reflete, e loja de
referência/demo por seed idempotente sem misturar com loja real.

Rodar:  python -m unittest test_template -v
"""
import hashlib
import hmac
import json
import os
import tempfile
import unittest

_TMP = tempfile.mkdtemp(prefix="template-test-")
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


class TemplatePadraoTest(unittest.TestCase):
    def setUp(self):
        self._envs_salvas = {k: os.environ.get(k) for k in ENVS_SEGREDO}
        for k in ENVS_SEGREDO:
            os.environ.pop(k, None)
        fd, caminho = tempfile.mkstemp(prefix="template-", suffix=".db",
                                       dir=_TMP)
        os.close(fd)
        os.unlink(caminho)
        os.environ["DATABASE_PATH"] = caminho
        selfservice._rate_limits.clear()
        self.client = app.test_client()
        resp = self.client.post("/api/setup", json={
            "usuario": "DuJao22", "senha": "senha-teste-admin",
            "connection_string": ""})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.token_webhook = resp.get_json()["webhook_token"]
        login = self.client.post("/api/admin/login", json={
            "usuario": "DuJao22", "senha": "senha-teste-admin"})
        self.assertEqual(login.status_code, 200, login.get_json())
        self.admin = {"Authorization":
                      f"Bearer {login.get_json()['token']}"}

    def tearDown(self):
        for k, v in self._envs_salvas.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def criar_loja(self, slug="loja-teste", nicho="roupa", **extra):
        corpo = json.dumps({
            "webhook_event_type": "order_approved",
            "order_id": f"pedido-{slug}", "order_status": "paid",
            "Customer": {"email": f"dona@{slug}.com.br"},
        }).encode()
        sig = hmac.new(self.token_webhook.encode(), corpo,
                       hashlib.sha1).hexdigest()
        resp = self.client.post(f"/api/webhooks/kiwify?signature={sig}",
                                data=corpo, content_type="application/json")
        self.assertEqual(resp.status_code, 200, resp.get_json())
        links = self.client.get("/api/admin/links-cadastro",
                                headers=self.admin).get_json()["links"]
        token = [l for l in links
                 if f"dona@{slug}" in (l.get("email") or "") or True][0]
        token = token["url_cadastro"].rstrip("/").split("/")[-1]
        dados = {
            "nicho": nicho, "slug": slug, "nome": "Loja Teste",
            "cidade": "Contagem/MG", "whatsapp": "31999999999",
            "senha": "senha-loja-teste",
            "produtos": [{"nome": "Peça teste", "preco": 49.9,
                          "categoria": "Novidades"}],
        }
        dados.update(extra)
        resp = self.client.post(f"/api/ativar/{token}/concluir", json=dados)
        self.assertEqual(resp.status_code, 201, resp.get_json())
        return resp.get_json()

    # -- template público ---------------------------------------------------
    def test_template_publico_dos_dois_nichos(self):
        for nicho in ("roupa", "hamburgueria"):
            resp = self.client.get(f"/api/template/{nicho}")
            self.assertEqual(resp.status_code, 200)
            template = resp.get_json()["template"]
            self.assertEqual(template["nicho"], nicho)
            self.assertTrue(template["secoes"])
            self.assertIn("catalogo", [s["id"] for s in template["secoes"]])
            self.assertIn("logo_url", template["campos_pessoais"])
            self.assertIn("cartao_fidelidade", template["funcionalidades"])
        self.assertEqual(self.client.get("/api/template/petshop")
                         .status_code, 400)

    # -- loja nova nasce do template, só o pessoal muda ---------------------
    def test_loja_sem_cor_nasce_com_cor_do_template(self):
        criada = self.criar_loja(logo_url="https://exemplo.com/logo.png",
                                 descricao="Moda da loja teste",
                                 endereco="Rua A, 123",
                                 horario="Seg a sáb, 9h às 18h")
        self.assertFalse(criada["cor_personalizada"])
        self.assertEqual(criada["cor_accent"],
                         criada["template"]["cores"]["accent"])
        loja = self.client.get("/api/lojas-dinamicas/loja-teste").get_json()
        self.assertEqual(loja["logo_url"], "https://exemplo.com/logo.png")
        self.assertEqual(loja["descricao"], "Moda da loja teste")
        self.assertEqual(loja["endereco"], "Rua A, 123")
        self.assertFalse(loja["demonstrativa"])
        self.assertTrue(loja["usa_template_padrao"])
        self.assertIn("catalogo", loja["secoes_ativas"])
        self.assertEqual(loja["template"]["id"], "template-roupa")

    def test_loja_com_cor_propria_mantem_a_dela(self):
        criada = self.criar_loja(slug="loja-cor", cor="#2456a6")
        self.assertTrue(criada["cor_personalizada"])
        loja = self.client.get("/api/lojas-dinamicas/loja-cor").get_json()
        self.assertNotEqual(loja["cor_accent"],
                            loja["template"]["cores"]["accent"])

    def test_logo_invalida_recusada(self):
        corpo = json.dumps({
            "webhook_event_type": "order_approved",
            "order_id": "pedido-logo", "order_status": "paid",
            "Customer": {"email": "logo@loja.com.br"},
        }).encode()
        sig = hmac.new(self.token_webhook.encode(), corpo,
                       hashlib.sha1).hexdigest()
        self.client.post(f"/api/webhooks/kiwify?signature={sig}",
                         data=corpo, content_type="application/json")
        links = self.client.get("/api/admin/links-cadastro",
                                headers=self.admin).get_json()["links"]
        token = links[0]["url_cadastro"].rstrip("/").split("/")[-1]
        resp = self.client.post(f"/api/ativar/{token}/concluir", json={
            "nicho": "roupa", "slug": "loja-logo", "nome": "Loja Logo",
            "cidade": "Contagem/MG", "whatsapp": "31999999999",
            "senha": "senha-loja-teste", "logo_url": "sem-http",
            "produtos": [{"nome": "Peça", "preco": 10}]})
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.get_json()["campo"], "logo_url")

    # -- admin troca o template e reflete ------------------------------------
    def test_admin_troca_cor_e_secoes_reflete_na_loja_padrao(self):
        self.criar_loja(slug="loja-padrao")
        self.criar_loja(slug="loja-propria", cor="#2456a6")
        # Sem login admin, não troca.
        self.assertEqual(self.client.put("/api/admin/template/roupa",
                                         json={}).status_code, 401)
        resp = self.client.put("/api/admin/template/roupa", headers=self.admin,
                               json={
                                   "cores": {"accent": "#7c3aed",
                                             "canvas": "#12081f"},
                                   "secoes": [{"id": "beneficios",
                                               "ativo": False}],
                               })
        self.assertEqual(resp.status_code, 200, resp.get_json())
        template = resp.get_json()["template"]
        self.assertEqual(template["versao"], 2)
        self.assertEqual(template["cores"]["accent"], "#7c3aed")
        # Seções não citadas continuam; beneficios desligada.
        ids = [s["id"] for s in template["secoes"]]
        self.assertIn("catalogo", ids)
        padrao = self.client.get(
            "/api/lojas-dinamicas/loja-padrao").get_json()
        self.assertEqual(padrao["cor_accent"], "#7c3aed")
        self.assertNotIn("beneficios", padrao["secoes_ativas"])
        self.assertIn("catalogo", padrao["secoes_ativas"])
        # Loja com cor própria não é sobrescrita; seções valem para todas.
        propria = self.client.get(
            "/api/lojas-dinamicas/loja-propria").get_json()
        self.assertNotEqual(propria["cor_accent"], "#7c3aed")
        self.assertNotIn("beneficios", propria["secoes_ativas"])

    def test_admin_template_invalido_recusado(self):
        resp = self.client.put("/api/admin/template/roupa",
                               headers=self.admin,
                               json={"cores": {"accent": "roxo"}})
        self.assertEqual(resp.status_code, 400)
        resp = self.client.put("/api/admin/template/roupa",
                               headers=self.admin,
                               json={"secoes": [{"id": "inexistente",
                                                 "ativo": True}]})
        self.assertEqual(resp.status_code, 400)

    # -- loja de referência/demo ---------------------------------------------
    def test_loja_de_referencia_seed_idempotente_e_demo(self):
        resp = self.client.post("/api/admin/lojas-referencia",
                                headers=self.admin,
                                json={"nicho": "roupa"})
        self.assertEqual(resp.status_code, 201, resp.get_json())
        self.assertTrue(resp.get_json()["criada"])
        # De novo: não duplica.
        resp = self.client.post("/api/admin/lojas-referencia",
                                headers=self.admin,
                                json={"nicho": "roupa"})
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(resp.get_json()["criada"])
        loja = self.client.get(
            "/api/lojas-dinamicas/referencia-roupa").get_json()
        self.assertTrue(loja["demonstrativa"])
        self.assertTrue(loja["produtos"])
        self.assertTrue(all("DEMO" in p["nome"]
                            for p in loja["produtos"]))
        # Não ocupa vaga dos 30 nem mistura com loja real.
        vagas = self.client.get("/api/vagas").get_json()
        self.assertEqual(vagas["ocupadas"], 0)
        lista = self.client.get("/api/admin/lojas",
                                headers=self.admin).get_json()["lojas"]
        ref = [l for l in lista if l["slug"] == "referencia-roupa"]
        self.assertEqual(len(ref), 1)
        self.assertTrue(ref[0]["demonstrativa"])
        refs = self.client.get("/api/admin/lojas-referencia",
                               headers=self.admin).get_json()["referencias"]
        self.assertTrue([r for r in refs if r["nicho"] == "roupa"][0]
                        ["existe"])
        self.assertFalse([r for r in refs
                          if r["nicho"] == "hamburgueria"][0]["existe"])

    def test_referencia_hamburgueria_e_vitrine_saas(self):
        resp = self.client.post("/api/admin/lojas-referencia",
                                headers=self.admin,
                                json={"nicho": "hamburgueria"})
        self.assertEqual(resp.status_code, 201, resp.get_json())
        vitrine = self.client.get(
            "/api/vitrine/referencia-cardapio").get_json()
        self.assertTrue(vitrine["loja"]["demonstrativa"])
        self.assertEqual(vitrine["template"]["id"], "template-hamburgueria")
        self.assertIn("catalogo", vitrine["secoes_ativas"])


if __name__ == "__main__":
    unittest.main()
