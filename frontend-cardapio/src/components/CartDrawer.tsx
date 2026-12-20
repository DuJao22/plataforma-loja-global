import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Check,
  Copy,
  CreditCard,
  MessageCircle,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  DadosCheckout,
  FormaPagamento,
  ItemCarrinho,
  RESTAURANTE_CONFIG,
  TAXA_ENTREGA,
  TipoEntrega,
} from '../data/cardapio';
import {
  calcularResumoCarrinho,
  calcularSubtotalItem,
  formatarMoeda,
  formatarTelefone,
  gerarUrlWhatsApp,
  montarMensagemWhatsApp,
} from '../utils/pedido';
import { DishVisual } from './DishVisual';

interface CartDrawerProps {
  aberto: boolean;
  itens: ItemCarrinho[];
  aoFechar: () => void;
  aoAtualizarQuantidade: (chave: string, delta: number) => void;
  aoRemoverItem: (chave: string) => void;
  aoLimparCarrinho: () => void;
}

const CHECKOUT_INICIAL: DadosCheckout = {
  tipoEntrega: 'entrega',
  nome: '',
  telefone: '',
  rua: '',
  numero: '',
  bairro: '',
  complemento: '',
  pagamento: 'pix',
  trocoPara: '',
};

/**
 * Drawer lateral do carrinho com duas etapas:
 * 1. Revisão de itens, adicionais, observações, quantidades e resumo de valores.
 * 2. Checkout curto (entrega/retirada, dados, pagamento) e envio para WhatsApp.
 */
