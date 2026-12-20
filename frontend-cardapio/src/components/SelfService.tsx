/**
 * SELF-SERVICE LAYON DEV — ativação da loja pelo lojista + painel de edição.
 * Mesmo arquivo nos dois apps (vitrine/cardápio); só NICHO_PADRAO muda.
 * Rotas: /ativar/<token> (link de uso único pós-compra) e /painel.
 * Backend: fidelidade-api/selfservice.py (contrato em plano-checkout-kiwify.md).
 */
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  Instagram,
  Lock,
  LogOut,
  MessageCircle,
  Palette,
  Plus,
  Shirt,
  Store,
  Trash2,
} from 'lucide-react';

export const FIDELIDADE_API: string =
  (import.meta as any).env?.VITE_FIDELIDADE_API ?? 'https://layon-fidelidade-api.onrender.com';

export type Nicho = 'roupa' | 'hamburgueria';
/** Nicho deste app (vitrine = roupa; cardápio = hamburgueria). */
export const NICHO_PADRAO: Nicho = 'hamburgueria';

export const DOMINIO_POR_NICHO: Record<Nicho, string> = {
  roupa: 'https://layon-vitrine-roupas-demo.vercel.app',
  hamburgueria: 'https://layon-cardapio-digital-demo.vercel.app',
};

export interface ProdutoApi {
  id?: number;
  nome: string;
  preco: number;
  preco_antigo?: number | null;
  categoria: string;
  descricao: string;
  imagem_url: string;
  tamanhos: string[];
  cores: string[];
}

export interface LojaDinamica {
  slug: string;
  nicho: Nicho;
  nome: string;
  cidade: string;
  cor: string;
  cor_accent: string;
  cor_canvas: string;
  whatsapp: string;
  instagram: string;
  premio: string;
  meta: number;
  meta_selos: number;
  produtos: ProdutoApi[];
  urls?: { loja: string; cartao: string; painel: string };
}

export class ErroApi extends Error {
  status: number;
  campo?: string;
  constructor(mensagem: string, status: number, campo?: string) {
    super(mensagem);
    this.status = status;
    this.campo = campo;
  }
}

