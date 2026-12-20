import { ArrowRight, BadgePercent, MapPin, MessageCircle, ShoppingBag, Sparkles, Stamp, Store } from 'lucide-react';
import { LOJAS } from '../data/lojas';

/* Intro/portfólio Layon Dev — técnicas adaptadas de componentes 21st.dev
   pesquisados em 2026-12-20 (hero cinematográfico #11494, bento #622,
   marquee #27531, CTA #19355; código barrado pela cota gratuita do dia)
   + códigos já baixados #43000/#46635. Implementação própria. */

const CHECKOUT_KIWIFY = 'https://pay.kiwify.com.br/v9oeSLZ'; // Loja Digital + Cartão Fidelidade — R$ 100 único (primeiros 30 sem mensalidade)

const BENEFICIOS = [
  { icon: Store, titulo: 'Sua loja aberta 24h no celular', texto: 'Nome, cores e peças da sua loja num link só seu. A cliente vê preço, tamanho e cor a qualquer hora — mesmo com a loja fechada — e monta a sacola sem te chamar no Direct.', grande: true },
  { icon: MessageCircle, titulo: 'Pedido organizado, sem bagunça', texto: 'A sacola vira mensagem pronta no seu WhatsApp, com peça, tamanho, cor e total escritos. Acaba o vai e volta de pergunta que faz a cliente desistir.', grande: false },
  { icon: Stamp, titulo: 'Cliente voltando, sem papelzinho', texto: 'Cartão fidelidade digital: selos a cada compra, prêmio na última — e o cartão avisa a cliente quando ela está a poucos metros da sua loja.', grande: false },
  { icon: MapPin, titulo: 'Imagem de loja profissional', texto: 'Quem abre sua vitrine enxerga uma loja organizada e confiável, feita aqui em Contagem/MG para o comércio de bairro.', grande: false },
];


import { useEffect, useRef } from 'react';
import type { MouseEvent } from 'react';

