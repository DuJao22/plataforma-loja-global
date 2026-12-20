import { useEffect, useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import {
  formatarPreco,
  formatarParcelamento,
  calcularDescontoPercentual,
  type CorOpcao,
  type Produto,
  type Tamanho,
} from '../data/produtos';
import { ProdutoMidia } from './ProdutoMidia';

interface ProdutoModalProps {
  produto: Produto | null;
  onFechar: () => void;
  onAdicionar: (dados: {
    produto: Produto;
    tamanho: Tamanho;
    cor: CorOpcao;
    quantidade: number;
  }) => void;
  demonstrativa?: boolean;
}

export function ProdutoModal({ produto, onFechar, onAdicionar, demonstrativa = true }: ProdutoModalProps) {
  const [tamanho, setTamanho] = useState<Tamanho | null>(null);
  const [cor, setCor] = useState<CorOpcao | null>(null);
  const [quantidade, setQuantidade] = useState(1);
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);

  // Reinicia seleções sempre que abrir um novo produto (seleção obrigatória)
  useEffect(() => {
    setTamanho(null);
    setCor(null);
    setQuantidade(1);
    setErroValidacao(null);
  }, [produto?.id]);

  // Fecha com Escape e bloqueia scroll do body enquanto aberto
  useEffect(() => {
    if (!produto) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFechar();
    };
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = overflowAnterior;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [produto, onFechar]);

  if (!produto) return null;

  const desconto = calcularDescontoPercentual(produto.preco, produto.precoOriginal);

  const handleAdicionar = () => {
    if (!tamanho && !cor) {
      setErroValidacao('Selecione um tamanho e uma cor antes de adicionar à sacola.');
      return;
    }
    if (!tamanho) {
      setErroValidacao('Selecione um tamanho antes de adicionar à sacola.');
      return;
    }
    if (!cor) {
      setErroValidacao('Selecione uma cor antes de adicionar à sacola.');
      return;
    }

    setErroValidacao(null);
    onAdicionar({ produto, tamanho, cor, quantidade });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-produto"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onFechar}
        aria-hidden="true"
      />

      {/* Container do modal / bottom sheet no celular */}
      <div className="relative z-10 w-full sm:max-w-[920px] max-h-[94svh] sm:max-h-[88svh] bg-canvas flex flex-col md:grid md:grid-cols-12 overflow-hidden shadow-2xl">
        {/* Botão Fechar */}
        <button
          type="button"
          onClick={onFechar}
          aria-label="Fechar detalhes do produto"
          className="absolute top-3 right-3 z-20 min-w-[44px] min-h-[44px] flex items-center justify-center bg-canvas/92 border border-line text-ink rounded-full hover:bg-surface transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        >
          <X className="w-5 h-5" strokeWidth={1.7} aria-hidden="true" />
        </button>

        {/* Área rolável no mobile / split no desktop */}
        <div className="overflow-y-auto md:overflow-visible flex-1 md:contents">
          {/* Foto grande */}
          <div className="md:col-span-6 bg-surface relative aspect-[4/4.3] sm:aspect-[3/4] md:aspect-auto md:min-h-[540px] max-h-[46svh] md:max-h-[88svh] overflow-hidden">
            <ProdutoMidia
              imagem={produto.imagem}
              alt={produto.altImagem ?? produto.nome}
              nome={produto.nome}
              codigo={produto.codigo}
              placaEditorial={produto.placaEditorial}
              loading="eager"
            />
            {desconto && (
              <span className="absolute top-3 left-3 bg-accent text-on-accent text-[12px] font-medium px-3 py-1 tracking-[0.02em] tabular-nums">
                Promoção -{desconto}%
              </span>
            )}
          </div>

          {/* Coluna de informações e seleção */}
          <div className="md:col-span-6 md:max-h-[88svh] md:overflow-y-auto flex flex-col">
            <div className="p-5 sm:p-7 lg:p-8 flex-1">
              <div className="flex items-center gap-2 text-[12px] text-ink-subtle tracking-[0.03em] uppercase">
                <span>{produto.categoria}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{produto.codigo}</span>
              </div>

              <h2
                id="titulo-modal-produto"
                className="mt-2 font-display text-[28px] sm:text-[34px] font-medium leading-[1.08] text-ink pr-8 md:pr-6"
              >
                {produto.nome}
              </h2>

              <div className="mt-3 flex flex-wrap items-baseline gap-2.5 tabular-nums">
                <span className="text-[22px] font-semibold text-ink">
                  {formatarPreco(produto.preco)}
                </span>
                {produto.precoOriginal && (
                  <span className="text-[15px] text-ink-subtle line-through">
                    {formatarPreco(produto.precoOriginal)}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[13px] text-ink-muted tabular-nums">
                {formatarParcelamento(produto.preco)}{demonstrativa ? ' (exemplo)' : ''}
              </p>

              <p className="mt-5 text-[14px] sm:text-[15px] leading-[1.6] text-ink-muted">
                {produto.descricao}
              </p>

              {/* Seleção obrigatória de Tamanho */}
              <div className="mt-6 pt-5 border-t border-line">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[13px] font-semibold text-ink">
                    Tamanho <span className="text-accent">*</span>
                  </span>
                  <span className="text-[12px] text-ink-muted">
                    {tamanho ? `Selecionado: ${tamanho}` : 'Obrigatório'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {produto.tamanhos.map((tam) => {
                    const ativo = tamanho === tam;
                    return (
                      <button
                        key={tam}
                        type="button"
                        onClick={() => {
                          setTamanho(tam);
                          if (erroValidacao) setErroValidacao(null);
                        }}
                        aria-pressed={ativo}
                        className={`min-w-[56px] min-h-[46px] px-4 text-[14px] font-medium border rounded-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
                          ativo
                            ? 'bg-ink text-canvas border-ink'
                            : 'bg-canvas text-ink border-line-strong hover:border-ink'
                        }`}
                      >
                        {tam}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Seleção obrigatória de Cor */}
              <div className="mt-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[13px] font-semibold text-ink">
                    Cor <span className="text-accent">*</span>
                  </span>
                  <span className="text-[12px] text-ink-muted">
                    {cor ? cor.nome : 'Obrigatório'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {produto.cores.map((opcao) => {
                    const ativo = cor?.nome === opcao.nome;
                    return (
                      <button
                        key={opcao.nome}
                        type="button"
                        onClick={() => {
                          setCor(opcao);
                          if (erroValidacao) setErroValidacao(null);
                        }}
                        aria-pressed={ativo}
                        className={`inline-flex items-center gap-2.5 min-h-[46px] px-3.5 text-[13px] border rounded-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
                          ativo
                            ? 'border-ink bg-surface text-ink font-medium'
                            : 'border-line bg-canvas text-ink-muted hover:border-ink hover:text-ink'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/20 flex items-center justify-center shrink-0"
                          style={{ backgroundColor: opcao.hex }}
                          aria-hidden="true"
                        >
                          {ativo && (
                            <Check
                              className={`w-2.5 h-2.5 ${
                                opcao.hex.toUpperCase() === '#F1EFE9' ||
                                opcao.hex.toUpperCase() === '#DDD5C5' ||
                                opcao.hex.toUpperCase() === '#CBB89D'
                                  ? 'text-ink'
                                  : 'text-white'
                              }`}
                              strokeWidth={2.8}
                            />
                          )}
                        </span>
                        <span>{opcao.nome}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quantidade */}
              <div className="mt-5 flex items-center justify-between gap-4">
                <span className="text-[13px] font-semibold text-ink">Quantidade</span>
                <div className="inline-flex items-center border border-line-strong rounded-sm">
                  <button
                    type="button"
                    onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                    aria-label="Diminuir quantidade"
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-ink hover:bg-surface transition-colors cursor-pointer"
                  >
                    <Minus className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                  </button>
                  <span
                    className="min-w-[40px] text-center text-[14px] font-semibold tabular-nums text-ink"
                    aria-live="polite"
                  >
                    {quantidade}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantidade((q) => Math.min(20, q + 1))}
                    aria-label="Aumentar quantidade"
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-ink hover:bg-surface transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Composição e cuidados */}
              <div className="mt-6 pt-5 border-t border-line space-y-2 text-[13px] text-ink-muted">
                <p>
                  <span className="text-ink font-medium">Composição:</span> {produto.composicao}
                </p>
                <p>
                  <span className="text-ink font-medium">Cuidados:</span> {produto.cuidados}
                </p>
              </div>
            </div>

            {/* Ação fixa na base do modal */}
            <div className="p-4 sm:px-7 lg:px-8 sm:py-5 border-t border-line bg-canvas sticky bottom-0">
              {erroValidacao && (
                <p
                  role="alert"
                  className="mb-3 text-[13px] font-medium text-accent bg-accent-soft px-3 py-2 border border-accent/20"
                >
                  {erroValidacao}
                </p>
              )}

              <button
                type="button"
                onClick={handleAdicionar}
                className="w-full min-h-[52px] px-6 bg-ink text-canvas text-[14px] font-medium rounded-sm hover:bg-ink/88 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
              >
                <span>Adicionar à sacola</span>
                <span className="tabular-nums font-semibold">
                  {formatarPreco(produto.preco * quantidade)}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
