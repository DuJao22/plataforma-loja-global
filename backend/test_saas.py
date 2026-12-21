"""
Testes do backend SaaS completo (saas.py): planos/assinaturas, vitrine
com pedidos, conta do cliente, painel do lojista (produtos/variações/
estoque/equipe/permissões), admin SaaS e IA sem chave.

Mesmo padrão de test_sistema.py: sem env de segredo, /setup cria o
admin, webhook Kiwify assinado libera o cadastro e a loja nasce pelo
/api/ativar/<token>/concluir.

Rodar:  python -m unittest test_saas -v
"""
import hashlib
import hmac
import json
import os
import tempfile
import unittest

_TMP = tempfile.mkdtemp(prefix="saas-test-")
os.environ["DATABASE_PATH"] = os.path.join(_TMP, "inicial.db")
ENVS_SEGREDO = ("ADMIN_USUARIO", "ADMIN_SENHA", "TURSO_URL", "TURSO_TOKEN", "BANCO_URL", "BANCO_TOKEN", "KIWIFY_WEBHOOK_TOKEN", "PAINEL_SECRET", "ADMIN_MASTER_SECRET",
                "ADMIN_MASTER_PASSWORD", "ADMIN_MASTER_PASSWORD_HASH",
                "ADMIN_MASTER_TOKEN", "ADMIN_MASTER_USERNAME", "LOJA_PIN",
                "SQLITE_CLOUD_CONNECTION_STRING", "KIWIFY_WEBHOOK_DEBUG_TOKEN")
for _env in ENVS_SEGREDO:
    os.environ.pop(_env, None)

import selfservice  # noqa: E402
from app import app  # noqa: E402


