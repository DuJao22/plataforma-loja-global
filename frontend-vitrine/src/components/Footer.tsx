import type { Categoria } from '../data/produtos';

interface FooterProps {
  nomeLoja: string;
  instagram?: string;
  demonstrativa?: boolean;
  onIrParaCategoria: (categoria: Categoria) => void;
}

export function Footer({ nomeLoja, instagram, demonstrativa, onIrParaCategoria }: FooterProps) {
  const navegar = (categoria: Categoria) => {
    onIrParaCategoria(categoria);
    document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <footer id="rodape" className="w-full bg-black border-t border-line text-ink">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 py-12 sm:py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12">
          <div className="md:col-span-6">
            <p className="font-display uppercase text-4xl leading-none text-ink">
              {nomeLoja}<span className="text-accent">.</span>
            </p>
            {instagram && (
              <a href={`https://instagram.com/${instagram}`} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-[44px] items-center gap-2 text-[14px] font-bold text-accent hover:underline underline-offset-4">
                @{instagram}
              </a>
            )}
            {demonstrativa ? (
              <>
                <p className="mt-3 text-[14px] leading-[1.6] text-ink-muted max-w-[52ch]">
                  Loja demonstrativa criada para apresentar experiência de vitrine e catálogo digital
                  mobile-first com envio de pedido organizado para o WhatsApp.
                </p>
                <p className="mt-3 text-[13px] leading-[1.55] text-ink-subtle max-w-[56ch]">
                  Aviso: todos os produtos, fotos, descrições, preços e condições de parcelamento são
                  apenas exemplos fictícios. Nenhuma venda real é realizada nesta página.
                </p>
              </>
            ) : (
              <p className="mt-3 text-[14px] leading-[1.6] text-ink-muted max-w-[52ch]">
                Catálogo digital da loja: escolha tamanho e cor, monte a sacola e finalize o pedido
                direto no WhatsApp. Pagamento e entrega são combinados com a loja na conversa.
              </p>
            )}
          </div>

          <div className="md:col-span-3">
            <p className="text-[12px] font-semibold uppercase tracking-[0.05em] text-ink-muted mb-3">
              Categorias
            </p>
            <ul className="space-y-1 text-[14px] text-ink">
              {(['Novidades', 'Vestidos', 'Blusas', 'Calças', 'Conjuntos', 'Promoções'] as Categoria[]).map(
                (cat) => (
                  <li key={cat}>
                    <button
                      type="button"
                      onClick={() => navegar(cat)}
                      className="min-h-[36px] inline-flex items-center text-ink-muted hover:text-ink underline-offset-4 hover:underline transition-colors cursor-pointer"
                    >
                      {cat}
                    </button>
                  </li>
                )
              )}
            </ul>
          </div>

          <div className="md:col-span-3">
            <p className="text-[12px] font-semibold uppercase tracking-[0.05em] text-ink-muted mb-3">
              Sobre o pedido
            </p>
            <p className="text-[14px] leading-[1.6] text-ink-muted">
              Escolha tamanho e cor em cada peça, revise a sacola e clique em finalizar para gerar
              a mensagem completa pronta para envio no WhatsApp.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px] text-ink-muted">
          <p className="font-medium text-ink">{demonstrativa ? 'demonstração Layon Dev' : 'vitrine Layon Dev'}</p>
          <p>{nomeLoja}{demonstrativa ? ' — loja demonstrativa · produtos e preços de exemplo' : ''} · vitrine Layon Dev</p>
        </div>
      </div>
    </footer>
  );
}
