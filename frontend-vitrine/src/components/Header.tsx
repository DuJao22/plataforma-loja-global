import { Search, ShoppingBag, X } from 'lucide-react';
import type { Categoria } from '../data/produtos';

interface HeaderProps {
  nomeLoja: string;
  totalItensSacola: number;
  busca: string;
  onMudarBusca: (valor: string) => void;
  onAbrirSacola: () => void;
  onIrParaCategoria: (categoria: Categoria) => void;
}

export function Header({ nomeLoja, totalItensSacola, busca, onMudarBusca, onAbrirSacola, onIrParaCategoria }: HeaderProps) {
  const navegarParaCatalogo = (categoria: Categoria) => {
    onIrParaCategoria(categoria);
    document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <header className="sticky top-0 z-30 w-full bg-canvas/95 backdrop-blur-md border-b border-line">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="flex items-center justify-between gap-4 h-16">
          <a href="#topo" className="font-display uppercase text-[clamp(1.15rem,5vw,1.7rem)] leading-none tracking-[0.02em] text-ink whitespace-nowrap overflow-hidden text-ellipsis shrink min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm">
            {nomeLoja}<span className="text-accent">.</span>
          </a>
          <nav aria-label="Navegação principal" className="hidden md:flex items-center gap-7 text-[13px] font-bold uppercase tracking-[0.06em] text-ink-muted">
            {(['Todas', 'Novidades', 'Vestidos', 'Promoções'] as Categoria[]).map((cat) => (
              <button key={cat} type="button" onClick={() => navegarParaCatalogo(cat)} className="hover:text-ink transition-colors whitespace-nowrap cursor-pointer py-2">
                {cat === 'Todas' ? 'Coleção' : cat}
              </button>
            ))}
          </nav>
          <button type="button" onClick={onAbrirSacola} aria-label={`Abrir sacola com ${totalItensSacola} ${totalItensSacola === 1 ? 'item' : 'itens'}`} className="relative inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-ink hover:text-accent transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-full">
            <ShoppingBag className="w-6 h-6" strokeWidth={1.8} aria-hidden="true" />
            {totalItensSacola > 0 && (
              <span data-testid="contador-sacola" className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-accent text-on-accent text-[11px] font-extrabold tabular-nums flex items-center justify-center">{totalItensSacola}</span>
            )}
          </button>
        </div>
        <div className="pb-3">
          <label htmlFor="busca-header" className="sr-only">Buscar peça pelo nome</label>
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-ink-subtle absolute left-4 pointer-events-none" strokeWidth={2} aria-hidden="true" />
            <input id="busca-header" type="search" value={busca} onChange={(e) => onMudarBusca(e.target.value)} onFocus={() => document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} placeholder="Buscar peça..." className="w-full min-h-[44px] pl-11 pr-11 bg-surface border border-line text-[14px] text-ink placeholder:text-ink-subtle rounded-full focus:outline-none focus:border-accent transition-colors" />
            {busca && (
              <button type="button" onClick={() => onMudarBusca('')} aria-label="Limpar busca" className="absolute right-1 min-w-[40px] min-h-[40px] flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer">
                <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
