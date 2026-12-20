# ESPECIFICAÇÃO-ROTEIRO — LAYON VITRINE

> **Produto:** LAYON VITRINE — SaaS multi-lojista para qualquer segmento
> vender online com loja pública própria, pedidos pelo WhatsApp e/ou
> checkout online, painel de gestão completo e cartão fidelidade.
>
> **Base de implementação:** o sistema atual desta pasta — um único
> aplicativo **Python/Flask** servindo tudo, com `/setup` de primeiro
> acesso, admin geral, painel do lojista, loja pública por slug,
> cartão fidelidade, checkout Kiwify da plataforma e banco
> **Turso/SQLite Cloud** (SQLite local só para desenvolvimento).
>
> **Ordem vigente:** implementar **todas** as funcionalidades desta
> especificação sobre o sistema atual, sem reescrever a base e sem
> quebrar o que já funciona (setup, ativação por compra, slug,
> fidelidade, PIN da loja, webhook Kiwify).
>
> **Regra de honestidade:** nada de número, resultado, integração ou
> automação inventados. O que depende de configuração externa ou de
> fase futura está marcado como tal (§19) e a interface mostra o
> estado real ("não configurado", "aguardando ativação"), nunca uma
> simulação disfarçada de funcionamento.

---

## Sumário

1. [Visão e decisões](#1-visão-e-decisões)
2. [Os 3 ambientes](#2-os-3-ambientes)
3. [Planos e limites](#3-planos-e-limites)
4. [Cadastro, ativação e ciclo de vida da loja](#4-cadastro-ativação-e-ciclo-de-vida-da-loja)
5. [Produtos, variações e estoque](#5-produtos-variações-e-estoque)
6. [Loja pública e experiência de compra](#6-loja-pública-e-experiência-de-compra)
7. [Pedidos e fluxo de status](#7-pedidos-e-fluxo-de-status)
8. [CRM — clientes do lojista](#8-crm--clientes-do-lojista)
9. [Financeiro do lojista](#9-financeiro-do-lojista)
10. [Financeiro da plataforma](#10-financeiro-da-plataforma)
11. [Equipe, perfis e permissões](#11-equipe-perfis-e-permissões)
12. [Personalização da loja](#12-personalização-da-loja)
13. [Cupons, marketing, SEO e pixel](#13-cupons-marketing-seo-e-pixel)
14. [Entregas e frete](#14-entregas-e-frete)
15. [WhatsApp](#15-whatsapp)
16. [Layon AI](#16-layon-ai)
17. [Segurança e LGPD](#17-segurança-e-lgpd)
18. [Mobile e PWA](#18-mobile-e-pwa)
19. [Configuração externa e futuro honesto](#19-configuração-externa-e-futuro-honesto)
20. [Modelo de dados (referência)](#20-modelo-de-dados-referência)
21. [Fases de implementação](#21-fases-de-implementação)
22. [Checklist de implementação](#22-checklist-de-implementação)
23. [Critérios de aceite gerais](#23-critérios-de-aceite-gerais)

---

## 1. Visão e decisões

### 1.1 O que é

A **LAYON VITRINE** é uma plataforma SaaS onde **cada lojista tem a
sua própria loja online isolada** dentro de um único sistema: link
público próprio (`/<slug>`), catálogo, carrinho, pedidos, clientes,
financeiro, equipe, cupons, entregas e cartão fidelidade — tudo
administrado por um painel simples, pensado para o celular.

Nasceu para lojas de roupas e restaurantes/hamburguerias, mas a
decisão é **qualquer segmento**: moda, alimentação, beleza,
pet shop, papelaria, eletrônicos, artesanato, serviços com catálogo
etc. O segmento é um campo da loja (com sugestões de categorias e
textos adaptados — "cardápio" para comida, "vitrine" para produtos),
não um sistema separado por nicho.

### 1.2 Decisões fechadas

| # | Decisão | Detalhe |
|---|---------|---------|
| D1 | **SaaS multi-lojista, qualquer segmento** | Uma plataforma, N lojas isoladas por `loja_id` + slug. Nenhuma loja enxerga dados de outra. |
| D2 | **Um sistema só** | Python/Flask único servindo Super Admin, painel do lojista, lojas públicas e APIs. Escalar = mais linhas no banco, não mais servidores por cliente. |
| D3 | **Venda por WhatsApp + checkout online** | O cliente final monta o pedido na loja pública e finaliza de dois jeitos (configurável por loja): enviando o pedido formatado para o WhatsApp do lojista e/ou pagando online pelo link de pagamento configurado pelo lojista (§19). Os dois caminhos geram pedido registrado na plataforma. |
| D4 | **Cadastro aberto via compra/ativação** | Qualquer pessoa pode virar lojista: compra na página de oferta → pagamento aprovado libera link único de ativação → cria a loja sozinha (self-service). O Super Admin também pode gerar link manual (venda por fora) e criar/suspender lojas. |
| D5 | **Oferta comercial da plataforma** | Primeiros 30 clientes: **R$ 100,00 único, sem mensalidade**. A partir do 31º: **R$ 29,90/mês**. Checkout oficial Kiwify: https://pay.kiwify.com.br/v9oeSLZ — preço/checkout só mudam com autorização do João. |
| D6 | **Planos com limites, preço do admin** | Básico / Profissional / Premium com limites de produtos e usuários (§3). **Os preços dos planos são definidos pelo Super Admin no painel** — esta especificação não fixa valores de plano. |
| D7 | **Banco durável fora do servidor** | Turso (recomendado) ou SQLite Cloud, conectados pelo `/setup`. SQLite local é efêmero e nunca opera cliente pagante. |
| D8 | **Sem segredo no chat/repo** | Senhas, tokens e chaves são digitados só nas telas seguras (`/setup`, configurações do admin). O sistema guarda hash de senha e nunca exibe segredo de volta. |
| D9 | **Honestidade de estado** | Recurso sem configuração (IA sem chave, pagamento online sem link, pixel vazio) aparece como "não configurado", com o passo para ativar. Nunca simular dado, venda ou automação. |
| D10 | **Mobile primeiro** | Loja pública, painel e admin funcionam bem no celular; loja e painel são PWA instaláveis (§18). |

### 1.3 Princípios de produto

- **Simples para quem vende:** lojista sem conhecimento técnico cria a
  loja, cadastra produtos com foto e começa a receber pedido no
  WhatsApp no mesmo dia.
- **Pedido sempre registrado:** mesmo quando a conversa continua no
  WhatsApp, o pedido nasce na plataforma (número, itens, total,
  cliente) — é isso que alimenta CRM, financeiro e fidelidade.
- **Dinheiro do lojista é do lojista:** a plataforma não custodia
  valores das vendas das lojas; o recebimento é direto na conta/link
  do lojista. A plataforma cobra apenas a sua própria assinatura/oferta.
- **Sem promessa de resultado:** nenhum texto da plataforma promete
  vendas, faturamento ou seguidores. Recursos são descritos pelo que
  fazem.

---

## 2. Os 3 ambientes

### 2.1 Super Admin (João) — `/admin`

Ambiente do dono da plataforma, acima de todas as lojas.

- **Login** por usuário + senha definidos no `/setup` (hash no banco;
  sessão com expiração; troca de usuário/senha em configurações).
- **Dashboard da plataforma:** lojas ativas/suspensas, vagas dos
  primeiros 30 (ocupadas/restantes), ativações pendentes, compras,
  reembolsos/chargebacks, receita da plataforma (§10) e últimos
  eventos — **só números reais do banco**.
- **Lojas:** lista com busca e filtros (status, plano, segmento),
  detalhe completo, ativar/suspender/reativar (com motivo registrado
  em auditoria), trocar plano, regenerar PIN, ver link público e
  painel, excluir/anonimizar conforme LGPD (§17).
- **Links de cadastro:** ver links de ativação gerados (compra e
  manual), gerar link manual, revogar link, reemitir.
- **Planos:** criar/editar planos, limites e **preços** (D6), ativar/
  desativar plano para novos cadastros.
- **Configurações da plataforma:** webhook da Kiwify (URL + token com
  botão copiar), checkout oficial, oferta (vagas/preços da condição
  comercial), banco de dados (Turso/SQLite Cloud), **chave da Layon
  AI** (§16), textos da página de oferta, e-mail/contato de suporte.
- **Auditoria:** registro de ações sensíveis (quem, o quê, quando,
  motivo) — suspensão, troca de plano, regeneração de PIN, mudança de
  configuração.
- **Suporte:** localizar loja/cliente, ver estado da assinatura,
  registrar observação interna.

### 2.2 Painel do lojista — `/painel`

Ambiente de cada loja, isolado: o lojista só enxerga a própria loja.

- **Login** por e-mail/usuário + senha da loja (e membros da equipe
  com perfil próprio, §11). PIN da loja continua valendo para ações
  rápidas do cartão fidelidade (carimbo/resgate).
- **Início (dashboard):** pedidos de hoje e pendentes, vendas do
  período, ticket médio, produtos mais vendidos, clientes novos,
  estoque baixo, selos de fidelidade — números reais da loja.
- **Módulos:** Pedidos (§7), Produtos (§5), Clientes/CRM (§8),
  Financeiro (§9), Cupons e marketing (§13), Entregas (§14),
  Personalização (§12), Equipe (§11), Fidelidade (cartão/selos/prêmio),
  Layon AI (§16), Configurações (dados da loja, WhatsApp, pagamento,
  horários, plano e assinatura).
- **Plano e limites visíveis:** uso atual × limite do plano (produtos,
  usuários), com aviso antes de bater no teto e caminho para upgrade
  (contato/checkout definido pelo admin).

### 2.3 Loja pública — `/<slug>`

Ambiente do cliente final, sem login obrigatório.

- **Vitrine/cardápio** com identidade da loja (logo, cores, banner),
  busca, categorias, produtos com foto, preço, variações e estoque.
- **Carrinho** persistente no aparelho, cupom, cálculo de entrega,
  escolha retirada/entrega.
- **Finalização:** dados do cliente (nome, WhatsApp, endereço se
  entrega), forma de pagamento, envio do pedido → WhatsApp do lojista
  e/ou checkout online (§6, §15).
- **Acompanhamento:** página do pedido pelo código/link único, com
  status atualizado (§7).
- **Cartão fidelidade** em `/<slug>/cartao`: selos, meta, prêmio,
  identificação do cliente.
- **Páginas da loja:** sobre, horários, endereço/mapa (link), políticas
  (troca/entrega), redes sociais, contato.
- **Loja suspensa/inativa:** link público responde "loja
  indisponível" sem afetar as demais; login do painel barrado com
  mensagem clara e contato de suporte.

> Slugs reservados (nunca de loja): `admin`, `painel`, `setup`,
> `comprar`, `obrigado`, `ativar`, `api` e demais rotas do sistema.

---

## 3. Planos e limites

| Recurso | Básico | Profissional | Premium |
|---------|--------|--------------|---------|
| Produtos ativos | **50** | **500** | **Ilimitado** |
| Usuários da equipe (inclui o dono) | **1** | **3** | **10** |
| Loja pública por slug | ✔ | ✔ | ✔ |
| Pedidos WhatsApp + checkout online | ✔ | ✔ | ✔ |
| Cartão fidelidade | ✔ | ✔ | ✔ |
| CRM e financeiro | ✔ | ✔ | ✔ |
| Cupons, SEO e pixel | ✔ | ✔ | ✔ |
| Layon AI | conforme liberação do admin | conforme liberação do admin | conforme liberação do admin |

Regras:

- **Preço de cada plano é definido pelo Super Admin** no painel
  (§2.1). Esta especificação não inventa valores; enquanto o admin
  não definir, a tela mostra o estado honesto ("preço a definir pelo
  administrador") em vez de um número fictício.
- A condição comercial de lançamento (D5: R$ 100 único para os
  primeiros 30, sem mensalidade; depois R$ 29,90/mês) é a **oferta de
  entrada** da plataforma. O Super Admin atribui/ajusta o plano de
  cada loja e alinha a cobrança no painel; a plataforma não presume
  sozinha qual plano cada condição compra.
- Limite atingido = bloqueio **gentil e explicativo** (ex.: "Você
  atingiu os 50 produtos do plano Básico"), nunca perda de dados:
  produtos existentes continuam no ar; só não entra produto/usuário
  novo até liberar espaço ou fazer upgrade.
- Downgrade com uso acima do novo limite: nada é apagado; o excedente
  fica somente-leitura/oculto conforme aviso prévio ao lojista, e o
  admin decide caso a caso.
- Limites são conferidos **no backend** (não só na tela) e valem para
  qualquer caminho de criação (painel, importação, IA).

---

## 4. Cadastro, ativação e ciclo de vida da loja

### 4.1 Fluxo aberto (compra → loja no ar)

1. Visitante abre a página de oferta (`/` e `/comprar`): o que é,
   como funciona, oferta vigente (D5), botão para o checkout Kiwify.
2. **Pagamento aprovado** na Kiwify → webhook do backend valida o
   token, ocupa vaga (se dentro dos 30), gera **token de ativação de
   uso único** (validade de 7 dias; no banco, só o hash SHA-256).
   Pix/boleto apenas gerado **não** libera nada.
3. Cliente resgata o link em `/obrigado` informando o e-mail da
   compra (o mesmo link fica visível ao Super Admin).
4. **Ativação** (`/ativar/<token>`): nome da loja, slug (com
   conferência de disponibilidade e reservados), segmento, cidade,
   WhatsApp, e-mail e senha do lojista, aceite dos termos/privacidade.
5. Loja criada e **no ar na hora**: `/<slug>`, `/<slug>/cartao`,
   `/painel`; PIN aleatório gerado pelo sistema; plano inicial
   conforme configuração do admin; checklist de primeiros passos no
   painel (logo, primeiro produto, WhatsApp, horário, compartilhar
   link).

### 4.2 Fluxos do admin

- **Link manual:** gerar ativação sem compra (venda por fora, cortesia,
  teste) — registrado em auditoria com motivo.
- **Reembolso/chargeback** (webhook ou ação manual): desativa a loja,
  invalida token não usado, libera a vaga dos 30, preserva os dados
  pelo prazo de retenção (§17) para eventual reativação.
- **Suspensão por inadimplência/violação:** loja fora do ar, painel
  barrado com motivo e contato; reativação restaura tudo.

### 4.3 Estados da loja

`pendente_ativacao` → `ativa` ⇄ `suspensa` → `desativada`
(reembolso/encerramento). Toda transição registra data, autor e motivo.

---

## 5. Produtos, variações e estoque

### 5.1 Produto

- Campos: nome, descrição, preço, preço promocional (com validade
  opcional), fotos (várias, com capa), categoria, SKU/código interno,
  marca (opcional), peso/dimensões (opcionais, para frete futuro),
  status (`ativo`, `oculto`, `esgotado`), destaque na vitrine,
  ordem de exibição, tipo (produto físico, digital ou serviço).
- **Categorias** próprias da loja (criar, ordenar, ocultar), com
  sugestões por segmento no primeiro acesso.
- Ações em massa: ativar/ocultar, excluir, mudar categoria.
- Duplicar produto; busca e filtro no painel.
- Contagem para o limite do plano = produtos cadastrados (ativos +
  ocultos), conferida no backend (§3).

### 5.2 Variações (tamanho/cor e outras)

- Atributos configuráveis por produto — ex.: **Tamanho** (P/M/G/GG,
  numeração), **Cor**, sabor, voltagem — gerando combinações
  (variações) cada uma com: preço próprio (ou herdado), estoque
  próprio, SKU próprio, foto própria (opcional) e status.
- Na loja pública, o cliente escolhe a variação antes de adicionar ao
  carrinho; combinação esgotada aparece desabilitada, nunca some sem
  explicação.
- Produto sem variação usa preço/estoque do próprio produto.
- Adicionais/complementos (ex.: extra de bacon, embalagem presente):
  grupos de opcionais com preço, mínimo/máximo de escolha — essencial
  para alimentação e útil nos demais segmentos.

### 5.3 Estoque

- Controle opcional por loja/produto/variação: quantidade, alerta de
  estoque baixo (limiar configurável), **baixar estoque ao aprovar o
  pedido** e **devolver ao cancelar** (sem baixar duas vezes).
- Venda sem estoque: configurável (bloquear ou aceitar encomenda com
  aviso ao cliente).
- Movimentações registradas (entrada, saída, ajuste, pedido) com
  data/autor — histórico consultável.
- Dashboard avisa estoque baixo e esgotados com demanda.

### 5.4 Importação/exportação

- Exportar produtos em CSV; importar CSV com prévia e relatório de
  erros linha a linha (respeitando o limite do plano).


---

## 6. Loja pública e experiência de compra

- **Navegação:** capa/banner, categorias, busca por nome, filtro por
  categoria, ordenação (relevância, menor/maior preço), destaques,
  promoções.
- **Página do produto:** fotos, descrição, variações/adicionais,
  quantidade, preço atualizado conforme escolhas, estoque/ prazo,
  produtos relacionados da mesma categoria, compartilhar (WhatsApp/
  link), botão adicionar/comprar.
- **Carrinho:** itens com variação/adicionais, alterar quantidade,
  remover, subtotal, cupom (§13), entrega estimada (§14), total —
  recalculado **no servidor** na finalização (preço da tela nunca é
  confiado).
- **Finalização (checkout da loja):**
  - Dados: nome, WhatsApp (com máscara/validação), e-mail opcional.
  - Entrega ou retirada; endereço completo quando entrega.
  - Forma de pagamento escolhida entre as habilitadas pela loja
    (Pix, cartão via link, dinheiro na entrega/retirada etc.).
  - Observações do pedido.
  - **Caminho WhatsApp:** pedido é criado na plataforma e o cliente é
    levado ao WhatsApp do lojista com a mensagem formatada (número do
    pedido, itens, total, dados) — §15.
  - **Caminho online:** pedido é criado e o cliente é direcionado ao
    **link de pagamento configurado pelo lojista** (§19); o pedido
    nasce `aguardando_pagamento` e o lojista confirma o recebimento
    no painel (sem gateway integrado nesta entrega, não há confirmação
    automática fingida).
  - Loja escolhe quais caminhos oferece; pode oferecer os dois.
- **Confirmação:** tela com número do pedido, resumo, link de
  acompanhamento e botão para falar com a loja no WhatsApp.
- **Loja fechada** (fora do horário ou pausa manual): vitrine visível
  com aviso claro; pedido pode ser bloqueado ou aceito como agendado,
  conforme configuração.
- **Pedido mínimo** configurável, com aviso no carrinho.
- Acessibilidade e velocidade: imagens otimizadas, textos legíveis,
  botões grandes no celular, carregamento leve mesmo em 4G fraco.

---

## 7. Pedidos e fluxo de status

### 7.1 Ciclo de vida (status oficiais)

```
novo → aguardando_pagamento → aprovado → preparacao → enviado → entregue
  └──────────────── qualquer etapa ────────────────→ cancelado
```

| Status | Significado | Quem move |
|--------|-------------|-----------|
| `novo` | Pedido recebido (ex.: veio pelo WhatsApp, ainda não conferido) | sistema |
| `aguardando_pagamento` | Aguardando pagamento online/confirmação | sistema/lojista |
| `aprovado` | Pagamento confirmado ou pedido aceito pela loja; baixa estoque | lojista |
| `preparacao` | Em preparação/separação/produção | lojista |
| `enviado` | Saiu para entrega / pronto para retirada (rótulo adaptável ao segmento) | lojista |
| `entregue` | Concluído; entra no financeiro como recebido (se pago) e pode gerar selo de fidelidade | lojista |
| `cancelado` | Cancelado com motivo; devolve estoque e estorna lançamento pendente | lojista/cliente (solicitação) |

Regras:

- Transições válidas são conferidas no backend; pular etapa exige
  confirmação; `entregue` e `cancelado` são finais (reabrir só com
  permissão e registro em auditoria).
- Todo pedido guarda: número sequencial por loja, itens congelados
  (nome, variação, preço da época), subtotal, desconto/cupom, frete,
  total, cliente, endereço, pagamento, canal de origem
  (whatsapp/online/manual), observações e **histórico de status**
  (data/hora/autor).
- **Pedido manual:** lojista lança pedido recebido por fora (balcão,
  telefone, Instagram) para o financeiro/CRM ficarem completos.
- Painel de pedidos: lista com filtros (status, data, busca por
  cliente/número), detalhe, imprimir/compartilhar resumo, botão
  WhatsApp do cliente com mensagem pronta por status (§15).
- Cliente acompanha pelo link do pedido (código não adivinhável),
  vendo status e resumo — sem expor dados de outros clientes.
- Notificação de pedido novo no painel (som/alerta visual configurável);
  push/e-mail transacional são configuração externa (§19).

---

## 8. CRM — clientes do lojista

- **Cadastro automático:** todo pedido e todo cartão fidelidade criam/
  atualizam o cliente (nome, WhatsApp, e-mail, endereços), deduplicado
  por WhatsApp/e-mail dentro da loja.
- **Ficha do cliente:** dados, pedidos (quantidade, total gasto,
  ticket médio, último pedido), selos/prêmios de fidelidade, cupons
  usados, observações internas, etiquetas (tags) livres — ex.: VIP,
  aniversariante, atacado.
- **Segmentos/listas:** clientes que compraram no período, sem comprar
  há X dias, maior gasto, com selo quase completo, por etiqueta —
  sempre calculados de dados reais.
- **Ações:** chamar no WhatsApp (mensagem pronta), enviar cupom
  (gerar cupom nominal), exportar CSV da lista filtrada.
- **Consentimento:** campo de opt-in para receber ofertas; quem não
  consentiu não entra em lista de marketing. Pedido de exclusão de
  dados atendido conforme §17.
- CRM é **da loja**: cliente de uma loja não aparece para outra, mesmo
  sendo a mesma pessoa (isolamento D1).

---

## 9. Financeiro do lojista

- **Visão geral:** vendas hoje/semana/mês, pedidos por status, ticket
  médio, gráfico de vendas por dia, comparativo com período anterior
  (só dados reais da loja).
- **Recebíveis:** cada pedido aprovado/entregue gera lançamento
  (valor, forma de pagamento, status `pendente`/`recebido`, data
  prevista/efetiva). Lojista marca recebido, registra recebimento
  parcial quando houver.
- **Despesas:** lançamento manual de despesas (categoria, valor,
  vencimento, pago/pendente) — aluguel, fornecedor, motoboy etc.
- **Fluxo de caixa:** entradas × saídas por período, saldo do período,
  contas a pagar/receber vencendo.
- **Relatórios:** por produto/categoria, por forma de pagamento, por
  canal (WhatsApp/online/manual), exportação CSV.
- **Fechamento do dia:** resumo de pedidos, recebimentos e formas de
  pagamento para conferência do caixa.
- Sem integração bancária nesta entrega: conciliação é manual/
  assistida pelo que o lojista marca — a tela nunca afirma que um
  valor "caiu na conta" sem o lojista confirmar.

---

## 10. Financeiro da plataforma

Visível só ao Super Admin:

- **Receita da plataforma:** vendas da oferta (Kiwify), mensalidades
  dos planos (quando cobradas), reembolsos/chargebacks, líquido do
  período — a partir dos webhooks e lançamentos registrados, nunca
  estimado como se fosse confirmado.
- **Assinaturas:** loja, plano, condição (primeiros 30 sem mensalidade
  / mensalista), próximo vencimento, status (`ativa`, `atrasada`,
  `suspensa`, `cancelada`), histórico de pagamentos.
- **Vagas dos 30:** ocupadas, restantes, quem ocupou, liberação por
  reembolso.
- **Inadimplência:** lista de atrasadas com ação de suspender/reativar
  (manual e registrada; cobrança automática recorrente depende do
  gateway configurado — §19).
- **Relatórios:** novas lojas por período, churn (cancelamentos),
  receita por plano, exportação CSV.
- Separação clara na tela: **confirmado** (pagamento aprovado) ×
  **pendente/pipeline** (boleto/Pix gerado, ativação não concluída).

---

## 11. Equipe, perfis e permissões

- **Dono** (quem ativou a loja): acesso total, inclusive equipe,
  plano e exclusão da loja.
- Perfis prontos, com permissões ajustáveis pelo dono:

| Perfil | Pedidos | Produtos | Clientes | Financeiro | Cupons/Marketing | Personalização | Equipe/Plano |
|--------|---------|----------|----------|------------|------------------|----------------|--------------|
| Dono | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Gerente | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| Atendente/Vendedor | ✔ | ver | ✔ | — | ver | — | — |
| Estoque | ver | ✔ | — | — | — | — | — |
| Financeiro | ver | — | ver | ✔ | — | — | — |
| Somente leitura | ver | ver | ver | ver | ver | — | — |

- **Convite** por e-mail/link com validade; membro define a própria
  senha; dono pode desativar/remover a qualquer momento (sessões
  caem).
- Limite de usuários por plano (§3) conferido no backend, contando
  dono + membros ativos/convidados.
- Ações sensíveis de qualquer membro entram na auditoria da loja
  (quem aprovou/cancelou pedido, quem mexeu no estoque/preço).
- PIN da loja (fidelidade) é separado dos logins: serve para carimbo/
  resgate rápido no balcão e pode ser regenerado pelo dono/admin.

---

## 12. Personalização da loja

- **Identidade:** nome, logo, foto de capa/banner, cor principal e de
  destaque (com prévia ao vivo), fonte de títulos entre opções
  seguras, ícone/favicon da loja.
- **Modelos (temas)** de vitrine: pelo menos um modelo limpo para
  produtos e um para cardápio, com variações de layout (grade/lista,
  banner grande/compacto) — sem código, só escolhas.
- **Conteúdo:** slogan, descrição/sobre, barra de aviso no topo
  (ex.: "Frete grátis acima de R$ X" — texto do lojista), destaques,
  banners promocionais com link.
- **Informações:** endereço, cidade/UF, horários de funcionamento por
  dia (inclui pausa/almoço e feriado manual), WhatsApp, Instagram e
  outras redes, e-mail, CNPJ/CPF exibido se o lojista quiser.
- **Políticas:** textos de entrega, troca/devolução e privacidade da
  loja (modelos editáveis, sem promessa jurídica inventada).
- **Segmento e textos:** rótulos adaptados (cardápio × vitrine,
  "saiu para entrega" × "pronto para retirada") conforme segmento e
  ajuste manual.
- Prévia em celular e computador antes de publicar; alterações valem
  na hora ao salvar.

---

## 13. Cupons, marketing, SEO e pixel

### 13.1 Cupons e promoções

- Cupom: código, tipo (percentual, valor fixo, frete grátis), valor,
  pedido mínimo, validade, limite total de usos, limite por cliente,
  categorias/produtos elegíveis, ativo/oculto.
- Validação no servidor no fechamento do pedido; uso registrado por
  pedido/cliente; cupom vencido/esgotado mostra motivo claro.
- Preço promocional por produto/variação (§5) e selo "promoção" na
  vitrine; contagem regressiva só se houver validade real definida
  pelo lojista (sem escassez inventada).

### 13.2 Marketing

- **Link compartilhável** da loja e de cada produto, com prévia bonita
  (imagem/título) ao colar no WhatsApp/Instagram; QR Code da loja
  para balcão/embalagem (gerado na plataforma).
- **Campanhas simples:** gerar cupom + mensagem pronta para WhatsApp/
  status, lista de clientes com opt-in (§8) para envio manual pelo
  lojista (a plataforma não dispara spam nem promete alcance).
- Carrinho abandonado: só é tratado quando há contato capturado com
  consentimento; sem isso, nada de "recuperação automática" fingida.
- Cartão fidelidade como ferramenta de retorno: meta de selos, prêmio,
  carimbo por compra com PIN, resgate registrado (§2.3).

### 13.3 SEO

- Título/descrição editáveis da loja e por produto (com sugestão da
  Layon AI, §16), URL amigável por slug, Open Graph/Twitter Cards,
  dados estruturados schema.org (loja e produto com preço/disponibilidade
  reais), `sitemap.xml` e `robots.txt` por loja, página rápida e
  indexável (sem prometer posição no Google).

### 13.4 Pixel e analytics

- Campos para **Meta Pixel** e **Google Analytics (GA4)** da loja:
  colou o ID, a loja pública passa a disparar visualização de produto,
  adição ao carrinho e pedido concluído. Campo vazio = nada disparado,
  sem ID de exemplo.
- UTM nos links de campanha preservado no pedido (origem da venda).


---

## 14. Entregas e frete

- **Modalidades por loja:** retirada no local, entrega própria,
  entrega por motoboy/terceiro (valor repassado), envio por correio/
  transportadora (combinado no WhatsApp quando não houver cálculo).
- **Regras de frete configuráveis:**
  - taxa fixa;
  - **por bairro/zona:** lista de bairros atendidos com taxa e prazo
    por bairro (cliente escolhe o bairro; fora da área = aviso claro);
  - **por faixa de valor:** frete grátis acima de X, taxa reduzida
    acima de Y;
  - pedido mínimo para entrega (diferente do mínimo de retirada).
- **Prazos:** tempo estimado de preparo + entrega exibido na loja e
  na confirmação; agendamento de entrega/retirada (data/hora) quando
  a loja habilitar.
- Endereço do cliente com campos estruturados (rua, número,
  complemento, bairro, cidade, CEP, referência) e reutilização no
  próximo pedido (com consentimento).
- Cálculo sempre refeito no servidor; frete exibido no resumo do
  pedido e na mensagem do WhatsApp.
- Cálculo automático por distância/CEP via serviço externo e etiqueta
  de envio são configuração externa/futuro (§19) — nesta entrega, a
  tabela é a que o lojista cadastra.

---

## 15. WhatsApp

Canal principal de conversa e fechamento, sem depender de API oficial:

- **Número da loja** configurável (com DDI/DDD validados); botão
  flutuante "Pedir no WhatsApp" na loja pública.
- **Pedido → WhatsApp:** ao finalizar pelo caminho WhatsApp, abre a
  conversa com mensagem formatada e completa: loja, número do pedido,
  itens com variações/adicionais, subtotal, cupom, frete, total,
  nome, entrega/retirada, endereço, pagamento escolhido e observação.
  O pedido já existe na plataforma antes do clique (§7).
- **Mensagens prontas do painel** (editáveis por loja, com variáveis
  `{cliente}`, `{pedido}`, `{total}`, `{status}`): pedido recebido,
  aprovado, em preparação, saiu para entrega/pronto, entregue,
  pagamento pendente, carrinho/lembrete com opt-in, prêmio de
  fidelidade disponível.
- **Compartilhar:** produto, cupom e loja com link + texto pronto.
- Registro de que a mensagem foi aberta a partir do painel (não
  afirma entrega/leitura — isso só a API oficial sabe, §19).
- Nenhum disparo em massa automatizado nesta entrega: envio é sempre
  ação do lojista, respeitando opt-in (§8) e as regras do WhatsApp.

---

## 16. Layon AI

Assistente de IA dentro do painel, para o lojista produzir mais rápido:

- **Chave do admin:** a chave de IA é cadastrada **pelo Super Admin**
  nas configurações da plataforma (§2.1), fica só no servidor
  (criptografada em repouso, mascarada na tela, nunca exposta ao
  navegador do lojista nem ao repositório) e atende todas as lojas
  liberadas.
- **Sem chave = estado honesto:** se o admin não cadastrou a chave (ou
  a loja/plano não tem liberação), os botões de IA mostram
  "Layon AI ainda não ativada nesta plataforma — fale com o suporte",
  sem gerar texto falso nem simular resposta.
- **Funções:**
  - gerar/melhorar **descrição de produto** a partir de nome e
    características informadas;
  - sugerir **título e descrição de SEO** da loja/produto (§13.3);
  - sugerir **respostas para clientes** (a partir da mensagem colada
    pelo lojista) — o lojista revisa e envia;
  - **ideias de campanha/cupom** e texto de divulgação para
    WhatsApp/Instagram;
  - **resumo do negócio:** leitura dos números reais da loja (vendas,
    produtos, horários) em linguagem simples, sem inventar dado que
    não esteja no banco.
- **Controles do admin:** ligar/desligar por plano/loja, limite de
  usos por período, registro de consumo por loja (para custo real),
  modelo/provedor configurável.
- **Guardas:** IA não inventa preço, estoque, prazo, depoimento ou
  promessa de resultado; toda saída é editável e só publica com clique
  do lojista; dados de clientes não são enviados ao provedor além do
  necessário para a tarefa pedida (§17).

---

## 17. Segurança e LGPD

### 17.1 Segurança

- Senhas com hash forte (nunca texto puro); tokens de ativação e
  códigos de pedido guardados como hash/não adivinháveis; sessões com
  expiração e invalidação ao trocar senha/desativar usuário.
- **Isolamento multi-lojista testado:** toda consulta filtra por
  `loja_id` da sessão; lojista nunca acessa pedido/produto/cliente de
  outra loja nem trocando ID na URL.
- Permissões conferidas no backend em toda ação (§11); Super Admin
  separado dos logins de loja.
- Webhook Kiwify validado por token; ações destrutivas pedem
  confirmação e geram auditoria.
- Proteção contra abuso: limite de tentativas de login/ativação,
  validação e sanitização de entradas/uploads (tipo/tamanho de
  imagem), HTTPS em produção.
- Segredos (banco, webhook, IA) só nas telas seguras/servidor; nunca
  no chat, no repositório ou no frontend. Backup/exportação dos dados
  da loja pelo dono (produtos, clientes, pedidos em CSV).

### 17.2 LGPD e privacidade

- Papéis claros: a plataforma é operadora da infraestrutura; **cada
  lojista é controlador dos dados dos seus clientes**.
- Coleta mínima: só o necessário para pedido, entrega e fidelidade;
  finalidade explicada na loja pública e no cadastro do lojista.
- **Consentimento** para marketing (opt-in separado, revogável);
  pedido não vira lista de spam.
- Direitos do titular: lojista consegue exportar, corrigir e excluir/
  anonimizar dados de um cliente pelo painel; exclusão preserva apenas
  o registro fiscal/contábil mínimo exigido, anonimizado.
- Retenção: dados de loja desativada guardados pelo prazo definido
  pelo admin e depois excluídos/anonimizados; política de privacidade
  e termos da plataforma publicados e aceitos na ativação.
- Incidente/vazamento: registro interno e comunicação conforme a lei;
  nenhum dado de cliente é vendido ou compartilhado para publicidade.

---

## 18. Mobile e PWA

- **Responsivo de verdade:** loja pública, painel e Super Admin
  utilizáveis no celular (menu, tabelas viram cartões, botões de
  toque confortáveis), testados em tela pequena antes de entregar.
- **PWA da loja pública:** instalável ("Adicionar à Tela de Início")
  com nome/ícone da loja, tela de abertura, abertura rápida; cartão
  fidelidade acessível pelo ícone.
- **PWA do painel:** lojista instala o painel como app, com atalho
  para pedidos novos.
- **Offline honesto:** vitrine já visitada pode abrir do cache com
  aviso de que preços/estoque podem ter mudado; pedido **não** é
  confirmado offline — sem internet, a tela diz isso claramente em
  vez de fingir envio.
- Notificação push (pedido novo no celular) depende de configuração
  de chaves/serviço e permissão do aparelho — item de configuração
  externa (§19); nesta entrega, alerta sonoro/visual com painel aberto.

---

## 19. Configuração externa e futuro honesto

Itens que **não** são fingidos nesta entrega. Cada um tem o caminho
previsto e o estado que a interface mostra enquanto não existir:

| Item | Nesta entrega | O que falta (externo/futuro) |
|------|---------------|------------------------------|
| **Pagamento online do lojista** | Campo de **link de pagamento configurável** por loja (link Pix/cartão do banco ou provedor que o lojista já usa); pedido nasce `aguardando_pagamento` e o lojista confirma no painel | Gateway integrado (Pix/cartão com confirmação automática por webhook, split, antifraude) exige conta/contrato do lojista ou da plataforma com o provedor e homologação |
| **Domínio próprio da loja** | Loja no slug da plataforma (`/<slug>`); campo preparado nas configurações | Apontamento DNS + certificado SSL por domínio, validação de propriedade e roteamento — processo assistido pelo admin |
| **Nota fiscal (NF-e/NFS-e)** | Dados fiscais guardados e exportáveis para o contador | Emissão integrada exige certificado digital do lojista, credenciamento na SEFAZ/prefeitura e provedor emissor |
| **API oficial do WhatsApp** | Links `wa.me` + mensagens prontas (§15) | WhatsApp Business Platform exige número verificado, templates aprovados pela Meta e custo por conversa |
| **Marketplace da plataforma** | Cada loja vende no seu link; página de oferta vende a plataforma | Vitrine pública reunindo todas as lojas (busca, comissão, repasse) é fase futura com regras próprias |
| **App Android/iOS nativo** | PWA instalável (§18) | App nas lojas exige contas de desenvolvedor, revisão das lojas e manutenção própria |
| **Push, e-mail transacional, SMS** | Alertas dentro do painel | Exigem serviço/chaves configurados e consentimento do destinatário |
| **Frete calculado por CEP/distância e etiqueta** | Tabela manual do lojista (§14) | Integração com Correios/transportadora/motoboy por API e contrato |
| **Google Wallet (fidelidade)** | Cartão web/PWA por slug | Passe na carteira exige emissor aprovado/configurado |
| **Cobrança recorrente automática dos planos** | Assinatura e inadimplência registradas; suspensão manual auditada (§10) | Recorrência automática depende do gateway da plataforma configurado (Kiwify/assinatura) e das regras de retry |
| **Layon AI sem chave do admin** | Estado "não ativada" (§16) | Admin cadastra a chave do provedor nas configurações |

Regra geral: recurso externo aparece na interface **nomeado e com o
passo que falta**, nunca como botão que finge funcionar.

---

## 20. Modelo de dados (referência)

Entidades mínimas (todas as de loja com `loja_id` e isolamento D1):

- **Plataforma:** `admin`, `planos`, `configuracoes_plataforma`
  (oferta, checkout, webhook, chave IA mascarada), `auditoria`.
- **Lojas e acesso:** `lojas` (slug, segmento, status, plano, PIN
  hash, identidade, horários, WhatsApp, link de pagamento, pixel/GA),
  `usuarios_loja` (perfil, permissões), `convites_equipe`,
  `tokens_ativacao` (hash, validade, origem compra/manual),
  `assinaturas` (condição, vencimento, status), `compras_plataforma`
  (webhooks Kiwify: aprovada, reembolso, chargeback).
- **Catálogo:** `categorias`, `produtos`, `variacoes` (atributos
  tamanho/cor/etc., preço, estoque, SKU), `opcionais` (grupos e itens),
  `fotos`, `movimentacoes_estoque`.
- **Vendas:** `pedidos` (status §7, canal, totais, cupom, frete, UTM),
  `pedido_itens` (congelados), `pedido_historico_status`,
  `entregas_config` (zonas/bairros, taxas, prazos).
- **Clientes e marketing:** `clientes` (opt-in, etiquetas),
  `fidelidade` (selos, meta, prêmio, resgates), `cupons`,
  `cupom_usos`.
- **Financeiro:** `lancamentos_loja` (recebível/despesa, status,
  vencimento), `lancamentos_plataforma` (receita, reembolso).
- **IA:** `ia_uso` (loja, função, data, custo estimado quando o
  provedor informar).

Migrações são aditivas (`CREATE TABLE IF NOT EXISTS` / colunas novas
com padrão seguro): atualizar o sistema **nunca apaga** loja, pedido
ou cliente existente, e reconectar o mesmo Turso/SQLite Cloud após
redeploy reconhece a configuração (§1, D7).

---

## 21. Fases de implementação

Ordem de construção sobre o sistema atual — cada fase entrega algo
usável e não quebra a anterior:

- **Fase 0 — Base (já existente, preservar):** Flask único, `/setup`,
  admin geral, ativação por compra Kiwify, slug, painel do lojista,
  fidelidade com PIN, Turso/SQLite Cloud.
- **Fase 1 — Comércio completo:** planos/limites (§3), produtos com
  variações tamanho/cor, opcionais e estoque (§5), loja pública com
  carrinho e checkout WhatsApp + link online (§6), pedidos com fluxo
  de status completo (§7), entregas/frete por bairro (§14).
- **Fase 2 — Gestão:** CRM (§8), financeiro do lojista (§9),
  financeiro/assinaturas da plataforma (§10), equipe/perfis (§11),
  personalização e temas (§12).
- **Fase 3 — Crescimento:** cupons/marketing/SEO/pixel (§13),
  mensagens prontas de WhatsApp (§15), Layon AI com chave do admin
  (§16), PWA loja + painel (§18).
- **Fase 4 — Endurecimento e lançamento:** segurança/LGPD (§17)
  revisados, auditoria completa, testes de isolamento entre lojas,
  desempenho no celular, textos da oferta e ajuda/suporte dentro do
  painel.
- **Futuro (fora desta entrega):** itens do §19, um por vez, com
  decisão e configuração próprias.

---

## 22. Checklist de implementação

Legenda: **[x] = coberto por esta entrega** (implementar sobre o
sistema atual) · **[ ] = configuração externa ou fase futura** (§19),
com estado honesto na interface.

### Base e ambientes
- [x] Sistema único Python/Flask; `/setup` de primeiro acesso; banco Turso/SQLite Cloud
- [x] Super Admin `/admin` (lojas, links, planos, configurações, auditoria)
- [x] Painel do lojista `/painel` isolado por loja
- [x] Loja pública `/<slug>` + cartão `/<slug>/cartao`; slugs reservados
- [x] Cadastro aberto: oferta → checkout Kiwify R$ 100 (primeiros 30, sem mensalidade) → depois R$ 29,90/mês → ativação por link único
- [x] Link manual de ativação, reembolso/chargeback desativa e libera vaga
- [x] Planos Básico (50 produtos/1 usuário), Profissional (500/3), Premium (ilimitado/10); **preços definidos pelo admin**

### Catálogo e venda
- [x] Produtos, categorias, fotos, preço promocional, duplicar, importar/exportar CSV
- [x] Variações tamanho/cor (e outros atributos) com preço/estoque/SKU próprios
- [x] Opcionais/adicionais; estoque com baixa no aprovado, devolução no cancelado, alerta de baixo
- [x] Carrinho, cupom, pedido mínimo, loja aberta/fechada por horário
- [x] Checkout WhatsApp (mensagem formatada) **e** checkout online por link configurável do lojista
- [x] Pedidos: `novo → aguardando_pagamento → aprovado → preparacao → enviado → entregue`, `cancelado` com motivo; histórico, pedido manual, acompanhamento pelo cliente

### Gestão
- [x] CRM: cliente automático do pedido/fidelidade, ficha, etiquetas, segmentos, opt-in, exportar
- [x] Financeiro do lojista: recebíveis, despesas, fluxo de caixa, relatórios, fechamento do dia
- [x] Financeiro da plataforma: receita confirmada × pipeline, assinaturas, vagas dos 30, inadimplência
- [x] Equipe com perfis/permissões, convites, limite por plano, auditoria por membro
- [x] Personalização: logo, capa, cores, temas, barra de aviso, horários, políticas, prévia

### Crescimento
- [x] Cupons (percentual/fixo/frete grátis, limites, validade) validados no servidor
- [x] Compartilhar loja/produto, QR Code, campanha com cupom + mensagem pronta
- [x] SEO: título/descrição, Open Graph, schema.org, sitemap/robots por loja
- [x] Pixel Meta e GA4 por loja; UTM preservado no pedido
- [x] Entregas: retirada, taxa fixa, por bairro/zona, frete grátis por valor, prazo/agendamento
- [x] WhatsApp: pedido formatado, mensagens prontas por status, compartilhar
- [x] Layon AI com chave do Super Admin; sem chave, estado honesto "não ativada"; limites e registro de uso
- [x] Mobile responsivo + PWA da loja e do painel, offline honesto
- [x] Segurança (hash, isolamento testado, permissões no backend, auditoria) e LGPD (opt-in, exportar/excluir cliente, retenção)

### Externo / futuro honesto (§19)
- [ ] Gateway de pagamento do lojista com confirmação automática (hoje: link configurável + confirmação manual)
- [ ] Domínio próprio por loja com DNS/SSL
- [ ] Emissão de nota fiscal integrada
- [ ] API oficial do WhatsApp Business (templates/disparo)
- [ ] Marketplace reunindo as lojas da plataforma
- [ ] App Android/iOS nativo nas lojas
- [ ] Push/e-mail/SMS transacionais; frete por CEP/distância com etiqueta; Google Wallet; recorrência automática dos planos

### Verificação antes de dizer "pronto"
- [x] Testar fluxo inteiro: compra/ativação → loja no ar → produto com variação → pedido WhatsApp e online → status até entregue → CRM/financeiro/fidelidade refletindo
- [x] Testar isolamento: lojista A não acessa nada da loja B (tela e URL direta)
- [x] Testar limites de plano (51º produto no Básico, 2º usuário) com mensagem clara
- [x] Testar no celular: loja pública, painel e admin em tela pequena; PWA instalável
- [x] Conferir estados honestos: IA sem chave, pagamento sem link, pixel vazio, loja suspensa
- [x] Conferir que nenhum preço de plano, venda ou integração foi inventado na interface

---

## 23. Critérios de aceite gerais

1. Um lojista novo, sem ajuda, sai da compra para a loja no ar com
   primeiro produto e recebe um pedido de teste no WhatsApp.
2. Nenhuma loja enxerga ou altera dados de outra; Super Admin enxerga
   a plataforma inteira com números reais.
3. Todo pedido — WhatsApp, online ou manual — aparece em pedidos,
   CRM e financeiro com o mesmo total.
4. Limites de plano, status de pedido e permissões valem no backend,
   não só na tela.
5. Recurso sem configuração mostra o que falta; nenhum botão finge
   funcionar e nenhum número é inventado.
6. Atualizar o sistema ou reconectar o banco não apaga loja, pedido,
   cliente ou configuração existente.
