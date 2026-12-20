import { useEffect, useState } from 'react';
import { ArrowDown, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { RESTAURANTE_CONFIG, SLIDES_HERO } from '../data/cardapio';

interface HeroCarouselProps {
  aoVerItem?: (itemId: string) => void;
}

/**
 * Hero gastronômico com carrossel suave de pratos em destaque (técnica inspirada
 * em Hero Section 41 de restaurante). Transições apenas em opacity e transform
 * para manter fluidez total no celular.
 */
export function HeroCarousel({ aoVerItem }: HeroCarouselProps) {
  const [indiceAtual, setIndiceAtual] = useState(0);
  const [pausado, setPausado] = useState(false);

  const totalSlides = SLIDES_HERO.length;
  const slideAtivo = SLIDES_HERO[indiceAtual];

  useEffect(() => {
    if (pausado) return;
    const prefereReduzido =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefereReduzido) return;

    const timer = window.setInterval(() => {
      setIndiceAtual((prev) => (prev + 1) % totalSlides);
    }, 6000);

    return () => window.clearInterval(timer);
  }, [pausado, totalSlides]);

  const irAnterior = () => {
    setIndiceAtual((prev) => (prev - 1 + totalSlides) % totalSlides);
  };

  const irProximo = () => {
    setIndiceAtual((prev) => (prev + 1) % totalSlides);
  };

  return (
    <section
      id="topo"
      aria-label="Apresentação do restaurante e pratos em destaque"
      className="relative overflow-hidden bg-[#171311] text-[#FAF7F2]"
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
    >
      {/* Camada de imagens em carrossel com crossfade suave */}
      <div className="relative min-h-[500px] sm:min-h-[540px] lg:min-h-[600px]">
        {SLIDES_HERO.map((slide, index) => {
          const ativo = index === indiceAtual;
          return (
            <div
              key={slide.id}
              aria-hidden={!ativo}
              className={`absolute inset-0 transition-opacity duration-700 ease-out ${
                ativo ? 'opacity-100' : 'pointer-events-none opacity-0'
              }`}
            >
              <img
                src={slide.imagem}
                alt={slide.imagemAlt}
                referrerPolicy="no-referrer"
                className={`h-full w-full object-cover object-center transition-transform duration-[6500ms] ease-out ${
                  ativo ? 'scale-[1.04]' : 'scale-100'
                }`}
              />
            </div>
          );
        })}

        {/* Scrim de contraste medido para garantir leitura WCAG AA em qualquer foto */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#14100E] via-[#14100E]/70 to-[#14100E]/35 lg:bg-gradient-to-r lg:from-[#14100E]/92 lg:via-[#14100E]/68 lg:to-[#14100E]/20"
        />

        {/* Conteúdo editorial */}
        <div className="relative z-10 mx-auto flex min-h-[500px] max-w-6xl flex-col justify-between px-4 py-10 sm:min-h-[540px] sm:px-6 sm:py-12 lg:min-h-[600px] lg:px-8 lg:py-16">
          {/* Topo discreto com status demonstrativo e tempo estimado */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#E7DED4] sm:text-sm">
            <span>{RESTAURANTE_CONFIG.subtitulo}</span>
            <span aria-hidden="true" className="text-[#B87B35]">
              ·
            </span>
            <span className="text-[#F0E8DE]">
              {RESTAURANTE_CONFIG.aberto ? RESTAURANTE_CONFIG.statusTexto : 'Fechado no momento'}{RESTAURANTE_CONFIG.demonstrativo ? ' (exemplo)' : ''}
            </span>
            <span aria-hidden="true" className="text-[#B87B35]">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums text-[#E7DED4]">
              <Clock className="h-3.5 w-3.5 text-[#D8A15D]" aria-hidden="true" />
              {RESTAURANTE_CONFIG.tempoEstimado}{RESTAURANTE_CONFIG.demonstrativo ? ' (exemplo)' : ''}
            </span>
          </div>

          {/* Bloco central principal e card discreto do prato em cena */}
          <div className="mt-10 grid items-end gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-7">
              <h1
                className="font-display text-[clamp(2.5rem,6vw,4.25rem)] leading-[1.03] font-semibold tracking-tight text-white"
                style={{ textWrap: 'balance' }}
              >
                {RESTAURANTE_CONFIG.nome}
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#E9E2DA] sm:text-lg">
                {RESTAURANTE_CONFIG.tagline} Faça seu pedido pelo cardápio e envie
                tudo organizado diretamente para o WhatsApp.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <a
                  href="#cardapio"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-accent px-7 py-3 text-sm font-semibold text-white transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E0B27A] sm:text-base"
                >
                  <span>Ver cardápio</span>
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </a>
                {slideAtivo.itemId && aoVerItem && (
                  <button
                    type="button"
                    onClick={() => aoVerItem(slideAtivo.itemId!)}
                    className="inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-lg border border-white/25 bg-[#171311]/50 px-5 py-3 text-sm font-medium text-[#FAF7F2] backdrop-blur-sm transition-colors hover:border-white/50 hover:bg-[#171311]/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E0B27A]"
                  >
                    Ver prato em destaque
                  </button>
                )}
              </div>
            </div>

            {/* Legenda do prato atual + controles do carrossel */}
            <div className="flex flex-col justify-end lg:col-span-5 lg:items-end">
              <div className="w-full max-w-sm border-t border-white/20 pt-4">
                <p className="text-xs font-medium tracking-[0.06em] uppercase text-[#E0B27A]">
                  {slideAtivo.categoria} · Em cena
                </p>
                <p className="font-display mt-1 text-xl font-semibold text-white">
                  {slideAtivo.titulo}
                </p>
                <p className="mt-1 text-sm leading-snug text-[#DDD4CA]">
                  {slideAtivo.subtitulo}
                </p>

                <div className="mt-4 flex items-center justify-between gap-4">
                  {/* Indicadores de progresso do carrossel */}
                  <div className="flex items-center gap-2" role="tablist" aria-label="Selecionar prato em destaque">
                    {SLIDES_HERO.map((slide, idx) => {
                      const ativo = idx === indiceAtual;
                      return (
                        <button
                          key={slide.id}
                          type="button"
                          role="tab"
                          aria-selected={ativo}
                          aria-label={`Ver slide ${idx + 1}: ${slide.titulo}`}
                          onClick={() => setIndiceAtual(idx)}
                          className="flex min-h-[36px] min-w-[24px] cursor-pointer items-center justify-center focus-visible:outline-2 focus-visible:outline-[#E0B27A]"
                        >
                          <span
                            className={`block h-1 rounded-full transition-all duration-300 ${
                              ativo ? 'w-7 bg-[#E0B27A]' : 'w-3.5 bg-white/35 hover:bg-white/60'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>

                  {/* Controles anterior / próximo com área de toque confortável */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={irAnterior}
                      aria-label="Prato anterior"
                      className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-white/20 bg-[#171311]/60 text-white transition-colors hover:border-white/50 hover:bg-[#171311]/90 focus-visible:outline-2 focus-visible:outline-[#E0B27A]"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={irProximo}
                      aria-label="Próximo prato"
                      className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-white/20 bg-[#171311]/60 text-white transition-colors hover:border-white/50 hover:bg-[#171311]/90 focus-visible:outline-2 focus-visible:outline-[#E0B27A]"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Miniaturas sincronizadas com o carrossel principal
            (técnica do Hero Section 41, 21st.dev: carrosséis em sync,
            gradientes nas bordas e destaque na cor da marca) */}
        <div className="relative z-10 border-t border-white/10 bg-[#14100E]/85 backdrop-blur-sm">
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-[#14100E] to-transparent" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-[#14100E] to-transparent" />
          <div className="no-scrollbar mx-auto flex max-w-6xl gap-3 overflow-x-auto px-4 py-3 sm:px-6 lg:px-8" role="tablist" aria-label="Pratos em destaque">
            {SLIDES_HERO.map((slide, idx) => {
              const ativo = idx === indiceAtual;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={ativo}
                  aria-label={`Ver ${slide.titulo}`}
                  onClick={() => setIndiceAtual(idx)}
                  className={`group relative h-[68px] w-[92px] shrink-0 cursor-pointer overflow-hidden rounded-xl transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    ativo ? 'ring-2 ring-accent scale-[1.03]' : 'opacity-55 hover:opacity-90'
                  }`}
                >
                  <img src={slide.imagem} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 h-1 bg-accent transition-transform duration-300 ${ativo ? 'scale-x-100' : 'scale-x-0'}`} />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
