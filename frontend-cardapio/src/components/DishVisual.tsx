import { useState } from 'react';
import {
  CakeSlice,
  CupSoda,
  Flame,
  Pizza,
  Sandwich,
  UtensilsCrossed,
} from 'lucide-react';
import { EstiloVisual } from '../data/cardapio';

interface DishVisualProps {
  nome: string;
  imagem?: string;
  imagemAlt?: string;
  visual: EstiloVisual;
  className?: string;
  imgClassName?: string;
  compacto?: boolean;
}

const ICONES_CATEGORIA = {
  entrada: UtensilsCrossed,
  principal: Flame,
  lanche: Sandwich,
  pizza: Pizza,
  bebida: CupSoda,
  sobremesa: CakeSlice,
} as const;

/**
 * Exibe a fotografia do prato com proteção contra falha de carregamento.
 * Quando um item não possui foto dedicada (ou se houver erro de rede),
 * renderiza um bloco editorial gastronômico consistente e sem imagem quebrada.
 */
export function DishVisual({
  nome,
  imagem,
  imagemAlt,
  visual,
  className = '',
  imgClassName = '',
  compacto = false,
}: DishVisualProps) {
  const [erroImagem, setErroImagem] = useState(false);

  if (imagem && !erroImagem) {
    return (
      <div className={`relative overflow-hidden bg-[#231D1A] ${className}`}>
        <img
          src={imagem}
          alt={imagemAlt || nome}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setErroImagem(true)}
          className={`h-full w-full object-cover ${imgClassName}`}
        />
      </div>
    );
  }

  const Icone = ICONES_CATEGORIA[visual.icone];

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden ${className}`}
      style={{
        backgroundColor: visual.fundo,
        backgroundImage: `radial-gradient(circle at 78% 22%, ${visual.acento}28 0%, transparent 56%), radial-gradient(circle at 18% 88%, ${visual.acento}14 0%, transparent 50%)`,
      }}
      role="img"
      aria-label={imagemAlt || nome}
    >
      {/* Moldura geométrica sutil no canto para unidade editorial */}
      <svg
        aria-hidden="true"
        viewBox="0 0 240 180"
        fill="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
        preserveAspectRatio="xMidYMid slice"
      >
        <circle cx="195" cy="36" r="68" stroke={visual.acento} strokeWidth="0.8" />
        <circle cx="195" cy="36" r="46" stroke={visual.acento} strokeWidth="0.8" strokeDasharray="3 5" />
        <line x1="16" y1="150" x2="224" y2="150" stroke={visual.acento} strokeWidth="0.6" />
      </svg>

      <div className={`relative z-10 flex h-full flex-col justify-between ${compacto ? 'p-3' : 'p-5'}`}>
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-[11px] font-medium tracking-[0.08em] uppercase"
            style={{ color: `${visual.acento}E6` }}
          >
            {visual.seloArte}
          </span>
          <span
            className={`flex shrink-0 items-center justify-center rounded-full border ${
              compacto ? 'h-8 w-8' : 'h-10 w-10'
            }`}
            style={{
              borderColor: `${visual.acento}55`,
              backgroundColor: `${visual.acento}1A`,
              color: visual.acento,
            }}
          >
            <Icone className={compacto ? 'h-4 w-4' : 'h-5 w-5'} strokeWidth={1.6} />
          </span>
        </div>

        <div className="max-w-[85%]">
          <p
            className={`font-display leading-tight font-semibold text-[#F7F3EE] ${
              compacto ? 'line-clamp-2 text-sm' : 'line-clamp-2 text-xl sm:text-[22px]'
            }`}
          >
            {nome}
          </p>
        </div>
      </div>
    </div>
  );
}