export function CartDrawer({
  aberto,
  itens,
  aoFechar,
  aoAtualizarQuantidade,
  aoRemoverItem,
  aoLimparCarrinho,
}: CartDrawerProps) {
  const [etapa, setEtapa] = useState<'carrinho' | 'checkout'>('carrinho');
  const [checkout, setCheckout] = useState<DadosCheckout>(CHECKOUT_INICIAL);
  const [tentouEnviar, setTentouEnviar] = useState(false);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!aberto) {
      setEtapa('carrinho');
      setTentouEnviar(false);
      return;
    }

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
  }, [aberto, aoFechar]);

  const resumo = useMemo(
    () => calcularResumoCarrinho(itens, checkout.tipoEntrega),
    [itens, checkout.tipoEntrega]
  );

  const erros = useMemo(() => {
    const lista: Partial<Record<keyof DadosCheckout, string>> = {};
    if (!checkout.nome.trim()) {
      lista.nome = 'Informe seu nome.';
    }
    const digitosTelefone = checkout.telefone.replace(/\D/g, '');
    if (digitosTelefone.length < 10) {
      lista.telefone = 'Informe um telefone válido com DDD.';
    }
    if (checkout.tipoEntrega === 'entrega') {
      if (!checkout.rua.trim()) lista.rua = 'Informe a rua ou avenida.';
      if (!checkout.numero.trim()) lista.numero = 'Informe o número.';
      if (!checkout.bairro.trim()) lista.bairro = 'Informe o bairro.';
    }
    return lista;
  }, [checkout]);

  const formularioValido = Object.keys(erros).length === 0 && itens.length > 0;

  const mensagemWhatsApp = useMemo(() => {
    if (itens.length === 0) return '';
    return montarMensagemWhatsApp(itens, checkout, resumo);
  }, [itens, checkout, resumo]);

  const urlWhatsApp = useMemo(
    () => gerarUrlWhatsApp(mensagemWhatsApp),
    [mensagemWhatsApp]
  );

  if (!aberto) return null;

  const atualizarCampo = <K extends keyof DadosCheckout>(
    campo: K,
    valor: DadosCheckout[K]
  ) => {
    setCheckout((prev) => ({ ...prev, [campo]: valor }));
  };

  const handleCopiarResumo = async () => {
    if (!mensagemWhatsApp) return;
    try {
      await navigator.clipboard.writeText(mensagemWhatsApp);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(false);
    }
  };

  const opcoesPagamento: Array<{
    id: FormaPagamento;
    titulo: string;
    subtitulo: string;
    icone: typeof QrCode;
  }> = [
    {
      id: 'pix',
      titulo: 'Pix',
      subtitulo: RESTAURANTE_CONFIG.demonstrativo ? 'Chave enviada na confirmação (exemplo)' : 'Chave enviada na confirmação do pedido',
      icone: QrCode,
    },
    {
      id: 'dinheiro',
      titulo: 'Dinheiro',
      subtitulo: 'Pagamento na entrega ou retirada',
      icone: Banknote,
    },
    {
      id: 'cartao',
      titulo:
        checkout.tipoEntrega === 'entrega'
          ? 'Cartão na entrega'
          : 'Cartão na retirada',
      subtitulo: 'Levamos a maquininha (sem cobrança online)',
      icone: CreditCard,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={etapa === 'carrinho' ? 'Seu pedido' : 'Finalizar pedido'}
    >
      {/* Overlay */}
      <div
        className="animate-overlay-fade absolute inset-0 bg-[#120E0C]/65 backdrop-blur-[2px]"
        onClick={aoFechar}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside className="animate-drawer-in relative z-10 flex h-full w-full max-w-md flex-col bg-[#FAF9F7] shadow-2xl">
        {/* Topo do drawer */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E5E0D8] bg-white px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2">
            {etapa === 'checkout' && (
              <button
                type="button"
                onClick={() => setEtapa('carrinho')}
                aria-label="Voltar para o carrinho"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#1C1816] transition-colors hover:bg-[#F1EFEA]"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div>
              <h2 className="font-display text-xl font-semibold text-[#1C1816]">
                {etapa === 'carrinho' ? 'Seu pedido' : 'Finalizar pedido'}
              </h2>
              <p className="text-xs text-[#6B615A] tabular-nums">
                {resumo.quantidadeTotal}{' '}
                {resumo.quantidadeTotal === 1 ? 'item' : 'itens'}{RESTAURANTE_CONFIG.demonstrativo ? ' · demonstração' : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={aoFechar}
            aria-label="Fechar pedido"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-[#3F3833] transition-colors hover:bg-[#F1EFEA] hover:text-[#1C1816]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Estado vazio */}
        {itens.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#EFECE6] text-accent">
              <ShoppingBag className="h-7 w-7" strokeWidth={1.7} />
            </div>
            <h3 className="font-display mt-4 text-2xl font-semibold text-[#1C1816]">
              Seu pedido está vazio
            </h3>
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-[#5C534E]">
              {RESTAURANTE_CONFIG.demonstrativo
                ? 'Escolha pratos, lanches, pizzas ou bebidas no cardápio para montar seu pedido demonstrativo.'
                : 'Escolha os itens do cardápio para montar seu pedido.'}
            </p>
            <button
              type="button"
              onClick={aoFechar}
              className="mt-6 inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-lg bg-accent px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
            >
              Explorar cardápio
            </button>
          </div>
        ) : etapa === 'carrinho' ? (
          /* ===================== ETAPA 1: CARRINHO ===================== */
          <>
            <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
              <div className="mb-3 flex items-center justify-between text-xs text-[#6B615A]">
                <span>Revise seus itens antes de continuar</span>
                <button
                  type="button"
                  onClick={aoLimparCarrinho}
                  className="cursor-pointer font-medium text-accent underline-offset-4 hover:underline"
                >
                  Limpar tudo
                </button>
              </div>

              <ul className="space-y-3">
                {itens.map((entry) => {
                  const subtotalItem = calcularSubtotalItem(entry);
                  return (
                    <li
                      key={entry.chave}
                      className="rounded-xl border border-[#E5E0D8] bg-white p-3.5"
                    >
                      <div className="flex gap-3">
                        <DishVisual
                          nome={entry.item.nome}
                          imagem={entry.item.imagem}
                          imagemAlt={entry.item.imagemAlt}
                          visual={entry.item.visual}
                          compacto
                          className="h-20 w-20 shrink-0 rounded-lg"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-display text-base leading-snug font-semibold text-[#1C1816]">
                              {entry.item.nome}
                            </h3>
                            <button
                              type="button"
                              onClick={() => aoRemoverItem(entry.chave)}
                              aria-label={`Remover ${entry.item.nome}`}
                              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#6B615A] transition-colors hover:bg-[#F9EDEE] hover:text-accent"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          {entry.adicionais.length > 0 && (
                            <ul className="mt-1 space-y-0.5 text-xs text-[#5C534E]">
                              {entry.adicionais.map((add) => (
                                <li key={add.id}>
                                  + {add.nome}{' '}
                                  {add.preco > 0 && (
                                    <span className="tabular-nums">
                                      ({formatarMoeda(add.preco)})
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}

                          {entry.observacao.trim() && (
                            <p className="mt-1.5 rounded bg-[#F5F2EC] px-2 py-1 text-xs text-[#4F4742]">
                              Obs.: {entry.observacao.trim()}
                            </p>
                          )}

                          <div className="mt-3 flex items-center justify-between gap-3">
                            <div className="flex items-center rounded-lg border border-[#DDD6CB] bg-[#FAF9F7]">
                              <button
                                type="button"
                                onClick={() => aoAtualizarQuantidade(entry.chave, -1)}
                                aria-label="Diminuir quantidade"
                                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-l-lg text-[#1C1816] hover:bg-[#ECE7DF]"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-[1.75rem] text-center text-sm font-semibold tabular-nums text-[#1C1816]">
                                {entry.quantidade}
                              </span>
                              <button
                                type="button"
                                onClick={() => aoAtualizarQuantidade(entry.chave, 1)}
                                aria-label="Aumentar quantidade"
                                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-r-lg text-[#1C1816] hover:bg-[#ECE7DF]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <span className="text-sm font-bold tabular-nums text-[#1C1816]">
                              {formatarMoeda(subtotalItem)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Resumo e botão para checkout */}
            <div className="border-t border-[#E5E0D8] bg-white p-4 sm:p-5">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-[#5C534E]">
                  <span>Subtotal</span>
                  <span className="font-medium tabular-nums text-[#1C1816]">
                    {formatarMoeda(resumo.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-[#5C534E]">
                  <span>{RESTAURANTE_CONFIG.demonstrativo ? 'Taxa de entrega (exemplo)' : 'Taxa de entrega'}</span>
                  <span className="font-medium tabular-nums text-[#1C1816]">
                    {checkout.tipoEntrega === 'entrega'
                      ? RESTAURANTE_CONFIG.demonstrativo
                        ? formatarMoeda(TAXA_ENTREGA)
                        : 'a combinar'
                      : 'Grátis (retirada)'}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#ECE7DF] pt-2.5 text-base font-bold text-[#1C1816]">
                  <span>Total estimado</span>
                  <span className="tabular-nums">{formatarMoeda(resumo.total)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setEtapa('checkout')}
                className="mt-4 flex min-h-[48px] w-full cursor-pointer items-center justify-center rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-base"
              >
                Continuar para entrega e pagamento
              </button>
            </div>
          </>
        ) : (
          /* ===================== ETAPA 2: CHECKOUT ===================== */
          <>
            <div className="flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-5">
              {/* Entrega ou retirada */}
              <div>
                <p className="mb-2.5 text-sm font-semibold text-[#1C1816]">
                  Como deseja receber?
                </p>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#ECE8E1] p-1">
                  {(['entrega', 'retirada'] as TipoEntrega[]).map((tipo) => {
                    const ativo = checkout.tipoEntrega === tipo;
                    return (
                      <button
                        key={tipo}
                        type="button"
                        onClick={() => atualizarCampo('tipoEntrega', tipo)}
                        className={`min-h-[44px] cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                          ativo
                            ? 'bg-white text-[#1C1816] shadow-sm'
                            : 'text-[#5C534E] hover:text-[#1C1816]'
                        }`}
                      >
                        {tipo === 'entrega'
                          ? RESTAURANTE_CONFIG.demonstrativo
                        ? `Entrega (${formatarMoeda(TAXA_ENTREGA)})`
                        : 'Entrega (taxa a combinar)'
                          : 'Retirada (grátis)'}
                      </button>
                    );
                  })}
                </div>
                {checkout.tipoEntrega === 'retirada' && (
                  <p className="mt-2 text-xs text-[#5C534E]">
                    {RESTAURANTE_CONFIG.demonstrativo ? 'Balcão fictício' : 'Retirada'}: {RESTAURANTE_CONFIG.enderecoExemplo}.
                  </p>
                )}
              </div>

              {/* Dados do cliente */}
              <div className="space-y-3.5">
                <p className="text-sm font-semibold text-[#1C1816]">
                  Seus dados
                </p>

                <div>
                  <label
                    htmlFor="checkout-nome"
                    className="mb-1 block text-xs font-medium text-[#4F4742]"
                  >
                    Nome completo *
                  </label>
                  <input
                    id="checkout-nome"
                    type="text"
                    value={checkout.nome}
                    onChange={(e) => atualizarCampo('nome', e.target.value)}
                    placeholder="Ex.: Mariana Silva"
                    className={`min-h-[46px] w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-[#1C1816] placeholder:text-[#82776F] focus:outline-none focus:ring-2 focus:ring-accent/15 ${
                      tentouEnviar && erros.nome
                        ? 'border-[#991B1B]'
                        : 'border-[#D9D2C7] focus:border-accent'
                    }`}
                  />
                  {tentouEnviar && erros.nome && (
                    <p className="mt-1 text-xs font-medium text-[#991B1B]">
                      {erros.nome}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="checkout-telefone"
                    className="mb-1 block text-xs font-medium text-[#4F4742]"
                  >
                    Telefone / WhatsApp *
                  </label>
                  <input
                    id="checkout-telefone"
                    type="tel"
                    inputMode="tel"
                    value={checkout.telefone}
                    onChange={(e) =>
                      atualizarCampo('telefone', formatarTelefone(e.target.value))
                    }
                    placeholder="(11) 99999-9999"
                    className={`min-h-[46px] w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm tabular-nums text-[#1C1816] placeholder:text-[#82776F] focus:outline-none focus:ring-2 focus:ring-accent/15 ${
                      tentouEnviar && erros.telefone
                        ? 'border-[#991B1B]'
                        : 'border-[#D9D2C7] focus:border-accent'
                    }`}
                  />
                  {tentouEnviar && erros.telefone && (
                    <p className="mt-1 text-xs font-medium text-[#991B1B]">
                      {erros.telefone}
                    </p>
                  )}
                </div>
              </div>

              {/* Endereço (somente entrega) */}
              {checkout.tipoEntrega === 'entrega' && (
                <div className="space-y-3.5 border-t border-[#E5E0D8] pt-5">
                  <p className="text-sm font-semibold text-[#1C1816]">
                    Endereço de entrega
                  </p>

                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-8">
                      <label
                        htmlFor="checkout-rua"
                        className="mb-1 block text-xs font-medium text-[#4F4742]"
                      >
                        Rua / Avenida *
                      </label>
                      <input
                        id="checkout-rua"
                        type="text"
                        value={checkout.rua}
                        onChange={(e) => atualizarCampo('rua', e.target.value)}
                        placeholder="Ex.: Rua das Flores"
                        className={`min-h-[46px] w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-[#1C1816] placeholder:text-[#82776F] focus:outline-none focus:ring-2 focus:ring-accent/15 ${
                          tentouEnviar && erros.rua
                            ? 'border-[#991B1B]'
                            : 'border-[#D9D2C7] focus:border-accent'
                        }`}
                      />
                      {tentouEnviar && erros.rua && (
                        <p className="mt-1 text-xs font-medium text-[#991B1B]">
                          {erros.rua}
                        </p>
                      )}
                    </div>

                    <div className="col-span-4">
                      <label
                        htmlFor="checkout-numero"
                        className="mb-1 block text-xs font-medium text-[#4F4742]"
                      >
                        Número *
                      </label>
                      <input
                        id="checkout-numero"
                        type="text"
                        value={checkout.numero}
                        onChange={(e) => atualizarCampo('numero', e.target.value)}
                        placeholder="120"
                        className={`min-h-[46px] w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm tabular-nums text-[#1C1816] placeholder:text-[#82776F] focus:outline-none focus:ring-2 focus:ring-accent/15 ${
                          tentouEnviar && erros.numero
                            ? 'border-[#991B1B]'
                            : 'border-[#D9D2C7] focus:border-accent'
                        }`}
                      />
                      {tentouEnviar && erros.numero && (
                        <p className="mt-1 text-xs font-medium text-[#991B1B]">
                          {erros.numero}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-bairro"
                      className="mb-1 block text-xs font-medium text-[#4F4742]"
                    >
                      Bairro *
                    </label>
                    <input
                      id="checkout-bairro"
                      type="text"
                      value={checkout.bairro}
                      onChange={(e) => atualizarCampo('bairro', e.target.value)}
                      placeholder="Ex.: Centro"
                      className={`min-h-[46px] w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-[#1C1816] placeholder:text-[#82776F] focus:outline-none focus:ring-2 focus:ring-accent/15 ${
                        tentouEnviar && erros.bairro
                          ? 'border-[#991B1B]'
                          : 'border-[#D9D2C7] focus:border-accent'
                      }`}
                    />
                    {tentouEnviar && erros.bairro && (
                      <p className="mt-1 text-xs font-medium text-[#991B1B]">
                        {erros.bairro}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-complemento"
                      className="mb-1 block text-xs font-medium text-[#4F4742]"
                    >
                      Complemento / referência (opcional)
                    </label>
                    <input
                      id="checkout-complemento"
                      type="text"
                      value={checkout.complemento}
                      onChange={(e) => atualizarCampo('complemento', e.target.value)}
                      placeholder="Ex.: Apto 42, próximo à praça"
                      className="min-h-[46px] w-full rounded-lg border border-[#D9D2C7] bg-white px-3.5 py-2.5 text-sm text-[#1C1816] placeholder:text-[#82776F] focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                    />
                  </div>
                </div>
              )}

              {/* Forma de pagamento (apenas informativo, sem cobrar online) */}
              <div className="space-y-3 border-t border-[#E5E0D8] pt-5">
                <div>
                  <p className="text-sm font-semibold text-[#1C1816]">
                    Forma de pagamento
                  </p>
                  <p className="text-xs text-[#6B615A]">
                    {RESTAURANTE_CONFIG.demonstrativo
                      ? 'Nenhum pagamento é processado neste site demonstrativo.'
                      : 'Nenhum pagamento é processado neste site — combine na confirmação.'}
                  </p>
                </div>

                <div className="space-y-2">
                  {opcoesPagamento.map((opcao) => {
                    const selecionado = checkout.pagamento === opcao.id;
                    const Icone = opcao.icone;
                    return (
                      <button
                        key={opcao.id}
                        type="button"
                        onClick={() => atualizarCampo('pagamento', opcao.id)}
                        className={`flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
                          selecionado
                            ? 'border-accent bg-[#FBF6F6]'
                            : 'border-[#E5E0D8] bg-white hover:border-[#CFC7BB]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <Icone
                            className={`h-5 w-5 shrink-0 ${
                              selecionado ? 'text-accent' : 'text-[#5C534E]'
                            }`}
                          />
                          <div>
                            <p className="text-sm font-semibold text-[#1C1816]">
                              {opcao.titulo}
                            </p>
                            <p className="text-xs text-[#6B615A]">
                              {opcao.subtitulo}
                            </p>
                          </div>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            selecionado
                              ? 'border-accent bg-accent text-white'
                              : 'border-[#B9B0A4]'
                          }`}
                        >
                          {selecionado && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {checkout.pagamento === 'pix' && (
                  <p className="rounded-lg bg-[#F1EFEA] px-3 py-2 text-xs text-[#4F4742]">
                    {RESTAURANTE_CONFIG.demonstrativo ? 'Chave Pix demonstrativa' : 'Pix'}: {RESTAURANTE_CONFIG.chavePixExemplo}
                  </p>
                )}

                {checkout.pagamento === 'dinheiro' && (
                  <div>
                    <label
                      htmlFor="checkout-troco"
                      className="mb-1 block text-xs font-medium text-[#4F4742]"
                    >
                      Precisa de troco para quanto? (opcional)
                    </label>
                    <input
                      id="checkout-troco"
                      type="text"
                      value={checkout.trocoPara}
                      onChange={(e) => atualizarCampo('trocoPara', e.target.value)}
                      placeholder="Ex.: R$ 100,00"
                      className="min-h-[46px] w-full rounded-lg border border-[#D9D2C7] bg-white px-3.5 py-2.5 text-sm tabular-nums text-[#1C1816] placeholder:text-[#82776F] focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Resumo final e CTA de WhatsApp */}
            <div className="border-t border-[#E5E0D8] bg-white p-4 sm:p-5">
              <div className="mb-3 space-y-1.5 text-sm">
                <div className="flex justify-between text-[#5C534E]">
                  <span>Subtotal ({resumo.quantidadeTotal} itens)</span>
                  <span className="tabular-nums text-[#1C1816]">
                    {formatarMoeda(resumo.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-[#5C534E]">
                  <span>
                    {checkout.tipoEntrega === 'entrega'
                      ? RESTAURANTE_CONFIG.demonstrativo
                        ? 'Taxa de entrega (exemplo)'
                        : 'Taxa de entrega (a combinar)'
                      : 'Retirada no balcão'}
                  </span>
                  <span className="tabular-nums text-[#1C1816]">
                    {checkout.tipoEntrega === 'entrega' && !RESTAURANTE_CONFIG.demonstrativo
                      ? 'a combinar'
                      : formatarMoeda(resumo.taxaEntrega)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#ECE7DF] pt-2 text-base font-bold text-[#1C1816]">
                  <span>Total</span>
                  <span className="tabular-nums">{formatarMoeda(resumo.total)}</span>
                </div>
              </div>

              {formularioValido ? (
                <a
                  href={urlWhatsApp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-lg bg-[#1F6A45] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#195638] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F6A45] sm:text-base"
                >
                  <MessageCircle className="h-5 w-5 shrink-0" />
                  <span>Enviar pedido pelo WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => setTentouEnviar(true)}
                  className="flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-accent-hover sm:text-base"
                >
                  <MessageCircle className="h-5 w-5 shrink-0" />
                  <span>Revisar campos e enviar</span>
                </button>
              )}

              {formularioValido && (
                <button
                  type="button"
                  onClick={handleCopiarResumo}
                  className="mt-2 flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#DDD6CB] bg-[#FAF9F7] px-4 py-2 text-xs font-semibold text-[#3F3833] transition-colors hover:border-[#1C1816]/40 hover:text-[#1C1816]"
                >
                  {copiado ? (
                    <>
                      <Check className="h-4 w-4 text-[#1F6A45]" />
                      <span>Resumo copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copiar texto do pedido</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
