/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import { Check, Home, LayoutGrid, MessageCircle, Ruler, Search, ShoppingBag, Store, RefreshCcw } from 'lucide-react';
import {
  type Categoria,
  type CorOpcao,
  type ItemSacola,
  type Produto,
  type Tamanho,
} from './data/produtos';
import { Header } from './components/Header';
import { HeroRail } from './components/HeroRail';
import { Catalogo } from './components/Catalogo';
import { ProdutoModal } from './components/ProdutoModal';
import { SacolaDrawer } from './components/SacolaDrawer';
import { Footer } from './components/Footer';
import { lojaPorSlug, type Loja } from './data/lojas';
import { CartaoFidelidade } from './components/CartaoFidelidade';
import { IntroPortfolio } from './components/IntroPortfolio';
import {
  AtivarLoja,
  ErroApi,
  LojaIndisponivel,
  PainelLojista,
  TelaCarregandoLoja,
  buscarLojaDinamica,
} from './components/SelfService';
import { mapearLojaDinamica } from './data/loja-dinamica';
import { AdminMaster } from './components/AdminMaster';
import { ContaCliente, LojaPublicaNova, PainelCompleto, SuperAdminSaas } from './components/LayonVitrine';
// App instalado (tela inicial): abre direto no cartão da última loja visitada.
if (window.location.pathname === '/' && window.matchMedia('(display-mode: standalone)').matches) {
  const ultimo = localStorage.getItem('fidelidade-ultimo-cartao');
  if (ultimo) window.location.replace(`/${ultimo}/cartao`);
}

const PARTES = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/');
const SLUG = (PARTES[0] ?? '').toLowerCase();
const ROTA_CARTAO = PARTES[1] === 'cartao';
const LOJA_ESTATICA = SLUG ? lojaPorSlug(SLUG) : undefined;

function chaveSacola(slug: string): string {
  return `vitrine-sacola-${slug || 'global'}-v1`;
}

