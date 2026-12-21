"""
Páginas do sistema único (servidas pelo próprio Flask, sem build):
  /setup              configuração inicial (só no primeiro acesso)
  /  e  /comprar      página de venda/oferta com botão p/ o checkout
  /obrigado           cliente consulta o link de cadastro pelo e-mail
  /admin/configuracoes  configurações do admin (token do webhook p/
                        copiar, trocar senha, connection string)

APIs daqui: GET /api/setup/status, POST /api/setup,
POST /api/obrigado/consultar. As demais APIs admin (configurações,
links de cadastro, PIN) ficam em admin_master.py, atrás do login.
"""
import os
import re

from flask import jsonify, request

import config_sistema as cfg
import database
from selfservice import _agora_dt, _parse_dt, _rate_limit_ok

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

_CSS = """
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
background:#0b0614;color:#f5f0ff;min-height:100vh}
main{max-width:560px;margin:0 auto;padding:32px 20px 64px}
h1{font-size:28px;line-height:1.15;margin:8px 0 12px}
h2{font-size:19px;margin:28px 0 10px}
p{color:#cfc4e8;line-height:1.55}
.card{background:#170d2b;border:1px solid #3b2566;border-radius:16px;padding:20px;margin:16px 0}
label{display:block;font-weight:600;margin:14px 0 6px}
input{width:100%;padding:13px;border-radius:10px;border:1px solid #4c3480;
background:#0f0820;color:#fff;font-size:16px}
button,.btn{display:inline-block;width:100%;text-align:center;padding:15px;border:0;border-radius:12px;
background:linear-gradient(90deg,#7c3aed,#f97316);color:#fff;font-size:17px;font-weight:800;
cursor:pointer;text-decoration:none;margin-top:18px}
.btn.secundario{background:#241243;border:1px solid #4c3480}
small{color:#a793cc;display:block;margin-top:6px;line-height:1.45}
.erro{background:#3d0f1e;border:1px solid #e11d48;border-radius:10px;padding:12px;margin-top:14px;display:none}
.ok{background:#0c2b1a;border:1px solid #22c55e;border-radius:10px;padding:12px;margin-top:14px;display:none;word-break:break-all}
code{background:#0f0820;border:1px solid #4c3480;border-radius:8px;padding:2px 7px;word-break:break-all}
.preco{font-size:40px;font-weight:900}
ul{line-height:1.7;color:#e9e2ff;padding-left:20px}
a{color:#c4b5fd}
"""


def _pagina(titulo, corpo):
    return (
        "<!doctype html><html lang='pt-BR'><head><meta charset='utf-8'>"
        "<meta name='viewport' content='width=device-width,initial-scale=1'>"
        f"<title>{titulo} — Layon Dev</title><style>{_CSS}</style></head>"
        f"<body><main>{corpo}</main></body></html>"
    )