/* Entrada ao rolar (fade + subida escalonada) + tilt/glow seguindo o mouse */
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current; if (!root) return;
    const els = Array.from(root.querySelectorAll<HTMLElement>('.reveal'));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      els.forEach((e) => e.classList.add('reveal-in')); return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('reveal-in'); io.unobserve(en.target); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return ref;
}
function tilt(e: MouseEvent<HTMLElement>) {
  const el = e.currentTarget; const r = el.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  el.style.setProperty('--mx', `${x * 100}%`); el.style.setProperty('--my', `${y * 100}%`);
  if (window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
    el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 5}deg) rotateY(${(x - 0.5) * 5}deg) translateY(-4px)`;
  }
}
function untilt(e: MouseEvent<HTMLElement>) { e.currentTarget.style.transform = ''; }

export function IntroPortfolio() {
  const rootRef = useReveal();
  return (
    <div ref={rootRef} className="intro-root min-h-svh bg-[#070708] text-[#f5f5f4] overflow-x-clip">
      {/* HERO cinematográfico */}
      <header className="relative px-5 pt-14 pb-10 sm:px-8 overflow-hidden">
        <div className="intro-glow" aria-hidden />
        <div className="relative mx-auto max-w-[980px]">
          <p className="animate-editorial-rise inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold tracking-[0.22em] uppercase">
            <Sparkles size={13} className="text-[#ff7a1a]" /> Layon Dev · Contagem/MG
          </p>
          <h1 className="font-display uppercase leading-[0.92] mt-6 text-[17vw] sm:text-[104px]">
            <span className="block animate-editorial-rise">Ela passou</span>
            <span className="block texto-contorno animate-editorial-rise animate-editorial-delay-1">na frente</span>
            <span className="block intro-gradiente animate-editorial-rise animate-editorial-delay-2">e nem lembrou</span>
          </h1>
          <p className="mt-6 max-w-[560px] text-[16px] leading-[1.65] text-[#b9b9b4]">
            Sua cliente passa na frente da loja, compra uma vez e some. No celular dela,
            quem aparece é o concorrente — a um toque de distância. A Layon Dev monta a
            vitrine da sua loja com nome e cores dela, pedido pronto no seu WhatsApp e
            cartão fidelidade que chama a cliente de volta quando ela está perto.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a href={CHECKOUT_KIWIFY} target="_blank" rel="noreferrer" className="intro-cta inline-flex items-center gap-2 rounded-full px-6 py-3.5 text-[14px] font-extrabold uppercase tracking-wide text-black">
              Garantir a minha por R$ 100 <ArrowRight size={17} />
            </a>
            <a href="#demonstracoes" className="inline-flex items-center gap-2 rounded-full border border-white/25 px-6 py-3.5 text-[14px] font-extrabold uppercase tracking-wide text-white">
              Ver demonstrações
            </a>
            <p className="inline-flex items-center gap-2 text-[14px] font-bold">
              <BadgePercent size={18} className="text-[#ff7a1a]" />
              Primeiros 30: <span className="intro-preco whitespace-nowrap">R$ 100</span> <span className="whitespace-nowrap">único, sem mensalidade</span>
            </p>
          </div>
          <p className="mt-4 text-[12px] text-[#8d8d88]">Páginas abaixo são demonstrações: nome, cores e produtos de exemplo, trocados pelos da sua loja.</p>
        </div>
      </header>

      {/* MARQUEE */}
      <div className="border-y border-white/10 bg-white/[0.03] py-3 overflow-hidden" aria-hidden>
        <div className="anuncio-track font-display uppercase text-[15px] tracking-[0.14em] text-[#d8d8d3]">
          {[0, 1].map((n) => (
            <span key={n} className="flex shrink-0">
              {['Loja aberta 24h no celular', 'Pedido organizado no WhatsApp', 'Cliente voltando', 'Aviso de proximidade', 'Primeiros 30 sem mensalidade'].map((t) => (
                <span key={t} className="mx-5 flex items-center gap-5">{t}<span className="text-[#ff7a1a]">✦</span></span>
              ))}
            </span>
          ))}
        </div>
      </div>


      {/* FULL BANNER de campanha */}
      <a href={CHECKOUT_KIWIFY} target="_blank" rel="noreferrer" className="fullbanner group relative block overflow-hidden" aria-label="Primeiros 30 clientes: Vitrine + Cartão Fidelidade por R$ 100 único, sem mensalidade — garantir no checkout">
        <div className="fullbanner-bg" aria-hidden />
        <div className="relative px-5 sm:px-8 pt-9 pb-7 text-center">
          <span className="fullbanner-selo">Só para os primeiros 30</span>
          <p className="font-display uppercase leading-[0.92] mt-4 text-[13.5vw] sm:text-[84px]">Sem mensalidade<br /><span className="fullbanner-contorno">para os primeiros 30</span></p>
          <p className="mt-4 text-[16px] sm:text-[19px] font-bold">Vitrine + Cartão Fidelidade por <span className="fullbanner-preco">R$ 100</span> — pagamento único</p>
          <p className="mt-2 text-[14px] font-semibold opacity-95">Depois dos 30 primeiros, entra mensalidade de R$ 29,90/mês. Quem entra agora, não paga.</p>
          <p className="mt-2 text-[13px] font-extrabold uppercase tracking-[0.18em] opacity-90">Toque para garantir a sua por R$ 100 <ArrowRight size={15} className="inline transition-transform group-hover:translate-x-1" /></p>
        </div>
        <div className="fullbanner-fileiras" aria-hidden>
          <div className="fullbanner-track">
            {[0,1].map((n)=>(<span key={n} className="flex shrink-0">{LOJAS.map((l)=>l.nome).map((t)=>(<span key={t} className="fullbanner-chip">{t}</span>))}</span>))}
          </div>
          <div className="fullbanner-track fullbanner-track-rev">
            {[0,1].map((n)=>(<span key={n} className="flex shrink-0">{['Cliente voltando','Pedido organizado','Loja aberta 24h','Nome e cores da sua loja','Primeiros 30 sem mensalidade'].map((t)=>(<span key={t} className="fullbanner-chip fullbanner-chip-alt">{t}</span>))}</span>))}
          </div>
        </div>
      </a>

      {/* BENTO de benefícios */}
      <section className="px-5 sm:px-8 py-12">
        <div className="mx-auto max-w-[980px]">
          <p className="text-[12px] font-bold tracking-[0.22em] uppercase text-[#8d8d88]">O que muda para a sua loja</p>
          <h2 className="font-display uppercase text-[34px] sm:text-[46px] leading-none mt-3">Hoje ela some.<br />Com o sistema, ela volta.</h2>
        </div>
        <div className="mx-auto max-w-[980px] grid grid-cols-1 sm:grid-cols-3 gap-4 mt-8">
          {BENEFICIOS.map(({ icon: Icon, titulo, texto, grande }, i) => (
            <article key={titulo} onMouseMove={tilt} onMouseLeave={untilt} style={{ transitionDelay: `${i * 70}ms` }} className={`reveal intro-card card-anim rounded-3xl border border-white/10 bg-white/[0.04] p-6 ${grande ? 'sm:col-span-2' : ''}`}>
              <Icon size={26} className="text-[#ff7a1a]" />
              <h2 className="font-display uppercase text-[22px] mt-4 leading-tight">{titulo}</h2>
              <p className="text-[14px] leading-[1.65] text-[#b9b9b4] mt-2">{texto}</p>
            </article>
          ))}
          <article onMouseMove={tilt} onMouseLeave={untilt} className="reveal intro-card card-anim intro-card-preco rounded-3xl p-6 text-black">
            <ShoppingBag size={26} />
            <h2 className="font-display uppercase text-[22px] mt-4 leading-tight">Sistema completo, montado para você</h2>
            <p className="text-[14px] leading-[1.65] mt-2 font-medium">Vitrine + cartão fidelidade prontos com a cara da sua loja, sem você precisar entender de tecnologia. Para os primeiros 30: <strong>R$ 100 uma única vez, sem mensalidade</strong>. Depois dos 30, entra mensalidade de R$ 29,90/mês.</p>
            <a href={CHECKOUT_KIWIFY} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-full bg-black px-5 py-3 text-[13px] font-extrabold uppercase tracking-wide text-white">
              Garantir por R$ 100 <ArrowRight size={15} />
            </a>
          </article>
        </div>
      </section>

      {/* GRADE de demonstrações */}
      <section id="demonstracoes" className="px-5 sm:px-8 pb-14">
        <div className="mx-auto max-w-[980px]">
          <p className="text-[12px] font-bold tracking-[0.22em] uppercase text-[#8d8d88]">Portfólio · demonstrações ao vivo</p>
          <h2 className="font-display uppercase text-[38px] sm:text-[52px] leading-none mt-3">Veja como ficaria<br />a sua loja</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-8">
            {LOJAS.map((loja, i) => (
              <a key={loja.slug} href={`/${loja.slug}`} onMouseMove={tilt} onMouseLeave={untilt} className="reveal intro-loja card-anim group relative block overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] p-6"
                 style={{ ['--loja-cor' as string]: loja.tema?.accent ?? '#ff7a1a', transitionDelay: `${(i % 4) * 70}ms` }}>
                <span className="intro-loja-barra" aria-hidden /><span className="card-brilho" aria-hidden /><span className="card-glow" aria-hidden />
                <p className="font-display uppercase text-[26px] leading-tight">{loja.nome}</p>
                <p className="text-[12px] uppercase tracking-[0.16em] text-[#8d8d88] mt-1">{loja.cidade} · demonstração</p>
                <p className="text-[14px] leading-[1.6] text-[#b9b9b4] mt-3">{loja.descricao}</p>
                <p className="mt-5 inline-flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-wide">
                  Abrir a vitrine <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
                </p>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section className="px-5 sm:px-8 pb-16">
        <div className="intro-cta-final relative mx-auto max-w-[980px] overflow-hidden rounded-[32px] px-6 py-12 text-center">
          <h2 className="font-display uppercase text-[40px] sm:text-[60px] leading-[0.95]">Garanta a sua<br />entre os 30</h2>
          <p className="mt-4 text-[15px] text-white/85">Os primeiros 30 pagam só <strong>R$ 100 uma única vez, sem mensalidade</strong>. Depois dos 30, entra mensalidade de R$ 29,90/mês. Comente <strong>LOJA</strong> no Instagram ou chame no Direct do <strong>@layon.dev</strong>.</p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <a href={CHECKOUT_KIWIFY} target="_blank" rel="noreferrer"
               className="inline-flex items-center gap-2 rounded-full bg-black px-7 py-3.5 text-[14px] font-extrabold uppercase tracking-wide text-white">
              Garantir entre os 30 — R$ 100 <ArrowRight size={17} />
            </a>
            <a href="https://www.instagram.com/layon.dev" target="_blank" rel="noreferrer"
               className="inline-flex items-center gap-2 rounded-full border border-white/40 px-7 py-3.5 text-[14px] font-extrabold uppercase tracking-wide text-white">
              <MessageCircle size={17} /> Chamar no Direct
            </a>
          </div>
        </div>
        <p className="mx-auto max-w-[980px] mt-8 text-center text-[12px] text-[#8d8d88]">
          Layon Dev · Contagem/MG · Demonstrações com dados de exemplo — a sua loja entra com nome, cores e peças reais.
        </p>
      </section>
    </div>
  );
}