function lerSacolaSalva(slug: string): ItemSacola[] {
  try {
    const bruto = localStorage.getItem(chaveSacola(slug));
    if (!bruto) return [];
    const parsed = JSON.parse(bruto);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Aplica a cor da marca da loja (estática ou dinâmica) nas variáveis do tema. */
function useTemaLoja(loja: Loja) {
  useEffect(() => {
    if (!loja.tema) return;
    const r = document.documentElement.style;
    const lum = (hex: string) => {
      const h = hex.replace('#', '');
      const [rr, gg, bb] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
      return 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
    };
    // Acento legível sobre o preto: cor de marca escura demais usa a cor clara da loja.
    const accent = lum(loja.tema.accent) < 0.16 ? loja.tema.canvas : loja.tema.accent;
    r.setProperty('--color-accent', accent);
    r.setProperty('--color-on-accent', lum(accent) > 0.55 ? '#0a0a0a' : '#ffffff');
    return () => {
      r.removeProperty('--color-accent');
      r.removeProperty('--color-on-accent');
    };
  }, [loja]);
}

function PaginaCartao({ loja }: { loja: Loja }) {
  useTemaLoja(loja);
  return (
    <CartaoFidelidade
      slug={loja.slug}
      nomeLoja={loja.nome}
      corPasse={loja.tema?.accent}
      demonstrativa={loja.demonstrativa}
      premio={loja.premio}
      meta={loja.metaSelos}
    />
  );
}

/**
 * Slug fora do registro estático: tenta a loja dinâmica (self-service).
 * 404/nicho de outro app = "loja indisponível" (não cai na intro em silêncio,
 * para link de loja desativada não parecer a página de vendas).
 */
function LojaDinamicaPagina({ slug, cartao }: { slug: string; cartao: boolean }) {
  const [loja, setLoja] = useState<Loja | null>(null);
  const [falha, setFalha] = useState<'indisponivel' | 'rede' | null>(null);

  useEffect(() => {
    let vivo = true;
    buscarLojaDinamica(slug)
      .then((api) => {
        if (!vivo) return;
        if (api.nicho !== 'roupa') {
          setFalha('indisponivel');
          return;
        }
        setLoja(mapearLojaDinamica(api));
      })
      .catch((err) => {
        if (!vivo) return;
        setFalha(err instanceof ErroApi && err.status === 404 ? 'indisponivel' : 'rede');
      });
    return () => {
      vivo = false;
    };
  }, [slug]);

  if (falha) return <LojaIndisponivel slug={slug} erroRede={falha === 'rede'} />;
  if (!loja) return <TelaCarregandoLoja />;
  return cartao ? <PaginaCartao loja={loja} /> : <PaginaLoja loja={loja} />;
}

export default function App() {
  if (!SLUG) return <IntroPortfolio />;
  if (SLUG === 'ativar') {
    const token = PARTES[1] ?? '';
    return token ? <AtivarLoja token={token} /> : <LojaIndisponivel slug="ativar" />;
  }
  // Layon Vitrine: telas novas (rotas atuais seguem intactas abaixo).
  if (SLUG === 'admin' && PARTES[1] === 'saas') return <SuperAdminSaas />;
  if (SLUG === 'painel' && PARTES[1] === 'completo') return <PainelCompleto />;
  if (SLUG === 'painel') return <PainelLojista />;
  // Admin geral do João (mesmo componente/backend nos dois apps).
  if (SLUG === 'admin') return <AdminMaster />;
  if (PARTES[1] === 'loja') return <LojaPublicaNova slug={SLUG} />;
  if (PARTES[1] === 'conta') return <ContaCliente slug={SLUG} />;
  if (LOJA_ESTATICA) {
    return ROTA_CARTAO ? <PaginaCartao loja={LOJA_ESTATICA} /> : <PaginaLoja loja={LOJA_ESTATICA} />;
  }
  return <LojaDinamicaPagina slug={SLUG} cartao={ROTA_CARTAO} />;
}

function PaginaLoja({ loja }: { loja: Loja }) {
  useTemaLoja(loja);
  const [categoriaAtiva, setCategoriaAtiva] = useState<Categoria>('Todas');
  const [busca, setBusca] = useState('');
  const [produtoSelecionado, setProdutoSelecionado] = useState<Produto | null>(null);
  const [sacolaAberta, setSacolaAberta] = useState(false);
  const [itensSacola, setItensSacola] = useState<ItemSacola[]>(() => lerSacolaSalva(loja.slug));
  const [avisoAdicionado, setAvisoAdicionado] = useState<string | null>(null);

  useEffect(() => { document.title = `${loja.nome} — vitrine digital`; }, [loja.nome]);

  // Persiste a sacola localmente no navegador
  useEffect(() => {
    try {
      localStorage.setItem(chaveSacola(loja.slug), JSON.stringify(itensSacola));
    } catch {
      // Ignora erro caso armazenamento local esteja indisponível
    }
  }, [itensSacola, loja.slug]);

  // Remove aviso discreto após alguns segundos
  useEffect(() => {
    if (!avisoAdicionado) return;
    const timer = window.setTimeout(() => setAvisoAdicionado(null), 3200);
    return () => window.clearTimeout(timer);
  }, [avisoAdicionado]);

  // Reveal leve no scroll para blocos secundários
  useEffect(() => {
    const elementos = document.querySelectorAll<HTMLElement>('.reveal-on-scroll');
    if (elementos.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    elementos.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const produtosDestaque = useMemo(
    () => loja.produtos.filter((p) => p.destaqueHero),
    [loja.produtos]
  );

  const totalItensSacola = useMemo(
    () => itensSacola.reduce((acc, item) => acc + item.quantidade, 0),
    [itensSacola]
  );

  const irParaCatalogo = (categoria?: Categoria) => {
    if (categoria) setCategoriaAtiva(categoria);
    document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleAdicionarSacola = ({
    produto,
    tamanho,
    cor,
    quantidade,
  }: {
    produto: Produto;
    tamanho: Tamanho;
    cor: CorOpcao;
    quantidade: number;
  }) => {
    const chave = `${produto.id}__${tamanho}__${cor.nome}`;

    setItensSacola((anterior) => {
      const existente = anterior.find((item) => item.chave === chave);
      if (existente) {
        return anterior.map((item) =>
          item.chave === chave
            ? { ...item, quantidade: item.quantidade + quantidade }
            : item
        );
      }

      return [
        ...anterior,
        {
          chave,
          produtoId: produto.id,
          nome: produto.nome,
          preco: produto.preco,
          tamanho,
          cor,
          quantidade,
          imagem: produto.imagem,
          placaEditorial: produto.placaEditorial,
        },
      ];
    });

    setProdutoSelecionado(null);
    setAvisoAdicionado(`${produto.nome} (${tamanho} · ${cor.nome}) adicionado à sacola`);
  };

  const handleAtualizarQuantidade = (chave: string, novaQtd: number) => {
    if (novaQtd <= 0) {
      setItensSacola((anterior) => anterior.filter((item) => item.chave !== chave));
      return;
    }
    setItensSacola((anterior) =>
      anterior.map((item) =>
        item.chave === chave ? { ...item, quantidade: Math.min(20, novaQtd) } : item
      )
    );
  };

  const handleRemoverItem = (chave: string) => {
    setItensSacola((anterior) => anterior.filter((item) => item.chave !== chave));
  };

  return (
    <div className="min-h-svh flex flex-col bg-canvas text-ink overflow-x-clip pb-[76px] md:pb-0">
      <BarraAnuncio demonstrativa={loja.demonstrativa} />
      <Header
        nomeLoja={loja.nome}
        totalItensSacola={totalItensSacola}
        busca={busca}
        onMudarBusca={setBusca}
        onAbrirSacola={() => setSacolaAberta(true)}
        onIrParaCategoria={setCategoriaAtiva}
      />
      {loja.demonstrativa && (
      <div className="border-b border-line bg-surface/60 px-4 py-2.5 text-center" role="note" aria-label="Aviso de demonstração">
        <p className="mx-auto max-w-[1440px] text-[12px] leading-[1.5] text-ink-muted">
          <span className="mr-2 rounded-full bg-accent px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.14em] text-on-accent">Demonstração</span>
          Loja de exemplo montada pela Layon Dev para você ver como ficaria a sua — nome, cores e produtos serão trocados pelos da sua loja.
        </p>
      </div>
      )}

      <main className="flex-1">
        <HeroRail
          nomeLoja={loja.nome}
          produtosDestaque={produtosDestaque}
          onSelecionarProduto={setProdutoSelecionado}
          onVerColecao={() => irParaCatalogo('Todas')}
          onVerPromocoes={() => irParaCatalogo('Promoções')}
          demonstrativa={loja.demonstrativa}
        />

        <a href={`/${loja.slug}/cartao`} className="block border-y border-line bg-surface/70 px-4 py-5 sm:px-6">
          <span className="mx-auto flex max-w-[1440px] items-center justify-between gap-4">
            <span>
              <span className="font-display block text-xl uppercase">Cartão fidelidade</span>
              <span className="text-[13px] text-ink-muted">{loja.demonstrativa ? 'Junte selos a cada compra e ganhe o prêmio na 8ª. Sem baixar aplicativo.' : `Junte ${loja.metaSelos ?? 8} selos e ganhe: ${loja.premio ?? 'o prêmio da loja'}. Sem baixar aplicativo.`}</span>
            </span>
            <span className="shrink-0 rounded-full bg-accent px-5 py-2.5 text-[13px] font-bold uppercase text-on-accent">Entrar</span>
          </span>
        </a>
        <FaixaBeneficios />
        <BannersCategoria onIrParaCategoria={(cat) => irParaCatalogo(cat)} />
        <Catalogo
          produtos={loja.produtos}
          busca={busca}
          onMudarBusca={setBusca}
          categoriaAtiva={categoriaAtiva}
          onMudarCategoria={setCategoriaAtiva}
          onSelecionarProduto={setProdutoSelecionado}
        />

        {/* Bloco editorial curto explicando a demonstração */}
        <section
          aria-label="Como funciona esta vitrine"
          className="border-t border-line bg-canvas py-12 sm:py-16 reveal-on-scroll"
        >
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
              <div className="space-y-2">
                <p className="font-display uppercase text-2xl text-ink">
                  01. Escolha no catálogo
                </p>
                <p className="text-[14px] leading-[1.6] text-ink-muted">
                  Navegue por categoria, pesquise pelo nome e filtre rapidamente por tamanho ou cor
                  em qualquer tela.
                </p>
              </div>
              <div className="space-y-2">
                <p className="font-display uppercase text-2xl text-ink">
                  02. Defina tamanho e cor
                </p>
                <p className="text-[14px] leading-[1.6] text-ink-muted">
                  Cada peça exige a seleção de tamanho e cor antes de ir para a sacola, evitando
                  erros na hora de separar o pedido.
                </p>
              </div>
              <div className="space-y-2">
                <p className="font-display uppercase text-2xl text-ink">
                  03. Envie pelo WhatsApp
                </p>
                <p className="text-[14px] leading-[1.6] text-ink-muted">
                  A sacola organiza itens, quantidades, total, entrega e pagamento em uma única
                  mensagem pronta para enviar.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer nomeLoja={loja.nome} instagram={loja.instagram} demonstrativa={loja.demonstrativa} onIrParaCategoria={setCategoriaAtiva} />

      <ProdutoModal
        demonstrativa={loja.demonstrativa}
        produto={produtoSelecionado}
        onFechar={() => setProdutoSelecionado(null)}
        onAdicionar={handleAdicionarSacola}
      />

      <SacolaDrawer
        demonstrativa={loja.demonstrativa}
        nomeLoja={loja.nome}
        whatsappNumero={loja.whatsapp}
        aberta={sacolaAberta}
        itens={itensSacola}
        onFechar={() => setSacolaAberta(false)}
        onAtualizarQuantidade={handleAtualizarQuantidade}
        onRemoverItem={handleRemoverItem}
        onIrParaCatalogo={() => irParaCatalogo('Todas')}
      />

      <NavInferior
        totalItensSacola={totalItensSacola}
        onAbrirSacola={() => setSacolaAberta(true)}
        onBuscar={() => {
          document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth' });
          window.setTimeout(() => document.getElementById('busca-header')?.focus({ preventScroll: true }), 450);
        }}
        onCategorias={() => document.getElementById('categorias')?.scrollIntoView({ behavior: 'smooth' })}
      />

      {/* Feedback discreto ao adicionar item */}
      {avisoAdicionado && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[88px] left-4 right-4 sm:left-auto sm:right-6 md:bottom-6 sm:max-w-sm z-40 bg-ink text-canvas px-4 py-3.5 shadow-xl flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Check className="w-4 h-4 shrink-0 text-canvas" strokeWidth={2} aria-hidden="true" />
            <span className="text-[13px] leading-[1.35] truncate">{avisoAdicionado}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAvisoAdicionado(null);
              setSacolaAberta(true);
            }}
            className="text-[13px] font-semibold underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[36px] px-1 cursor-pointer"
          >
            Ver sacola
          </button>
        </div>
      )}
    </div>
  );
}


function BarraAnuncio({ demonstrativa = true }: { demonstrativa?: boolean }) {
  const itens = Array.from({ length: 8 });
  const conteudo = (
    <>
      {itens.map((_, i) => (
        <span key={i} className="flex items-center gap-6 pr-6 text-[12px] font-extrabold uppercase tracking-[0.18em] whitespace-nowrap">
          Catálogo digital <span aria-hidden="true" className="text-accent">•</span>
          Peça pelo WhatsApp <span aria-hidden="true" className="text-accent">•</span>
          {demonstrativa ? 'Demonstração' : 'Cartão fidelidade'}
        </span>
      ))}
    </>
  );
  return (
    <div className="bg-black border-b border-accent/60 text-ink overflow-hidden py-2" aria-label="Catálogo digital, peça pelo WhatsApp">
      <div className="anuncio-track" aria-hidden="true">
        <div className="flex">{conteudo}</div>
        <div className="flex">{conteudo}</div>
      </div>
    </div>
  );
}

function FaixaBeneficios() {
  const itens = [
    { icone: MessageCircle, titulo: 'Pedido pelo WhatsApp', texto: 'Sacola pronta na conversa da loja' },
    { icone: Ruler, titulo: 'Tamanhos e cores', texto: 'Escolha antes de fechar o pedido' },
    { icone: RefreshCcw, titulo: 'Troca combinada', texto: 'Condições direto com a loja' },
    { icone: Store, titulo: 'Atendimento da loja', texto: 'Você fala com a própria loja' },
  ];
  return (
    <section aria-label="Como funciona" className="border-b border-line bg-surface/50">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 py-6 grid grid-cols-2 lg:grid-cols-4 gap-5">
        {itens.map(({ icone: Icone, titulo, texto }) => (
          <div key={titulo} className="flex gap-3 min-w-0">
            <span className="shrink-0 h-11 w-11 rounded-full border border-accent/50 text-accent flex items-center justify-center">
              <Icone className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold uppercase tracking-[0.03em] text-ink leading-tight">{titulo}</p>
              <p className="text-[12px] leading-[1.45] text-ink-muted mt-1">{texto}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function BannersCategoria({ onIrParaCategoria }: { onIrParaCategoria: (c: Categoria) => void }) {
  const cats: Categoria[] = ['Novidades', 'Vestidos', 'Blusas', 'Calças', 'Conjuntos', 'Promoções'];
  return (
    <section id="categorias" aria-label="Categorias" className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-10 pt-10 scroll-mt-32">
      <h2 className="font-display uppercase text-[clamp(1.8rem,6vw,2.8rem)] leading-none text-ink">
        Categorias<span className="text-accent">.</span>
      </h2>
      <div className="mt-5 grid grid-cols-2 lg:grid-cols-3 gap-3">
        {cats.map((cat, i) => (
          <button
            key={cat}
            type="button"
            onClick={() => onIrParaCategoria(cat)}
            className={`group relative overflow-hidden rounded-2xl border text-left min-h-[104px] sm:min-h-[132px] p-4 sm:p-5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${i === cats.length - 1 ? 'bg-accent border-accent text-on-accent' : 'bg-surface border-line text-ink hover:border-accent'}`}
          >
            <span aria-hidden="true" className={`pointer-events-none absolute -right-3 -bottom-7 font-display text-[92px] leading-none ${i === cats.length - 1 ? 'text-black/15' : 'text-ink/[0.06]'}`}>
              {cat.charAt(0)}
            </span>
            <span className="relative font-display uppercase text-[clamp(1.35rem,5.4vw,2.2rem)] leading-[0.98] block break-words">{cat}</span>
            <span className={`relative mt-2 inline-block text-[11px] font-extrabold uppercase tracking-[0.16em] ${i === cats.length - 1 ? '' : 'text-accent'}`}>Ver peças →</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function NavInferior({ totalItensSacola, onAbrirSacola, onBuscar, onCategorias }: {
  totalItensSacola: number;
  onAbrirSacola: () => void;
  onBuscar: () => void;
  onCategorias: () => void;
}) {
  const item = 'flex flex-col items-center justify-center gap-1 min-h-[60px] text-[11px] font-bold uppercase tracking-[0.06em] text-ink-muted hover:text-ink cursor-pointer';
  return (
    <nav aria-label="Navegação inferior" className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-black/95 backdrop-blur-md border-t border-line pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-4">
        <a href="#topo" className={item}><Home className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />Início</a>
        <button type="button" onClick={onCategorias} className={item}><LayoutGrid className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />Categorias</button>
        <button type="button" onClick={onBuscar} className={item}><Search className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />Buscar</button>
        <button type="button" onClick={onAbrirSacola} className={`${item} relative`} aria-label={`Abrir sacola com ${totalItensSacola} itens`}>
          <span className="relative">
            <ShoppingBag className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />
            {totalItensSacola > 0 && (
              <span className="absolute -top-2 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-on-accent text-[10px] font-extrabold tabular-nums flex items-center justify-center">{totalItensSacola}</span>
            )}
          </span>
          Sacola
        </button>
      </div>
    </nav>
  );
}