class SaasTest(unittest.TestCase):
    def setUp(self):
        self._envs_salvas = {k: os.environ.get(k) for k in ENVS_SEGREDO}
        for k in ENVS_SEGREDO:
            os.environ.pop(k, None)
        fd, caminho = tempfile.mkstemp(prefix="saas-", suffix=".db", dir=_TMP)
        os.close(fd)
        os.unlink(caminho)
        os.environ["DATABASE_PATH"] = caminho
        selfservice._rate_limits.clear()
        self.client = app.test_client()
        resp = self.client.post("/api/setup", json={
            "usuario": "DuJao22", "senha": "senha-admin-teste",
            "connection_string": ""})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.webhook_token = resp.get_json()["webhook_token"]
        login = self.client.post("/api/admin/login", json={
            "usuario": "DuJao22", "senha": "senha-admin-teste"})
        self.assertEqual(login.status_code, 200, login.get_json())
        self.admin = {"Authorization": f"Bearer {login.get_json()['token']}"}

    def tearDown(self):
        for k, v in self._envs_salvas.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    # -- helpers -------------------------------------------------------------
    def criar_loja(self, slug="boutique-teste", email="dona@loja.com.br",
                   order_id="pedido-1", nome="Boutique Teste"):
        corpo = json.dumps({
            "webhook_event_type": "order_approved",
            "order_id": order_id, "order_status": "paid",
            "Customer": {"email": email},
        }).encode()
        sig = hmac.new(self.webhook_token.encode(), corpo,
                       hashlib.sha1).hexdigest()
        resp = self.client.post(f"/api/webhooks/kiwify?signature={sig}",
                                data=corpo, content_type="application/json")
        self.assertEqual(resp.status_code, 200, resp.get_json())
        resp = self.client.post("/api/obrigado/consultar",
                                json={"email": email})
        token = resp.get_json()["url_cadastro"].rsplit("/", 1)[1]
        resp = self.client.post(f"/api/ativar/{token}/concluir", json={
            "nicho": "roupa", "nome": nome, "slug": slug,
            "cidade": "Contagem", "cor": "#7c3aed",
            "whatsapp": "31999991234", "senha": "senha-lojista-teste",
            "produtos": [{"nome": "Vestido inicial", "preco": 99.9}],
        })
        self.assertEqual(resp.status_code, 201, resp.get_json())
        login = self.client.post("/api/painel/login", json={
            "slug": slug, "email": email, "senha": "senha-lojista-teste"})
        self.assertEqual(login.status_code, 200, login.get_json())
        headers = {"Authorization": f"Bearer {login.get_json()['token']}"}
        return slug, headers

    def criar_produto(self, headers, **campos):
        corpo = {"nome": "Camiseta", "preco": 100, "estoque": 5}
        corpo.update(campos)
        resp = self.client.post("/api/lojista/produtos", headers=headers,
                                json=corpo)
        self.assertEqual(resp.status_code, 201, resp.get_json())
        return resp.get_json()["produto"]

    # -- testes ---------------------------------------------------------------
    def test_seed_planos_e_plano_implicito(self):
        slug, headers = self.criar_loja()
        resp = self.client.get("/api/admin/planos", headers=self.admin)
        self.assertEqual(resp.status_code, 200, resp.get_json())
        planos = {p["id"]: p for p in resp.get_json()["planos"]}
        self.assertEqual(planos["basico"]["limite_produtos"], 50)
        self.assertEqual(planos["basico"]["limite_usuarios"], 1)
        self.assertEqual(planos["basico"]["preco_mensal"], 0)
        self.assertEqual(planos["profissional"]["limite_produtos"], 500)
        self.assertEqual(planos["profissional"]["limite_usuarios"], 3)
        self.assertIsNone(planos["premium"]["limite_produtos"])
        self.assertEqual(planos["premium"]["limite_usuarios"], 10)
        self.assertTrue(planos["premium"]["dominio_proprio"])
        # Loja sem assinatura = basico ativa implicitamente.
        resp = self.client.get("/api/lojista/plano", headers=headers)
        self.assertEqual(resp.get_json()["plano"]["id"], "basico")
        self.assertTrue(resp.get_json()["assinatura"]["implicita"])
        self.assertEqual(resp.get_json()["assinatura"]["status"], "ativa")

    def test_limite_produtos_do_plano(self):
        _slug, headers = self.criar_loja()
        # Admin reduz o limite do básico p/ 2 (loja já tem 1 produto).
        resp = self.client.put("/api/admin/planos/basico",
                               headers=self.admin,
                               json={"limite_produtos": 2})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.criar_produto(headers, nome="Segundo")
        resp = self.client.post("/api/lojista/produtos", headers=headers,
                                json={"nome": "Terceiro", "preco": 10})
        self.assertEqual(resp.status_code, 403, resp.get_json())
        self.assertIn("limite", resp.get_json()["erro"])
        self.assertIn("Básico", resp.get_json()["erro"])

    def test_produto_variacao_estoque_e_vitrine(self):
        slug, headers = self.criar_loja()
        produto = self.criar_produto(
            headers, categoria="Camisetas", tamanhos=["M"], cores=["preto"],
            variacoes=[{"tamanho": "M", "cor": "preto", "sku": "CAM-M-P",
                        "preco": 100, "estoque": 3},
                       {"tamanho": "G", "cor": "preto", "estoque": 2}])
        self.assertEqual(produto["estoque"], 5)
        self.assertEqual(len(produto["variacoes"]), 2)

        vitrine = self.client.get(f"/api/vitrine/{slug}").get_json()
        self.assertEqual(vitrine["loja"]["slug"], slug)
        self.assertIn("configuracao", vitrine)
        self.assertIn("categorias", vitrine)
        nomes = [p["nome"] for p in vitrine["produtos"]]
        self.assertIn("Camiseta", nomes)

        busca = self.client.get(
            f"/api/vitrine/{slug}/produtos?q=camiseta&tamanho=M"
            "&cor=preto&preco_max=150&ordenar=preco_asc").get_json()
        self.assertEqual(busca["total"], 1)
        detalhe = self.client.get(
            f"/api/vitrine/{slug}/produtos/{produto['id']}").get_json()
        self.assertEqual(detalhe["produto"]["id"], produto["id"])

        # Ajuste de estoque gera movimentação.
        variacao_id = produto["variacoes"][0]["id"]
        resp = self.client.post("/api/lojista/estoque/ajuste",
                                headers=headers,
                                json={"produto_id": produto["id"],
                                      "variacao_id": variacao_id,
                                      "quantidade": 2,
                                      "motivo": "reposição"})
        self.assertEqual(resp.get_json()["estoque"], 5)
        movs = self.client.get("/api/lojista/estoque/movimentacoes",
                               headers=headers).get_json()["movimentacoes"]
        self.assertEqual(movs[0]["tipo"], "ajuste")
        self.assertEqual(movs[0]["quantidade"], 2)

    def test_pedido_publico_baixa_estoque_crm_cupom_frete_e_cancela(self):
        slug, headers = self.criar_loja()
        self.client.put("/api/lojista/configuracao", headers=headers, json={
            "frete_fixo": 10, "frete_gratis_acima": 200,
            "link_pagamento": "https://pay.exemplo.com/loja"})
        self.client.post("/api/lojista/cupons", headers=headers, json={
            "codigo": "bemvindo10", "tipo": "percentual", "valor": 10})
        produto = self.criar_produto(
            headers, variacoes=[{"tamanho": "M", "cor": "preto",
                                 "preco": 100, "estoque": 3}])
        variacao_id = produto["variacoes"][0]["id"]

        resp = self.client.post(f"/api/vitrine/{slug}/pedidos", json={
            "cliente": {"nome": "Maria", "email": "maria@exemplo.com",
                        "telefone": "31988887777"},
            "itens": [{"produto_id": produto["id"],
                       "variacao_id": variacao_id, "quantidade": 2}],
            "cupom": "BEMVINDO10",
            "entrega": {"tipo": "entrega",
                        "endereco": {"rua": "Rua A", "numero": "10",
                                     "bairro": "Centro",
                                     "cidade": "Contagem", "uf": "MG"}},
            "pagamento": {"metodo": "pix"},
        })
        self.assertEqual(resp.status_code, 201, resp.get_json())
        dados = resp.get_json()
        pedido = dados["pedido"]
        self.assertEqual(pedido["status"], "aguardando_pagamento")
        self.assertEqual(pedido["subtotal"], 200)
        self.assertEqual(pedido["desconto"], 20)
        self.assertEqual(pedido["frete"], 10)  # 180 < 200: sem frete grátis
        self.assertEqual(pedido["total"], 190)
        self.assertEqual(dados["link_pagamento"],
                         "https://pay.exemplo.com/loja")
        self.assertIn("https://wa.me/5531999991234", dados["whatsapp_url"])
        self.assertIn(pedido["numero"], dados["whatsapp_url"]
                      .replace("%20", " "))

        # Estoque baixou 3 -> 1 e o CRM registrou a cliente.
        atual = self.client.get("/api/lojista/produtos",
                                headers=headers).get_json()["produtos"]
        camiseta = [p for p in atual if p["id"] == produto["id"]][0]
        self.assertEqual(camiseta["variacoes"][0]["estoque"], 1)
        clientes = self.client.get("/api/lojista/clientes",
                                   headers=headers).get_json()["clientes"]
        maria = [c for c in clientes
                 if c["email"] == "maria@exemplo.com"][0]
        self.assertEqual(maria["pedidos_count"], 1)
        self.assertEqual(maria["total_gasto"], 190)
        self.assertTrue(maria["ultima_compra"])
        notificacoes = self.client.get(
            "/api/lojista/notificacoes", headers=headers).get_json()
        self.assertEqual(notificacoes["nao_lidas"], 1)

        # Estoque insuficiente é recusado sem criar pedido.
        resp = self.client.post(f"/api/vitrine/{slug}/pedidos", json={
            "cliente": {"nome": "Maria", "email": "maria@exemplo.com"},
            "itens": [{"produto_id": produto["id"],
                       "variacao_id": variacao_id, "quantidade": 5}],
            "entrega": {"tipo": "retirada"},
            "pagamento": {"metodo": "whatsapp"}})
        self.assertEqual(resp.status_code, 409, resp.get_json())

        # Transição inválida e cancelamento devolvendo o estoque.
        resp = self.client.patch(
            f"/api/lojista/pedidos/{pedido['id']}", headers=headers,
            json={"status": "entregue"})
        self.assertEqual(resp.status_code, 409, resp.get_json())
        resp = self.client.patch(
            f"/api/lojista/pedidos/{pedido['id']}", headers=headers,
            json={"status": "cancelado"})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        atual = self.client.get("/api/lojista/produtos",
                                headers=headers).get_json()["produtos"]
        camiseta = [p for p in atual if p["id"] == produto["id"]][0]
        self.assertEqual(camiseta["variacoes"][0]["estoque"], 3)
        movs = self.client.get("/api/lojista/estoque/movimentacoes",
                               headers=headers).get_json()["movimentacoes"]
        tipos = [m["tipo"] for m in movs]
        self.assertIn("saida", tipos)
        self.assertIn("entrada", tipos)

    def test_isolamento_entre_lojas(self):
        slug_a, headers_a = self.criar_loja()
        slug_b, headers_b = self.criar_loja(
            slug="loja-b", email="dono@b.com.br", order_id="pedido-2",
            nome="Loja B")
        produto_a = self.criar_produto(headers_a, nome="Só da A")
        # Lojista B não vê nem edita produto da A.
        produtos_b = self.client.get(
            "/api/lojista/produtos", headers=headers_b).get_json()["produtos"]
        self.assertNotIn(produto_a["id"], [p["id"] for p in produtos_b])
        resp = self.client.put(f"/api/lojista/produtos/{produto_a['id']}",
                               headers=headers_b, json={"preco": 1})
        self.assertEqual(resp.status_code, 404)
        resp = self.client.delete(f"/api/lojista/produtos/{produto_a['id']}",
                                  headers=headers_b)
        self.assertEqual(resp.status_code, 404)
        # Vitrine da B não expõe produto da A; pedidos da B vêm vazios.
        self.assertEqual(self.client.get(
            f"/api/vitrine/{slug_b}/produtos/{produto_a['id']}"
        ).status_code, 404)
        self.assertEqual(self.client.get(
            "/api/lojista/pedidos", headers=headers_b
        ).get_json()["total"], 0)
        # Cliente da A não usa a conta na B.
        cadastro = self.client.post(
            f"/api/vitrine/{slug_a}/clientes/cadastro",
            json={"nome": "Ana", "email": "ana@exemplo.com",
                  "senha": "senha-cliente-teste"})
        token = cadastro.get_json()["token"]
        resp = self.client.get(
            f"/api/vitrine/{slug_b}/conta",
            headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(resp.status_code, 403)

        # Container isolado: pedido, cliente (CRM), despesa e
        # financeiro da A não vazam para a B — nem leitura, nem
        # edição, nem dashboard/painel.
        pedido_a = self.client.post(f"/api/vitrine/{slug_a}/pedidos", json={
            "cliente": {"nome": "Maria", "email": "maria@exemplo.com"},
            "itens": [{"produto_id": produto_a["id"], "quantidade": 1}],
            "entrega": {"tipo": "retirada"},
            "pagamento": {"metodo": "entrega"}}).get_json()["pedido"]
        self.client.post("/api/lojista/despesas", headers=headers_a, json={
            "descricao": "Aluguel da A", "categoria": "Fixo", "valor": 30})
        # Pedidos: B não lista, não abre e não altera pedido da A.
        pedidos_b = self.client.get(
            "/api/lojista/pedidos", headers=headers_b).get_json()
        self.assertEqual(pedidos_b["total"], 0)
        self.assertEqual(self.client.get(
            f"/api/lojista/pedidos/{pedido_a['id']}",
            headers=headers_b).status_code, 404)
        self.assertEqual(self.client.patch(
            f"/api/lojista/pedidos/{pedido_a['id']}", headers=headers_b,
            json={"status": "confirmado"}).status_code, 404)
        # Clientes (CRM): Maria é cliente só da A.
        clientes_a = self.client.get(
            "/api/lojista/clientes", headers=headers_a).get_json()["clientes"]
        maria = [c for c in clientes_a
                 if c["email"] == "maria@exemplo.com"][0]
        clientes_b = self.client.get(
            "/api/lojista/clientes", headers=headers_b).get_json()["clientes"]
        self.assertNotIn("maria@exemplo.com",
                         [c["email"] for c in clientes_b])
        self.assertEqual(self.client.get(
            f"/api/lojista/clientes/{maria['id']}",
            headers=headers_b).status_code, 404)
        self.assertEqual(self.client.patch(
            f"/api/lojista/clientes/{maria['id']}", headers=headers_b,
            json={"observacao": "invasão"}).status_code, 404)
        # Financeiro e dashboard da B zerados (sem venda/despesa da A).
        financeiro_b = self.client.get(
            "/api/lojista/financeiro", headers=headers_b).get_json()
        self.assertEqual(financeiro_b["receita_bruta"], 0)
        self.assertEqual(financeiro_b["despesas"], 0)
        dashboard_b = self.client.get(
            "/api/lojista/dashboard", headers=headers_b).get_json()
        self.assertEqual(dashboard_b["faturamento"]["total"], 0)
        self.assertEqual(dashboard_b["vendas_hoje"]["pedidos"], 0)
        # Painel: token da B só enxerga a loja B; login cruzado falha.
        painel_b = self.client.get(
            "/api/painel/loja", headers=headers_b).get_json()
        self.assertEqual(painel_b["loja"]["slug"], slug_b)
        self.assertNotIn(produto_a["id"],
                         [p["id"] for p in painel_b["loja"]["produtos"]])
        self.assertEqual(self.client.post("/api/painel/login", json={
            "slug": slug_a, "email": "dono@b.com.br",
            "senha": "senha-lojista-teste"}).status_code, 401)

    def test_cliente_cadastro_conta_favorito_endereco_lgpd(self):
        slug, headers = self.criar_loja()
        produto = self.criar_produto(headers)
        resp = self.client.post(
            f"/api/vitrine/{slug}/clientes/cadastro",
            json={"nome": "Ana", "email": "ana@exemplo.com",
                  "senha": "senha-cliente-teste",
                  "telefone": "31977776666"})
        self.assertEqual(resp.status_code, 201, resp.get_json())
        token = resp.get_json()["token"]
        conta_headers = {"Authorization": f"Bearer {token}"}
        # Cadastro duplicado e login errado.
        self.assertEqual(self.client.post(
            f"/api/vitrine/{slug}/clientes/cadastro",
            json={"nome": "Ana", "email": "ana@exemplo.com",
                  "senha": "senha-cliente-teste"}).status_code, 409)
        self.assertEqual(self.client.post(
            f"/api/vitrine/{slug}/clientes/login",
            json={"email": "ana@exemplo.com",
                  "senha": "errada-123"}).status_code, 401)

        resp = self.client.post(
            f"/api/vitrine/{slug}/conta/favoritos",
            headers=conta_headers, json={"produto_id": produto["id"]})
        self.assertEqual(resp.status_code, 201, resp.get_json())
        resp = self.client.post(
            f"/api/vitrine/{slug}/conta/enderecos", headers=conta_headers,
            json={"rotulo": "casa", "cep": "32000-000", "rua": "Rua B",
                  "numero": "20", "bairro": "Eldorado",
                  "cidade": "Contagem", "uf": "MG"})
        self.assertEqual(resp.status_code, 201, resp.get_json())

        conta = self.client.get(f"/api/vitrine/{slug}/conta",
                                headers=conta_headers).get_json()
        self.assertEqual(conta["cliente"]["email"], "ana@exemplo.com")
        self.assertEqual([f["id"] for f in conta["favoritos"]],
                         [produto["id"]])
        self.assertEqual(len(conta["enderecos"]), 1)

        exportado = self.client.get(f"/api/vitrine/{slug}/conta/exportar",
                                    headers=conta_headers)
        self.assertEqual(exportado.status_code, 200)
        self.assertEqual(exportado.get_json()["cliente"]["nome"], "Ana")

        resp = self.client.delete(
            f"/api/vitrine/{slug}/conta/favoritos/{produto['id']}",
            headers=conta_headers)
        self.assertEqual(resp.status_code, 200)
        conta = self.client.get(f"/api/vitrine/{slug}/conta",
                                headers=conta_headers).get_json()
        self.assertEqual(conta["favoritos"], [])

        # Avaliação pública aparece no produto.
        resp = self.client.post(f"/api/vitrine/{slug}/avaliacoes", json={
            "produto_id": produto["id"], "nome": "Ana", "nota": 5,
            "comentario": "Ótima qualidade"})
        self.assertEqual(resp.status_code, 201, resp.get_json())
        detalhe = self.client.get(
            f"/api/vitrine/{slug}/produtos/{produto['id']}").get_json()
        self.assertEqual(detalhe["produto"]["avaliacoes"]["media"], 5)

        # Excluir anonimiza e derruba a sessão.
        resp = self.client.post(f"/api/vitrine/{slug}/conta/excluir",
                                headers=conta_headers)
        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.assertEqual(self.client.get(
            f"/api/vitrine/{slug}/conta",
            headers=conta_headers).status_code, 401)
        clientes = self.client.get("/api/lojista/clientes",
                                   headers=headers).get_json()["clientes"]
        self.assertNotIn("ana@exemplo.com",
                         [c["email"] for c in clientes])

    def test_equipe_login_e_permissao_negada(self):
        slug, headers = self.criar_loja()
        # Básico: limite de 1 usuário (o proprietário) barra a equipe.
        resp = self.client.post("/api/lojista/equipe", headers=headers, json={
            "nome": "Vini Vendedor", "email": "vini@loja.com.br",
            "senha": "senha-equipe-teste", "perfil": "vendedor"})
        self.assertEqual(resp.status_code, 403, resp.get_json())
        # Admin sobe a loja para o profissional (3 usuários).
        resp = self.client.put(f"/api/admin/assinaturas/{slug}",
                               headers=self.admin,
                               json={"plano_id": "profissional",
                                     "status": "ativa"})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        resp = self.client.post("/api/lojista/equipe", headers=headers, json={
            "nome": "Vini Vendedor", "email": "vini@loja.com.br",
            "senha": "senha-equipe-teste", "perfil": "vendedor"})
        self.assertEqual(resp.status_code, 201, resp.get_json())
        self.assertNotIn("senha_hash", resp.get_json()["item"])

        login = self.client.post("/api/lojista/equipe/login", json={
            "slug": slug, "email": "vini@loja.com.br",
            "senha": "senha-equipe-teste"})
        self.assertEqual(login.status_code, 200, login.get_json())
        self.assertEqual(login.get_json()["perfil"], "vendedor")
        equipe = {"Authorization": f"Bearer {login.get_json()['token']}"}
        # Vendedor vê pedidos, mas não mexe em despesas nem equipe.
        self.assertEqual(self.client.get(
            "/api/lojista/pedidos", headers=equipe).status_code, 200)
        self.assertEqual(self.client.post(
            "/api/lojista/despesas", headers=equipe,
            json={"descricao": "Aluguel", "valor": 100}).status_code, 403)
        self.assertEqual(self.client.get(
            "/api/lojista/equipe", headers=equipe).status_code, 403)
        self.assertEqual(self.client.post(
            "/api/lojista/produtos", headers=equipe,
            json={"nome": "X", "preco": 1}).status_code, 403)

    def test_admin_resumo_assinatura_mrr_e_status_suspende(self):
        slug, _headers = self.criar_loja()
        self.client.put("/api/admin/planos/profissional",
                        headers=self.admin, json={"preco_mensal": 49.9})
        resp = self.client.put(f"/api/admin/assinaturas/{slug}",
                               headers=self.admin,
                               json={"plano_id": "profissional",
                                     "status": "ativa",
                                     "vencimento": "2027-01-20"})
        self.assertEqual(resp.status_code, 200, resp.get_json())

        resumo = self.client.get("/api/admin/saas/resumo",
                                 headers=self.admin).get_json()
        self.assertEqual(resumo["lojistas"]["total"], 1)
        self.assertEqual(resumo["lojistas"]["ativas"], 1)
        self.assertEqual(resumo["mrr"], 49.9)
        self.assertEqual(resumo["planos_contagem"], {"profissional": 1})
        financeiro = self.client.get(
            "/api/admin/financeiro-plataforma",
            headers=self.admin).get_json()
        self.assertEqual(financeiro["mrr"], 49.9)
        csv_resp = self.client.get("/api/admin/exportar-lojistas.csv",
                                   headers=self.admin)
        self.assertEqual(csv_resp.status_code, 200)
        self.assertIn(slug.encode(), csv_resp.data)

        # Suspender tira a loja da vitrine pública; reativar devolve.
        resp = self.client.post(f"/api/admin/lojistas/{slug}/status",
                                headers=self.admin,
                                json={"status": "suspensa"})
        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.assertEqual(
            self.client.get(f"/api/vitrine/{slug}").status_code, 404)
        resumo = self.client.get("/api/admin/saas/resumo",
                                 headers=self.admin).get_json()
        self.assertEqual(resumo["lojistas"]["suspensas"], 1)
        self.client.post(f"/api/admin/lojistas/{slug}/status",
                         headers=self.admin, json={"status": "ativa"})
        self.assertEqual(
            self.client.get(f"/api/vitrine/{slug}").status_code, 200)

        # Sem token admin, nada de admin SaaS.
        self.assertEqual(
            self.client.get("/api/admin/saas/resumo").status_code, 401)

    def test_ia_sem_chave_503_e_config_write_only(self):
        _slug, headers = self.criar_loja()
        resp = self.client.post("/api/lojista/ia/gerar", headers=headers,
                                json={"tipo": "descricao",
                                      "dados": {"nome": "Camiseta"}})
        self.assertEqual(resp.status_code, 503, resp.get_json())
        self.assertFalse(resp.get_json()["configurada"])
        config = self.client.get("/api/admin/configuracao-saas",
                                 headers=self.admin).get_json()
        self.assertFalse(config["ia_configurada"])
        self.assertNotIn("ia_chave", config)

    def test_dashboard_financeiro_e_cruds(self):
        slug, headers = self.criar_loja()
        categoria = self.client.post(
            "/api/lojista/categorias", headers=headers,
            json={"nome": "Camisetas"}).get_json()["item"]
        self.assertEqual(categoria["slug"], "camisetas")
        produto = self.criar_produto(headers, custo=40)
        self.client.post("/api/lojista/despesas", headers=headers, json={
            "descricao": "Aluguel", "categoria": "Fixo", "valor": 30})
        pedido = self.client.post(f"/api/vitrine/{slug}/pedidos", json={
            "cliente": {"nome": "Maria", "email": "maria@exemplo.com"},
            "itens": [{"produto_id": produto["id"], "quantidade": 1}],
            "entrega": {"tipo": "retirada"},
            "pagamento": {"metodo": "entrega"}}).get_json()["pedido"]
        self.assertEqual(pedido["status"], "novo")
        self.client.patch(f"/api/lojista/pedidos/{pedido['id']}",
                          headers=headers, json={"status": "confirmado"})

        dashboard = self.client.get("/api/lojista/dashboard",
                                    headers=headers).get_json()
        self.assertEqual(dashboard["vendas_hoje"]["pedidos"], 1)
        self.assertEqual(dashboard["faturamento"]["total"], 100)
        self.assertEqual(dashboard["pedidos_por_status"],
                         {"confirmado": 1})
        self.assertEqual(dashboard["mais_vendidos"][0]["quantidade"], 1)
        self.assertEqual(dashboard["ticket_medio"], 100)
        # lucro = 100 (aprovado) - 30 (despesa) - 40 (custo) = 30
        self.assertEqual(dashboard["lucro_estimado"], 30)

        financeiro = self.client.get("/api/lojista/financeiro",
                                     headers=headers).get_json()
        self.assertEqual(financeiro["receita_bruta"], 100)
        self.assertEqual(financeiro["receita_aprovada"], 100)
        self.assertEqual(financeiro["despesas"], 30)
        self.assertEqual(financeiro["lucro_estimado"], 30)
        self.assertEqual(len(financeiro["por_mes"]), 1)

        # Domínio próprio só no premium.
        resp = self.client.put("/api/lojista/configuracao",
                               headers=headers,
                               json={"dominio_proprio": "boutique.com.br"})
        self.assertEqual(resp.status_code, 403, resp.get_json())

    def test_paginas_saas_e_cors(self):
        slug, _headers = self.criar_loja()
        for caminho in ("/admin/saas", "/painel/completo", f"/{slug}/loja",
                        f"/{slug}/conta", f"/{slug}/checkout"):
            self.assertEqual(self.client.get(caminho).status_code, 200,
                             caminho)
        resp = self.client.get(
            f"/api/vitrine/{slug}",
            headers={"Origin": "http://localhost:5173"})
        self.assertIn("PATCH", resp.headers["Access-Control-Allow-Methods"])
        self.assertIn("DELETE", resp.headers["Access-Control-Allow-Methods"])


if __name__ == "__main__":
    unittest.main()
