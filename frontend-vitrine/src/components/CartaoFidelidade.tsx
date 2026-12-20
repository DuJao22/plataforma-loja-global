import { useEffect, useState } from 'react';
import { ArrowLeft, BadgeCheck, Gift, Smartphone, Stamp, Wallet } from 'lucide-react';

// Trocar pela URL do Render no deploy (ex.: https://layon-fidelidade-api.onrender.com)
const FIDELIDADE_API =
  (import.meta as any).env?.VITE_FIDELIDADE_API ?? 'https://layon-fidelidade-api.onrender.com';

interface Cartao {
  codigo: string;
  loja_nome: string;
  nome: string;
  selos: number;
  meta: number;
  premio: string;
  premio_disponivel: boolean;
}

export function CartaoFidelidade({ slug, nomeLoja, corPasse, demonstrativa = true, premio, meta }: { slug: string; nomeLoja: string; corPasse?: string; demonstrativa?: boolean; premio?: string; meta?: number }) {
  const storageKey = `fidelidade-cartao-${slug}`;
  const [cartao, setCartao] = useState<Cartao | null>(null);
  const [nome, setNome] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [promptInstalar, setPromptInstalar] = useState<any>(null);
  const [instalado, setInstalado] = useState(false);

  useEffect(() => {
    document.title = `Cartão fidelidade — ${nomeLoja}`;
    localStorage.setItem('fidelidade-ultimo-cartao', slug);
    if ((import.meta as any).env?.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    setInstalado(window.matchMedia('(display-mode: standalone)').matches);
    const aoPoderInstalar = (e: any) => { e.preventDefault(); setPromptInstalar(e); };
    const aoInstalar = () => { setInstalado(true); setPromptInstalar(null); setAviso('Pronto! Seu cartão ficou na tela inicial.'); };
    window.addEventListener('beforeinstallprompt', aoPoderInstalar);
    window.addEventListener('appinstalled', aoInstalar);
    return () => {
      window.removeEventListener('beforeinstallprompt', aoPoderInstalar);
      window.removeEventListener('appinstalled', aoInstalar);
    };
  }, [slug]);

  useEffect(() => {
    const codigo = localStorage.getItem(storageKey);
    if (!codigo) return;
    fetch(`${FIDELIDADE_API}/api/cartoes/${codigo}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setCartao(d))
      .catch(() => setErro('Não consegui carregar seu cartão agora. Tente de novo.'));
  }, [slug]);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setCarregando(true);
    setErro(null);
    try {
      const r = await fetch(`${FIDELIDADE_API}/api/cartoes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loja_slug: slug,
          loja_nome: nomeLoja,
          nome: nome.trim(),
          whatsapp: whatsapp.replace(/\D/g, ''),
          meta: meta ?? 8,
          premio: premio ?? 'Prêmio da loja na 8ª compra',
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro ?? 'Erro ao criar o cartão');
      localStorage.setItem(storageKey, d.codigo);
      setCartao(d);
    } catch (err: any) {
      setErro(err.message ?? 'Erro ao criar o cartão');
    } finally {
      setCarregando(false);
    }
  }

  async function adicionarTelaInicial() {
    if (instalado) { setAviso('Seu cartão já está na tela inicial deste celular.'); return; }
    if (promptInstalar) {
      promptInstalar.prompt();
      const escolha = await promptInstalar.userChoice.catch(() => null);
      if (escolha?.outcome === 'accepted') setInstalado(true);
      setPromptInstalar(null);
      return;
    }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    setAviso(ios
      ? 'No iPhone: toque em Compartilhar e depois em "Adicionar à Tela de Início".'
      : 'No menu do navegador (⋮), toque em "Adicionar à tela inicial" / "Instalar app".');
  }

  async function adicionarGoogleWallet() {
    if (!cartao) return;
    try {
      const r = await fetch(`${FIDELIDADE_API}/api/cartoes/${cartao.codigo}/wallet/google`);
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.save_url) { window.location.href = d.save_url; return; }
      setAviso('Google Wallet em ativação. Por enquanto, adicione o cartão à tela inicial.');
    } catch {
      setAviso('Não consegui verificar agora. Seu cartão segue valendo pelo QR.');
    }
  }

  return (
    <div className="min-h-svh bg-canvas text-ink px-4 py-8">
      <div className="mx-auto max-w-[430px]">
        <a href={`/${slug}`} className="inline-flex items-center gap-2 text-[13px] font-semibold text-ink-muted">
          <ArrowLeft size={16} /> Voltar para a loja
        </a>
        <h1 className="font-display text-3xl uppercase mt-5">Cartão fidelidade</h1>
        <p className="text-[14px] text-ink-muted mt-2 leading-[1.6]">
          Junte selos a cada compra na {nomeLoja} e ganhe o prêmio na última.
          Sem baixar aplicativo: seu cartão fica aqui e o QR é seu código na loja.
        </p>

        {demonstrativa && (
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-accent/40 bg-surface/70 px-4 py-3.5" role="note" aria-label="Aviso de demonstração">
          <span className="mt-0.5 shrink-0 rounded-full bg-accent px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-on-accent">Demonstração</span>
          <p className="text-[13px] leading-[1.55] text-ink-muted">
            Esta é uma conta de demonstração montada pela Layon Dev para você ver como ficaria a sua.
            Nome, cores, selos e prêmio são de exemplo e serão trocados pelos da sua loja.
          </p>
        </div>
        )}
        {!demonstrativa && premio && (
          <p className="mt-5 rounded-2xl border border-accent/40 bg-surface/70 px-4 py-3.5 text-[13px] leading-[1.55] text-ink-muted">
            Prêmio ao completar {meta ?? 8} selos: <strong className="text-ink">{premio}</strong>
          </p>
        )}

        {!cartao ? (
          <form onSubmit={criar} className="mt-8 space-y-4">
            <label className="block">
              <span className="text-[12px] font-semibold tracking-[0.14em] uppercase text-ink-muted">Seu nome</span>
              <input
                required value={nome} onChange={(e) => setNome(e.target.value)}
                placeholder="Como a loja te chama?"
                className="mt-2 w-full rounded-full border border-line bg-surface px-5 py-3.5 text-[15px] outline-none focus:border-accent"
              />
            </label>
            <label className="block">
              <span className="text-[12px] font-semibold tracking-[0.14em] uppercase text-ink-muted">Seu WhatsApp</span>
              <input
                required inputMode="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="(31) 99999-9999"
                className="mt-2 w-full rounded-full border border-line bg-surface px-5 py-3.5 text-[15px] outline-none focus:border-accent"
              />
            </label>
            {erro && <p className="text-[13px] text-red-400">{erro}</p>}
            <button
              disabled={carregando}
              className="w-full rounded-full bg-accent text-on-accent font-bold uppercase tracking-wide py-4 disabled:opacity-60"
            >
              {carregando ? 'Criando…' : 'Entrar pro clube'}
            </button>
          </form>
        ) : (
          <>
            <div
              className="mt-8 rounded-[28px] p-6 text-white shadow-2xl"
              style={{ background: `linear-gradient(135deg, ${corPasse ?? 'var(--color-accent)'}, #111 140%)` }}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-display text-2xl uppercase leading-none">{cartao.loja_nome}</p>
                  <p className="text-[11px] font-semibold tracking-[0.22em] uppercase opacity-80 mt-2">Clube fidelidade <span className="ml-1 rounded-full border border-white/60 px-2 py-0.5 text-[9px] font-black tracking-[0.14em]">Demo</span></p>
                </div>
                <Stamp size={26} />
              </div>
              <div className="flex flex-wrap gap-2.5 mt-7">
                {Array.from({ length: cartao.meta }).map((_, i) => (
                  <span
                    key={i}
                    className={`grid size-10 place-items-center rounded-full border-2 text-[13px] font-black ${
                      i < cartao.selos ? 'bg-white text-black border-white' : 'border-white/50 text-white/70'
                    }`}
                  >
                    {i < cartao.selos ? <BadgeCheck size={18} /> : i + 1}
                  </span>
                ))}
              </div>
              <p className="mt-6 text-[13px] font-semibold">
                {cartao.premio_disponivel
                  ? '🎉 Prêmio liberado! Mostre este cartão na loja.'
                  : `${cartao.selos}/${cartao.meta} selos · faltam ${cartao.meta - cartao.selos}`}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-[13px] opacity-90">
                <Gift size={15} /> {cartao.premio}
              </p>
              <div className="mt-6 flex items-end justify-between gap-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.18em] opacity-80">Cliente</p>
                  <p className="font-bold">{cartao.nome}</p>
                  <p className="text-[12px] opacity-80 mt-1">{cartao.codigo}</p>
                </div>
                <img
                  src={`${FIDELIDADE_API}/api/cartoes/${cartao.codigo}/qr.png`}
                  alt={`QR do cartão ${cartao.codigo}`}
                  className="size-20 rounded-xl bg-white p-1.5"
                />
              </div>
            </div>

                        <button
              onClick={adicionarTelaInicial}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-accent py-4 font-bold uppercase tracking-wide text-[14px] text-[var(--color-on-accent,#fff)]"
            >
              <Smartphone size={18} /> {instalado ? 'Cartão na tela inicial ✓' : 'Adicionar à tela inicial'}
            </button>
            <button
              onClick={adicionarGoogleWallet}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-line bg-surface py-4 font-bold uppercase tracking-wide text-[14px]"
            >
              <Wallet size={18} /> Adicionar ao Google Wallet
            </button>
            {aviso && (
              <p className="mt-4 text-center text-[13px] leading-[1.6] text-ink-muted">{aviso}</p>
            )}
<p className="mt-5 text-center text-[12px] text-ink-subtle">
              Na loja, mostre o QR para carimbar sua compra.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
