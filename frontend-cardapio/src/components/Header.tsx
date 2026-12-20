import { ShoppingBag } from 'lucide-react';
import { RESTAURANTE_CONFIG } from '../data/cardapio';

interface HeaderProps {
  quantidadeItens: number;
  aoAbrirCarrinho: () => void;
}

/**
 * Barra superior enxuta em 3 zonas: marca, navegação desktop e ação principal.
 * Mantém altura compacta no celular (56px) para respeitar a área útil de leitura.
 */
export function Header({ quantidadeItens, aoAbrirCarrinho }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#171311]/95 text-[#F7F3EE] backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:h-16 lg:px-8">
        {/* Zona 1: Wordmark em linha única */}
        <a
          href="#topo"
          className="font-display text-lg font-semibold tracking-tight whitespace-nowrap text-[#FAF7F2] shrink-0 transition-opacity hover:opacity-85 sm:text-xl"
        >
          {RESTAURANTE_CONFIG.nome}
        </a>

        {/* Zona 2: Links concisos no desktop */}
        <nav
          aria-label="Navegação principal"
          className="hidden items-center gap-7 text-sm font-medium text-[#D6CFC7] md:flex"
        >
          <a
            href="#cardapio"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline underline-offset-4"
          >
            Cardápio
          </a>
          <a
            href="#categorias"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline underline-offset-4"
          >
            Categorias
          </a>
          <a
            href="#sobre"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline underline-offset-4"
          >
            Informações
          </a>
        </nav>

        {/* Zona 3: Ação principal única */}
        <button
          type="button"
          onClick={aoAbrirCarrinho}
          className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E0B27A] sm:min-h-[42px] sm:px-4 sm:text-sm"
          aria-label={`Ver pedido com ${quantidadeItens} ${quantidadeItens === 1 ? 'item' : 'itens'}`}
        >
          <ShoppingBag className="h-4 w-4 shrink-0" strokeWidth={2} />
          <span>Ver pedido</span>
          {quantidadeItens > 0 && (
            <span className="ml-0.5 rounded bg-white/20 px-1.5 py-0.5 text-[11px] font-bold tabular-nums leading-none text-white">
              {quantidadeItens}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
