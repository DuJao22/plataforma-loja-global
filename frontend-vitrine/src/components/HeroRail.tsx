import { ArrowDownRight } from 'lucide-react';
import {
  formatarPreco,
  calcularDescontoPercentual,
  type Produto,
} from '../data/produtos';
import { ProdutoMidia } from './ProdutoMidia';

interface HeroRailProps {
  nomeLoja: string;
  produtosDestaque: Produto[];
  onSelecionarProduto: (produto: Produto) => void;
  onVerColecao: () => void;
  onVerPromocoes: () => void;
  demonstrativa?: boolean;
}

export function HeroRail({
  nomeLoja,
  produtosDestaque,
  onSelecionarProduto,
  onVerColecao,
  onVerPromocoes,
  demonstrativa = true,
}: HeroRailProps) {
  // Duplicação controlada para loop suave contínuo do trilho de produtos
  const itensTrilho = [...produtosDestaque, ...produtosDestaque];

  return (
    <section
      id="topo"
      aria-label="Apresentação da coleção"
      className="relative w-full border-b border-line bg-canvas overflow-x-clip"
    >
      {/* Hero promocional estilo flyer streetwear */}
      <div className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute -top-10 -right-16 h-64 w-64 rounded-full bg-accent/25 blur-3xl" />
        <div className="relative mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 pt-8 pb-6 sm:pt-12 lg:pt-16 grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
          <div className="animate-editorial-rise min-w-0">
            <p className="inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-accent">
              <span className="h-[2px] w-8 bg-accent" aria-hidden="true" /> Catálogo digital{demonstrativa ? ' · demonstração' : ''}
            </p>
            <h1 className="font-display uppercase text-[clamp(2.6rem,11vw,5.2rem)] leading-[0.95] text-ink mt-3 break-words">
              {nomeLoja}
            </h1>
            <p className="font-display uppercase text-[clamp(1.4rem,6vw,2.4rem)] leading-[1.02] mt-2">
              <span className="texto-contorno">Escolha</span>{' '}
              <span className="text-accent">seu estilo</span>
            </p>
            <p className="text-[14px] sm:text-[15px] leading-[1.6] text-ink-muted mt-4 max-w-[42ch]">
              Peças com foto, preço, tamanho e cor numa página só. Monte a sacola e finalize
              o pedido direto no WhatsApp da loja.
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-6">
              <button type="button" onClick={onVerColecao} className="inline-flex items-center justify-center gap-2 min-h-[50px] px-8 bg-accent text-on-accent text-[14px] font-extrabold uppercase tracking-[0.04em] rounded-full hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink">
                Ver a coleção
                <ArrowDownRight className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              </button>
              <button type="button" onClick={onVerPromocoes} className="min-h-[50px] px-6 text-[14px] font-extrabold uppercase tracking-[0.04em] text-ink border border-line-strong rounded-full hover:border-accent hover:text-accent transition-colors cursor-pointer whitespace-nowrap">
                Promoções
              </button>
            </div>
          </div>
          {produtosDestaque[0] && (
            <button type="button" onClick={() => onSelecionarProduto(produtosDestaque[0])} className="group relative block w-full max-w-[420px] mx-auto sm:mx-0 sm:justify-self-end cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={`Ver ${produtosDestaque[0].nome}`}>
              <div className="relative aspect-[4/5] w-full overflow-hidden bg-surface rounded-2xl">
                <ProdutoMidia imagem={produtosDestaque[0].imagem} alt={produtosDestaque[0].altImagem ?? produtosDestaque[0].nome} nome={produtosDestaque[0].nome} codigo={produtosDestaque[0].codigo} placaEditorial={produtosDestaque[0].placaEditorial} loading="eager" imgClassName="transition-transform duration-700 ease-out group-hover:scale-[1.04]" />
                <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/75 to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 text-left">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-accent">Destaque</p>
                  <p className="font-display uppercase text-xl text-white leading-tight mt-1">{produtosDestaque[0].nome}</p>
                  <p className="text-[15px] font-extrabold text-white tabular-nums">{formatarPreco(produtosDestaque[0].preco)}</p>
                </div>
              </div>
              {(() => { const d = calcularDescontoPercentual(produtosDestaque[0].preco, produtosDestaque[0].precoOriginal); return d ? (
                <span className="absolute -top-3 -right-2 sm:-right-3 h-20 w-20 rotate-12 rounded-full bg-accent text-on-accent flex flex-col items-center justify-center font-display leading-none shadow-xl">
                  <span className="text-[10px] uppercase tracking-[0.14em]">até</span>
                  <span className="text-2xl">-{d}%</span>
                </span>) : null; })()}
            </button>
          )}
        </div>
      </div>

      {/* Product Rail Gallery — trilho horizontal com movimento suave */}
      <div
        className="product-rail-viewport relative w-full pb-8 sm:pb-12 overflow-x-clip animate-editorial-rise animate-editorial-delay-2"
        aria-label="Galeria em destaque da coleção"
      >
        {/* Gradientes sutis nas laterais no desktop */}
        <div
          className="hidden sm:block pointer-events-none absolute inset-y-0 left-0 w-16 z-10 bg-gradient-to-r from-canvas to-transparent"
          aria-hidden="true"
        />
        <div
          className="hidden sm:block pointer-events-none absolute inset-y-0 right-0 w-16 z-10 bg-gradient-to-l from-canvas to-transparent"
          aria-hidden="true"
        />

        {/* Barra do trilho de roupas (Product Rail Gallery, 21st.dev) */}
        <div aria-hidden="true" className="relative mx-4 sm:mx-6 mb-1">
          <div className="rail-bar" />
          <div className="absolute inset-x-0 top-[7px] h-3 rounded-full bg-ink/10 blur-[5px]" />
        </div>

        <div className="product-rail-track flex gap-4 sm:gap-5 px-4 sm:px-6 pt-5">
          {itensTrilho.map((produto, idx) => {
            const desconto = calcularDescontoPercentual(produto.preco, produto.precoOriginal);
            const duplicado = idx >= produtosDestaque.length;

            return (
              <button
                key={`${produto.id}-${idx}`}
                type="button"
                onClick={() => onSelecionarProduto(produto)}
                aria-hidden={duplicado ? true : undefined}
                tabIndex={duplicado ? -1 : 0}
                className="group text-left w-[220px] sm:w-[260px] lg:w-[285px] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-canvas cursor-pointer"
              >
                {/* Gancho do cabide pendurado na barra */}
                <span aria-hidden="true" className="relative z-10 mx-auto -mb-1 block h-6 w-px bg-ink/40">
                  <span className="absolute -top-[7px] left-1/2 h-[13px] w-[13px] -translate-x-1/2 rounded-full border-2 border-ink/40 border-b-transparent" />
                </span>
                <div className="rail-swing" style={{ animationDelay: `${(idx % 5) * 0.7}s` }}>
                <div className="rail-turn relative aspect-[3/4] w-full overflow-hidden bg-surface">
                  <ProdutoMidia
                    imagem={produto.imagem}
                    alt={produto.altImagem ?? produto.nome}
                    nome={produto.nome}
                    codigo={produto.codigo}
                    placaEditorial={produto.placaEditorial}
                    loading="eager"
                    imgClassName="transition-transform duration-700 ease-out group-hover:scale-[1.035]"
                  />
                  {desconto && (
                    <span className="rail-tag absolute top-3 left-3 bg-accent text-on-accent text-[11px] font-extrabold px-2.5 py-1 rounded-full tabular-nums">
                      -{desconto}%
                    </span>
                  )}
                </div>
                </div>

                <div className="pt-3 flex items-baseline justify-between gap-3">
                  <span className="text-[13px] font-bold uppercase text-ink truncate group-hover:underline underline-offset-4">
                    {produto.nome}
                  </span>
                  <span className="text-[14px] font-extrabold text-ink tabular-nums shrink-0">
                    {formatarPreco(produto.preco)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
