import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import {
  CATEGORIAS,
  TAMANHOS,
  CORES_CATALOGO,
  formatarPreco,
  formatarParcelamento,
  calcularDescontoPercentual,
  type Categoria,
  type Produto,
  type Tamanho,
} from '../data/produtos';
import { ProdutoMidia } from './ProdutoMidia';

interface CatalogoProps {
  produtos: Produto[];
  busca: string;
  onMudarBusca: (valor: string) => void;
  categoriaAtiva: Categoria;
  onMudarCategoria: (categoria: Categoria) => void;
  onSelecionarProduto: (produto: Produto) => void;
}

export function Catalogo({
  produtos,
  busca,
  onMudarBusca,
  categoriaAtiva,
  onMudarCategoria,
  onSelecionarProduto,
}: CatalogoProps) {
  const [tamanhoFiltro, setTamanhoFiltro] = useState<Tamanho | null>(null);
  const [corFiltro, setCorFiltro] = useState<string | null>(null);
  const [painelFiltrosAberto, setPainelFiltrosAberto] = useState(false);

  const todasCores = useMemo(() => Object.values(CORES_CATALOGO), []);

  const produtosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();

    return produtos.filter((p) => {
      if (categoriaAtiva === 'Novidades' && !p.novidade) return false;
      if (categoriaAtiva === 'Promoções' && !p.precoOriginal) return false;
      if (
        categoriaAtiva !== 'Todas' &&
        categoriaAtiva !== 'Novidades' &&
        categoriaAtiva !== 'Promoções' &&
        p.categoria !== categoriaAtiva
      ) {
        return false;
      }

      if (tamanhoFiltro && !p.tamanhos.includes(tamanhoFiltro)) return false;
      if (corFiltro && !p.cores.some((c) => c.nome === corFiltro)) return false;

      if (termo) {
        const alvo = `${p.nome} ${p.categoria} ${p.descricao}`.toLowerCase();
        if (!alvo.includes(termo)) return false;
      }

      return true;
    });
  }, [produtos, categoriaAtiva, busca, tamanhoFiltro, corFiltro]);

  const totalFiltrosAtivos =
    (tamanhoFiltro ? 1 : 0) + (corFiltro ? 1 : 0) + (busca.trim() ? 1 : 0);

  const limparFiltros = () => {
    onMudarBusca('');
    setTamanhoFiltro(null);
    setCorFiltro(null);
    onMudarCategoria('Todas');
  };

  return (
    <section
      id="catalogo"
      aria-labelledby="titulo-catalogo"
      className="w-full bg-canvas py-12 sm:py-16 lg:py-20"
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        {/* Cabeçalho da seção */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-line">
          <div>
            <h2
              id="titulo-catalogo"
              className="font-display uppercase text-[clamp(2.2rem,7vw,3.4rem)] leading-[0.98] text-ink"
            >
              Coleção<span className="text-accent">.</span>
            </h2>
            <p className="mt-1.5 text-[13px] text-ink-muted tabular-nums">
              {produtosFiltrados.length}{' '}
              {produtosFiltrados.length === 1 ? 'peça encontrada' : 'peças encontradas'}
              {categoriaAtiva !== 'Todas' ? ` · ${categoriaAtiva}` : ''}
            </p>
          </div>

          {/* Busca por nome */}
          <div className="w-full sm:w-[300px] lg:w-[340px]">
            <label htmlFor="busca-catalogo" className="sr-only">
              Buscar peça pelo nome
            </label>
            <div className="relative flex items-center">
              <Search
                className="w-4 h-4 text-ink-subtle absolute left-3.5 pointer-events-none"
                strokeWidth={1.7}
                aria-hidden="true"
              />
              <input
                id="busca-catalogo"
                type="search"
                value={busca}
                onChange={(e) => onMudarBusca(e.target.value)}
                placeholder="Buscar por nome..."
                className="w-full min-h-[46px] pl-10 pr-10 bg-surface border border-line text-[14px] text-ink placeholder:text-ink-subtle rounded-full focus:outline-none focus:border-accent transition-colors"
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => onMudarBusca('')}
                  aria-label="Limpar busca"
                  className="absolute right-1 min-w-[40px] min-h-[40px] flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.7} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Barra de Categorias (rolável no celular sem overflow da página) */}
        <div className="mt-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div
            role="tablist"
            aria-label="Categorias de produtos"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pb-1"
          >
            {CATEGORIAS.map((cat) => {
              const ativo = categoriaAtiva === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={ativo}
                  onClick={() => onMudarCategoria(cat)}
                  className={`min-h-[44px] px-5 text-[13px] font-extrabold uppercase tracking-[0.04em] whitespace-nowrap shrink-0 rounded-full border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    ativo
                      ? 'bg-accent text-on-accent border-accent'
                      : 'text-ink-muted border-line hover:text-ink hover:border-line-strong'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* Botão para abrir filtros no celular + indicador rápido */}
          <div className="flex items-center justify-between sm:justify-start gap-3">
            <button
              type="button"
              onClick={() => setPainelFiltrosAberto((v) => !v)}
              aria-expanded={painelFiltrosAberto}
              aria-controls="painel-filtros"
              className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 border text-[13px] font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                painelFiltrosAberto || totalFiltrosAtivos > 0
                  ? 'border-ink text-ink bg-surface/60'
                  : 'border-line text-ink-muted hover:border-ink hover:text-ink'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
              <span>
                Filtros{tamanhoFiltro || corFiltro ? ` (${(tamanhoFiltro ? 1 : 0) + (corFiltro ? 1 : 0)})` : ''}
              </span>
            </button>

            {(totalFiltrosAtivos > 0 || categoriaAtiva !== 'Todas') && (
              <button
                type="button"
                onClick={limparFiltros}
                className="min-h-[44px] px-2 text-[13px] text-ink-muted underline underline-offset-4 hover:text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        {/* Painel de Filtros (Tamanho e Cor) */}
        {painelFiltrosAberto && (
          <div
            id="painel-filtros"
            className="mt-4 p-4 sm:p-6 bg-surface border border-line rounded-2xl grid grid-cols-1 md:grid-cols-12 gap-6"
          >
            {/* Filtro por Tamanho */}
            <div className="md:col-span-4">
              <p className="text-[12px] font-semibold tracking-[0.04em] uppercase text-ink-muted mb-3">
                Tamanho
              </p>
              <div className="flex flex-wrap gap-2">
                {TAMANHOS.map((tam) => {
                  const ativo = tamanhoFiltro === tam;
                  return (
                    <button
                      key={tam}
                      type="button"
                      onClick={() => setTamanhoFiltro(ativo ? null : tam)}
                      aria-pressed={ativo}
                      className={`min-w-[52px] min-h-[44px] px-3 text-[13px] font-medium border rounded-sm transition-colors cursor-pointer ${
                        ativo
                          ? 'bg-accent text-on-accent border-accent'
                          : 'bg-surface text-ink border-line-strong hover:border-ink'
                      }`}
                    >
                      {tam}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Filtro por Cor */}
            <div className="md:col-span-8">
              <p className="text-[12px] font-semibold tracking-[0.04em] uppercase text-ink-muted mb-3">
                Cor
              </p>
              <div className="flex flex-wrap gap-2">
                {todasCores.map((cor) => {
                  const ativo = corFiltro === cor.nome;
                  return (
                    <button
                      key={cor.nome}
                      type="button"
                      onClick={() => setCorFiltro(ativo ? null : cor.nome)}
                      aria-pressed={ativo}
                      className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 text-[13px] border rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        ativo
                          ? 'bg-accent text-on-accent border-accent font-bold'
                          : 'bg-surface text-ink border-line hover:border-ink'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                        style={{ backgroundColor: cor.hex }}
                        aria-hidden="true"
                      />
                      <span>{cor.nome}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Grade de Produtos */}
        {produtosFiltrados.length === 0 ? (
          <div className="mt-12 py-16 px-6 border border-line bg-surface rounded-2xl text-center">
            <h3 className="font-display uppercase text-2xl text-ink">
              Nenhuma peça corresponde aos filtros atuais
            </h3>
            <p className="mt-2 text-[14px] text-ink-muted max-w-[42ch] mx-auto">
              Experimente limpar a busca ou selecionar outra categoria, tamanho ou cor.
            </p>
            <button
              type="button"
              onClick={limparFiltros}
              className="mt-6 inline-flex items-center justify-center min-h-[48px] px-7 bg-accent text-on-accent text-[14px] font-extrabold uppercase rounded-full hover:opacity-90 transition-opacity cursor-pointer"
            >
              Ver todas as peças
            </button>
          </div>
        ) : (
          <div className="mt-8 sm:mt-10 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-3 gap-y-9 sm:gap-x-5 sm:gap-y-12">
            {produtosFiltrados.map((produto) => {
              const desconto = calcularDescontoPercentual(produto.preco, produto.precoOriginal);

              return (
                <article key={produto.id} className="group flex flex-col">
                  <button
                    type="button"
                    onClick={() => onSelecionarProduto(produto)}
                    className="text-left flex flex-col flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-4 focus-visible:ring-offset-canvas rounded-xs"
                  >
                    {/* Container da imagem / bloco editorial uniforme 3:4 */}
                    <div className="relative aspect-square w-full overflow-hidden bg-surface rounded-xl">
                      <ProdutoMidia
                        imagem={produto.imagem}
                        alt={produto.altImagem ?? produto.nome}
                        nome={produto.nome}
                        codigo={produto.codigo}
                        placaEditorial={produto.placaEditorial}
                        imgClassName="transition-transform duration-700 ease-out group-hover:scale-[1.035]"
                      />

                      {/* Máximo 1 selo discreto (Promoção ou Novidade) */}
                      {desconto ? (
                        <span className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 bg-accent text-on-accent text-[11px] font-extrabold px-2.5 py-1 rounded-full tabular-nums">
                          -{desconto}%
                        </span>
                      ) : produto.novidade ? (
                        <span className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 bg-ink text-canvas text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full">
                          Novidade
                        </span>
                      ) : null}
                    </div>

                    {/* Informações da peça (sem pills, ordem idêntica) */}
                    <div className="pt-3 sm:pt-3.5 flex flex-col flex-1">
                      <p className="text-[11px] font-bold text-accent tracking-[0.14em] uppercase">
                        {produto.categoria}
                      </p>

                      <h3 className="mt-1 text-[13px] sm:text-[15px] font-extrabold uppercase leading-[1.3] text-ink group-hover:underline underline-offset-4 line-clamp-2">
                        {produto.nome}
                      </h3>

                      <div className="mt-auto pt-2">
                        {produto.precoOriginal && (
                          <p className="text-[12px] text-ink-subtle line-through tabular-nums">
                            {formatarPreco(produto.precoOriginal)}
                          </p>
                        )}
                        <p className="text-[19px] sm:text-[22px] font-black leading-none text-ink tabular-nums">
                          {formatarPreco(produto.preco)}
                        </p>
                        <p className="mt-1 text-[12px] text-ink-muted tabular-nums">
                          {formatarParcelamento(produto.preco)}
                        </p>
                      </div>
                    </div>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
