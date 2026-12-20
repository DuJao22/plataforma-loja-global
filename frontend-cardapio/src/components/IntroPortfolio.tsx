import { ArrowRight, BadgePercent, Flame, MapPin, MessageCircle, Sparkles, Stamp, UtensilsCrossed } from 'lucide-react';
import { RESTAURANTES } from '../data/cardapio';

/* Intro/portfólio Layon Dev — técnicas adaptadas de componentes 21st.dev
   pesquisados em 2026-12-20 (hero cinematográfico #11494, bento #622,
   marquee #27531, CTA #19355; código barrado pela cota gratuita do dia)
   + códigos já baixados #43000/#46635. Implementação própria. */

const CHECKOUT_KIWIFY = 'https://pay.kiwify.com.br/v9oeSLZ'; // Loja Digital + Cartão Fidelidade — R$ 100 único (primeiros 30 sem mensalidade)

const BENEFICIOS = [
  { icon: UtensilsCrossed, titulo: 'Sua hamburgueria aberta 24h no celular', texto: 'Nome, cores e lanches da sua casa num link só seu. O cliente vê o cardápio a qualquer hora, monta o pedido com adicionais e carrinho — sem depender de foto solta no Instagram.', grande: true },
  { icon: MessageCircle, titulo: 'Pedido organizado, sem bagunça', texto: 'O pedido cai montado no seu WhatsApp: item, adicional, entrega ou retirada. Acaba a troca de dez mensagens que faz o cliente desistir e pedir no concorrente.', grande: false },
  { icon: Stamp, titulo: 'Cliente voltando, sem papelzinho', texto: 'Cartão fidelidade digital: selos a cada visita, prêmio na última — e o cartão avisa o cliente quando ele está a poucos metros da sua hamburgueria.', grande: false },
  { icon: MapPin, titulo: 'Imagem de casa profissional', texto: 'Quem abre seu cardápio enxerga uma hamburgueria organizada e confiável, feita aqui em Contagem/MG para o comércio de bairro.', grande: false },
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
    <div ref={rootRef} className="intro-root min-h-svh bg-[#120d0b] text-[#faf6f0] overflow-x-clip">
      <header className="relative px-5 pt-14 pb-10 sm:px-8 overflow-hidden">
        <div className="intro-glow" aria-hidden />
        <div className="relative mx-auto max-w-[980px]">
          <p className="intro-rise inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold tracking-[0.22em] uppercase">
            <Sparkles size={13} className="text-[#ffb25e]" /> Layon Dev · Contagem/MG
          </p>
          <h1 className="font-display leading-[0.98] mt-6 text-[12.5vw] sm:text-[92px] font-semibold">
            <span className="block intro-rise">Ele passou</span>
            <span className="block intro-contorno intro-rise intro-delay-1">na frente</span>
            <span className="block intro-gradiente intro-rise intro-delay-2">e nem lembrou</span>
          </h1>
          <p className="mt-6 max-w-[560px] text-[16px] leading-[1.65] text-[#cfc4b8]">
            Seu cliente passa na frente, pede uma vez e some. Na hora da fome, quem
            aparece no celular dele é o concorrente — a um toque de distância. A Layon
            Dev monta o cardápio da sua hamburgueria com nome e cores dela, pedido pronto
            no seu WhatsApp e cartão fidelidade que chama o cliente de volta.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a href={CHECKOUT_KIWIFY} target="_blank" rel="noreferrer" className="intro-cta inline-flex items-center gap-2 rounded-full px-6 py-3.5 text-[14px] font-extrabold uppercase tracking-wide text-black">
              Garantir a minha por R$ 100 <ArrowRight size={17} />
            </a>
            <a href="#demonstracoes" className="inline-flex items-center gap-2 rounded-full border border-white/25 px-6 py-3.5 text-[14px] font-extrabold uppercase tracking-wide text-white">
              Ver demonstrações
            </a>
            <p className="inline-flex items-center gap-2 text-[14px] font-bold">
              <BadgePercent size={18} className="text-[#ffb25e]" />
              Primeiros 30: <span className="intro-preco whitespace-nowrap">R$ 100</span> <span className="whitespace-nowrap">único, sem mensalidade</span>
            </p>
          </div>
          <p className="mt-4 text-[12px] text-[#a79a8c]">Páginas abaixo são demonstrações: nome, cores e cardápio de exemplo, trocados pelos da sua hamburgueria.</p>
        </div>
      </header>

      <div className="border-y border-white/10 bg-white/[0.03] py-3 overflow-hidden" aria-hidden>
        <div className="intro-marquee-track text-[14px] font-extrabold uppercase tracking-[0.16em] text-[#e8ded2]">
          {[0, 1].map((n) => (
            <span key={n} className="flex shrink-0">
              {['Aberta 24h no celular', 'Pedido organizado no WhatsApp', 'Cliente voltando', 'Aviso de proximidade', 'Primeiros 30 sem mensalidade'].map((t) => (
                <span key={t} className="mx-5 flex items-center gap-5">{t}<Flame size={14} className="text-[#ff7a1a]" /></span>
              ))}
            </span>
          ))}
        </div>
      </div>


      {/* FULL BANNER de campanha */}
      <a href={CHECKOUT_KIWIFY} target="_blank" rel="noreferrer" className="fullbanner group relative block overflow-hidden" aria-label="Primeiros 30 clientes: Cardápio + Cartão Fidelidade por R$ 100 único, sem mensalidade — garantir no checkout">
        <div className="fullbanner-bg" aria-hidden />
        <div className="relative px-5 sm:px-8 pt-9 pb-7 text-center">
          <span className="fullbanner-selo">Só para os primeiros 30</span>
          <p className="font-display uppercase leading-[0.92] mt-4 text-[11vw] sm:text-[76px]">Sem mensalidade<br /><span className="fullbanner-contorno">para os primeiros 30</span></p>
          <p className="mt-4 text-[16px] sm:text-[19px] font-bold">Cardápio + Cartão Fidelidade por <span className="fullbanner-preco">R$ 100</span> — pagamento único</p>
          <p className="mt-2 text-[14px] font-semibold opacity-95">Depois dos 30 primeiros, entra mensalidade de R$ 29,90/mês. Quem entra agora, não paga.</p>
          <p className="mt-2 text-[13px] font-extrabold uppercase tracking-[0.18em] opacity-90">Toque para garantir a sua por R$ 100 <ArrowRight size={15} className="inline transition-transform group-hover:translate-x-1" /></p>
        </div>
        <div className="fullbanner-fileiras" aria-hidden>
          <div className="fullbanner-track">
            {[0,1].map((n)=>(<span key={n} className="flex shrink-0">{RESTAURANTES.map((r)=>r.nome).map((t)=>(<span key={t} className="fullbanner-chip">{t}</span>))}</span>))}
          </div>
          <div className="fullbanner-track fullbanner-track-rev">
            {[0,1].map((n)=>(<span key={n} className="flex shrink-0">{['Cliente voltando','Pedido organizado','Aberta 24h no celular','Nome e cores da sua casa','Primeiros 30 sem mensalidade'].map((t)=>(<span key={t} className="fullbanner-chip fullbanner-chip-alt">{t}</span>))}</span>))}
          </div>
        </div>
      </a>

      <section className="px-5 sm:px-8 py-12">
        <div className="mx-auto max-w-[980px]">
          <p className="text-[12px] font-bold tracking-[0.22em] uppercase text-[#a79a8c]">O que muda para a sua hamburgueria</p>
          <h2 className="font-display text-[34px] sm:text-[46px] leading-[1.02] mt-3">Hoje ele some.<br />Com o sistema, ele volta.</h2>
        </div>
        <div className="mx-auto max-w-[980px] grid grid-cols-1 sm:grid-cols-3 gap-4 mt-8">
          {BENEFICIOS.map(({ icon: Icon, titulo, texto, grande }, i) => (
            <article key={titulo} onMouseMove={tilt} onMouseLeave={untilt} style={{ transitionDelay: `${i * 70}ms` }} className={`reveal intro-card card-anim rounded-3xl border border-white/10 bg-white/[0.04] p-6 ${grande ? 'sm:col-span-2' : ''}`}>
              <Icon size={26} className="text-[#ffb25e]" />
              <h2 className="font-display text-[24px] mt-4 leading-tight">{titulo}</h2>
              <p className="text-[14px] leading-[1.65] text-[#cfc4b8] mt-2">{texto}</p>
            </article>
          ))}
          <article onMouseMove={tilt} onMouseLeave={untilt} className="reveal intro-card card-anim intro-card-preco rounded-3xl p-6 text-black">
            <Flame size={26} />
            <h2 className="font-display text-[24px] mt-4 leading-tight">Sistema completo, montado para você</h2>
            <p className="text-[14px] leading-[1.65] mt-2 font-medium">Cardápio + cartão fidelidade prontos com a cara da sua casa, sem você precisar entender de tecnologia. Para os primeiros 30: <strong>R$ 100 uma única vez, sem mensalidade</strong>. Depois dos 30, entra mensalidade de R$ 29,90/mês.</p>
            <a href={CHECKOUT_KIWIFY} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-full bg-black px-5 py-3 text-[13px] font-extrabold uppercase tracking-wide text-white">
              Garantir por R$ 100 <ArrowRight size={15} />
            </a>
          </article>
        </div>
      </section>

      <section id="demonstracoes" className="px-5 sm:px-8 pb-14">
        <div className="mx-auto max-w-[980px]">
          <p className="text-[12px] font-bold tracking-[0.22em] uppercase text-[#a79a8c]">Portfólio · demonstrações ao vivo</p>
          <h2 className="font-display text-[38px] sm:text-[52px] leading-[1.02] mt-3">Veja como ficaria<br />a sua hamburgueria</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-8">
            {RESTAURANTES.map((r, i) => (
              <a key={r.slug} href={`/${r.slug}`} onMouseMove={tilt} onMouseLeave={untilt} className="reveal intro-loja card-anim group relative block overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] p-6"
                 style={{ ['--loja-cor' as string]: r.tema?.accent ?? '#ff7a1a', transitionDelay: `${(i % 4) * 70}ms` }}>
                <span className="intro-loja-barra" aria-hidden /><span className="card-brilho" aria-hidden /><span className="card-glow" aria-hidden />
                <p className="font-display text-[27px] leading-tight">{r.nome}</p>
                <p className="text-[12px] uppercase tracking-[0.16em] text-[#a79a8c] mt-1">{r.cidade} · demonstração</p>
                <p className="text-[14px] leading-[1.6] text-[#cfc4b8] mt-3">{r.descricao}</p>
                <p className="mt-5 inline-flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-wide">
                  Abrir o cardápio <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
                </p>
              </a>
            ))}
          </div>
        </div>
      </section>

      <section className="px-5 sm:px-8 pb-16">
        <div className="intro-cta-final relative mx-auto max-w-[980px] overflow-hidden rounded-[32px] px-6 py-12 text-center">
          <h2 className="font-display text-[40px] sm:text-[58px] leading-[1.0]">Garanta a sua<br />entre os 30</h2>
          <p className="mt-4 text-[15px] text-white/90">Os primeiros 30 pagam só <strong>R$ 100 uma única vez, sem mensalidade</strong>. Depois dos 30, entra mensalidade de R$ 29,90/mês. Comente <strong>BURGER</strong> no Instagram ou chame no Direct do <strong>@layon.dev</strong>.</p>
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
        <p className="mx-auto max-w-[980px] mt-8 text-center text-[12px] text-[#a79a8c]">
          Layon Dev · Contagem/MG · Demonstrações com dados de exemplo — a sua hamburgueria entra com nome, cores e cardápio reais.
        </p>
      </section>
    </div>
  );
}
