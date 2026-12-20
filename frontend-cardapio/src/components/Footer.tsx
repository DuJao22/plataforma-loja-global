import { RESTAURANTE_CONFIG, TAXA_ENTREGA } from '../data/cardapio';
import { formatarMoeda } from '../utils/pedido';

/**
 * Rodapé escuro alinhado à paleta do hero, deixando claro que trata-se de
 * uma demonstração com itens, valores e contatos fictícios.
 */
export function Footer() {
  return (
    <footer
      id="sobre"
      className="border-t border-white/10 bg-[#171311] text-[#D8D0C8]"
    >
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-12">
          <div className="md:col-span-5">
            <p className="font-display text-2xl font-semibold text-white">
              {RESTAURANTE_CONFIG.nome}
            </p>
            <p className="mt-1 text-sm text-[#E0B27A]">
              {RESTAURANTE_CONFIG.subtitulo}
            </p>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#CFC6BC]">
              {RESTAURANTE_CONFIG.avisoRodape}
            </p>
          </div>

          <div className="space-y-2 text-sm md:col-span-4">
            <h3 className="font-sans text-xs font-semibold tracking-[0.08em] uppercase text-[#E0B27A]">
              {RESTAURANTE_CONFIG.demonstrativo ? 'Informações de exemplo' : 'Informações da casa'}
            </h3>
            <p>{RESTAURANTE_CONFIG.horarioExemplo}</p>
            <p>{RESTAURANTE_CONFIG.enderecoExemplo}</p>
            {RESTAURANTE_CONFIG.demonstrativo ? (
              <>
                <p className="tabular-nums">
                  Taxa de entrega de exemplo: {formatarMoeda(TAXA_ENTREGA)}
                </p>
                <p className="tabular-nums">
                  Tempo estimado de exemplo: {RESTAURANTE_CONFIG.tempoEstimado}
                </p>
              </>
            ) : (
              <p>Taxa e prazo de entrega: confirmados no WhatsApp.</p>
            )}
          </div>

          <div className="space-y-2 text-sm md:col-span-3">
            <h3 className="font-sans text-xs font-semibold tracking-[0.08em] uppercase text-[#E0B27A]">
              Navegação
            </h3>
            <ul className="space-y-1.5">
              <li>
                <a
                  href="#topo"
                  className="transition-colors hover:text-white hover:underline underline-offset-4"
                >
                  Início
                </a>
              </li>
              <li>
                <a
                  href="#cardapio"
                  className="transition-colors hover:text-white hover:underline underline-offset-4"
                >
                  Ver cardápio
                </a>
              </li>
              <li>
                <a
                  href="#categorias"
                  className="transition-colors hover:text-white hover:underline underline-offset-4"
                >
                  Categorias
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-white/10 pt-6 text-xs text-[#B5AAA0] sm:flex-row sm:items-center">
          <p className="font-medium text-[#EFE8DF]">
            {RESTAURANTE_CONFIG.creditoRodape}
          </p>
          <p>
            {RESTAURANTE_CONFIG.demonstrativo
              ? 'Itens, descrições e preços são apenas de exemplo — sem processamento de pagamento.'
              : 'Nenhum pagamento é processado neste site — tudo é combinado no WhatsApp.'}
          </p>
        </div>
      </div>
    </footer>
  );
}