export async function apiJson(caminho: string, init?: RequestInit): Promise<any> {
  let resposta: Response;
  try {
    resposta = await fetch(`${FIDELIDADE_API}${caminho}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ErroApi(
      'Sem conexão com o servidor agora. Confira sua internet e tente de novo (o servidor pode levar alguns segundos para acordar).',
      0,
    );
  }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new ErroApi(dados?.erro ?? 'Algo deu errado no servidor. Tente de novo.', resposta.status, dados?.campo);
  }
  return dados;
}

/** Busca a loja dinâmica pública. 404 = slug inexistente/desativado. */
export async function buscarLojaDinamica(slug: string): Promise<LojaDinamica> {
  const dados = await apiJson(`/api/lojas-dinamicas/${encodeURIComponent(slug)}`);
  return (dados.loja ?? dados) as LojaDinamica;
}

// ---------------------------------------------------------------------------
// utilidades de formulário
// ---------------------------------------------------------------------------

export function slugify(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

function parsePreco(texto: string): number | null {
  const limpo = texto.trim().replace(/R\$/gi, '').trim();
  if (!limpo) return null;
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo;
  const valor = Number(normalizado);
  return Number.isFinite(valor) ? valor : null;
}

function formatarPrecoInput(valor: number): string {
  return valor.toFixed(2).replace('.', ',');
}

function textoContraste(hex: string): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return '#ffffff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.55 ? '#0a0a0a' : '#ffffff';
}

const SLUG_RE = /^[a-z0-9-]{3,40}$/;
const COR_RE = /^#[0-9a-fA-F]{6}$/;
const INSTAGRAM_RE = /^[A-Za-z0-9._]{1,30}$/;

function validarSlug(slug: string): string | null {
  if (!SLUG_RE.test(slug)) return 'Use 3 a 40 caracteres: letras minúsculas, números e hífen.';
  if (slug.startsWith('-') || slug.endsWith('-') || slug.includes('--'))
    return 'Não pode começar/terminar com hífen nem ter hífen duplo.';
  if (['ativar', 'painel', 'api', 'admin', 'login', 'cartao'].includes(slug))
    return 'Este endereço é reservado; escolha outro.';
  return null;
}

function validarWhatsapp(bruto: string): string | null {
  const digitos = bruto.replace(/\D/g, '').replace(/^0+/, '');
  const comDdi = digitos.length === 10 || digitos.length === 11 ? `55${digitos}` : digitos;
  if ((comDdi.length !== 12 && comDdi.length !== 13) || !comDdi.startsWith('55'))
    return 'Informe DDD + número, ex.: (31) 99999-9999.';
  return null;
}

interface ProdutoForm {
  nome: string;
  preco: string;
  precoAntigo: string;
  categoria: string;
  descricao: string;
  imagemUrl: string;
  tamanhos: string[];
  cores: string;
}

const produtoVazio = (nicho: Nicho): ProdutoForm => ({
  nome: '',
  preco: '',
  precoAntigo: '',
  categoria: nicho === 'roupa' ? 'Novidades' : 'Lanches',
  descricao: '',
  imagemUrl: '',
  tamanhos: ['P', 'M', 'G', 'GG'],
  cores: '',
});

function produtoApiParaForm(p: ProdutoApi): ProdutoForm {
  return {
    nome: p.nome ?? '',
    preco: p.preco != null ? formatarPrecoInput(Number(p.preco)) : '',
    precoAntigo: p.preco_antigo != null ? formatarPrecoInput(Number(p.preco_antigo)) : '',
    categoria: p.categoria ?? '',
    descricao: p.descricao ?? '',
    imagemUrl: p.imagem_url ?? '',
    tamanhos: Array.isArray(p.tamanhos) ? p.tamanhos : [],
    cores: Array.isArray(p.cores) ? p.cores.join(', ') : '',
  };
}

function validarProdutos(produtos: ProdutoForm[]): string | null {
  if (produtos.length < 1) return 'Adicione pelo menos 1 item.';
  if (produtos.length > 50) return 'Máximo de 50 itens por loja.';
  for (let i = 0; i < produtos.length; i++) {
    const p = produtos[i];
    if (!p.nome.trim()) return `Item ${i + 1}: informe o nome.`;
    const preco = parsePreco(p.preco);
    if (preco === null || preco <= 0) return `Item ${i + 1}: preço deve ser maior que zero (ex.: 49,90).`;
    if (p.precoAntigo.trim()) {
      const antigo = parsePreco(p.precoAntigo);
      if (antigo === null || antigo <= 0) return `Item ${i + 1}: preço antigo inválido.`;
    }
    if (p.imagemUrl.trim() && !/^https?:\/\/\S+$/.test(p.imagemUrl.trim()))
      return `Item ${i + 1}: link da foto deve começar com http:// ou https:// (ou deixe vazio).`;
  }
  return null;
}

function produtosParaPayload(produtos: ProdutoForm[], nicho: Nicho) {
  return produtos.map((p) => ({
    nome: p.nome.trim(),
    preco: parsePreco(p.preco),
    preco_antigo: p.precoAntigo.trim() ? parsePreco(p.precoAntigo) : null,
    categoria: p.categoria.trim() || 'Geral',
    descricao: p.descricao.trim(),
    imagem_url: p.imagemUrl.trim(),
    tamanhos: nicho === 'roupa' ? p.tamanhos : [],
    cores:
      nicho === 'roupa'
        ? p.cores.split(',').map((c) => c.trim()).filter(Boolean)
        : [],
  }));
}

// ---------------------------------------------------------------------------
// visual compartilhado (dark premium, igual nos dois apps)
// ---------------------------------------------------------------------------

const inputCls =
  'w-full rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3.5 text-[15px] text-white placeholder:text-white/35 outline-none focus:border-white/45 focus:bg-white/[0.09] transition-colors';
const labelCls = 'block text-[11px] font-extrabold uppercase tracking-[0.16em] text-white/55 mb-2';

function Campo({
  rotulo,
  erro,
  dica,
  children,
}: {
  rotulo: string;
  erro?: string | null;
  dica?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className={labelCls}>{rotulo}</span>
      {children}
      {dica && !erro && <span className="mt-1.5 block text-[12px] leading-[1.45] text-white/45">{dica}</span>}
      {erro && (
        <span role="alert" className="mt-1.5 block text-[13px] font-semibold leading-[1.45] text-red-300">
          {erro}
        </span>
      )}
    </label>
  );
}

function Shell({
  titulo,
  subtitulo,
  cor = '#D7457C',
  children,
}: {
  titulo: string;
  subtitulo?: string;
  cor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-svh overflow-x-clip bg-[#070707] text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 h-80 w-[560px] max-w-none -translate-x-1/2 rounded-full opacity-25 blur-3xl transition-colors duration-500"
        style={{ backgroundColor: cor }}
      />
      <div className="relative mx-auto w-full max-w-[560px] px-4 pb-16 pt-8 sm:pt-12">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.28em] text-white/50">
          Layon Dev <span style={{ color: cor }}>·</span> sua loja digital
        </p>
        <h1 className="mt-3 text-[clamp(1.9rem,8vw,2.7rem)] font-black uppercase leading-[0.98] tracking-tight">
          {titulo}
        </h1>
        {subtitulo && <p className="mt-3 text-[14px] leading-[1.6] text-white/65">{subtitulo}</p>}
        <div className="mt-7">{children}</div>
      </div>
    </div>
  );
}

function AvisoErro({ texto }: { texto: string }) {
  return (
    <p role="alert" className="rounded-2xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-[13px] font-semibold leading-[1.55] text-red-200">
      {texto}
    </p>
  );
}

function BotaoPrincipal({
  cor,
  onClick,
  disabled,
  children,
  type = 'button',
}: {
  cor: string;
  onClick?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full px-6 text-[14px] font-extrabold uppercase tracking-[0.05em] transition-all hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
      style={{ backgroundColor: cor, color: textoContraste(cor) }}
    >
      {children}
    </button>
  );
}

/** Prévia ao vivo do cabeçalho/botão da loja com a cor escolhida. */
function PreviewLoja({ nome, cidade, cor, nicho }: { nome: string; cidade: string; cor: string; nicho: Nicho }) {
  const contraste = textoContraste(cor);
  return (
    <div aria-label="Prévia da sua loja" className="overflow-hidden rounded-3xl border border-white/12 bg-[#101010]">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
        <div className="min-w-0">
          <p className="truncate text-[17px] font-black uppercase leading-tight tracking-tight">
            {nome.trim() || 'Nome da sua loja'}
            <span style={{ color: cor }}>.</span>
          </p>
          <p className="text-[12px] text-white/50">{cidade.trim() || 'Sua cidade'} · {nicho === 'roupa' ? 'catálogo digital' : 'cardápio digital'}</p>
        </div>
        <span
          className="shrink-0 rounded-full px-4 py-2 text-[11px] font-extrabold uppercase tracking-[0.08em]"
          style={{ backgroundColor: cor, color: contraste }}
        >
          {nicho === 'roupa' ? 'Ver peças' : 'Ver cardápio'}
        </span>
      </div>
      <div className="px-5 py-4">
        <div className="h-2.5 w-2/3 rounded-full bg-white/12" />
        <div className="mt-2 h-2.5 w-1/2 rounded-full bg-white/[0.07]" />
        <span
          className="mt-4 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-bold"
          style={{ borderColor: cor, color: cor }}
        >
          <Gift size={14} aria-hidden="true" /> Cartão fidelidade
        </span>
      </div>
    </div>
  );
}

const PALETA = [
  '#D7457C', '#C9A227', '#B32211', '#E86A17', '#F8B715', '#0E3B24',
  '#0F766E', '#30919E', '#0C3D80', '#6D28D9', '#7A1F2B', '#1A1A1A',
];

function SeletorCor({ cor, onMudar }: { cor: string; onMudar: (c: string) => void }) {
  return (
    <div>
      <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Cor principal da loja">
        {PALETA.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={cor.toLowerCase() === c.toLowerCase()}
            aria-label={`Cor ${c}`}
            onClick={() => onMudar(c)}
            className={`h-11 w-11 rounded-full border-2 transition-transform active:scale-95 ${
              cor.toLowerCase() === c.toLowerCase() ? 'scale-110 border-white' : 'border-white/20'
            }`}
            style={{ backgroundColor: c }}
          >
            {cor.toLowerCase() === c.toLowerCase() && (
              <Check size={18} className="mx-auto" style={{ color: textoContraste(c) }} aria-hidden="true" />
            )}
          </button>
        ))}
        <label
          className="relative flex h-11 w-11 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-white/35"
          aria-label="Escolher outra cor"
          title="Outra cor"
        >
          <Palette size={18} className="text-white/70" aria-hidden="true" />
          <input
            type="color"
            value={COR_RE.test(cor) ? cor : '#D7457C'}
            onChange={(e) => onMudar(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="Escolher outra cor"
          />
        </label>
      </div>
      <p className="mt-3 text-[12px] text-white/45">
        Cor escolhida: <span className="font-mono font-bold text-white/80">{cor.toUpperCase()}</span> — se ficar
        escura demais para ler no fundo preto, o sistema clareia o destaque automaticamente.
      </p>
    </div>
  );
}

const CATEGORIAS_SUGERIDAS: Record<Nicho, string[]> = {
  roupa: ['Vestidos', 'Blusas', 'Calças', 'Conjuntos', 'Novidades'],
  hamburgueria: ['Lanches', 'Entradas', 'Pratos principais', 'Pizzas', 'Bebidas', 'Sobremesas'],
};
const TAMANHOS_ROUPA = ['P', 'M', 'G', 'GG'];

function EditorProdutos({
  produtos,
  onMudar,
  nicho,
  cor,
}: {
  produtos: ProdutoForm[];
  onMudar: (p: ProdutoForm[]) => void;
  nicho: Nicho;
  cor: string;
}) {
  const atualizar = (i: number, patch: Partial<ProdutoForm>) =>
    onMudar(produtos.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const listaId = `categorias-${nicho}`;

  return (
    <div className="space-y-4">
      <datalist id={listaId}>
        {CATEGORIAS_SUGERIDAS[nicho].map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      {produtos.map((p, i) => (
        <fieldset key={i} className="rounded-3xl border border-white/12 bg-white/[0.04] p-4 sm:p-5">
          <legend className="sr-only">Item {i + 1}</legend>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-[12px] font-extrabold uppercase tracking-[0.16em] text-white/55">
              {nicho === 'roupa' ? 'Peça' : 'Item'} {i + 1}
              {p.nome.trim() && <span className="normal-case tracking-normal text-white/85"> — {p.nome.trim()}</span>}
            </p>
            {produtos.length > 1 && (
              <button
                type="button"
                onClick={() => onMudar(produtos.filter((_, j) => j !== i))}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/15 px-3.5 text-[12px] font-bold text-white/70 hover:border-red-400/60 hover:text-red-300"
                aria-label={`Remover item ${i + 1}`}
              >
                <Trash2 size={14} aria-hidden="true" /> Remover
              </button>
            )}
          </div>
          <div className="space-y-4">
            <Campo rotulo={nicho === 'roupa' ? 'Nome da peça *' : 'Nome do item *'}>
              <input
                className={inputCls}
                value={p.nome}
                maxLength={120}
                placeholder={nicho === 'roupa' ? 'Ex.: Vestido midi linho' : 'Ex.: Smash duplo da casa'}
                onChange={(e) => atualizar(i, { nome: e.target.value })}
              />
            </Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Preço (R$) *">
                <input
                  className={inputCls}
                  inputMode="decimal"
                  value={p.preco}
                  placeholder="49,90"
                  onChange={(e) => atualizar(i, { preco: e.target.value })}
                />
              </Campo>
              <Campo rotulo="Preço antigo" dica="Opcional, aparece riscado.">
                <input
                  className={inputCls}
                  inputMode="decimal"
                  value={p.precoAntigo}
                  placeholder="69,90"
                  onChange={(e) => atualizar(i, { precoAntigo: e.target.value })}
                />
              </Campo>
            </div>
            <Campo rotulo="Categoria">
              <input
                className={inputCls}
                value={p.categoria}
                list={listaId}
                maxLength={60}
                placeholder="Ex.: Novidades"
                onChange={(e) => atualizar(i, { categoria: e.target.value })}
              />
            </Campo>
            <Campo rotulo="Descrição">
              <textarea
                className={`${inputCls} min-h-[76px] resize-y`}
                value={p.descricao}
                maxLength={500}
                placeholder={nicho === 'roupa' ? 'Tecido, caimento, detalhes…' : 'Ingredientes e detalhes…'}
                onChange={(e) => atualizar(i, { descricao: e.target.value })}
              />
            </Campo>
            <Campo rotulo="Link da foto" dica="Opcional. Cole o endereço (https://…) de uma foto já publicada. Sem foto, usamos uma arte com a cor da loja.">
              <input
                className={inputCls}
                inputMode="url"
                value={p.imagemUrl}
                placeholder="https://…"
                onChange={(e) => atualizar(i, { imagemUrl: e.target.value })}
              />
            </Campo>
            {p.imagemUrl.trim() && /^https?:\/\/\S+$/.test(p.imagemUrl.trim()) && (
              <img
                src={p.imagemUrl.trim()}
                alt={`Foto de ${p.nome || 'item'}`}
                className="h-36 w-full rounded-2xl object-cover"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            )}
            {nicho === 'roupa' && (
              <>
                <div>
                  <span className={labelCls}>Tamanhos</span>
                  <div className="flex flex-wrap gap-2">
                    {TAMANHOS_ROUPA.map((t) => {
                      const ativo = p.tamanhos.includes(t);
                      return (
                        <button
                          key={t}
                          type="button"
                          aria-pressed={ativo}
                          onClick={() =>
                            atualizar(i, {
                              tamanhos: ativo ? p.tamanhos.filter((x) => x !== t) : [...p.tamanhos, t],
                            })
                          }
                          className="min-h-[44px] min-w-[52px] rounded-full border px-4 text-[13px] font-extrabold transition-colors"
                          style={
                            ativo
                              ? { backgroundColor: cor, borderColor: cor, color: textoContraste(cor) }
                              : { borderColor: 'rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.65)' }
                          }
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <Campo rotulo="Cores" dica="Separadas por vírgula. Ex.: Preto, Branco, Vinho.">
                  <input
                    className={inputCls}
                    value={p.cores}
                    placeholder="Preto, Branco"
                    onChange={(e) => atualizar(i, { cores: e.target.value })}
                  />
                </Campo>
              </>
            )}
          </div>
        </fieldset>
      ))}
      {produtos.length < 50 && (
        <button
          type="button"
          onClick={() => onMudar([...produtos, produtoVazio(nicho)])}
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full border border-dashed border-white/30 text-[13px] font-extrabold uppercase tracking-[0.06em] text-white/80 hover:border-white/60 hover:text-white"
        >
          <Plus size={17} aria-hidden="true" /> Adicionar {nicho === 'roupa' ? 'outra peça' : 'outro item'}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// telas de estado (token / loja indisponível / carregando)
// ---------------------------------------------------------------------------

export function TelaCarregandoLoja({ texto = 'Carregando sua loja…' }: { texto?: string }) {
  return (
    <Shell titulo="Um instante" subtitulo={`${texto} Se o servidor estiver acordando, pode levar alguns segundos.`}>
      <div className="flex items-center gap-3 text-white/70" role="status" aria-live="polite">
        <span className="h-3 w-3 animate-pulse rounded-full bg-white/70" aria-hidden="true" />
        <span className="text-[14px] font-semibold">Buscando…</span>
      </div>
    </Shell>
  );
}

export function LojaIndisponivel({ slug, erroRede = false }: { slug: string; erroRede?: boolean }) {
  return (
    <Shell
      titulo="Loja indisponível"
      subtitulo={
        erroRede
          ? 'Não consegui falar com o servidor agora para abrir esta loja. Confira sua internet e tente de novo em instantes.'
          : `O endereço /${slug} não está ativo no momento. A loja pode ainda não ter sido ativada ou estar temporariamente fora do ar.`
      }
    >
      <div className="space-y-3">
        {erroRede && (
          <BotaoPrincipal cor="#D7457C" onClick={() => window.location.reload()}>
            Tentar de novo
          </BotaoPrincipal>
        )}
        <a
          href="/"
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full border border-white/25 px-6 text-[14px] font-extrabold uppercase tracking-[0.05em] text-white hover:border-white/60"
        >
          <ArrowLeft size={17} aria-hidden="true" /> Voltar para o início
        </a>
        <p className="pt-2 text-center text-[13px] leading-[1.6] text-white/50">
          É o dono desta loja? Entre pelo <a className="font-bold text-white underline underline-offset-4" href="/painel">painel do lojista</a> ou
          fale com a Layon Dev no Instagram <span className="font-bold text-white/80">@layon.dev</span>.
        </p>
      </div>
    </Shell>
  );
}

type EstadoToken = 'carregando' | 'valido' | 'expirado' | 'usado' | 'invalido' | 'erro-rede';

function TelaTokenInvalido({ estado, onTentarDeNovo }: { estado: EstadoToken; onTentarDeNovo: () => void }) {
  const textos: Record<string, { titulo: string; corpo: string }> = {
    expirado: {
      titulo: 'Link expirado',
      corpo: 'Este link de ativação passou da validade (7 dias). Peça a reemissão pelo e-mail da compra ou fale com a Layon Dev no Instagram @layon.dev — sua compra continua valendo.',
    },
    usado: {
      titulo: 'Loja já ativada',
      corpo: 'Este link já foi usado e a loja já está no ar. Para editar nome, cor, produtos e prêmio, entre no painel do lojista com o slug, o e-mail da compra e a senha que você criou.',
    },
    invalido: {
      titulo: 'Link inválido',
      corpo: 'Este endereço de ativação não existe ou foi cancelado. Confira se copiou o link completo do e-mail da compra. Se continuar assim, fale com a Layon Dev no Instagram @layon.dev.',
    },
    'erro-rede': {
      titulo: 'Sem conexão',
      corpo: 'Não consegui verificar seu link agora. Confira sua internet e tente de novo — o servidor pode levar alguns segundos para acordar.',
    },
  };
  const t = textos[estado] ?? textos.invalido;
  return (
    <Shell titulo={t.titulo} subtitulo={t.corpo}>
      <div className="space-y-3">
        {estado === 'usado' && (
          <a href="/painel">
            <BotaoPrincipal cor="#D7457C">
              Entrar no painel <ArrowRight size={17} aria-hidden="true" />
            </BotaoPrincipal>
          </a>
        )}
        {estado === 'erro-rede' && (
          <BotaoPrincipal cor="#D7457C" onClick={onTentarDeNovo}>
            Tentar de novo
          </BotaoPrincipal>
        )}
        <a
          href="/"
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full border border-white/25 px-6 text-[14px] font-extrabold uppercase tracking-[0.05em] text-white hover:border-white/60"
        >
          <ArrowLeft size={17} aria-hidden="true" /> Voltar para o início
        </a>
      </div>
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// /ativar/<token> — formulário guiado em etapas
// ---------------------------------------------------------------------------

const ETAPAS = ['Sua loja', 'Cor', 'Contato', 'Itens', 'Fidelidade', 'Senha'];

export function AtivarLoja({ token }: { token: string }) {
  const [estado, setEstado] = useState<EstadoToken>('carregando');
  const [emailMascarado, setEmailMascarado] = useState<string | null>(null);
  const [expiraEm, setExpiraEm] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);

  const [etapa, setEtapa] = useState(0);
  const [nicho, setNicho] = useState<Nicho>(NICHO_PADRAO);
  const [nome, setNome] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEditado, setSlugEditado] = useState(false);
  const [cidade, setCidade] = useState('');
  const [cor, setCor] = useState('#D7457C');
  const [whatsapp, setWhatsapp] = useState('');
  const [instagram, setInstagram] = useState('');
  const [produtos, setProdutos] = useState<ProdutoForm[]>([produtoVazio(NICHO_PADRAO)]);
  const [premio, setPremio] = useState('');
  const [metaSelos, setMetaSelos] = useState('8');
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);

  const [erros, setErros] = useState<Record<string, string>>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [sucesso, setSucesso] = useState<{ slug: string; urls: { loja: string; cartao: string; painel: string } } | null>(null);

  useEffect(() => {
    document.title = 'Ativar minha loja — Layon Dev';
    let vivo = true;
    setEstado('carregando');
    apiJson(`/api/ativar/${encodeURIComponent(token)}`)
      .then((d) => {
        if (!vivo) return;
        setEmailMascarado(d.email_mascarado ?? null);
        setExpiraEm(d.expira_em ?? null);
        setEstado((d.status as EstadoToken) ?? 'invalido');
      })
      .catch(() => vivo && setEstado('erro-rede'));
    return () => {
      vivo = false;
    };
  }, [token, tentativa]);

  useEffect(() => {
    if (!slugEditado) setSlug(slugify(nome));
  }, [nome, slugEditado]);

  const hostLoja = useMemo(
    () => DOMINIO_POR_NICHO[nicho].replace('https://', ''),
    [nicho],
  );

  function validarEtapa(e: number): boolean {
    const novos: Record<string, string> = {};
    if (e === 0) {
      if (nome.trim().length < 2 || nome.trim().length > 80) novos.nome = 'Informe o nome da loja (2 a 80 caracteres).';
      const erroSlug = validarSlug(slug);
      if (erroSlug) novos.slug = erroSlug;
      if (!cidade.trim()) novos.cidade = 'Informe a cidade (ex.: Contagem/MG).';
    }
    if (e === 1 && !COR_RE.test(cor)) novos.cor = 'Escolha uma cor válida.';
    if (e === 2) {
      const erroWhats = validarWhatsapp(whatsapp);
      if (erroWhats) novos.whatsapp = erroWhats;
      const insta = instagram.trim().replace(/^@/, '');
      if (insta && !INSTAGRAM_RE.test(insta)) novos.instagram = 'Instagram inválido: só letras, números, ponto e _.';
    }
    if (e === 3) {
      const erroProdutos = validarProdutos(produtos);
      if (erroProdutos) novos.produtos = erroProdutos;
    }
    if (e === 4) {
      const meta = Number(metaSelos);
      if (!Number.isInteger(meta) || meta < 1 || meta > 30)
        novos.meta = 'A meta deve ser um número de 1 a 30 selos.';
    }
    if (e === 5) {
      if (senha.length < 8) novos.senha = 'A senha do painel deve ter pelo menos 8 caracteres.';
      else if (senha !== confirmacao) novos.confirmacao = 'As senhas não conferem.';
    }
    setErros(novos);
    return Object.keys(novos).length === 0;
  }

  function avancar() {
    setErroGeral(null);
    if (!validarEtapa(etapa)) return;
    setEtapa((e) => Math.min(ETAPAS.length - 1, e + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function concluir() {
    setErroGeral(null);
    for (let e = 0; e < ETAPAS.length; e++) {
      if (!validarEtapa(e)) {
        setEtapa(e);
        setErroGeral('Confira os campos marcados antes de publicar.');
        return;
      }
    }
    setEnviando(true);
    try {
      const dados = await apiJson(`/api/ativar/${encodeURIComponent(token)}/concluir`, {
        method: 'POST',
        body: JSON.stringify({
          nicho,
          nome: nome.trim(),
          slug,
          cidade: cidade.trim(),
          cor,
          whatsapp: whatsapp.replace(/\D/g, ''),
          instagram: instagram.trim().replace(/^@/, ''),
          premio: premio.trim(),
          meta_selos: Number(metaSelos),
          senha,
          produtos: produtosParaPayload(produtos, nicho),
        }),
      });
      const urls = dados.urls ?? {
        loja: `${DOMINIO_POR_NICHO[nicho]}/${dados.slug}`,
        cartao: `${DOMINIO_POR_NICHO[nicho]}/${dados.slug}/cartao`,
        painel: `${DOMINIO_POR_NICHO[nicho]}/painel`,
      };
      setSucesso({ slug: dados.slug, urls });
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (err instanceof ErroApi) {
        if (err.status === 410) return setEstado('expirado');
        if (err.status === 409 && !err.campo) return setEstado('usado');
        if (err.campo) {
          const etapaDoCampo: Record<string, number> = {
            nicho: 0, nome: 0, slug: 0, cidade: 0, cor: 1,
            whatsapp: 2, instagram: 2, produtos: 3, meta_selos: 4, senha: 5,
          };
          setEtapa(etapaDoCampo[err.campo] ?? etapa);
          setErros({ [err.campo]: err.message });
        }
        setErroGeral(err.message);
      } else {
        setErroGeral('Algo deu errado ao publicar. Tente de novo.');
      }
    } finally {
      setEnviando(false);
    }
  }

  if (estado === 'carregando') return <TelaCarregandoLoja texto="Verificando seu link de ativação…" />;
  if (estado !== 'valido') return <TelaTokenInvalido estado={estado} onTentarDeNovo={() => setTentativa((t) => t + 1)} />;

  if (sucesso) {
    const links = [
      { rotulo: nicho === 'roupa' ? 'Sua vitrine' : 'Seu cardápio', url: sucesso.urls.loja, destaque: true },
      { rotulo: 'Cartão fidelidade dos clientes', url: sucesso.urls.cartao, destaque: false },
      { rotulo: 'Painel para editar a loja', url: `${sucesso.urls.painel}?slug=${sucesso.slug}`, destaque: false },
    ];
    return (
      <Shell
        cor={cor}
        titulo="Loja no ar!"
        subtitulo={`${nome.trim()} já está publicada. Guarde estes links: a loja é para divulgar, o cartão é para os clientes juntarem selos e o painel é só seu (login com slug ${sucesso.slug}, o e-mail da compra e a senha que você criou).`}
      >
        <div className="space-y-3">
          <PreviewLoja nome={nome} cidade={cidade} cor={cor} nicho={nicho} />
          {links.map((l) => (
            <a
              key={l.rotulo}
              href={l.url}
              className="block rounded-3xl border border-white/12 bg-white/[0.04] px-5 py-4 hover:border-white/35"
            >
              <span className="flex items-center justify-between gap-3">
                <span className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-white/55">{l.rotulo}</span>
                <ExternalLink size={16} className="shrink-0 text-white/60" aria-hidden="true" />
              </span>
              <span className={`mt-1 block break-all text-[14px] font-bold ${l.destaque ? '' : 'text-white/85'}`} style={l.destaque ? { color: cor } : undefined}>
                {l.url}
              </span>
            </a>
          ))}
          <p className="pt-2 text-[13px] leading-[1.6] text-white/50">
            Dica: coloque o link da loja na bio do Instagram e o do cartão no balcão/QR da loja. Você pode
            trocar produtos, cor e prêmio quando quiser pelo painel.
          </p>
        </div>
      </Shell>
    );
  }

  return (
    <Shell
      cor={cor}
      titulo="Monte sua loja"
      subtitulo={`Compra confirmada${emailMascarado ? ` para ${emailMascarado}` : ''}. Responda em 6 passos curtos e sua ${nicho === 'roupa' ? 'vitrine' : 'página'} entra no ar na hora — dá para editar tudo depois pelo painel.`}
    >
      {/* progresso */}
      <ol className="mb-6 flex items-center gap-1.5" aria-label={`Passo ${etapa + 1} de ${ETAPAS.length}: ${ETAPAS[etapa]}`}>
        {ETAPAS.map((rotulo, i) => (
          <li key={rotulo} className="flex-1">
            <button
              type="button"
              disabled={i > etapa}
              onClick={() => i < etapa && setEtapa(i)}
              className="block w-full text-left disabled:cursor-default"
              aria-current={i === etapa ? 'step' : undefined}
            >
              <span
                className="block h-1.5 rounded-full transition-colors"
                style={{ backgroundColor: i <= etapa ? cor : 'rgba(255,255,255,0.14)' }}
              />
              <span className={`mt-1.5 hidden text-[10px] font-extrabold uppercase tracking-[0.1em] sm:block ${i === etapa ? 'text-white' : 'text-white/40'}`}>
                {rotulo}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="mb-5 text-[12px] font-extrabold uppercase tracking-[0.18em] text-white/50">
        Passo {etapa + 1} de {ETAPAS.length} · {ETAPAS[etapa]}
        {expiraEm && etapa === 0 && (
          <span className="normal-case tracking-normal text-white/40">
            {' '}· link válido até {new Date(expiraEm).toLocaleDateString('pt-BR')}
          </span>
        )}
      </p>

      {erroGeral && (
        <div className="mb-5">
          <AvisoErro texto={erroGeral} />
        </div>
      )}

      {etapa === 0 && (
        <div className="space-y-5">
          <div>
            <span className={labelCls}>O que você vende?</span>
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Tipo de loja">
              {(
                [
                  { valor: 'roupa', rotulo: 'Loja de roupas', icone: Shirt },
                  { valor: 'hamburgueria', rotulo: 'Hamburgueria', icone: Store },
                ] as const
              ).map(({ valor, rotulo, icone: Icone }) => (
                <button
                  key={valor}
                  type="button"
                  role="radio"
                  aria-checked={nicho === valor}
                  onClick={() => {
                    setNicho(valor);
                    setProdutos((ps) =>
                      ps.map((p) => (p.categoria === 'Novidades' || p.categoria === 'Lanches'
                        ? { ...p, categoria: valor === 'roupa' ? 'Novidades' : 'Lanches' }
                        : p)),
                    );
                  }}
                  className="flex min-h-[76px] flex-col items-start justify-between rounded-3xl border p-4 text-left transition-colors"
                  style={
                    nicho === valor
                      ? { borderColor: cor, backgroundColor: 'rgba(255,255,255,0.07)' }
                      : { borderColor: 'rgba(255,255,255,0.14)' }
                  }
                >
                  <Icone size={22} style={{ color: nicho === valor ? cor : 'rgba(255,255,255,0.55)' }} aria-hidden="true" />
                  <span className="mt-3 text-[14px] font-extrabold leading-tight">{rotulo}</span>
                </button>
              ))}
            </div>
          </div>
          <Campo rotulo="Nome da loja *" erro={erros.nome}>
            <input
              className={inputCls}
              value={nome}
              maxLength={80}
              placeholder={nicho === 'roupa' ? 'Ex.: Miuka Fashion' : 'Ex.: Expresso Burger'}
              onChange={(e) => setNome(e.target.value)}
              autoComplete="organization"
            />
          </Campo>
          <Campo
            rotulo="Endereço da sua loja *"
            erro={erros.slug}
            dica={`Seu link fica ${hostLoja}/${slug || 'sua-loja'}`}
          >
            <input
              className={`${inputCls} font-mono lowercase`}
              value={slug}
              maxLength={40}
              placeholder="sua-loja"
              onChange={(e) => {
                setSlugEditado(true);
                setSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'));
              }}
              autoCapitalize="none"
              autoCorrect="off"
            />
          </Campo>
          <Campo rotulo="Cidade *" erro={erros.cidade}>
            <input
              className={inputCls}
              value={cidade}
              maxLength={80}
              placeholder="Ex.: Contagem/MG"
              onChange={(e) => setCidade(e.target.value)}
              autoComplete="address-level2"
            />
          </Campo>
        </div>
      )}

      {etapa === 1 && (
        <div className="space-y-5">
          <div>
            <span className={labelCls}>Cor principal da marca</span>
            <SeletorCor cor={cor} onMudar={setCor} />
            {erros.cor && <p role="alert" className="mt-2 text-[13px] font-semibold text-red-300">{erros.cor}</p>}
          </div>
          <PreviewLoja nome={nome} cidade={cidade} cor={cor} nicho={nicho} />
        </div>
      )}

      {etapa === 2 && (
        <div className="space-y-5">
          <Campo
            rotulo="WhatsApp que recebe os pedidos *"
            erro={erros.whatsapp}
            dica="É para este número que a sacola/pedido do cliente é enviado."
          >
            <div className="relative">
              <MessageCircle size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/40" aria-hidden="true" />
              <input
                className={`${inputCls} pl-11`}
                inputMode="tel"
                value={whatsapp}
                placeholder="(31) 99999-9999"
                onChange={(e) => setWhatsapp(e.target.value)}
                autoComplete="tel"
              />
            </div>
          </Campo>
          <Campo rotulo="Instagram da loja" erro={erros.instagram} dica="Opcional, sem o @.">
            <div className="relative">
              <Instagram size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/40" aria-hidden="true" />
              <input
                className={`${inputCls} pl-11`}
                value={instagram}
                placeholder="sualoja.oficial"
                onChange={(e) => setInstagram(e.target.value.replace(/^@/, ''))}
                autoCapitalize="none"
                autoCorrect="off"
              />
            </div>
          </Campo>
        </div>
      )}

      {etapa === 3 && (
        <div className="space-y-4">
          <p className="text-[13px] leading-[1.6] text-white/55">
            Comece com pelo menos 1 {nicho === 'roupa' ? 'peça' : 'item'} — você adiciona o resto depois pelo
            painel, sem pressa.
          </p>
          {erros.produtos && <AvisoErro texto={erros.produtos} />}
          <EditorProdutos produtos={produtos} onMudar={setProdutos} nicho={nicho} cor={cor} />
        </div>
      )}

      {etapa === 4 && (
        <div className="space-y-5">
          <p className="flex gap-3 rounded-3xl border border-white/12 bg-white/[0.04] px-5 py-4 text-[13px] leading-[1.6] text-white/65">
            <Gift size={20} className="mt-0.5 shrink-0" style={{ color: cor }} aria-hidden="true" />
            Seu cartão fidelidade já vem junto: o cliente junta 1 selo a cada {nicho === 'roupa' ? 'compra' : 'visita'} e
            ganha o prêmio ao completar a meta. Sem baixar aplicativo.
          </p>
          <Campo rotulo="Prêmio do cartão" dica="Ex.: 10% de desconto, sobremesa grátis, peça selecionada.">
            <input
              className={inputCls}
              value={premio}
              maxLength={160}
              placeholder={nicho === 'roupa' ? 'Ex.: 15% de desconto na próxima compra' : 'Ex.: 1 lanche clássico grátis'}
              onChange={(e) => setPremio(e.target.value)}
            />
          </Campo>
          <Campo rotulo="Meta de selos *" erro={erros.meta} dica="Quantos selos para ganhar o prêmio (1 a 30). O padrão é 8.">
            <input
              className={inputCls}
              inputMode="numeric"
              value={metaSelos}
              onChange={(e) => setMetaSelos(e.target.value.replace(/\D/g, '').slice(0, 2))}
            />
          </Campo>
        </div>
      )}

      {etapa === 5 && (
        <div className="space-y-5">
          <p className="flex gap-3 rounded-3xl border border-white/12 bg-white/[0.04] px-5 py-4 text-[13px] leading-[1.6] text-white/65">
            <Lock size={20} className="mt-0.5 shrink-0" style={{ color: cor }} aria-hidden="true" />
            Esta senha é do seu painel de edição (login com slug <strong className="text-white">{slug}</strong> +
            e-mail da compra). Guarde bem: é com ela que você troca produtos e preços depois.
          </p>
          <Campo rotulo="Senha do painel *" erro={erros.senha} dica="Pelo menos 8 caracteres.">
            <div className="relative">
              <input
                className={`${inputCls} pr-12`}
                type={mostrarSenha ? 'text' : 'password'}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setMostrarSenha((v) => !v)}
                className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-white/60 hover:text-white"
                aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {mostrarSenha ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
          </Campo>
          <Campo rotulo="Repita a senha *" erro={erros.confirmacao}>
            <input
              className={inputCls}
              type={mostrarSenha ? 'text' : 'password'}
              value={confirmacao}
              onChange={(e) => setConfirmacao(e.target.value)}
              autoComplete="new-password"
            />
          </Campo>
          <PreviewLoja nome={nome} cidade={cidade} cor={cor} nicho={nicho} />
          <p className="text-[12px] leading-[1.6] text-white/45">
            Ao publicar, sua loja entra no ar em {hostLoja}/{slug} com os {produtos.length}{' '}
            {produtos.length === 1 ? 'item' : 'itens'} cadastrados. Você pode editar ou corrigir tudo depois pelo painel.
          </p>
        </div>
      )}

      <div className="mt-8 flex items-center gap-3">
        {etapa > 0 && (
          <button
            type="button"
            onClick={() => {
              setErros({});
              setErroGeral(null);
              setEtapa((e) => e - 1);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex min-h-[54px] shrink-0 items-center gap-2 rounded-full border border-white/25 px-5 text-[13px] font-extrabold uppercase tracking-[0.05em] text-white hover:border-white/60"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Voltar
          </button>
        )}
        <div className="flex-1">
          {etapa < ETAPAS.length - 1 ? (
            <BotaoPrincipal cor={cor} onClick={avancar}>
              Continuar <ArrowRight size={17} aria-hidden="true" />
            </BotaoPrincipal>
          ) : (
            <BotaoPrincipal cor={cor} onClick={concluir} disabled={enviando}>
              {enviando ? 'Publicando…' : 'Publicar minha loja'} {!enviando && <Check size={17} aria-hidden="true" />}
            </BotaoPrincipal>
          )}
        </div>
      </div>
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// /painel — login + edição da loja
// ---------------------------------------------------------------------------

const TOKEN_PAINEL_KEY = 'layon-painel-token';
const SLUG_PAINEL_KEY = 'layon-painel-slug';

export function PainelLojista() {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_PAINEL_KEY);
    } catch {
      return null;
    }
  });
  const [carregando, setCarregando] = useState<boolean>(!!token);
  const [loja, setLoja] = useState<LojaDinamica | null>(null);

  const [slugLogin, setSlugLogin] = useState(() => {
    const daUrl = new URLSearchParams(window.location.search).get('slug');
    if (daUrl) return daUrl;
    try {
      return localStorage.getItem(SLUG_PAINEL_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [entrando, setEntrando] = useState(false);
  const [erroLogin, setErroLogin] = useState<string | null>(null);

  // campos editáveis
  const [nome, setNome] = useState('');
  const [cidade, setCidade] = useState('');
  const [cor, setCor] = useState('#D7457C');
  const [whatsapp, setWhatsapp] = useState('');
  const [instagram, setInstagram] = useState('');
  const [premio, setPremio] = useState('');
  const [metaSelos, setMetaSelos] = useState('8');
  const [produtos, setProdutos] = useState<ProdutoForm[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState<string | null>(null);
  const [avisoSalvo, setAvisoSalvo] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Painel da loja — Layon Dev';
  }, []);

  function preencher(dados: LojaDinamica) {
    setLoja(dados);
    setNome(dados.nome ?? '');
    setCidade(dados.cidade ?? '');
    setCor(dados.cor_accent || dados.cor || '#D7457C');
    setWhatsapp(dados.whatsapp ?? '');
    setInstagram(dados.instagram ?? '');
    setPremio(dados.premio ?? '');
    setMetaSelos(String(dados.meta_selos ?? dados.meta ?? 8));
    setProdutos((dados.produtos ?? []).map(produtoApiParaForm));
  }

  function sair() {
    try {
      localStorage.removeItem(TOKEN_PAINEL_KEY);
    } catch {
      /* ignora */
    }
    setToken(null);
    setLoja(null);
    setSenha('');
    setAvisoSalvo(null);
    setErroSalvar(null);
  }

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    setCarregando(true);
    apiJson('/api/painel/loja', { headers: { Authorization: `Bearer ${token}` } })
      .then((d) => {
        if (!vivo) return;
        preencher((d.loja ?? d) as LojaDinamica);
      })
      .catch((err) => {
        if (!vivo) return;
        if (err instanceof ErroApi && (err.status === 401 || err.status === 403)) {
          sair();
          setErroLogin('Sua sessão expirou. Entre de novo para editar a loja.');
        } else {
          setErroLogin(err instanceof Error ? err.message : 'Não consegui carregar sua loja.');
        }
      })
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErroLogin(null);
    const slug = slugLogin.trim().toLowerCase();
    if (!slug || !email.trim() || !senha) {
      setErroLogin('Informe o slug da loja, o e-mail da compra e a senha do painel.');
      return;
    }
    setEntrando(true);
    try {
      const dados = await apiJson('/api/painel/login', {
        method: 'POST',
        body: JSON.stringify({ slug, email: email.trim().toLowerCase(), senha }),
      });
      try {
        localStorage.setItem(TOKEN_PAINEL_KEY, dados.token);
        localStorage.setItem(SLUG_PAINEL_KEY, slug);
      } catch {
        /* ignora */
      }
      setSenha('');
      setToken(dados.token);
    } catch (err) {
      setErroLogin(err instanceof Error ? err.message : 'Não consegui entrar. Confira os dados.');
    } finally {
      setEntrando(false);
    }
  }

  async function salvar() {
    if (!loja || !token) return;
    setErroSalvar(null);
    setAvisoSalvo(null);
    if (nome.trim().length < 2) return setErroSalvar('Informe o nome da loja (pelo menos 2 caracteres).');
    if (!cidade.trim()) return setErroSalvar('Informe a cidade.');
    if (!COR_RE.test(cor)) return setErroSalvar('Escolha uma cor válida.');
    const erroWhats = validarWhatsapp(whatsapp);
    if (erroWhats) return setErroSalvar(erroWhats);
    const insta = instagram.trim().replace(/^@/, '');
    if (insta && !INSTAGRAM_RE.test(insta)) return setErroSalvar('Instagram inválido: só letras, números, ponto e _.');
    const meta = Number(metaSelos);
    if (!Number.isInteger(meta) || meta < 1 || meta > 30) return setErroSalvar('A meta deve ser de 1 a 30 selos.');
    const erroProdutos = validarProdutos(produtos);
    if (erroProdutos) return setErroSalvar(erroProdutos);

    setSalvando(true);
    try {
      const dados = await apiJson('/api/painel/loja', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          nome: nome.trim(),
          cidade: cidade.trim(),
          cor,
          whatsapp: whatsapp.replace(/\D/g, ''),
          instagram: insta,
          premio: premio.trim(),
          meta_selos: meta,
          produtos: produtosParaPayload(produtos, loja.nicho),
        }),
      });
      preencher((dados.loja ?? dados) as LojaDinamica);
      setAvisoSalvo('Alterações salvas e já valendo na sua loja.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err instanceof ErroApi && err.status === 401) {
        sair();
        setErroLogin('Sua sessão expirou. Entre de novo para editar a loja.');
        return;
      }
      setErroSalvar(err instanceof Error ? err.message : 'Não consegui salvar. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <TelaCarregandoLoja texto="Carregando o painel da sua loja…" />;

  if (!token || !loja) {
    return (
      <Shell
        titulo="Painel da loja"
        subtitulo="Entre com o slug da sua loja, o e-mail usado na compra e a senha criada na ativação para editar nome, cor, produtos e prêmio."
      >
        <form onSubmit={entrar} className="space-y-5">
          {erroLogin && <AvisoErro texto={erroLogin} />}
          <Campo rotulo="Slug da loja *" dica="É o final do link da sua loja. Ex.: em …/minha-loja, o slug é minha-loja.">
            <input
              className={`${inputCls} font-mono lowercase`}
              value={slugLogin}
              placeholder="minha-loja"
              onChange={(e) => setSlugLogin(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
            />
          </Campo>
          <Campo rotulo="E-mail da compra *">
            <input
              className={inputCls}
              type="email"
              value={email}
              placeholder="voce@email.com"
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </Campo>
          <Campo rotulo="Senha do painel *">
            <input
              className={inputCls}
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              autoComplete="current-password"
            />
          </Campo>
          <BotaoPrincipal cor="#D7457C" type="submit" disabled={entrando}>
            {entrando ? 'Entrando…' : 'Entrar no painel'} {!entrando && <ArrowRight size={17} aria-hidden="true" />}
          </BotaoPrincipal>
          <p className="text-center text-[13px] leading-[1.6] text-white/50">
            Esqueceu a senha ou ainda não ativou? Fale com a Layon Dev no Instagram{' '}
            <span className="font-bold text-white/80">@layon.dev</span>.
          </p>
        </form>
      </Shell>
    );
  }

  const urlLoja = loja.urls?.loja ?? `${DOMINIO_POR_NICHO[loja.nicho]}/${loja.slug}`;
  const urlCartao = loja.urls?.cartao ?? `${DOMINIO_POR_NICHO[loja.nicho]}/${loja.slug}/cartao`;

  return (
    <Shell
      cor={cor}
      titulo="Editar minha loja"
      subtitulo={`${loja.nome} · /${loja.slug} · ${loja.nicho === 'roupa' ? 'loja de roupas' : 'hamburgueria'}. Salve e a página pública atualiza na hora.`}
    >
      <div className="space-y-7">
        {avisoSalvo && (
          <p role="status" className="flex items-center gap-2.5 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-3 text-[13px] font-semibold text-emerald-200">
            <Check size={17} aria-hidden="true" /> {avisoSalvo}
          </p>
        )}
        {erroSalvar && <AvisoErro texto={erroSalvar} />}

        <div className="flex flex-wrap gap-2.5">
          <a
            href={urlLoja}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 text-[12px] font-extrabold uppercase tracking-[0.05em]"
            style={{ backgroundColor: cor, color: textoContraste(cor) }}
          >
            Ver minha loja <ExternalLink size={14} aria-hidden="true" />
          </a>
          <a
            href={urlCartao}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/25 px-5 text-[12px] font-extrabold uppercase tracking-[0.05em] text-white hover:border-white/60"
          >
            <Gift size={14} aria-hidden="true" /> Cartão fidelidade
          </a>
          <button
            type="button"
            onClick={sair}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/15 px-5 text-[12px] font-extrabold uppercase tracking-[0.05em] text-white/70 hover:border-red-400/60 hover:text-red-300"
          >
            <LogOut size={14} aria-hidden="true" /> Sair
          </button>
        </div>

        <section aria-label="Dados da loja" className="space-y-5">
          <h2 className="text-[12px] font-extrabold uppercase tracking-[0.2em] text-white/50">Dados da loja</h2>
          <Campo rotulo="Nome da loja *">
            <input className={inputCls} value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} />
          </Campo>
          <Campo rotulo="Cidade *">
            <input className={inputCls} value={cidade} maxLength={80} onChange={(e) => setCidade(e.target.value)} />
          </Campo>
          <div>
            <span className={labelCls}>Cor principal da marca</span>
            <SeletorCor cor={cor} onMudar={setCor} />
          </div>
          <PreviewLoja nome={nome} cidade={cidade} cor={cor} nicho={loja.nicho} />
        </section>

        <section aria-label="Contato" className="space-y-5">
          <h2 className="text-[12px] font-extrabold uppercase tracking-[0.2em] text-white/50">Contato</h2>
          <Campo rotulo="WhatsApp que recebe os pedidos *">
            <input
              className={inputCls}
              inputMode="tel"
              value={whatsapp}
              placeholder="(31) 99999-9999"
              onChange={(e) => setWhatsapp(e.target.value)}
              autoComplete="tel"
            />
          </Campo>
          <Campo rotulo="Instagram da loja" dica="Opcional, sem o @.">
            <input
              className={inputCls}
              value={instagram}
              placeholder="sualoja.oficial"
              onChange={(e) => setInstagram(e.target.value.replace(/^@/, ''))}
              autoCapitalize="none"
              autoCorrect="off"
            />
          </Campo>
        </section>

        <section aria-label="Cartão fidelidade" className="space-y-5">
          <h2 className="text-[12px] font-extrabold uppercase tracking-[0.2em] text-white/50">Cartão fidelidade</h2>
          <Campo rotulo="Prêmio do cartão">
            <input className={inputCls} value={premio} maxLength={160} onChange={(e) => setPremio(e.target.value)} />
          </Campo>
          <Campo rotulo="Meta de selos *" dica="Quantos selos para ganhar o prêmio (1 a 30).">
            <input
              className={inputCls}
              inputMode="numeric"
              value={metaSelos}
              onChange={(e) => setMetaSelos(e.target.value.replace(/\D/g, '').slice(0, 2))}
            />
          </Campo>
        </section>

        <section aria-label="Produtos" className="space-y-4">
          <h2 className="text-[12px] font-extrabold uppercase tracking-[0.2em] text-white/50">
            {loja.nicho === 'roupa' ? 'Peças da vitrine' : 'Itens do cardápio'} ({produtos.length})
          </h2>
          <EditorProdutos produtos={produtos} onMudar={setProdutos} nicho={loja.nicho} cor={cor} />
        </section>

        {erroSalvar && <AvisoErro texto={erroSalvar} />}
        <div className="sticky bottom-4">
          <BotaoPrincipal cor={cor} onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar alterações'} {!salvando && <Check size={17} aria-hidden="true" />}
          </BotaoPrincipal>
        </div>
      </div>
    </Shell>
  );
}
