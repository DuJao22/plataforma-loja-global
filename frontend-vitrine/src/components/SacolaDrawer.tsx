import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatarPreco,
  montarMensagemWhatsApp,
  type ItemSacola,
} from '../data/produtos';
import { ProdutoMidia } from './ProdutoMidia';

interface SacolaDrawerProps {
  nomeLoja: string;
  whatsappNumero: string;
  aberta: boolean;
  itens: ItemSacola[];
  onFechar: () => void;
  onAtualizarQuantidade: (chave: string, novaQtd: number) => void;
  onRemoverItem: (chave: string) => void;
  onIrParaCatalogo: () => void;
  demonstrativa?: boolean;
}

const FORMAS_PAGAMENTO = [
  'Pix',
  'Cartão na entrega/retirada',
  'Dinheiro',
] as const;

export function SacolaDrawer({
  nomeLoja,
  whatsappNumero,
  aberta,
  itens,
  onFechar,
  onAtualizarQuantidade,
  onRemoverItem,
  onIrParaCatalogo,
  demonstrativa = true,
}: SacolaDrawerProps) {
  const [etapa, setEtapa] = useState<'sacola' | 'checkout'>('sacola');
  const [nomeCliente, setNomeCliente] = useState('');
  const [tipoEntrega, setTipoEntrega] = useState<'retirada' | 'entrega'>('retirada');
  const [endereco, setEndereco] = useState('');
  const [pagamento, setPagamento] = useState<string>(FORMAS_PAGAMENTO[0]);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  // Bloqueia scroll e fecha com Escape enquanto o drawer estiver aberto
  useEffect(() => {
    if (!aberta) {
      setEtapa('sacola');
      setErroForm(null);
      return;
    }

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
  }, [aberta, onFechar]);

  const subtotal = useMemo(
    () => itens.reduce((acc, item) => acc + item.preco * item.quantidade, 0),
    [itens]
  );

  const totalItens = useMemo(
    () => itens.reduce((acc, item) => acc + item.quantidade, 0),
    [itens]
  );

  const mensagemWhatsApp = useMemo(
    () =>
      montarMensagemWhatsApp({
        itens,
        nomeCliente: nomeCliente || '(não informado)',
        tipoEntrega,
        endereco,
        pagamento,
        nomeLoja,
        demonstrativa,
      }),
    [itens, nomeCliente, tipoEntrega, endereco, pagamento, nomeLoja, demonstrativa]
  );

  const linkWhatsApp = `https://wa.me/${whatsappNumero}?text=${encodeURIComponent(mensagemWhatsApp)}`;

  const formularioValido =
    nomeCliente.trim().length >= 2 &&
    (tipoEntrega === 'retirada' || endereco.trim().length >= 6);

  const validarEAlertar = () => {
    if (nomeCliente.trim().length < 2) {
      setErroForm('Informe seu nome para montar o pedido.');
      document.getElementById('checkout-nome')?.focus();
      return false;
    }
    if (tipoEntrega === 'entrega' && endereco.trim().length < 6) {
      setErroForm('Informe o endereço completo para entrega.');
      document.getElementById('checkout-endereco')?.focus();
      return false;
    }
    setErroForm(null);
    return true;
  };

  const handleCopiarMensagem = async () => {
    if (!validarEAlertar()) return;
    try {
      await navigator.clipboard.writeText(mensagemWhatsApp);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2600);
    } catch {
      setErroForm('Não foi possível copiar automaticamente. Use o botão do WhatsApp.');
    }
  };

  if (!aberta) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Sacola de compras"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={onFechar}
        aria-hidden="true"
      />

      {/* Painel lateral */}
      <aside className="relative z-10 w-full max-w-[460px] h-full bg-canvas flex flex-col shadow-2xl border-l border-line">
        {/* Cabeçalho do Drawer */}
        <div className="h-16 px-4 sm:px-6 border-b border-line flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {etapa === 'checkout' && (
              <button
                type="button"
                onClick={() => {
                  setEtapa('sacola');
                  setErroForm(null);
                }}
                aria-label="Voltar para a sacola"
                className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center text-ink hover:bg-surface rounded-sm transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" strokeWidth={1.7} aria-hidden="true" />
              </button>
            )}
            <h2 className="font-display text-2xl font-medium text-ink truncate">
              {etapa === 'sacola' ? `Sacola (${totalItens})` : 'Finalizar no WhatsApp'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar sacola"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-ink hover:bg-surface rounded-sm transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={1.7} aria-hidden="true" />
          </button>
        </div>

        {/* Conteúdo */}
        {itens.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
            <ShoppingBag className="w-10 h-10 text-ink-subtle mb-4" strokeWidth={1.3} aria-hidden="true" />
            <h3 className="font-display text-2xl font-medium text-ink">
              Sua sacola está vazia
            </h3>
            <p className="mt-2 text-[14px] text-ink-muted max-w-[30ch]">
              Toque em qualquer peça da coleção para escolher tamanho, cor e adicionar ao pedido.
            </p>
            <button
              type="button"
              onClick={() => {
                onFechar();
                onIrParaCatalogo();
              }}
              className="mt-6 min-h-[48px] px-7 bg-ink text-canvas text-[14px] font-medium rounded-sm hover:bg-ink/88 transition-colors cursor-pointer"
            >
              Ver a coleção
            </button>
          </div>
        ) : etapa === 'sacola' ? (
          <>
            {/* Lista de itens */}
            <div className="flex-1 overflow-y-auto divide-y divide-line px-4 sm:px-6">
              {itens.map((item) => (
                <div key={item.chave} className="py-5 flex gap-4">
                  <div className="w-[78px] aspect-[3/4] shrink-0 overflow-hidden bg-surface">
                    <ProdutoMidia
                      imagem={item.imagem}
                      alt={item.nome}
                      nome={item.nome}
                      placaEditorial={item.placaEditorial}
                      compacto
                    />
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-[14px] font-medium text-ink leading-[1.35]">
                        {item.nome}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onRemoverItem(item.chave)}
                        aria-label={`Remover ${item.nome} da sacola`}
                        className="min-w-[36px] min-h-[36px] -mt-1.5 -mr-2 flex items-center justify-center text-ink-subtle hover:text-accent transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.7} aria-hidden="true" />
                      </button>
                    </div>

                    <p className="mt-1 text-[12px] text-ink-muted flex items-center gap-1.5">
                      <span>Tam. {item.tamanho}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                        style={{ backgroundColor: item.cor.hex }}
                        aria-hidden="true"
                      />
                      <span>{item.cor.nome}</span>
                    </p>

                    <div className="mt-auto pt-3 flex items-center justify-between gap-3">
                      <div className="inline-flex items-center border border-line-strong rounded-sm">
                        <button
                          type="button"
                          onClick={() => onAtualizarQuantidade(item.chave, item.quantidade - 1)}
                          aria-label={`Diminuir quantidade de ${item.nome}`}
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center text-ink hover:bg-surface transition-colors cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
                        </button>
                        <span className="min-w-[28px] text-center text-[13px] font-semibold tabular-nums">
                          {item.quantidade}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAtualizarQuantidade(item.chave, item.quantidade + 1)}
                          aria-label={`Aumentar quantidade de ${item.nome}`}
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center text-ink hover:bg-surface transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
                        </button>
                      </div>

                      <span className="text-[14px] font-semibold text-ink tabular-nums">
                        {formatarPreco(item.preco * item.quantidade)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Rodapé da sacola */}
            <div className="p-4 sm:p-6 border-t border-line bg-canvas shrink-0 space-y-4">
              <div className="space-y-1.5 text-[14px]">
                <div className="flex items-center justify-between text-ink-muted">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatarPreco(subtotal)}</span>
                </div>
                <div className="flex items-center justify-between text-[16px] font-semibold text-ink pt-1.5 border-t border-line">
                  <span>Total</span>
                  <span className="tabular-nums">{formatarPreco(subtotal)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setEtapa('checkout')}
                className="w-full min-h-[52px] px-6 bg-whatsapp text-white text-[14px] font-medium rounded-sm hover:bg-whatsapp-hover active:scale-[0.99] transition-all cursor-pointer inline-flex items-center justify-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp focus-visible:ring-offset-2"
              >
                <MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>Finalizar pelo WhatsApp</span>
              </button>

              <p className="text-[12px] text-ink-subtle text-center">
                {demonstrativa
                  ? 'Valores de exemplo · nenhum pagamento é cobrado neste site.'
                  : 'Pagamento combinado com a loja no WhatsApp · nada é cobrado neste site.'}
              </p>
            </div>
          </>
        ) : (
          /* Etapa Checkout WhatsApp */
          <>
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
              {/* Resumo compacto */}
              <div className="p-4 bg-surface/75 border border-line flex items-center justify-between gap-3">
                <div className="text-[13px] text-ink-muted">
                  <span className="font-medium text-ink">
                    {totalItens} {totalItens === 1 ? 'peça' : 'peças'}
                  </span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{demonstrativa ? 'Pedido demonstrativo' : 'Resumo do pedido'}</span>
                </div>
                <span className="text-[15px] font-semibold text-ink tabular-nums">
                  {formatarPreco(subtotal)}
                </span>
              </div>

              {/* Nome */}
              <div>
                <label
                  htmlFor="checkout-nome"
                  className="block text-[13px] font-semibold text-ink mb-2"
                >
                  Seu nome <span className="text-accent">*</span>
                </label>
                <input
                  id="checkout-nome"
                  type="text"
                  value={nomeCliente}
                  onChange={(e) => {
                    setNomeCliente(e.target.value);
                    if (erroForm) setErroForm(null);
                  }}
                  placeholder="Ex.: Mariana Silva"
                  autoComplete="name"
                  className="w-full min-h-[48px] px-3.5 bg-canvas border border-line-strong text-[14px] text-ink placeholder:text-ink-subtle rounded-sm focus:outline-none focus:border-ink"
                />
              </div>

              {/* Retirada ou entrega */}
              <div>
                <span className="block text-[13px] font-semibold text-ink mb-2">
                  Como prefere receber? <span className="text-accent">*</span>
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTipoEntrega('retirada');
                      if (erroForm) setErroForm(null);
                    }}
                    aria-pressed={tipoEntrega === 'retirada'}
                    className={`min-h-[48px] px-3 text-[13px] font-medium border rounded-sm transition-colors cursor-pointer ${
                      tipoEntrega === 'retirada'
                        ? 'bg-ink text-canvas border-ink'
                        : 'bg-canvas text-ink border-line-strong hover:border-ink'
                    }`}
                  >
                    Retirada na loja
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTipoEntrega('entrega');
                      if (erroForm) setErroForm(null);
                    }}
                    aria-pressed={tipoEntrega === 'entrega'}
                    className={`min-h-[48px] px-3 text-[13px] font-medium border rounded-sm transition-colors cursor-pointer ${
                      tipoEntrega === 'entrega'
                        ? 'bg-ink text-canvas border-ink'
                        : 'bg-canvas text-ink border-line-strong hover:border-ink'
                    }`}
                  >
                    Entrega
                  </button>
                </div>
              </div>

              {/* Endereço (apenas quando Entrega) */}
              {tipoEntrega === 'entrega' && (
                <div>
                  <label
                    htmlFor="checkout-endereco"
                    className="block text-[13px] font-semibold text-ink mb-2"
                  >
                    Endereço para entrega <span className="text-accent">*</span>
                  </label>
                  <textarea
                    id="checkout-endereco"
                    rows={3}
                    value={endereco}
                    onChange={(e) => {
                      setEndereco(e.target.value);
                      if (erroForm) setErroForm(null);
                    }}
                    placeholder="Rua, número, complemento, bairro e cidade"
                    autoComplete="street-address"
                    className="w-full p-3.5 bg-canvas border border-line-strong text-[14px] text-ink placeholder:text-ink-subtle rounded-sm focus:outline-none focus:border-ink resize-none"
                  />
                </div>
              )}

              {/* Forma de pagamento */}
              <div>
                <span className="block text-[13px] font-semibold text-ink mb-2">
                  Forma de pagamento
                </span>
                <div className="space-y-2">
                  {FORMAS_PAGAMENTO.map((forma) => {
                    const ativa = pagamento === forma;
                    return (
                      <button
                        key={forma}
                        type="button"
                        onClick={() => setPagamento(forma)}
                        aria-pressed={ativa}
                        className={`w-full min-h-[48px] px-4 text-left text-[14px] border rounded-sm flex items-center justify-between transition-colors cursor-pointer ${
                          ativa
                            ? 'border-ink bg-surface text-ink font-medium'
                            : 'border-line bg-canvas text-ink-muted hover:border-ink hover:text-ink'
                        }`}
                      >
                        <span>{forma}</span>
                        {ativa && <Check className="w-4 h-4 text-ink shrink-0" strokeWidth={2} aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Aviso de demonstração do número */}
              <p className="text-[12px] leading-[1.5] text-ink-subtle pt-1">
                {demonstrativa ? (
                  <>
                    Ao continuar, o WhatsApp será aberto com a mensagem montada para o número
                    demonstrativo configurável em <code className="font-mono text-ink-muted">src/data/produtos.ts</code>.
                  </>
                ) : (
                  'Ao continuar, o WhatsApp será aberto com a mensagem do pedido pronta para enviar à loja.'
                )}
              </p>
            </div>

            {/* Botões finais */}
            <div className="p-4 sm:p-6 border-t border-line bg-canvas shrink-0 space-y-2.5">
              {erroForm && (
                <p
                  role="alert"
                  className="text-[13px] font-medium text-accent bg-accent-soft px-3 py-2 border border-accent/20"
                >
                  {erroForm}
                </p>
              )}

              {formularioValido ? (
                <a
                  href={linkWhatsApp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[52px] px-6 bg-whatsapp text-white text-[14px] font-medium rounded-sm hover:bg-whatsapp-hover active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-whatsapp focus-visible:ring-offset-2"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  <span>Enviar pedido no WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={validarEAlertar}
                  className="w-full min-h-[52px] px-6 bg-whatsapp text-white text-[14px] font-medium rounded-sm hover:bg-whatsapp-hover transition-colors cursor-pointer inline-flex items-center justify-center gap-2.5"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  <span>Enviar pedido no WhatsApp</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopiarMensagem}
                className="w-full min-h-[44px] px-4 border border-line-strong text-ink text-[13px] font-medium rounded-sm hover:bg-surface transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {copiado ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>Mensagem copiada</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
                    <span>Copiar texto do pedido</span>
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
