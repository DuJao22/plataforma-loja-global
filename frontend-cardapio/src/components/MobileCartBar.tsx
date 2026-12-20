import { ShoppingBag } from 'lucide-react';
import { formatarMoeda } from '../utils/pedido';

interface MobileCartBarProps {
  quantidadeItens: number;
  total: number;
  aoAbrirCarrinho: () => void;
}

/**
 * Barra fixa no rodapé apenas em telas móveis quando há itens no pedido.
 * Altura compacta (64px) para manter o conjunto fixo confortável no celular.
 */
export function MobileCartBar({
  quantidadeItens,
  total,
  aoAbrirCarrinho,
}: MobileCartBarProps) {
  if (quantidadeItens <= 0) return null;

  return (
    <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-[#E5E0D8] bg-white/95 px-4 py-2.5 shadow-[0_-4px_20px_rgba(23,19,17,0.08)] backdrop-blur-md md:hidden">
      <button
        type="button"
        onClick={aoAbrirCarrinho}
        className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl bg-accent px-4 py-3 text-white transition-transform active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 min-w-[28px] items-center justify-center rounded-md bg-white/20 px-1.5 text-xs font-bold tabular-nums">
            {quantidadeItens}
          </span>
          <span className="text-sm font-semibold">Ver pedido</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm font-bold tabular-nums">
            {formatarMoeda(total)}
          </span>
          <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
        </div>
      </button>
    </div>
  );
}
