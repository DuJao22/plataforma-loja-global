import { useMemo } from 'react';
import { Search, X } from 'lucide-react';
import {
  CATEGORIAS,
  CategoriaId,
  ITENS_CARDAPIO,
  ItemCardapio,
} from '../data/cardapio';
import { MenuItemCard } from './MenuItemCard';

interface MenuSectionProps {
  categoriaAtiva: 'todos' | CategoriaId;
  aoMudarCategoria: (categoria: 'todos' | CategoriaId) => void;
  busca: string;
  aoMudarBusca: (valor: string) => void;
  aoAbrirDetalhe: (item: ItemCardapio) => void;
  aoAdicionarRapido: (item: ItemCardapio) => void;
}

export function MenuSection({
  categoriaAtiva,
  aoMudarCategoria,
  busca,
  aoMudarBusca,
  aoAbrirDetalhe,
  aoAdicionarRapido,
}: MenuSectionProps) {
  const termoNormalizado = busca.trim().toLowerCase();

  const itensFiltrados = useMemo(() => {
    return ITENS_CARDAPIO.filter((item) => {
      const combinaCategoria =
        categoriaAtiva === 'todos' || item.categoria === categoriaAtiva;
      if (!combinaCategoria) return false;
      if (!termoNormalizado) return true;
      return (
        item.nome.toLowerCase().includes(termoNormalizado) ||
        item.descricaoCurta.toLowerCase().includes(termoNormalizado) ||
        item.descricaoCompleta.toLowerCase().includes(termoNormalizado)
      );
    });
  }, [categoriaAtiva, termoNormalizado]);

  const secoesAgrupadas = useMemo(() => {
    if (categoriaAtiva !== 'todos' || termoNormalizado) {
      return null;
    }
    return CATEGORIAS.map((cat) => ({
      categoria: cat,
      itens: itensFiltrados.filter((i) => i.categoria === cat.id),
    })).filter((grupo) => grupo.itens.length > 0);
  }, [categoriaAtiva, termoNormalizado, itensFiltrados]);

  return (
    <section
      id="cardapio"
      aria-label="Cardápio completo"
      className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8"
    >
      {/* Cabeçalho da seção e barra de busca */}
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-[#1C1816] sm:text-4xl">
            Nosso cardápio
          </h2>
          <p className="mt-1.5 text-sm text-[#5C534E] sm:text-base">
            Selecione um prato para personalizar adicionais, observações e quantidade.
          </p>
        </div>

        {/* Busca */}
        <div className="relative w-full md:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6B615A]"
          />
          <input
            type="search"
            value={busca}
            onChange={(e) => aoMudarBusca(e.target.value)}
            placeholder="Buscar prato, ingrediente..."
            aria-label="Buscar no cardápio"
            className="min-h-[46px] w-full rounded-lg border border-[#D9D2C7] bg-white py-2.5 pr-10 pl-10 text-sm text-[#1C1816] placeholder:text-[#786E67] transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
          {busca && (
            <button
              type="button"
              onClick={() => aoMudarBusca('')}
              aria-label="Limpar busca"
              className="absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[#5C534E] hover:bg-[#F1EFEA] hover:text-[#1C1816]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Categorias em abas/pílulas roláveis no celular */}
      <div
        id="categorias"
        className="sticky top-14 z-20 -mx-4 mt-6 border-b border-[#E5E0D8] bg-[#F9F8F6]/95 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:top-16 lg:mx-0 lg:px-0"
      >
        <div
          role="tablist"
          aria-label="Filtrar por categoria"
          className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={categoriaAtiva === 'todos'}
            onClick={() => aoMudarCategoria('todos')}
            className={`min-h-[42px] shrink-0 cursor-pointer rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              categoriaAtiva === 'todos'
                ? 'bg-[#1C1816] text-white'
                : 'border border-[#DDD6CB] bg-white text-[#3F3833] hover:border-[#1C1816]/40 hover:text-[#1C1816]'
            }`}
          >
            Todos ({ITENS_CARDAPIO.length})
          </button>

          {CATEGORIAS.map((cat) => {
            const ativo = categoriaAtiva === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => aoMudarCategoria(cat.id)}
                className={`min-h-[42px] shrink-0 cursor-pointer rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  ativo
                    ? 'bg-accent text-white'
                    : 'border border-[#DDD6CB] bg-white text-[#3F3833] hover:border-accent/50 hover:text-accent'
                }`}
              >
                {cat.nome}
              </button>
            );
          })}
        </div>
      </div>

      {/* Resultado vazio */}
      {itensFiltrados.length === 0 ? (
        <div className="mt-12 rounded-xl border border-[#E5E0D8] bg-white px-6 py-12 text-center">
          <p className="font-display text-xl font-semibold text-[#1C1816]">
            Nenhum prato encontrado
          </p>
          <p className="mt-2 text-sm text-[#5C534E]">
            Tente outro termo de busca ou explore todas as categorias do cardápio.
          </p>
          <button
            type="button"
            onClick={() => {
              aoMudarBusca('');
              aoMudarCategoria('todos');
            }}
            className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg bg-[#1C1816] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent"
          >
            Mostrar cardápio completo
          </button>
        </div>
      ) : secoesAgrupadas ? (
        /* Visão agrupada por categoria */
        <div className="mt-8 space-y-12 sm:mt-10 sm:space-y-14">
          {secoesAgrupadas.map(({ categoria, itens }) => (
            <div key={categoria.id} id={`cat-${categoria.id}`}>
              <div className="mb-5 flex flex-col gap-1 border-b border-[#E5E0D8] pb-3 sm:flex-row sm:items-baseline sm:justify-between">
                <h3 className="font-display text-2xl font-semibold text-[#1C1816] sm:text-[26px]">
                  {categoria.nome}
                </h3>
                <p className="text-sm text-[#5C534E]">{categoria.descricaoCurta}</p>
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
                {itens.map((item) => (
                  <MenuItemCard
                    key={item.id}
                    item={item}
                    aoAbrirDetalhe={aoAbrirDetalhe}
                    aoAdicionarRapido={aoAdicionarRapido}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Visão filtrada por categoria ou busca */
        <div className="mt-8">
          <div className="mb-5 flex items-center justify-between text-sm text-[#5C534E]">
            <p className="tabular-nums">
              {itensFiltrados.length}{' '}
              {itensFiltrados.length === 1 ? 'item encontrado' : 'itens encontrados'}
              {termoNormalizado ? ` para "${busca.trim()}"` : ''}
            </p>
            {(categoriaAtiva !== 'todos' || termoNormalizado) && (
              <button
                type="button"
                onClick={() => {
                  aoMudarBusca('');
                  aoMudarCategoria('todos');
                }}
                className="cursor-pointer font-medium text-accent underline-offset-4 hover:underline"
              >
                Ver tudo
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
            {itensFiltrados.map((item) => (
              <MenuItemCard
                key={item.id}
                item={item}
                aoAbrirDetalhe={aoAbrirDetalhe}
                aoAdicionarRapido={aoAdicionarRapido}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
