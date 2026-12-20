import { Plus } from 'lucide-react';
import { CATEGORIAS, ItemCardapio } from '../data/cardapio';
import { formatarMoeda } from '../utils/pedido';
import { DishVisual } from './DishVisual';

interface MenuItemCardProps {
  item: ItemCardapio;
  aoAbrirDetalhe: (item: ItemCardapio) => void;
  aoAdicionarRapido: (item: ItemCardapio) => void;
}

const NOME_CATEGORIA = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c.nome]));

/**
 * Card de item do cardápio (inspirado no Menu Item Card do 21st.dev):
 * fotografia ou bloco editorial 4:3, metadados limpos em texto simples,
 * preço alinhado em tabular-nums e botão de adição grande para toque no celular.
 */
export function MenuItemCard({
  item,
  aoAbrirDetalhe,
  aoAdicionarRapido,
}: MenuItemCardProps) {
  const temAdicionais = Boolean(item.adicionais && item.adicionais.length > 0);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#E5E0D8] bg-white transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md hover:shadow-[#1C1816]/6">
      <button
        type="button"
        onClick={() => aoAbrirDetalhe(item)}
        className="block w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-accent"
        aria-label={`Ver detalhes de ${item.nome}`}
      >
        <div className="aspect-[4/3] w-full overflow-hidden">
          <DishVisual
            nome={item.nome}
            imagem={item.imagem}
            imagemAlt={item.imagemAlt}
            visual={item.visual}
            className="h-full w-full"
            imgClassName="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        </div>
      </button>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {/* Linha de metadados em texto limpo sem caixas/pílulas */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B615A]">
          <span className="font-medium text-accent">
            {NOME_CATEGORIA[item.categoria]}
          </span>
          {item.porcao && (
            <>
              <span aria-hidden="true">·</span>
              <span>{item.porcao}</span>
            </>
          )}
          {item.destaqueTexto && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#1C1816]">{item.destaqueTexto}</span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => aoAbrirDetalhe(item)}
          className="mt-1.5 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-accent"
        >
          <h3 className="font-display text-lg leading-snug font-semibold text-[#1C1816] transition-colors group-hover:text-accent sm:text-[19px]">
            {item.nome}
          </h3>
        </button>

        <p className="mt-1.5 mb-4 line-clamp-2 text-sm leading-relaxed text-[#5C534E]">
          {item.descricaoCurta}
        </p>

        {/* Base alinhada com preço e ação principal */}
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#F0ECE5] pt-4">
          <div className="flex flex-col">
            <span className="text-base font-bold tabular-nums text-[#1C1816] sm:text-lg">
              {formatarMoeda(item.preco)}
            </span>
            {temAdicionais && (
              <span className="text-[11px] text-[#6B615A]">
                Adicionais disponíveis
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              temAdicionais ? aoAbrirDetalhe(item) : aoAdicionarRapido(item)
            }
            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#1C1816] px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-white transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            aria-label={
              temAdicionais
                ? `Escolher opções e adicionar ${item.nome}`
                : `Adicionar ${item.nome} ao pedido`
            }
          >
            <Plus className="h-4 w-4" strokeWidth={2.3} />
            <span>Adicionar</span>
          </button>
        </div>
      </div>
    </article>
  );
}
