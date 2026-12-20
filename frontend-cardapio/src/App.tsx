import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import {
  AdicionalItem,
  CategoriaId,
  ITENS_CARDAPIO,
  ItemCardapio,
  ItemCarrinho,
  RESTAURANTE_ATUAL,
  aplicarRestauranteDinamico,
} from './data/cardapio';
import { calcularResumoCarrinho, gerarChaveCarrinho } from './utils/pedido';
import { Header } from './components/Header';
import { HeroCarousel } from './components/HeroCarousel';
import { MenuSection } from './components/MenuSection';
import { ItemDetailModal } from './components/ItemDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { MobileCartBar } from './components/MobileCartBar';
import { Footer } from './components/Footer';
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
import { mapearRestauranteDinamico } from './data/loja-dinamica';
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

interface InfoRestaurante {
  slug: string;
  nome: string;
  demonstrativo: boolean;
  premio?: string;
  metaSelos?: number;
  tema?: { accent: string; accentHover: string; canvas: string };
}

function chaveCarrinho(slug: string): string {
  return `cardapio-carrinho-${slug || 'global'}-v1`;
}

function carregarCarrinhoSalvo(slug: string): ItemCarrinho[] {
  try {
    const bruto = localStorage.getItem(chaveCarrinho(slug));
    if (!bruto) return [];
    const parsed = JSON.parse(bruto);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Aplica a cor da marca (demo estática ou loja dinâmica) nas variáveis do tema. */
function useTemaCardapio(tema?: { accent: string; accentHover: string; canvas: string }) {
  useEffect(() => {
    if (!tema) return;
    const r = document.documentElement.style;
    r.setProperty('--color-accent', tema.accent);
    r.setProperty('--color-accent-hover', tema.accentHover);
    r.setProperty('--color-canvas', tema.canvas);
    return () => {
      r.removeProperty('--color-accent');
      r.removeProperty('--color-accent-hover');
      r.removeProperty('--color-canvas');
    };
  }, [tema]);
}

function escurecer(hex: string, fator = 0.82): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const canais = [0, 2, 4].map((i) =>
    Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * fator))),
  );
  return `#${canais.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function PaginaCartao({ info }: { info: InfoRestaurante }) {
  useTemaCardapio(info.tema);
  return (
    <CartaoFidelidade
      slug={info.slug}
      nomeLoja={info.nome}
      corPasse={info.tema?.accent}
      demonstrativa={info.demonstrativo}
      premio={info.premio}
      meta={info.metaSelos}
    />
  );
}

/**
 * Slug fora do registro estático: tenta a loja dinâmica (self-service) e
 * aplica nome/itens/WhatsApp nas constantes de módulo que os componentes
 * leem (ver aplicarRestauranteDinamico). 404/nicho de outro app =
 * "loja indisponível", sem cair na intro em silêncio.
 */
function RestauranteDinamicoPagina({ slug, cartao }: { slug: string; cartao: boolean }) {
  const [info, setInfo] = useState<InfoRestaurante | null>(null);
  const [falha, setFalha] = useState<'indisponivel' | 'rede' | null>(null);

  useEffect(() => {
    let vivo = true;
    buscarLojaDinamica(slug)
      .then((api) => {
        if (!vivo) return;
        if (api.nicho !== 'hamburgueria') {
          setFalha('indisponivel');
          return;
        }
        const { itens, slides } = mapearRestauranteDinamico(api);
        aplicarRestauranteDinamico({
          nome: api.nome,
          cidade: api.cidade,
          whatsapp: api.whatsapp,
          itens,
          slides,
        });
        const accent = api.cor_accent || api.cor || '#B32211';
        setInfo({
          slug: api.slug,
          nome: api.nome,
          demonstrativo: false,
          premio: api.premio,
          metaSelos: api.meta_selos ?? api.meta ?? 8,
          tema: { accent, accentHover: escurecer(accent), canvas: api.cor_canvas || '#F9F8F6' },
        });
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
  if (!info) return <TelaCarregandoLoja texto="Carregando o cardápio…" />;
  return cartao ? <PaginaCartao info={info} /> : <PaginaRestaurante info={info} />;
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
  if (RESTAURANTE_ATUAL) {
    const info: InfoRestaurante = {
      slug: RESTAURANTE_ATUAL.slug,
      nome: RESTAURANTE_ATUAL.nome,
      demonstrativo: RESTAURANTE_ATUAL.demonstrativo,
      tema: RESTAURANTE_ATUAL.tema,
    };
    return ROTA_CARTAO ? <PaginaCartao info={info} /> : <PaginaRestaurante info={info} />;
  }
  return <RestauranteDinamicoPagina slug={SLUG} cartao={ROTA_CARTAO} />;
}

function PaginaRestaurante({ info }: { info: InfoRestaurante }) {
  useTemaCardapio(info.tema);
  const [itensCarrinho, setItensCarrinho] = useState<ItemCarrinho[]>(
    () => carregarCarrinhoSalvo(info.slug)
  );
  const [categoriaAtiva, setCategoriaAtiva] = useState<'todos' | CategoriaId>(
    'todos'
  );
  const [busca, setBusca] = useState('');
  const [itemSelecionado, setItemSelecionado] = useState<ItemCardapio | null>(
    null
  );
  const [carrinhoAberto, setCarrinhoAberto] = useState(false);
  const [avisoToast, setAvisoToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(chaveCarrinho(info.slug), JSON.stringify(itensCarrinho));
    } catch {
      // Ignora erro caso armazenamento local esteja indisponível
    }
  }, [itensCarrinho, info.slug]);

  const mostrarAviso = useCallback((texto: string) => {
    setAvisoToast(texto);
  }, []);

  useEffect(() => {
    if (!avisoToast) return;
    const timer = window.setTimeout(() => setAvisoToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [avisoToast]);

  const adicionarAoCarrinho = useCallback(
    (
      item: ItemCardapio,
      quantidade: number,
      adicionais: AdicionalItem[] = [],
      observacao = ''
    ) => {
      const chave = gerarChaveCarrinho(item.id, adicionais, observacao);
      setItensCarrinho((prev) => {
        const existente = prev.find((entry) => entry.chave === chave);
        if (existente) {
          return prev.map((entry) =>
            entry.chave === chave
              ? { ...entry, quantidade: entry.quantidade + quantidade }
              : entry
          );
        }
        return [
          ...prev,
          {
            chave,
            item,
            quantidade,
            adicionais,
            observacao: observacao.trim(),
          },
        ];
      });
      mostrarAviso(
        `${quantidade}x ${item.nome} adicionado${quantidade > 1 ? 's' : ''}`
      );
    },
    [mostrarAviso]
  );

  const atualizarQuantidade = useCallback((chave: string, delta: number) => {
    setItensCarrinho((prev) =>
      prev
        .map((entry) =>
          entry.chave === chave
            ? { ...entry, quantidade: entry.quantidade + delta }
            : entry
        )
        .filter((entry) => entry.quantidade > 0)
    );
  }, []);

  const removerItem = useCallback((chave: string) => {
    setItensCarrinho((prev) => prev.filter((entry) => entry.chave !== chave));
  }, []);

  const limparCarrinho = useCallback(() => {
    setItensCarrinho([]);
  }, []);

  const abrirItemPorId = useCallback((itemId: string) => {
    const encontrado = ITENS_CARDAPIO.find((i) => i.id === itemId);
    if (encontrado) {
      setItemSelecionado(encontrado);
    }
  }, []);

  const resumo = useMemo(
    () => calcularResumoCarrinho(itensCarrinho, 'entrega'),
    [itensCarrinho]
  );

  const temBarraMobile = resumo.quantidadeTotal > 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#F9F8F6] text-[#1C1816]">
      <Header
        quantidadeItens={resumo.quantidadeTotal}
        aoAbrirCarrinho={() => setCarrinhoAberto(true)}
      />

      {info.demonstrativo && (
      <div className="border-b border-line bg-surface px-4 py-2.5 text-center" role="note" aria-label="Aviso de demonstração">
        <p className="mx-auto max-w-[1100px] text-[12px] leading-[1.5] text-ink-muted">
          <span className="mr-2 rounded-full bg-accent px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.14em] text-white">Demonstração</span>
          Restaurante de exemplo montado pela Layon Dev para você ver como ficaria o seu — nome, cores, cardápio e preços serão trocados pelos do seu restaurante.
        </p>
      </div>
      )}

      <main className={`flex-1 ${temBarraMobile ? 'pb-20 md:pb-0' : ''}`}>
        <HeroCarousel aoVerItem={abrirItemPorId} />
        <a href={`/${info.slug}/cartao`} className="block px-4 py-4 sm:px-6">
          <span className="mx-auto flex max-w-[1100px] items-center justify-between gap-4 rounded-3xl border border-line bg-surface p-5">
            <span>
              <span className="block text-lg font-semibold">Cartão fidelidade</span>
              <span className="text-[13px] text-ink-muted">{info.demonstrativo ? 'Junte selos a cada visita e ganhe o prêmio na 8ª. Sem baixar aplicativo.' : `Junte ${info.metaSelos ?? 8} selos e ganhe: ${info.premio ?? 'o prêmio da casa'}. Sem baixar aplicativo.`}</span>
            </span>
            <span className="shrink-0 rounded-full bg-accent px-5 py-2.5 text-[13px] font-bold uppercase text-white">Entrar</span>
          </span>
        </a>

        <MenuSection
          categoriaAtiva={categoriaAtiva}
          aoMudarCategoria={setCategoriaAtiva}
          busca={busca}
          aoMudarBusca={setBusca}
          aoAbrirDetalhe={setItemSelecionado}
          aoAdicionarRapido={(item) => adicionarAoCarrinho(item, 1)}
        />
      </main>

      <Footer />

      {/* Modal / bottom sheet de detalhes do item */}
      <ItemDetailModal
        item={itemSelecionado}
        aoFechar={() => setItemSelecionado(null)}
        aoConfirmar={adicionarAoCarrinho}
      />

      {/* Drawer do carrinho + checkout curto WhatsApp */}
      <CartDrawer
        aberto={carrinhoAberto}
        itens={itensCarrinho}
        aoFechar={() => setCarrinhoAberto(false)}
        aoAtualizarQuantidade={atualizarQuantidade}
        aoRemoverItem={removerItem}
        aoLimparCarrinho={limparCarrinho}
      />

      {/* Barra fixa no celular quando há itens */}
      <MobileCartBar
        quantidadeItens={resumo.quantidadeTotal}
        total={resumo.total}
        aoAbrirCarrinho={() => setCarrinhoAberto(true)}
      />

      {/* Confirmação discreta ao adicionar item */}
      {avisoToast && (
        <div
          role="status"
          aria-live="polite"
          className={`animate-fade-slide fixed left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-lg bg-[#171311] px-4 py-2.5 text-sm font-medium whitespace-nowrap text-white shadow-lg ${
            temBarraMobile ? 'bottom-20 md:bottom-6' : 'bottom-6'
          }`}
        >
          <Check className="h-4 w-4 text-[#E0B27A]" aria-hidden="true" />
          <span>{avisoToast}</span>
        </div>
      )}
    </div>
  );
}