def register_paginas(app, get_db):
    def conn():
        c = get_db()
        cfg.garantir_tabela_config(c)
        # Admin geral por env (ADMIN_USUARIO/ADMIN_SENHA + TURSO_*):
        # sobe configurado sozinho, sem /setup, após qualquer redeploy.
        cfg.garantir_configuracao(c)
        return c

    def base():
        return request.host_url.rstrip("/")

    # -- setup --------------------------------------------------------------
    @app.get("/api/setup/status")
    def setup_status():
        try:
            c = conn()
            configurado = cfg.setup_concluido(c)
        except Exception:
            # Banco ligado por env mas inacessível (URL/token errados
            # ou nuvem fora do ar): erro claro, nunca 500 genérico.
            return jsonify(
                configurado=False,
                banco=database.backend_name(),
                banco_por_env=database.banco_ligado_por_env(),
                erro="não consegui conectar no banco na nuvem; confira "
                     "as variáveis TURSO_URL e TURSO_TOKEN no Render e "
                     "faça o redeploy"), 503
        return jsonify(
            configurado=configurado,
            banco=database.backend_name(),
            banco_por_env=database.banco_ligado_por_env(),
        )

    @app.post("/api/setup")
    def setup_post():
        if not _rate_limit_ok("setup", limite=10, janela=60):
            return jsonify(erro="muitas tentativas; aguarde um minuto"), 429
        try:
            c = conn()
            ja_configurado = cfg.setup_concluido(c)
        except Exception:
            return jsonify(
                erro="não consegui conectar no banco na nuvem; confira "
                     "as variáveis TURSO_URL e TURSO_TOKEN no Render e "
                     "faça o redeploy"), 503
        if ja_configurado:
            return jsonify(
                erro="sistema já configurado; entre no /admin e altere "
                     "em Configurações"), 409
        body = request.get_json(silent=True) or {}
        usuario = str(body.get("usuario", "")).strip()
        senha = str(body.get("senha", ""))
        connection_string = database.normalizar_connection_string(
            str(body.get("connection_string", "")),
            str(body.get("banco_token", "")))
        if len(usuario) < 3 or len(usuario) > 40:
            return jsonify(erro="usuário deve ter de 3 a 40 caracteres"), 400
        if len(senha) < 8:
            return jsonify(erro="senha deve ter pelo menos 8 caracteres"), 400

        if connection_string:
            # Testa o banco na nuvem e instala a configuração LÁ dentro.
            try:
                nuvem = database.connect_cloud(connection_string)
            except Exception:
                return jsonify(
                    erro="não consegui conectar no banco com esses dados; "
                         "confira a URL e o token e tente de novo"), 400
            try:
                cfg.garantir_tabela_config(nuvem)
                if cfg.setup_concluido(nuvem):
                    # Redeploy zerou o disco local: só reconecta, sem
                    # apagar nem trocar a senha já existente no cloud.
                    database.salvar_pointer_cloud(
                        connection_string,
                        os.environ.get("DATABASE_PATH") or None)
                    return jsonify(
                        ok=True, reconectado=True,
                        mensagem="Banco reconectado: a configuração que já "
                                 "existia no banco na nuvem foi mantida. "
                                 "Entre no /admin com seu usuário e senha.")
                segredos = cfg.instalar_admin(nuvem, usuario, senha)
            finally:
                nuvem.close()
            database.salvar_pointer_cloud(
                connection_string, os.environ.get("DATABASE_PATH") or None)
        else:
            segredos = cfg.instalar_admin(c, usuario, senha)

        return jsonify(
            ok=True, reconectado=False,
            mensagem="Sistema pronto! Guarde seu usuário e senha.",
            admin_url=f"{base()}/admin",
            configuracoes_url=f"{base()}/admin/configuracoes",
            webhook_url=f"{base()}/api/webhooks/kiwify",
            webhook_token=segredos.get(cfg.K_WEBHOOK_TOKEN),
            instrucao_webhook=(
                "Única cola externa: na Kiwify, cadastre o webhook com a "
                "URL e o token acima. Depois disso, pagamento aprovado "
                "libera o link de cadastro sozinho, dentro do sistema."),
        )

    @app.get("/setup")
    def pagina_setup():
        corpo = """
        <p><strong>Layon Dev</strong> · primeiro acesso</p>
        <h1>Configuração inicial</h1>
        <p>Só três coisas. Depois disso o sistema funciona sozinho:
        checkout, liberação de cadastro, PIN de cada loja e segredos
        internos são gerados e cuidados pelo próprio sistema.</p>
        <div class="card">
          <div class="ok" id="banco-env"></div>
          <label for="usuario">Usuário administrador</label>
          <input id="usuario" autocomplete="username" placeholder="Ex.: DuJao22">
          <label for="senha">Senha do administrador</label>
          <input id="senha" type="password" autocomplete="new-password"
                 placeholder="Pelo menos 8 caracteres">
          <label for="cs" id="cs-label">Banco na nuvem — Turso ou SQLite Cloud (opcional)</label>
          <input id="cs" autocomplete="off"
                 placeholder="libsql://seu-banco.turso.io">
          <label for="banco-token" id="banco-token-label">Token do Turso (só se usar Turso)</label>
          <input id="banco-token" type="password" autocomplete="off"
                 placeholder="Cole o token do banco aqui">
          <small id="cs-ajuda">Recomendado: <strong>Turso</strong> (grátis). Cole a URL
          do banco no campo acima e o token no campo do token — ou tudo
          junto: <code>libsql://seu-banco.turso.io?authToken=SEU_TOKEN</code>.
          Também aceita connection string do SQLite Cloud
          (<code>sqlitecloud://...</code>). Com banco na nuvem, lojas,
          vendas e configurações sobrevivem a redeploy. Vazio = banco
          local (no Render gratuito ele pode zerar ao redeployar).
          Cole URL e token só aqui, nunca no chat.</small>
          <button id="salvar">Salvar e entrar no sistema</button>
          <div class="erro" id="erro"></div>
          <div class="ok" id="ok"></div>
        </div>
        <script>
        const $=id=>document.getElementById(id);
        fetch('/api/setup/status').then(r=>r.json()).then(s=>{
          if(s.configurado){document.querySelector('main').innerHTML=
            '<h1>Sistema já configurado ✅</h1><p>Entre com seu usuário e senha.</p>'+
            '<a class="btn" href="/admin">Abrir o painel do administrador</a>'+
            '<a class="btn secundario" href="/admin/configuracoes">Configurações</a>';
            return;}
          if(s.banco_por_env){
            // Banco já ligado pelas variáveis TURSO_URL/TURSO_TOKEN: o
            // redeploy reconecta sozinho, não precisa colar URL/token.
            $('banco-env').innerHTML='<strong>Banco já ligado ✅</strong> '+
              'pelas variáveis <code>TURSO_URL</code> e <code>TURSO_TOKEN</code> do Render — ele '+
              'sobrevive a redeploy e nada é apagado. É só definir '+
              'usuário e senha abaixo.';
            $('banco-env').style.display='block';
            ['cs-label','cs','banco-token-label','banco-token','cs-ajuda']
              .forEach(id=>{$(id).style.display='none';});
          }
          if(s.erro){$('erro').textContent=s.erro;
            $('erro').style.display='block';}
        });
        $('salvar').onclick=async()=>{
          $('erro').style.display='none';$('salvar').disabled=true;
          const r=await fetch('/api/setup',{method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({usuario:$('usuario').value,
              senha:$('senha').value,connection_string:$('cs').value,
              banco_token:$('banco-token').value})});
          const d=await r.json();$('salvar').disabled=false;
          if(!r.ok){$('erro').textContent=d.erro||'Erro ao salvar';
            $('erro').style.display='block';return;}
          let html='<strong>'+d.mensagem+'</strong>';
          if(d.webhook_token){html+='<p>'+d.instrucao_webhook+'</p>'+
            '<p>URL do webhook:<br><code>'+d.webhook_url+'</code></p>'+
            '<p>Token do webhook:<br><code id="tok">'+d.webhook_token+'</code></p>'+
            '<button onclick="navigator.clipboard.writeText(document.getElementById(\\'tok\\').textContent)">Copiar token</button>';}
          html+='<a class="btn" href="/admin">Abrir o painel do administrador</a>';
          $('ok').innerHTML=html;$('ok').style.display='block';
        };
        </script>"""
        return _pagina("Configuração inicial", corpo)

    # -- oferta / checkout dentro do sistema --------------------------------
    @app.get("/")
    @app.get("/comprar")
    def pagina_oferta():
        c = conn()
        checkout = cfg.checkout_url(c)
        corpo = f"""
        <p><strong>Layon Dev</strong></p>
        <h1>Sua loja vendendo no celular, sem site complicado</h1>
        <p>Vitrine digital para loja de roupas ou cardápio digital para
        hamburgueria, com pedido direto no seu WhatsApp e cartão
        fidelidade com selos para o cliente voltar.</p>
        <div class="card">
          <ul>
            <li>Página própria com seu nome, suas cores e seus produtos</li>
            <li>Pedido montado e enviado para o seu WhatsApp</li>
            <li>Cartão fidelidade digital com selos e prêmio</li>
            <li>Cadastro liberado automaticamente após o pagamento</li>
            <li>Você monta e edita tudo pelo painel, sem programar</li>
          </ul>
          <p class="preco">R$ 100 <small style="display:inline">pagamento único</small></p>
          <p>Primeiros 30 clientes: <strong>sem mensalidade</strong>.
          Depois dos 30 primeiros, entra mensalidade de R$ 29,90/mês —
          quem entra agora não paga mensalidade.</p>
          <a class="btn" href="{checkout}">Garantir a minha por R$ 100</a>
          <small>Pagamento seguro pela Kiwify (Pix, cartão ou boleto).
          Assim que o pagamento aprovar, seu link de cadastro é liberado
          aqui dentro do sistema.</small>
          <a class="btn secundario" href="/obrigado">Já paguei — pegar meu link de cadastro</a>
        </div>
        <p><small>Demonstrações são exemplos: os produtos exibidos nelas
        são ilustrativos. Sua loja é montada com os seus produtos.</small></p>"""
        return _pagina("Loja Digital + Cartão Fidelidade", corpo)

    # -- obrigado: link de cadastro dentro do sistema ------------------------
    @app.post("/api/obrigado/consultar")
    def obrigado_consultar():
        if not _rate_limit_ok("obrigado", limite=10, janela=60):
            return jsonify(erro="muitas tentativas; aguarde um minuto"), 429
        body = request.get_json(silent=True) or {}
        email = str(body.get("email", "")).strip().lower()
        if not EMAIL_RE.match(email):
            return jsonify(erro="informe o e-mail usado na compra"), 400
        c = conn()
        cfg.garantir_coluna(c, "tokens_cadastro", "token_cifrado")
        pedido = c.execute(
            "SELECT * FROM pedidos_kiwify WHERE lower(email)=? "
            "ORDER BY criado_em DESC LIMIT 1", (email,)).fetchone()
        if pedido is None:
            return jsonify(
                encontrado=False,
                mensagem="Não encontrei compra com esse e-mail. Confira se "
                         "é o mesmo e-mail do pagamento.")
        if pedido["status"] != "aprovado" and pedido["status"] != "manual":
            return jsonify(
                encontrado=True, status=pedido["status"],
                mensagem="Compra encontrada, mas o pagamento ainda não "
                         "foi aprovado. Pix/boleto libera assim que "
                         "compensar — volte aqui em alguns minutos.")
        token_row = c.execute(
            "SELECT * FROM tokens_cadastro WHERE order_id=? "
            "ORDER BY criado_em DESC LIMIT 1", (pedido["order_id"],)).fetchone()
        if token_row is not None and token_row["usado_em"]:
            loja = c.execute(
                "SELECT slug, nicho FROM lojas_dinamicas WHERE order_id=?",
                (pedido["order_id"],)).fetchone()
            if loja is not None:
                return jsonify(
                    encontrado=True, status="loja_criada",
                    mensagem="Sua loja já foi criada!",
                    url_loja=f"{base()}/{loja['slug']}",
                    url_painel=f"{base()}/painel")
        if (token_row is None or token_row["invalidado"]
                or (_parse_dt(token_row["expira_em"]) or _agora_dt()) <= _agora_dt()):
            return jsonify(
                encontrado=True, status="link_indisponivel",
                mensagem="Seu link de cadastro expirou ou foi invalidado. "
                         "Chame a Layon Dev para reemitir.")
        token = cfg.decifrar_token(c, token_row["token_cifrado"])
        if not token:
            return jsonify(
                encontrado=True, status="link_indisponivel",
                mensagem="Pagamento aprovado! Chame a Layon Dev para "
                         "receber seu link de cadastro.")
        return jsonify(
            encontrado=True, status="aprovado",
            mensagem="Pagamento confirmado! Monte sua loja pelo link único "
                     "abaixo (válido por 7 dias, um único cadastro):",
            url_cadastro=f"{base()}/ativar/{token}",
            expira_em=token_row["expira_em"])

    @app.get("/obrigado")
    def pagina_obrigado():
        corpo = """
        <p><strong>Layon Dev</strong></p>
        <h1>Pagamento feito? Pegue seu link de cadastro</h1>
        <p>Digite o e-mail usado na compra. Se o pagamento já aprovou,
        seu link único para montar a loja aparece aqui na hora.</p>
        <div class="card">
          <label for="email">E-mail da compra</label>
          <input id="email" type="email" autocomplete="email"
                 placeholder="voce@exemplo.com">
          <button id="consultar">Consultar meu link</button>
          <div class="erro" id="erro"></div>
          <div class="ok" id="ok"></div>
        </div>
        <script>
        const $=id=>document.getElementById(id);
        $('consultar').onclick=async()=>{
          $('erro').style.display='none';$('ok').style.display='none';
          const r=await fetch('/api/obrigado/consultar',{method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({email:$('email').value})});
          const d=await r.json();
          if(!r.ok){$('erro').textContent=d.erro||'Erro na consulta';
            $('erro').style.display='block';return;}
          let html='<strong>'+(d.mensagem||'')+'</strong>';
          if(d.url_cadastro)html+='<a class="btn" href="'+d.url_cadastro+'">Montar minha loja agora</a>';
          if(d.url_loja)html+='<a class="btn" href="'+d.url_loja+'">Abrir minha loja</a>'+
            '<a class="btn secundario" href="'+d.url_painel+'">Painel da loja</a>';
          $('ok').innerHTML=html;$('ok').style.display='block';
        };
        </script>"""
        return _pagina("Seu link de cadastro", corpo)

    # -- configurações do admin (tela) ---------------------------------------
    @app.get("/admin/configuracoes")
    def pagina_configuracoes():
        corpo = """
        <p><strong>Layon Dev</strong> · administrador</p>
        <h1>Configurações</h1>
        <div class="card" id="login-card">
          <label for="usuario">Usuário</label>
          <input id="usuario" autocomplete="username">
          <label for="senha">Senha</label>
          <input id="senha" type="password" autocomplete="current-password">
          <button id="entrar">Entrar</button>
          <div class="erro" id="erro"></div>
        </div>
        <div id="painel" style="display:none">
          <div class="card">
            <h2>Webhook da Kiwify (única cola externa)</h2>
            <p>Na Kiwify, cadastre o webhook do produto com esta URL e
            este token. É o que faz o pagamento aprovado liberar o link
            de cadastro sozinho, dentro do sistema.</p>
            <label>URL do webhook</label>
            <input id="webhook-url" readonly>
            <button class="btn secundario" id="copiar-url">Copiar URL</button>
            <label>Token do webhook</label>
            <input id="webhook-token" readonly>
            <button class="btn secundario" id="copiar-token">Copiar token</button>
            <button class="btn secundario" id="regen-token">Gerar novo token</button>
            <small>Gerar novo token invalida o anterior: cole o novo na
            Kiwify logo em seguida.</small>
          </div>
          <div class="card">
            <h2>Banco de dados</h2>
            <p id="banco-info"></p>
            <label for="cs">Banco na nuvem — Turso ou SQLite Cloud</label>
            <input id="cs" autocomplete="off"
                   placeholder="libsql://seu-banco.turso.io">
            <label for="banco-token">Token do Turso (só se usar Turso)</label>
            <input id="banco-token" type="password" autocomplete="off"
                   placeholder="Cole o token do banco aqui">
            <small>Aceita Turso (<code>libsql://seu-banco.turso.io</code>
            + token no campo acima, ou tudo junto com
            <code>?authToken=SEU_TOKEN</code>) e SQLite Cloud
            (<code>sqlitecloud://...</code>). Cole só aqui, nunca no
            chat.</small>
            <button id="salvar-cs">Salvar connection string</button>
            <small>Trocar o banco não copia os dados atuais para o novo;
            use num sistema ainda sem lojas ou já com os dados lá.</small>
            <h2>Admin geral: as 4 variáveis do Render</h2>
            <p>O ponteiro salvo só nesta tela fica no disco do Render,
            que um redeploy pode zerar. A configuração do
            <strong>administrador geral</strong> são só 4 variáveis de
            ambiente — com elas, o sistema sobe configurado sozinho
            após qualquer redeploy, sem /setup e sem apagar nada:</p>
            <ul>
              <li><code>ADMIN_USUARIO</code> — login do administrador
              geral (ex.: DuJao22)</li>
              <li><code>ADMIN_SENHA</code> — senha do administrador
              geral</li>
              <li><code>TURSO_URL</code> — link do banco
              (<code>libsql://seu-banco.turso.io</code>)</li>
              <li><code>TURSO_TOKEN</code> — token do banco Turso</li>
            </ul>
            <p>Passo único, uma vez: no <strong>Render</strong>, abra o
            serviço <strong>plataforma-loja-global</strong> →
            <strong>Environment</strong> →
            <strong>Add Environment Variable</strong>, cadastre as 4
            variáveis acima e clique em
            <strong>Save, rebuild, and deploy</strong>.</p>
            <small>Confira em <code>/api/health</code>: deve responder
            <code>"banco": "turso"</code> e
            <code>"configurado": true</code>. Senha e token vão só no
            Render, nunca no chat. Cada dono de loja continua no seu
            container isolado: os dados de uma loja nunca aparecem
            para outra.</small>
          </div>
          <div class="card">
            <h2>Trocar senha do administrador</h2>
            <label for="senha-atual">Senha atual</label>
            <input id="senha-atual" type="password" autocomplete="current-password">
            <label for="nova-senha">Nova senha</label>
            <input id="nova-senha" type="password" autocomplete="new-password">
            <button id="trocar-senha">Trocar senha</button>
          </div>
          <div class="ok" id="ok"></div>
          <a class="btn secundario" href="/admin">Voltar ao painel geral</a>
        </div>
        <script>
        const $=id=>document.getElementById(id);
        let tokenSessao=sessionStorage.getItem('admin-master-token')||'';
        const auth=()=>({'Content-Type':'application/json',
          'Authorization':'Bearer '+tokenSessao});
        const mostrarOk=m=>{$('ok').textContent=m;$('ok').style.display='block';};
        async function carregar(){
          const r=await fetch('/api/admin/configuracoes',{headers:auth()});
          if(!r.ok)return false;
          const d=await r.json();
          $('login-card').style.display='none';$('painel').style.display='block';
          $('webhook-url').value=d.webhook_url;
          $('webhook-token').value=d.webhook_token||'(defina na Kiwify e no sistema)';
          $('banco-info').textContent='Banco atual: '+(d.banco==='turso'
            ?'Turso (durável)':d.banco==='sqlite-cloud'
            ?'SQLite Cloud (durável)':'local'+(d.connection_string_definida?'':' — sem banco na nuvem'))
            +(d.banco_por_env?' — ligado pelas variáveis TURSO_URL/TURSO_TOKEN do Render (sobrevive a redeploy) ✅':'');
          return true;
        }
        $('entrar').onclick=async()=>{
          const r=await fetch('/api/admin/login',{method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({usuario:$('usuario').value,senha:$('senha').value})});
          const d=await r.json();
          if(!r.ok){$('erro').textContent=d.erro||'Não entrou';
            $('erro').style.display='block';return;}
          tokenSessao=d.token;
          sessionStorage.setItem('admin-master-token',tokenSessao);
          carregar();
        };
        const copiar=id=>navigator.clipboard.writeText($(id).value)
          .then(()=>mostrarOk('Copiado!'));
        $('copiar-url').onclick=()=>copiar('webhook-url');
        $('copiar-token').onclick=()=>copiar('webhook-token');
        $('regen-token').onclick=async()=>{
          if(!confirm('Gerar novo token? O anterior para de valer na hora.'))return;
          const r=await fetch('/api/admin/configuracoes',{method:'PUT',
            headers:auth(),body:JSON.stringify({regenerar_webhook_token:true})});
          const d=await r.json();
          if(r.ok){$('webhook-token').value=d.webhook_token;
            mostrarOk('Novo token gerado. Cole na Kiwify agora.');}
        };
        $('salvar-cs').onclick=async()=>{
          const r=await fetch('/api/admin/configuracoes',{method:'PUT',
            headers:auth(),body:JSON.stringify({connection_string:$('cs').value,
            banco_token:$('banco-token').value})});
          const d=await r.json();
          mostrarOk(r.ok?'Connection string salva. Recarregue a página.':(d.erro||'Erro'));
        };
        $('trocar-senha').onclick=async()=>{
          const r=await fetch('/api/admin/configuracoes',{method:'PUT',
            headers:auth(),body:JSON.stringify({senha_atual:$('senha-atual').value,
              nova_senha:$('nova-senha').value})});
          const d=await r.json();
          mostrarOk(r.ok?'Senha trocada.':(d.erro||'Erro ao trocar'));
        };
        if(tokenSessao)carregar();
        </script>"""
        return _pagina("Configurações", corpo)
