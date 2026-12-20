import { useEffect, useMemo, useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import { AdicionalItem, CATEGORIAS, ItemCardapio } from '../data/cardapio';
import { calcularPrecoUnitario, formatarMoeda } from '../utils/pedido';
import { DishVisual } from './DishVisual';

interface ItemDetailModalProps {
  item: ItemCardapio | null;
  aoFechar: () => void;
  aoConfirmar: (
    item: ItemCardapio,
    quantidade: number,
    adicionais: AdicionalItem[],
    observacao: string
  ) => void;
}

const NOME_CATEGORIA = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c.nome]));

/**
 * Detalhe do item em formato bottom-sheet no celular e modal central no desktop.
 * Permite marcar adicionais pagos (checkbox), escrever observação livre,
 * ajustar quantidade e visualizar o subtotal atualizado antes de adicionar.
 */
export function ItemDetailModal({
  item,
  aoFechar,
  aoConfirmar,
}: ItemDetailModalProps) {
  const [selecionadosIds, setSelecionadosIds] = useState<string[]>([]);
  const [observacao, setObservacao] = useState('');
  const [quantidade, setQuantidade] = useState(1);

  useEffect(() => {
    if (!item) return;
    setSelecionadosIds([]);
    setObservacao('');
    setQuantidade(1);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoFechar();
    };
    const overflowOriginal = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = overflowOriginal;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [item, aoFechar]);

  const adicionaisSelecionados = useMemo(() => {
    if (!item?.adicionais) return [];
    return item.adicionais.filter((add) => selecionadosIds.includes(add.id));
  }, [item, selecionadosIds]);

  const subtotal = useMemo(() => {
    if (!item) return 0;
    return calcularPrecoUnitario(item.preco, adicionaisSelecionados) * quantidade;
  }, [item, adicionaisSelecionados, quantidade]);

  if (!item) return null;

  const alternarAdicional = (id: string) => {
    setSelecionadosIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const handleConfirmar = () => {
    aoConfirmar(item, quantidade, adicionaisSelecionados, observacao);
    aoFechar();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-item-titulo"
    >
      {/* Fundo escurecido */}
      <div
        className="animate-overlay-fade absolute inset-0 bg-[#120E0C]/70 backdrop-blur-[2px]"
        onClick={aoFechar}
        aria-hidden="true"
      />

      {/* Container responsivo: sheet no celular, card central no desktop */}
      <div className="animate-sheet-up sm:animate-fade-slide relative z-10 flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-[#FAF9F7] shadow-2xl sm:max-h-[88vh] sm:rounded-2xl">
        {/* Botão fechar flutuante */}
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar detalhes"
          className="absolute top-3 right-3 z-20 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-[#171311]/75 text-white backdrop-blur-sm transition-colors hover:bg-[#171311] focus-visible:outline-2 focus-visible:outline-[#E0B27A]"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Área rolável */}
        <div className="flex-1 overflow-y-auto">
          <div className="aspect-[16/10] w-full">
            <DishVisual
              nome={item.nome}
              imagem={item.imagem}
              imagemAlt={item.imagemAlt}
              visual={item.visual}
              className="h-full w-full"
            />
          </div>

          <div className="space-y-6 p-5 sm:p-6">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#6B615A]">
                <span className="font-semibold text-accent">
                  {NOME_CATEGORIA[item.categoria]}
                </span>
                {item.porcao && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{item.porcao}</span>
                  </>
                )}
              </div>

              <h2
                id="modal-item-titulo"
                className="font-display mt-1 text-2xl font-semibold leading-tight text-[#1C1816] sm:text-3xl"
              >
                {item.nome}
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-[#4F4742] sm:text-base">
                {item.descricaoCompleta}
              </p>

              <p className="mt-3 text-lg font-bold tabular-nums text-[#1C1816]">
                {formatarMoeda(item.preco)}
              </p>
            </div>

            {/* Adicionais com checkbox */}
            {item.adicionais && item.adicionais.length > 0 && (
              <div className="border-t border-[#E5E0D8] pt-5">
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#1C1816]">
                    Adicionais opcionais
                  </h3>
                  <span className="text-xs text-[#6B615A]">
                    Marque quantos desejar
                  </span>
                </div>

                <ul className="divide-y divide-[#ECE7DF] rounded-xl border border-[#E5E0D8] bg-white">
                  {item.adicionais.map((add) => {
                    const marcado = selecionadosIds.includes(add.id);
                    return (
                      <li key={add.id}>
                        <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-[#F7F5F1]">
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={marcado}
                              onChange={() => alternarAdicional(add.id)}
                              className="sr-only"
                            />
                            <span
                              aria-hidden="true"
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                                marcado
                                  ? 'border-accent bg-accent text-white'
                                  : 'border-[#B9B0A4] bg-white'
                              }`}
                            >
                              {marcado && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                            </span>
                            <span className="text-sm font-medium text-[#1C1816]">
                              {add.nome}
                            </span>
                          </div>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-[#4F4742]">
                            {add.preco > 0 ? `+ ${formatarMoeda(add.preco)}` : 'Sem custo'}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Observação livre */}
            <div className="border-t border-[#E5E0D8] pt-5">
              <label
                htmlFor="observacao-item"
                className="block text-base font-semibold text-[#1C1816]"
              >
                Observação para a cozinha
              </label>
              <p className="mt-0.5 text-xs text-[#6B615A]">
                Ex.: ponto da carne, retirar ingrediente, sabor do refrigerante...
              </p>
              <textarea
                id="observacao-item"
                rows={3}
                maxLength={180}
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                placeholder="Alguma preferência para este item?"
                className="mt-2.5 w-full resize-none rounded-lg border border-[#D9D2C7] bg-white px-3.5 py-2.5 text-sm text-[#1C1816] placeholder:text-[#82776F] focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
              />
              <p className="mt-1 text-right text-[11px] tabular-nums text-[#6B615A]">
                {observacao.length}/180
              </p>
            </div>
          </div>
        </div>

        {/* Rodapé fixo com quantidade e botão de subtotal */}
        <div className="border-t border-[#E5E0D8] bg-white p-4 sm:p-5">
          <div className="flex items-center gap-3">
            {/* Stepper de quantidade */}
            <div
              className="flex shrink-0 items-center rounded-lg border border-[#D9D2C7] bg-[#FAF9F7]"
              aria-label="Quantidade"
            >
              <button
                type="button"
                onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                disabled={quantidade <= 1}
                aria-label="Diminuir quantidade"
                className="flex h-12 w-11 cursor-pointer items-center justify-center rounded-l-lg text-[#1C1816] transition-colors hover:bg-[#ECE7DF] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-[2.25rem] text-center text-base font-semibold tabular-nums text-[#1C1816]">
                {quantidade}
              </span>
              <button
                type="button"
                onClick={() => setQuantidade((q) => Math.min(20, q + 1))}
                aria-label="Aumentar quantidade"
                className="flex h-12 w-11 cursor-pointer items-center justify-center rounded-r-lg text-[#1C1816] transition-colors hover:bg-[#ECE7DF]"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            {/* Botão principal com subtotal */}
            <button
              type="button"
              onClick={handleConfirmar}
              className="flex min-h-[48px] flex-1 cursor-pointer items-center justify-between gap-3 rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-5 sm:text-base"
            >
              <span>Adicionar</span>
              <span className="tabular-nums">{formatarMoeda(subtotal)}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
