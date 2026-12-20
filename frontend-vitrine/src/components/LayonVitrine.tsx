/**
 * Layon Vitrine — telas novas (mesmo arquivo nos apps vitrine e cardápio):
 *  - /painel/completo  Painel lojista completo
 *  - /admin/saas       Super Admin SaaS
 *  - /<slug>/loja      Loja pública nova
 *  - /<slug>/conta     Área do cliente
 *
 * Código original, mobile-first, sem dependências novas (só lucide-react).
 * Inspiração visual (sem copiar código/identidade): trilho horizontal de
 * produtos em destaque (referência 21st.dev #43000 Product Rail Gallery) e
 * hero de restaurante com carrossel de pratos (referência #46635).
 * Paleta própria escura nos painéis (funciona sobre os dois temas) e cores
 * da própria loja na vitrine pública.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, Ban, Bell, Boxes, Building2, Calendar, Check,
  ChevronRight, CircleDollarSign, Copy, CreditCard, Crown, ExternalLink,
  Heart, Layers, LayoutDashboard, Loader2, Lock, LogOut, Mail, MapPin,
  MessageCircle, Minus, Package, Pencil, Percent, Phone, Plus, Receipt,
  RefreshCw, Search, Settings, ShieldCheck, ShoppingBag, ShoppingCart,
  Sparkles, Star, Store, Tag, TicketPercent, Trash2, TrendingUp, Truck,
  User, UserCog, Users, Wallet, X,
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

type Obj = Record<string, any>;

const API_BASE: string = (import.meta as any).env?.VITE_FIDELIDADE_API ?? '';

export class ErroVitrine extends Error {
  status: number;
  constructor(mensagem: string, status: number) {
    super(mensagem);
    this.status = status;
  }
}

async function api<T = any>(
  caminho: string,
  opcoes: { method?: string; body?: unknown; token?: string | null } = {},
): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`${API_BASE}${caminho}`, {
      method: opcoes.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(opcoes.token ? { Authorization: `Bearer ${opcoes.token}` } : {}),
      },
      body: opcoes.body === undefined ? undefined : JSON.stringify(opcoes.body),
    });
  } catch {
    throw new ErroVitrine('Sem conexão com o servidor. Confira a internet e tente de novo.', 0);
  }
  const texto = await resposta.text();
  let dados: any = null;
  if (texto) {
    try { dados = JSON.parse(texto); } catch { dados = { erro: texto }; }
  }
  if (!resposta.ok) {
    throw new ErroVitrine(
      dados?.erro || dados?.mensagem || `Erro ${resposta.status} ao falar com o servidor.`,
      resposta.status,
    );
  }
  return dados as T;
}

/** Listas podem vir como array, {itens:[...]} ou {<chave>:[...]}. */
function lista(dados: any): Obj[] {
  if (Array.isArray(dados)) return dados;
  if (dados && typeof dados === 'object') {
    for (const chave of ['itens', 'dados', 'resultados', 'lista']) {
      if (Array.isArray(dados[chave])) return dados[chave];
    }
    for (const valor of Object.values(dados)) {
      if (Array.isArray(valor)) return valor as Obj[];
    }
  }
  return [];
}

function num(...valores: any[]): number | null {
  for (const v of valores) {
    if (v === null || v === undefined || v === '') continue;
    const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function txt(...valores: any[]): string {
  for (const v of valores) {
    if (v !== null && v !== undefined && String(v).trim() !== '') return String(v);
  }
  return '';
}

const moeda = (v: any): string => {
  const n = num(v);
  return n === null ? '—' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
};

function dataFmt(v: any): string {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function dataHoraFmt(v: any): string {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

const idDe = (item: Obj): string => String(item?.id ?? item?._id ?? '');

function guardar(chave: string, valor: string | null) {
  try {
    if (valor === null) sessionStorage.removeItem(chave);
    else sessionStorage.setItem(chave, valor);
  } catch { /* storage indisponível: segue só em memória */ }
}
function lerGuardado(chave: string): string | null {
  try { return sessionStorage.getItem(chave); } catch { return null; }
}

const CHAVE_TOKEN_LOJISTA = 'layon-vitrine-lojista-token';
const CHAVE_SLUG_LOJISTA = 'layon-vitrine-lojista-slug';
const CHAVE_PERFIL_LOJISTA = 'layon-vitrine-lojista-perfil';
const CHAVE_TOKEN_ADMIN = 'layon-vitrine-admin-token';
const chaveTokenCliente = (slug: string) => `layon-vitrine-cliente-token-${slug}`;

/* ------------------------------------------------------------------ */
/* Primitivas de UI (painéis escuros)                                  */
/* ------------------------------------------------------------------ */

const clsInput =
  'w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-zinc-100 ' +
  'placeholder:text-zinc-500 outline-none transition focus:border-violet-400/70 focus:ring-2 focus:ring-violet-500/30 ' +
  'disabled:opacity-50 [color-scheme:dark]';
const clsLabel = 'block text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-400 mb-1.5';
const clsCard = 'rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 sm:p-5';
const clsBtnPrimario =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-orange-500 ' +
  'px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-950/40 transition hover:brightness-110 ' +
  'active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer min-h-[44px]';
const clsBtnSecundario =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2.5 ' +
  'text-sm font-semibold text-zinc-200 transition hover:border-violet-400/60 hover:text-white ' +
  'disabled:opacity-50 disabled:pointer-events-none cursor-pointer min-h-[44px]';
const clsBtnPerigo =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 ' +
  'text-[13px] font-semibold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50 cursor-pointer min-h-[40px]';

function Campo(props: {
  label: string; valor: string; aoMudar: (v: string) => void;
  tipo?: string; placeholder?: string; obrigatorio?: boolean; autoComplete?: string;
  min?: string; step?: string; ajuda?: string;
}) {
  return (
    <label className="block min-w-0">
      <span className={clsLabel}>{props.label}{props.obrigatorio ? ' *' : ''}</span>
      <input
        className={clsInput}
        type={props.tipo ?? 'text'}
        value={props.valor}
        placeholder={props.placeholder}
        required={props.obrigatorio}
        autoComplete={props.autoComplete}
        min={props.min}
        step={props.step}
        onChange={(e) => props.aoMudar(e.target.value)}
      />
      {props.ajuda && <span className="mt-1 block text-[11px] leading-snug text-zinc-500">{props.ajuda}</span>}
    </label>
  );
}

function AreaTexto(props: {
  label: string; valor: string; aoMudar: (v: string) => void;
  placeholder?: string; linhas?: number; ajuda?: string;
}) {
  return (
    <label className="block min-w-0">
      <span className={clsLabel}>{props.label}</span>
      <textarea
        className={`${clsInput} resize-y`}
        value={props.valor}
        placeholder={props.placeholder}
        rows={props.linhas ?? 3}
        onChange={(e) => props.aoMudar(e.target.value)}
      />
      {props.ajuda && <span className="mt-1 block text-[11px] leading-snug text-zinc-500">{props.ajuda}</span>}
    </label>
  );
}

function Selecao(props: {
  label: string; valor: string; aoMudar: (v: string) => void;
  opcoes: { valor: string; rotulo: string }[];
}) {
  return (
    <label className="block min-w-0">
      <span className={clsLabel}>{props.label}</span>
      <select className={clsInput} value={props.valor} onChange={(e) => props.aoMudar(e.target.value)}>
        {props.opcoes.map((o) => (
          <option key={o.valor} value={o.valor} className="bg-zinc-900">{o.rotulo}</option>
        ))}
      </select>
    </label>
  );
}

function Interruptor(props: { label: string; valor: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.valor}
      onClick={() => props.aoMudar(!props.valor)}
      className="flex min-h-[44px] cursor-pointer items-center gap-3 text-left"
    >
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${props.valor ? 'bg-violet-500' : 'bg-zinc-700'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${props.valor ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
      <span className="text-sm font-medium text-zinc-200">{props.label}</span>
    </button>
  );
}

function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-14 text-sm text-zinc-400" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-violet-400" aria-hidden="true" /> {texto}
    </div>
  );
}

function EstadoErro({ mensagem, aoTentar }: { mensagem: string; aoTentar?: () => void }) {
  return (
    <div className="rounded-2xl border border-red-400/25 bg-red-500/[0.07] p-5 text-center" role="alert">
      <AlertTriangle className="mx-auto h-6 w-6 text-red-300" aria-hidden="true" />
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-red-200">{mensagem}</p>
      {aoTentar && (
        <button type="button" onClick={aoTentar} className={`${clsBtnSecundario} mt-4`}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Tentar de novo
        </button>
      )}
    </div>
  );
}

function EstadoVazio({ titulo, texto }: { titulo: string; texto?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/12 px-5 py-10 text-center">
      <p className="font-semibold text-zinc-200">{titulo}</p>
      {texto && <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-zinc-400">{texto}</p>}
    </div>
  );
}

function Aviso({ texto, tom = 'ok' }: { texto: string; tom?: 'ok' | 'erro' }) {
  return (
    <p
      role="status"
      className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm leading-snug ${
        tom === 'ok'
          ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
          : 'border-red-400/25 bg-red-500/10 text-red-200'
      }`}
    >
      {tom === 'ok'
        ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
      {texto}
    </p>
  );
}

function Selo({ texto, tom = 'neutro' }: { texto: string; tom?: 'neutro' | 'ok' | 'alerta' | 'perigo' | 'info' }) {
  const cores = {
    neutro: 'border-white/12 bg-white/[0.05] text-zinc-300',
    ok: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300',
    alerta: 'border-amber-400/30 bg-amber-500/10 text-amber-300',
    perigo: 'border-red-400/30 bg-red-500/10 text-red-300',
    info: 'border-violet-400/30 bg-violet-500/10 text-violet-300',
  } as const;
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${cores[tom]}`}>
      {texto}
    </span>
  );
}

function tomStatus(status: string): 'ok' | 'alerta' | 'perigo' | 'info' | 'neutro' {
  const s = status.toLowerCase();
  if (['ativo', 'ativa', 'entregue', 'concluido', 'concluído', 'pago', 'aprovado'].includes(s)) return 'ok';
  if (['cancelado', 'suspenso', 'suspensa', 'bloqueado', 'bloqueada', 'inadimplente', 'recusado'].includes(s)) return 'perigo';
  if (['novo', 'pendente', 'aguardando', 'preparando', 'confirmado'].includes(s)) return 'alerta';
  if (['pronto', 'enviado', 'saiu'].includes(s)) return 'info';
  return 'neutro';
}

const ROTULOS_STATUS: Record<string, string> = {
  novo: 'Novo', pendente: 'Pendente', confirmado: 'Confirmado', preparando: 'Preparando',
  pronto: 'Pronto', enviado: 'Enviado', entregue: 'Entregue', concluido: 'Concluído',
  cancelado: 'Cancelado', ativo: 'Ativo', ativa: 'Ativa', inativo: 'Inativo',
  suspenso: 'Suspenso', suspensa: 'Suspensa', bloqueado: 'Bloqueado', bloqueada: 'Bloqueada',
  inadimplente: 'Inadimplente', esgotado: 'Esgotado', pago: 'Pago',
};
const rotuloStatus = (s: any) => ROTULOS_STATUS[String(s ?? '').toLowerCase()] ?? txt(s, '—');

/** Hook de carga com estados honestos (carregando / erro / dados). */
function useCarga<T>(buscar: () => Promise<T>, deps: unknown[] = []) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const buscarRef = useRef(buscar);
  buscarRef.current = buscar;

  const recarregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      setDados(await buscarRef.current());
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro inesperado.');
    } finally {
      setCarregando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => { void recarregar(); }, [recarregar]);
  return { dados, erro, carregando, recarregar, setDados };
}

/* ------------------------------------------------------------------ */
/* CRUD genérico (cupons, despesas, categorias, equipe, planos…)       */
/* ------------------------------------------------------------------ */

interface CampoDef {
  chave: string;
  label: string;
  tipo?: 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'textarea' | 'password' | 'email' | 'color';
  opcoes?: { valor: string; rotulo: string }[];
  placeholder?: string;
  obrigatorio?: boolean;
  ajuda?: string;
  largura?: 'metade' | 'cheia';
}

function CrudGenerico(props: {
  token: string;
  endpoint: string;
  titulo: string;
  subtitulo?: string;
  rotuloNovo: string;
  campos: CampoDef[];
  permitirEditar?: boolean;
  itemTitulo: (item: Obj) => string;
  itemDetalhe?: (item: Obj) => string;
  itemSelo?: (item: Obj) => { texto: string; tom: 'ok' | 'alerta' | 'perigo' | 'info' | 'neutro' } | null;
  preparar?: (dados: Obj, editando: Obj | null) => Obj;
  vazioTitulo: string;
  vazioTexto?: string;
}) {
  const { dados, erro, carregando, recarregar } = useCarga(
    () => api(props.endpoint, { token: props.token }).then(lista),
    [props.endpoint, props.token],
  );
  const [formAberto, setFormAberto] = useState(false);
  const [editando, setEditando] = useState<Obj | null>(null);
  const [form, setForm] = useState<Obj>({});
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; tom: 'ok' | 'erro' } | null>(null);

  const abrirNovo = () => {
    const inicial: Obj = {};
    for (const c of props.campos) {
      inicial[c.chave] = c.tipo === 'checkbox' ? true : c.tipo === 'select' ? (c.opcoes?.[0]?.valor ?? '') : '';
    }
    setForm(inicial);
    setEditando(null);
    setFormAberto(true);
    setAviso(null);
  };

  const abrirEdicao = (item: Obj) => {
    const inicial: Obj = {};
    for (const c of props.campos) {
      const v = item[c.chave];
      inicial[c.chave] = c.tipo === 'checkbox' ? Boolean(v ?? true) : v === null || v === undefined ? '' : String(v).slice(0, c.tipo === 'date' ? 10 : undefined);
    }
    setForm(inicial);
    setEditando(item);
    setFormAberto(true);
    setAviso(null);
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setAviso(null);
    try {
      const payload: Obj = {};
      for (const c of props.campos) {
        const v = form[c.chave];
        if (c.tipo === 'checkbox') payload[c.chave] = Boolean(v);
        else if (c.tipo === 'number') payload[c.chave] = v === '' || v === undefined ? null : Number(String(v).replace(',', '.'));
        else if (c.tipo === 'password' && editando && !v) continue; // senha vazia na edição = manter
        else payload[c.chave] = typeof v === 'string' ? v.trim() : v;
      }
      const corpo = props.preparar ? props.preparar(payload, editando) : payload;
      if (editando) {
        await api(`${props.endpoint}/${encodeURIComponent(idDe(editando))}`, {
          method: 'PUT', body: corpo, token: props.token,
        });
      } else {
        await api(props.endpoint, { method: 'POST', body: corpo, token: props.token });
      }
      setFormAberto(false);
      setEditando(null);
      setAviso({ texto: editando ? 'Alterações salvas.' : 'Cadastro criado.', tom: 'ok' });
      await recarregar();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : 'Erro ao salvar.', tom: 'erro' });
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (item: Obj) => {
    if (!window.confirm(`Excluir "${props.itemTitulo(item)}"? Essa ação não tem volta.`)) return;
    setAviso(null);
    try {
      await api(`${props.endpoint}/${encodeURIComponent(idDe(item))}`, {
        method: 'DELETE', token: props.token,
      });
      setAviso({ texto: 'Item excluído.', tom: 'ok' });
      await recarregar();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : 'Erro ao excluir.', tom: 'erro' });
    }
  };

  return (
    <section aria-label={props.titulo}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-zinc-50">{props.titulo}</h2>
          {props.subtitulo && <p className="mt-0.5 max-w-xl text-sm text-zinc-400">{props.subtitulo}</p>}
        </div>
        <button type="button" onClick={abrirNovo} className={clsBtnPrimario}>
          <Plus className="h-4 w-4" aria-hidden="true" /> {props.rotuloNovo}
        </button>
      </div>

      {aviso && <div className="mt-4"><Aviso texto={aviso.texto} tom={aviso.tom} /></div>}

      {formAberto && (
        <form onSubmit={salvar} className={`${clsCard} mt-4 border-violet-400/25`}>
          <p className="mb-4 font-bold text-zinc-100">
            {editando ? `Editar: ${props.itemTitulo(editando)}` : props.rotuloNovo}
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {props.campos.map((c) => (
              <div key={c.chave} className={c.largura === 'cheia' || c.tipo === 'textarea' ? 'sm:col-span-2' : ''}>
                {c.tipo === 'checkbox' ? (
                  <Interruptor label={c.label} valor={Boolean(form[c.chave])}
                    aoMudar={(v) => setForm((f) => ({ ...f, [c.chave]: v }))} />
                ) : c.tipo === 'select' ? (
                  <Selecao label={c.label} valor={String(form[c.chave] ?? '')} opcoes={c.opcoes ?? []}
                    aoMudar={(v) => setForm((f) => ({ ...f, [c.chave]: v }))} />
                ) : c.tipo === 'textarea' ? (
                  <AreaTexto label={c.label} valor={String(form[c.chave] ?? '')} placeholder={c.placeholder} ajuda={c.ajuda}
                    aoMudar={(v) => setForm((f) => ({ ...f, [c.chave]: v }))} />
                ) : (
                  <Campo label={c.label} valor={String(form[c.chave] ?? '')} placeholder={c.placeholder}
                    tipo={c.tipo === 'number' ? 'number' : c.tipo ?? 'text'}
                    step={c.tipo === 'number' ? 'any' : undefined}
                    obrigatorio={c.obrigatorio} ajuda={c.ajuda}
                    aoMudar={(v) => setForm((f) => ({ ...f, [c.chave]: v }))} />
                )}
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="submit" disabled={salvando} className={clsBtnPrimario}>
              {salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {editando ? 'Salvar alterações' : 'Criar'}
            </button>
            <button type="button" onClick={() => setFormAberto(false)} className={clsBtnSecundario}>Cancelar</button>
          </div>
        </form>
      )}

      <div className="mt-4">
        {carregando ? <Carregando /> : erro ? (
          <EstadoErro mensagem={erro} aoTentar={() => void recarregar()} />
        ) : !dados || dados.length === 0 ? (
          <EstadoVazio titulo={props.vazioTitulo} texto={props.vazioTexto} />
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {dados.map((item, i) => {
              const selo = props.itemSelo?.(item);
              return (
                <li key={idDe(item) || i} className={`${clsCard} flex items-start justify-between gap-3`}>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-bold text-zinc-100">
                      <span className="break-words">{props.itemTitulo(item)}</span>
                      {selo && <Selo texto={selo.texto} tom={selo.tom} />}
                    </p>
                    {props.itemDetalhe && (
                      <p className="mt-1 text-[13px] leading-relaxed text-zinc-400">{props.itemDetalhe(item)}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    {props.permitirEditar !== false && (
                      <button type="button" onClick={() => abrirEdicao(item)} aria-label={`Editar ${props.itemTitulo(item)}`}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/12 text-zinc-300 transition hover:border-violet-400/60 hover:text-white">
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                    <button type="button" onClick={() => void excluir(item)} aria-label={`Excluir ${props.itemTitulo(item)}`}
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-red-400/25 text-red-300 transition hover:bg-red-500/10">
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Casca dos painéis (login + abas)                                    */
/* ------------------------------------------------------------------ */

interface AbaDef { id: string; rotulo: string; icone: any; badge?: number }

function CascaPainel(props: {
  titulo: string;
  subtitulo: string;
  abas: AbaDef[];
  abaAtiva: string;
  aoTrocarAba: (id: string) => void;
  aoSair: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-svh bg-[#0b0e14] text-zinc-100">
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 h-64 bg-[radial-gradient(closest-side,rgba(124,58,237,0.28),transparent)] blur-2xl" />
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#0b0e14]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-orange-500 font-black text-white shadow-lg shadow-violet-950/50">
              L
            </span>
            <div className="min-w-0">
              <p className="truncate font-extrabold leading-tight tracking-tight">{props.titulo}</p>
              <p className="truncate text-[12px] text-zinc-400">{props.subtitulo}</p>
            </div>
          </div>
          <button type="button" onClick={props.aoSair} className={clsBtnSecundario}>
            <LogOut className="h-4 w-4" aria-hidden="true" /> <span className="hidden sm:inline">Sair</span>
          </button>
        </div>
        <nav aria-label="Seções do painel" className="mx-auto max-w-6xl px-4 sm:px-6">
          <ul className="flex gap-1 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {props.abas.map((aba) => {
              const Icone = aba.icone;
              const ativa = aba.id === props.abaAtiva;
              return (
                <li key={aba.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => props.aoTrocarAba(aba.id)}
                    aria-current={ativa ? 'page' : undefined}
                    className={`relative flex min-h-[42px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13px] font-bold transition ${
                      ativa
                        ? 'bg-gradient-to-r from-violet-600 to-orange-500 text-white shadow-lg shadow-violet-950/40'
                        : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                    }`}
                  >
                    <Icone className="h-4 w-4" aria-hidden="true" /> {aba.rotulo}
                    {!!aba.badge && (
                      <span className="flex min-w-[18px] items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-black text-white">
                        {aba.badge > 99 ? '99+' : aba.badge}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>
      <main className="relative mx-auto max-w-6xl px-4 py-6 pb-16 sm:px-6">{props.children}</main>
    </div>
  );
}

function TelaLoginPainel(props: {
  titulo: string;
  subtitulo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-[#0b0e14] px-4 py-10 text-zinc-100">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-[radial-gradient(closest-side_at_20%_0%,rgba(124,58,237,0.35),transparent),radial-gradient(closest-side_at_85%_15%,rgba(255,122,26,0.25),transparent)]" />
      <div className="relative w-full max-w-md">
        <div className="mb-6 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-orange-500 text-2xl font-black text-white shadow-xl shadow-violet-950/50">
            L
          </span>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight">{props.titulo}</h1>
          <p className="mt-1 text-sm text-zinc-400">{props.subtitulo}</p>
        </div>
        <div className="rounded-3xl border border-white/[0.08] bg-white/[0.03] p-5 shadow-2xl sm:p-6">
          {props.children}
        </div>
        <p className="mt-4 text-center text-[12px] text-zinc-500">Layon Vitrine · Layon Dev</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Painel lojista completo (/painel/completo)                       */
/* ------------------------------------------------------------------ */

export function PainelCompleto() {
  const [token, setToken] = useState<string | null>(() => lerGuardado(CHAVE_TOKEN_LOJISTA));
  const [slug, setSlug] = useState(() => lerGuardado(CHAVE_SLUG_LOJISTA) ?? '');
  const [perfil, setPerfil] = useState(() => lerGuardado(CHAVE_PERFIL_LOJISTA) ?? '');
  const [aba, setAba] = useState('dashboard');
  const [totalNotificacoes, setTotalNotificacoes] = useState(0);

  useEffect(() => { document.title = 'Painel da loja — Layon Vitrine'; }, []);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    api('/api/lojista/notificacoes', { token })
      .then((d) => { if (vivo) setTotalNotificacoes(lista(d).filter((n) => !n.lida).length); })
      .catch((e) => { if (vivo && e instanceof ErroVitrine && e.status === 401) sair(); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const sair = () => {
    guardar(CHAVE_TOKEN_LOJISTA, null);
    guardar(CHAVE_PERFIL_LOJISTA, null);
    setToken(null);
    setPerfil('');
  };

  if (!token) {
    return (
      <LoginLojista
        aoEntrar={(novoToken, novoSlug, novoPerfil) => {
          guardar(CHAVE_TOKEN_LOJISTA, novoToken);
          guardar(CHAVE_SLUG_LOJISTA, novoSlug);
          guardar(CHAVE_PERFIL_LOJISTA, novoPerfil || null);
          setToken(novoToken);
          setSlug(novoSlug);
          setPerfil(novoPerfil);
        }}
      />
    );
  }

  const abas: AbaDef[] = [
    { id: 'dashboard', rotulo: 'Dashboard', icone: LayoutDashboard },
    { id: 'produtos', rotulo: 'Produtos', icone: Package },
    { id: 'pedidos', rotulo: 'Pedidos', icone: ShoppingBag },
    { id: 'clientes', rotulo: 'Clientes', icone: Users },
    { id: 'financeiro', rotulo: 'Financeiro', icone: Wallet },
    { id: 'marketing', rotulo: 'Marketing', icone: TicketPercent },
    { id: 'equipe', rotulo: 'Equipe', icone: UserCog },
    { id: 'configuracao', rotulo: 'Configuração', icone: Settings },
    { id: 'ia', rotulo: 'Layon AI', icone: Sparkles },
    { id: 'plano', rotulo: 'Plano', icone: Crown, badge: totalNotificacoes },
  ];

  return (
    <CascaPainel
      titulo="Painel da loja"
      subtitulo={slug ? `/${slug}${perfil ? ` · ${perfil}` : ''}` : 'Layon Vitrine'}
      abas={abas}
      abaAtiva={aba}
      aoTrocarAba={setAba}
      aoSair={sair}
    >
      {aba === 'dashboard' && <AbaDashboard token={token} aoIrPara={setAba} />}
      {aba === 'produtos' && <AbaProdutos token={token} />}
      {aba === 'pedidos' && <AbaPedidos token={token} />}
      {aba === 'clientes' && <AbaClientes token={token} />}
      {aba === 'financeiro' && <AbaFinanceiro token={token} />}
      {aba === 'marketing' && <AbaMarketing token={token} />}
      {aba === 'equipe' && <AbaEquipe token={token} />}
      {aba === 'configuracao' && <AbaConfiguracaoLoja token={token} slug={slug} />}
      {aba === 'ia' && <AbaLayonAi token={token} />}
      {aba === 'plano' && <AbaPlano token={token} />}
    </CascaPainel>
  );
}

function LoginLojista({ aoEntrar }: { aoEntrar: (token: string, slug: string, perfil: string) => void }) {
  const [modo, setModo] = useState<'dono' | 'equipe'>('dono');
  const [slug, setSlug] = useState(() => {
    const daUrl = new URLSearchParams(window.location.search).get('slug');
    let salvo = '';
    try { salvo = localStorage.getItem('layon-painel-slug') ?? ''; } catch { /* sem storage */ }
    return daUrl || lerGuardado(CHAVE_SLUG_LOJISTA) || salvo;
  });
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [entrando, setEntrando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEntrando(true);
    setErro(null);
    try {
      const caminho = modo === 'dono' ? '/api/painel/login' : '/api/lojista/equipe/login';
      const dados = await api(caminho, {
        method: 'POST',
        body: { slug: slug.trim().toLowerCase(), email: email.trim(), senha },
      });
      if (!dados?.token) throw new ErroVitrine('O servidor não devolveu o acesso. Tente de novo.', 0);
      aoEntrar(dados.token, slug.trim().toLowerCase(), txt(dados.perfil));
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setEntrando(false);
    }
  };

  return (
    <TelaLoginPainel titulo="Painel da loja" subtitulo="Entre para cuidar de produtos, pedidos e vendas.">
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1" role="tablist" aria-label="Tipo de acesso">
        {([
          { id: 'dono' as const, rotulo: 'Sou o dono' },
          { id: 'equipe' as const, rotulo: 'Sou da equipe' },
        ]).map((op) => (
          <button
            key={op.id}
            type="button"
            role="tab"
            aria-selected={modo === op.id}
            onClick={() => setModo(op.id)}
            className={`min-h-[42px] cursor-pointer rounded-lg text-sm font-bold transition ${
              modo === op.id ? 'bg-gradient-to-r from-violet-600 to-orange-500 text-white' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {op.rotulo}
          </button>
        ))}
      </div>
      <form onSubmit={entrar} className="space-y-4">
        <Campo label="Endereço da loja (slug)" valor={slug} aoMudar={setSlug} obrigatorio
          placeholder="minha-loja" autoComplete="username"
          ajuda="É o final do link da sua loja: layonvitrine/esse-nome" />
        <Campo label="E-mail" valor={email} aoMudar={setEmail} tipo="email" obrigatorio
          placeholder="voce@exemplo.com" autoComplete="email" />
        <Campo label="Senha" valor={senha} aoMudar={setSenha} tipo="password" obrigatorio
          placeholder="Sua senha" autoComplete="current-password" />
        {erro && <Aviso texto={erro} tom="erro" />}
        <button type="submit" disabled={entrando} className={`${clsBtnPrimario} w-full`}>
          {entrando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          Entrar no painel
        </button>
      </form>
    </TelaLoginPainel>
  );
}

function CartaoMetrica({ icone: Icone, rotulo, valor, detalhe }: {
  icone: any; rotulo: string; valor: string; detalhe?: string;
}) {
  return (
    <div className={clsCard}>
      <div className="flex items-center gap-2 text-zinc-400">
        <Icone className="h-4 w-4 text-violet-400" aria-hidden="true" />
        <p className="text-[11px] font-bold uppercase tracking-[0.12em]">{rotulo}</p>
      </div>
      <p className="mt-2 truncate text-2xl font-extrabold tracking-tight text-zinc-50">{valor}</p>
      {detalhe && <p className="mt-1 text-[12px] leading-snug text-zinc-400">{detalhe}</p>}
    </div>
  );
}

function AbaDashboard({ token, aoIrPara }: { token: string; aoIrPara: (aba: string) => void }) {
  const { dados, erro, carregando, recarregar } = useCarga(
    () => api('/api/lojista/dashboard', { token }),
    [token],
  );
  if (carregando) return <Carregando texto="Carregando o resumo da loja…" />;
  if (erro) return <EstadoErro mensagem={erro} aoTentar={() => void recarregar()} />;

  const d: Obj = { ...(dados?.resumo ?? dados?.metricas ?? {}), ...(dados ?? {}) };
  const maisVendidos = lista(d.mais_vendidos ?? d.top_produtos ?? d.produtos_mais_vendidos);
  const estoqueBaixoLista = Array.isArray(d.estoque_baixo) ? d.estoque_baixo : lista(d.produtos_estoque_baixo);
  const estoqueBaixo = num(d.estoque_baixo, d.produtos_estoque_baixo_total) ?? (estoqueBaixoLista.length || null);

  return (
    <div>
      <h2 className="text-lg font-extrabold tracking-tight">Resumo da loja</h2>
      <p className="mt-0.5 text-sm text-zinc-400">Números reais vindos dos pedidos da sua vitrine.</p>
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CartaoMetrica icone={CircleDollarSign} rotulo="Vendas"
          valor={moeda(num(d.vendas_hoje, d.vendas, d.receita_hoje, d.receita, d.total_vendas))}
          detalhe={d.vendas_mes !== undefined ? `No mês: ${moeda(d.vendas_mes)}` : undefined} />
        <CartaoMetrica icone={ShoppingBag} rotulo="Pedidos"
          valor={String(num(d.pedidos_hoje, d.pedidos, d.total_pedidos) ?? '—')}
          detalhe={d.pedidos_pendentes !== undefined ? `${d.pedidos_pendentes} aguardando ação` : undefined} />
        <CartaoMetrica icone={Boxes} rotulo="Estoque baixo"
          valor={estoqueBaixo === null ? '—' : String(estoqueBaixo)}
          detalhe="Produtos pedindo reposição" />
        <CartaoMetrica icone={TrendingUp} rotulo="Ticket médio"
          valor={moeda(num(d.ticket_medio, d.ticket))} detalhe="Valor médio por pedido" />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className={clsCard} aria-label="Produtos mais vendidos">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-extrabold">Mais vendidos</h3>
            <button type="button" onClick={() => aoIrPara('produtos')}
              className="flex cursor-pointer items-center gap-1 text-[13px] font-bold text-violet-300 hover:text-violet-200">
              Ver produtos <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {maisVendidos.length === 0 ? (
            <p className="mt-3 text-sm leading-relaxed text-zinc-400">
              Ainda sem vendas registradas. Quando os primeiros pedidos chegarem, os campeões aparecem aqui.
            </p>
          ) : (
            <ol className="mt-3 space-y-2.5">
              {maisVendidos.slice(0, 8).map((p, i) => (
                <li key={idDe(p) || i} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-[11px] font-black text-violet-300">{i + 1}</span>
                    <span className="truncate font-medium text-zinc-200">{txt(p.nome, p.produto, 'Produto')}</span>
                  </span>
                  <span className="shrink-0 text-zinc-400">
                    {num(p.quantidade, p.vendidos, p.total_vendido) ?? '—'} un.
                    {p.receita !== undefined || p.total !== undefined ? ` · ${moeda(p.receita ?? p.total)}` : ''}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className={clsCard} aria-label="Estoque baixo">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-extrabold">Precisa de reposição</h3>
            <button type="button" onClick={() => aoIrPara('pedidos')}
              className="flex cursor-pointer items-center gap-1 text-[13px] font-bold text-violet-300 hover:text-violet-200">
              Ver pedidos <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {estoqueBaixoLista.length === 0 ? (
            <p className="mt-3 text-sm leading-relaxed text-zinc-400">
              Nenhum produto com estoque baixo no momento.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {estoqueBaixoLista.slice(0, 8).map((p, i) => (
                <li key={idDe(p) || i} className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate font-medium text-zinc-200">{txt(p.nome, 'Produto')}</span>
                  <Selo texto={`${num(p.estoque) ?? 0} em estoque`} tom={(num(p.estoque) ?? 0) <= 0 ? 'perigo' : 'alerta'} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

interface VariacaoForm { id?: string; tamanho: string; cor: string; sku: string; preco: string; estoque: string }

function AbaProdutos({ token }: { token: string }) {
  const produtos = useCarga(() => api('/api/lojista/produtos', { token }).then(lista), [token]);
  const categorias = useCarga(() => api('/api/lojista/categorias', { token }).then(lista), [token]);
  const [busca, setBusca] = useState('');
  const [formAberto, setFormAberto] = useState(false);
  const [editando, setEditando] = useState<Obj | null>(null);
  const [form, setForm] = useState<Obj>({});
  const [variacoes, setVariacoes] = useState<VariacaoForm[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; tom: 'ok' | 'erro' } | null>(null);
  const [ajuste, setAjuste] = useState<{ produto: Obj; delta: string } | null>(null);
  const [mostrarCategorias, setMostrarCategorias] = useState(false);

  const nomesCategorias = (categorias.dados ?? []).map((c) => txt(c.nome)).filter(Boolean);

  const abrirNovo = () => {
    setEditando(null);
    setForm({ status: 'ativo', destaque: false, tamanhos: '', cores: '' });
    setVariacoes([]);
    setFormAberto(true);
    setAviso(null);
  };

  const abrirEdicao = (p: Obj) => {
    setEditando(p);
    setForm({
      nome: txt(p.nome), preco: p.preco ?? '', preco_antigo: p.preco_antigo ?? '',
      categoria: txt(p.categoria, p.categoria_nome), descricao: txt(p.descricao),
      imagem_url: txt(p.imagem_url, p.imagem, p.foto), sku: txt(p.sku),
      custo: p.custo ?? '', estoque: p.estoque ?? '', status: txt(p.status, 'ativo'),
      destaque: Boolean(p.destaque),
      tamanhos: Array.isArray(p.tamanhos) ? p.tamanhos.join(', ') : txt(p.tamanhos),
      cores: Array.isArray(p.cores)
        ? p.cores.map((c: any) => (typeof c === 'string' ? c : txt(c.nome))).join(', ')
        : txt(p.cores),
    });
    setVariacoes((Array.isArray(p.variacoes) ? p.variacoes : []).map((v: Obj) => ({
      id: v.id ? String(v.id) : undefined,
      tamanho: txt(v.tamanho), cor: txt(v.cor), sku: txt(v.sku),
      preco: v.preco ?? '', estoque: v.estoque ?? '',
    })));
    setFormAberto(true);
    setAviso(null);
  };

  const campo = (chave: string) => (v: string) => setForm((f) => ({ ...f, [chave]: v }));

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setAviso(null);
    const separar = (v: any) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const corpo: Obj = {
      nome: String(form.nome ?? '').trim(),
      preco: num(form.preco),
      preco_antigo: num(form.preco_antigo),
      categoria: String(form.categoria ?? '').trim(),
      descricao: String(form.descricao ?? '').trim(),
      imagem_url: String(form.imagem_url ?? '').trim(),
      sku: String(form.sku ?? '').trim(),
      custo: num(form.custo),
      estoque: num(form.estoque) ?? 0,
      status: form.status || 'ativo',
      destaque: Boolean(form.destaque),
      tamanhos: separar(form.tamanhos),
      cores: separar(form.cores),
      variacoes: variacoes
        .filter((v) => v.tamanho.trim() || v.cor.trim())
        .map((v) => ({
          ...(v.id ? { id: v.id } : {}),
          tamanho: v.tamanho.trim(), cor: v.cor.trim(), sku: v.sku.trim(),
          preco: num(v.preco), estoque: num(v.estoque) ?? 0,
        })),
    };
    try {
      if (editando) {
        await api(`/api/lojista/produtos/${encodeURIComponent(idDe(editando))}`, {
          method: 'PUT', body: corpo, token,
        });
      } else {
        await api('/api/lojista/produtos', { method: 'POST', body: corpo, token });
      }
      setFormAberto(false);
      setEditando(null);
      setAviso({ texto: editando ? 'Produto atualizado.' : 'Produto criado e já aparece na vitrine.', tom: 'ok' });
      await produtos.recarregar();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : 'Erro ao salvar o produto.', tom: 'erro' });
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (p: Obj) => {
    if (!window.confirm(`Excluir o produto "${txt(p.nome)}"?`)) return;
    try {
      await api(`/api/lojista/produtos/${encodeURIComponent(idDe(p))}`, { method: 'DELETE', token });
      setAviso({ texto: 'Produto excluído.', tom: 'ok' });
      await produtos.recarregar();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : 'Erro ao excluir.', tom: 'erro' });
    }
  };

  const confirmarAjuste = async () => {
    if (!ajuste) return;
    const delta = num(ajuste.delta);
    if (delta === null || delta === 0) {
      setAviso({ texto: 'Informe quanto somar ou tirar do estoque (ex.: 10 ou -2).', tom: 'erro' });
      return;
    }
    try {
      await api('/api/lojista/estoque/ajuste', {
        method: 'POST',
        token,
        body: {
          produto_id: idDe(ajuste.produto),
          quantidade: delta,
          novo_estoque: Math.max(0, (num(ajuste.produto.estoque) ?? 0) + delta),
        },
      });
      setAjuste(null);
      setAviso({ texto: 'Estoque ajustado.', tom: 'ok' });
      await produtos.recarregar();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : 'Erro ao ajustar o estoque.', tom: 'erro' });
    }
  };

  const filtrados = (produtos.dados ?? []).filter((p) =>
    txt(p.nome, p.categoria, p.sku).toLowerCase().includes(busca.trim().toLowerCase()),
  );

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight">Produtos</h2>
          <p className="mt-0.5 text-sm text-zinc-400">Catálogo da vitrine, com tamanhos, cores e estoque por variação.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setMostrarCategorias((v) => !v)} className={clsBtnSecundario}>
            <Layers className="h-4 w-4" aria-hidden="true" /> Categorias
          </button>
          <button type="button" onClick={abrirNovo} className={clsBtnPrimario}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Novo produto
          </button>
        </div>
      </div>

      {aviso && <div className="mt-4"><Aviso texto={aviso.texto} tom={aviso.tom} /></div>}

      {mostrarCategorias && (
        <div className="mt-5 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5">
          <CrudGenerico
            token={token}
            endpoint="/api/lojista/categorias"
            titulo="Categorias da loja"
            subtitulo="Organizam a vitrine e os filtros que o cliente vê."
            rotuloNovo="Nova categoria"
            campos={[
              { chave: 'nome', label: 'Nome', obrigatorio: true, placeholder: 'Ex.: Vestidos' },
              { chave: 'ordem', label: 'Ordem na vitrine', tipo: 'number', placeholder: '1' },
              { chave: 'descricao', label: 'Descrição (opcional)', tipo: 'textarea' },
              { chave: 'ativo', label: 'Categoria ativa', tipo: 'checkbox' },
            ]}
            itemTitulo={(c) => txt(c.nome, 'Categoria')}
            itemDetalhe={(c) => [txt(c.descricao), c.ordem !== undefined && c.ordem !== null ? `Ordem ${c.ordem}` : '']
              .filter(Boolean).join(' · ')}
            itemSelo={(c) => (c.ativo === false ? { texto: 'Inativa', tom: 'neutro' } : null)}
            vazioTitulo="Nenhuma categoria ainda"
            vazioTexto="Crie categorias como Vestidos, Blusas ou Promoções para organizar a vitrine."
          />
        </div>
      )}

      {formAberto && (
        <form onSubmit={salvar} className={`${clsCard} mt-5 border-violet-400/25`}>
          <p className="mb-4 font-bold">{editando ? `Editar: ${txt(editando.nome)}` : 'Novo produto'}</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <Campo label="Nome do produto" valor={txt(form.nome)} aoMudar={campo('nome')} obrigatorio placeholder="Ex.: Vestido midi de linho" />
            </div>
            <label className="block min-w-0">
              <span className={clsLabel}>Categoria</span>
              <input className={clsInput} value={txt(form.categoria)} list="layon-categorias"
                placeholder="Ex.: Vestidos" onChange={(e) => campo('categoria')(e.target.value)} />
              <datalist id="layon-categorias">
                {nomesCategorias.map((n) => <option key={n} value={n} />)}
              </datalist>
            </label>
            <Campo label="Preço (R$)" valor={String(form.preco ?? '')} aoMudar={campo('preco')} tipo="number" step="0.01" min="0" obrigatorio placeholder="89,90" />
            <Campo label="Preço antigo (R$)" valor={String(form.preco_antigo ?? '')} aoMudar={campo('preco_antigo')} tipo="number" step="0.01" min="0" placeholder="Opcional, aparece riscado" />
            <Campo label="Custo (R$)" valor={String(form.custo ?? '')} aoMudar={campo('custo')} tipo="number" step="0.01" min="0" placeholder="Só você vê" />
            <Campo label="Estoque" valor={String(form.estoque ?? '')} aoMudar={campo('estoque')} tipo="number" min="0" placeholder="0" />
            <Campo label="SKU / código" valor={txt(form.sku)} aoMudar={campo('sku')} placeholder="Ex.: VEST-001" />
            <Selecao label="Status" valor={txt(form.status, 'ativo')} aoMudar={campo('status')} opcoes={[
              { valor: 'ativo', rotulo: 'Ativo na vitrine' },
              { valor: 'inativo', rotulo: 'Inativo (oculto)' },
              { valor: 'esgotado', rotulo: 'Esgotado' },
            ]} />
            <div className="sm:col-span-2 lg:col-span-3">
              <Campo label="Foto do produto (link da imagem)" valor={txt(form.imagem_url)} aoMudar={campo('imagem_url')}
                placeholder="https://…" ajuda="Cole o link de uma foto do produto. Sem foto, a vitrine mostra um fundo com a inicial do nome." />
              {txt(form.imagem_url) && (
                <img src={txt(form.imagem_url)} alt="Prévia do produto"
                  className="mt-3 h-32 w-24 rounded-xl border border-white/10 object-cover" />
              )}
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <AreaTexto label="Descrição" valor={txt(form.descricao)} aoMudar={campo('descricao')} linhas={3}
                placeholder="Conte tecido, caimento, medidas… A Layon AI pode ajudar na aba ao lado." />
            </div>
            <Campo label="Tamanhos (separados por vírgula)" valor={txt(form.tamanhos)} aoMudar={campo('tamanhos')} placeholder="P, M, G, GG" />
            <Campo label="Cores (separadas por vírgula)" valor={txt(form.cores)} aoMudar={campo('cores')} placeholder="Preto, Areia, Vinho" />
            <Interruptor label="Destaque na vitrine" valor={Boolean(form.destaque)}
              aoMudar={(v) => setForm((f) => ({ ...f, destaque: v }))} />
          </div>

          <div className="mt-6 rounded-2xl border border-white/[0.08] bg-black/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold">Variações (tamanho × cor)</p>
                <p className="text-[13px] text-zinc-400">Estoque e preço próprios por combinação. Sem variações, vale o estoque geral acima.</p>
              </div>
              <button type="button" className={clsBtnSecundario}
                onClick={() => setVariacoes((vs) => [...vs, { tamanho: '', cor: '', sku: '', preco: '', estoque: '' }])}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Adicionar variação
              </button>
            </div>
            {variacoes.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500">Nenhuma variação cadastrada.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {variacoes.map((v, i) => {
                  const mudar = (chave: keyof VariacaoForm) => (valor: string) =>
                    setVariacoes((vs) => vs.map((x, j) => (j === i ? { ...x, [chave]: valor } : x)));
                  return (
                    <li key={i} className="grid grid-cols-2 gap-3 rounded-xl border border-white/[0.07] p-3 sm:grid-cols-3 lg:grid-cols-6">
                      <Campo label="Tamanho" valor={v.tamanho} aoMudar={mudar('tamanho')} placeholder="M" />
                      <Campo label="Cor" valor={v.cor} aoMudar={mudar('cor')} placeholder="Preto" />
                      <Campo label="SKU" valor={v.sku} aoMudar={mudar('sku')} placeholder="Opcional" />
                      <Campo label="Preço (R$)" valor={String(v.preco)} aoMudar={mudar('preco')} tipo="number" step="0.01" min="0" placeholder="Igual ao produto" />
                      <Campo label="Estoque" valor={String(v.estoque)} aoMudar={mudar('estoque')} tipo="number" min="0" placeholder="0" />
                      <div className="flex items-end">
                        <button type="button" className={clsBtnPerigo}
                          onClick={() => setVariacoes((vs) => vs.filter((_, j) => j !== i))}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" /> Remover
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <button type="submit" disabled={salvando} className={clsBtnPrimario}>
              {salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {editando ? 'Salvar alterações' : 'Criar produto'}
            </button>
            <button type="button" onClick={() => setFormAberto(false)} className={clsBtnSecundario}>Cancelar</button>
          </div>
        </form>
      )}

      <div className="relative mt-5">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
        <input className={`${clsInput} pl-10`} value={busca} onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, categoria ou SKU…" aria-label="Buscar produtos" />
      </div>

      <div className="mt-4">
        {produtos.carregando ? <Carregando texto="Carregando produtos…" /> : produtos.erro ? (
          <EstadoErro mensagem={produtos.erro} aoTentar={() => void produtos.recarregar()} />
        ) : filtrados.length === 0 ? (
          <EstadoVazio
            titulo={busca ? 'Nada encontrado nessa busca' : 'Nenhum produto ainda'}
            texto={busca ? 'Tente outro nome ou limpe a busca.' : 'Cadastre o primeiro produto para ele aparecer na sua vitrine.'}
          />
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtrados.map((p, i) => {
              const estoque = num(p.estoque) ?? 0;
              const imagem = txt(p.imagem_url, p.imagem, p.foto);
              return (
                <li key={idDe(p) || i} className={`${clsCard} flex flex-col`}>
                  <div className="flex gap-3">
                    {imagem ? (
                      <img src={imagem} alt="" className="h-20 w-16 shrink-0 rounded-xl border border-white/10 object-cover" loading="lazy" />
                    ) : (
                      <span className="flex h-20 w-16 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600/40 to-orange-500/40 text-xl font-black text-white">
                        {txt(p.nome, '?').charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-bold leading-snug">{txt(p.nome, 'Produto')}</p>
                      <p className="mt-0.5 text-[12px] text-zinc-400">
                        {[txt(p.categoria, p.categoria_nome), txt(p.sku)].filter(Boolean).join(' · ') || 'Sem categoria'}
                      </p>
                      <p className="mt-1.5 flex flex-wrap items-baseline gap-2">
                        <span className="text-lg font-extrabold text-zinc-50">{moeda(p.preco)}</span>
                        {num(p.preco_antigo) !== null && (num(p.preco_antigo) ?? 0) > (num(p.preco) ?? 0) && (
                          <span className="text-[13px] text-zinc-500 line-through">{moeda(p.preco_antigo)}</span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Selo texto={rotuloStatus(p.status ?? 'ativo')} tom={tomStatus(txt(p.status, 'ativo'))} />
                    <Selo texto={estoque <= 0 ? 'Sem estoque' : `${estoque} em estoque`}
                      tom={estoque <= 0 ? 'perigo' : estoque <= 5 ? 'alerta' : 'neutro'} />
                    {Boolean(p.destaque) && <Selo texto="Destaque" tom="info" />}
                    {Array.isArray(p.variacoes) && p.variacoes.length > 0 && (
                      <Selo texto={`${p.variacoes.length} variações`} tom="neutro" />
                    )}
                  </div>
                  {ajuste && idDe(ajuste.produto) === idDe(p) ? (
                    <div className="mt-3 flex items-end gap-2">
                      <div className="flex-1">
                        <Campo label="Somar / tirar do estoque" valor={ajuste.delta}
                          aoMudar={(v) => setAjuste({ produto: p, delta: v })}
                          tipo="number" placeholder="Ex.: 10 ou -2" />
                      </div>
                      <button type="button" onClick={() => void confirmarAjuste()} className={clsBtnPrimario}>Aplicar</button>
                      <button type="button" onClick={() => setAjuste(null)} className={clsBtnSecundario} aria-label="Cancelar ajuste">
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap gap-1.5 pt-1">
                      <button type="button" onClick={() => abrirEdicao(p)} className={clsBtnSecundario}>
                        <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
                      </button>
                      <button type="button" onClick={() => setAjuste({ produto: p, delta: '' })} className={clsBtnSecundario}>
                        <Boxes className="h-4 w-4" aria-hidden="true" /> Estoque
                      </button>
                      <button type="button" onClick={() => void excluir(p)} className={clsBtnPerigo} aria-label={`Excluir ${txt(p.nome)}`}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

const FLUXO_PEDIDO: Record<string, { proximo: string; rotulo: string } | undefined> = {
  novo: { proximo: 'confirmado', rotulo: 'Confirmar pedido' },
  pendente: { proximo: 'confirmado', rotulo: 'Confirmar pedido' },
  confirmado: { proximo: 'preparando', rotulo: 'Começar a preparar' },
  preparando: { proximo: 'pronto', rotulo: 'Marcar como pronto' },
  pronto: { proximo: 'enviado', rotulo: 'Marcar como enviado' },
  enviado: { proximo: 'entregue', rotulo: 'Marcar como entregue' },
};

function itensDoPedido(pedido: Obj): string {
  const itens = lista(pedido.itens);
  if (itens.length === 0) return '';
  return itens.map((item) => {
    const qtd = num(item.quantidade) ?? 1;
    const nome = txt(item.nome, item.produto_nome, item.produto?.nome, 'Item');
    const variacao = [txt(item.tamanho, item.variacao?.tamanho), txt(item.cor, item.variacao?.cor)]
      .filter(Boolean).join(' · ');
    return `${qtd}× ${nome}${variacao ? ` (${variacao})` : ''}`;
  }).join(' · ');
}

function AbaPedidos({ token }: { token: string }) {
  const [filtro, setFiltro] = useState('');
  const { dados, erro, carregando, recarregar } = useCarga(
    () => api(`/api/lojista/pedidos${filtro ? `?status=${encodeURIComponent(filtro)}` : ''}`, { token }).then(lista),
    [token, filtro],
  );
  const [aviso, setAviso] = useState<{ texto: string; tom: 'ok' | 'erro' } | null>(null);
  const [atualizando, setAtualizando] = useState<string | null>(null);

  const mudarStatus = async (pedido: Obj, status: string) => {
    if (status === 'cancelado' && !window.confirm('Cancelar este pedido? O cliente deve ser avisado pela loja.')) return;
    setAtualizando(idDe(pedido));
    setAviso(null);
    try {
      await api(`/api/lojista/pedidos/${encodeURIComponent(idDe(pedido))}`, {
        method: 'PATCH', body: { status }, token,
      });
      setAviso({ texto: `Pedido marcado como ${rotuloStatus(status).toLowerCase()}.`, tom: 'ok' });
      await recarregar();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : 'Erro ao atualizar o pedido.', tom: 'erro' });
    } finally {
      setAtualizando(null);
    }
  };

  const filtros = [
    { valor: '', rotulo: 'Todos' },
    { valor: 'novo', rotulo: 'Novos' },
    { valor: 'confirmado', rotulo: 'Confirmados' },
    { valor: 'preparando', rotulo: 'Preparando' },
    { valor: 'pronto', rotulo: 'Prontos' },
    { valor: 'enviado', rotulo: 'Enviados' },
    { valor: 'entregue', rotulo: 'Entregues' },
    { valor: 'cancelado', rotulo: 'Cancelados' },
  ];

  return (
    <div>
      <h2 className="text-lg font-extrabold tracking-tight">Pedidos</h2>
      <p className="mt-0.5 text-sm text-zinc-400">Acompanhe e avance cada pedido até a entrega.</p>

      <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Filtrar por status">
        {filtros.map((f) => (
          <button key={f.valor} type="button" onClick={() => setFiltro(f.valor)}
            aria-pressed={filtro === f.valor}
            className={`min-h-[40px] shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-[13px] font-bold transition ${
              filtro === f.valor
                ? 'border-violet-400/70 bg-violet-500/20 text-violet-200'
                : 'border-white/12 text-zinc-400 hover:text-zinc-100'
            }`}>
            {f.rotulo}
          </button>
        ))}
      </div>

      {aviso && <div className="mt-4"><Aviso texto={aviso.texto} tom={aviso.tom} /></div>}

      <div className="mt-4">
        {carregando ? <Carregando texto="Carregando pedidos…" /> : erro ? (
          <EstadoErro mensagem={erro} aoTentar={() => void recarregar()} />
        ) : !dados || dados.length === 0 ? (
          <EstadoVazio
            titulo={filtro ? `Nenhum pedido ${rotuloStatus(filtro).toLowerCase()} por aqui` : 'Nenhum pedido ainda'}
            texto="Quando um cliente fechar compra na vitrine, o pedido aparece aqui na hora."
          />
        ) : (
          <ul className="space-y-3">
            {dados.map((pedido, i) => {
              const status = txt(pedido.status, 'novo').toLowerCase();
              const passo = FLUXO_PEDIDO[status];
              const cliente = pedido.cliente ?? {};
              const entrega = pedido.entrega ?? {};
              const pagamento = pedido.pagamento ?? {};
              const itens = itensDoPedido(pedido);
              return (
                <li key={idDe(pedido) || i} className={clsCard}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-bold">
                        Pedido {txt(pedido.numero, pedido.codigo, `#${idDe(pedido) || i + 1}`)}
                        <Selo texto={rotuloStatus(status)} tom={tomStatus(status)} />
                      </p>
                      <p className="mt-1 text-[13px] text-zinc-400">
                        {dataHoraFmt(pedido.criado_em ?? pedido.data ?? pedido.created_at)}
                        {txt(cliente.nome, pedido.cliente_nome) && ` · ${txt(cliente.nome, pedido.cliente_nome)}`}
                        {txt(cliente.telefone, pedido.cliente_telefone) && ` · ${txt(cliente.telefone, pedido.cliente_telefone)}`}
                      </p>
                    </div>
                    <p className="text-xl font-extrabold">{moeda(num(pedido.total, pedido.valor_total, pedido.valor))}</p>
                  </div>
                  {itens && <p className="mt-2.5 text-sm leading-relaxed text-zinc-300">{itens}</p>}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-zinc-400">
                    {txt(entrega.tipo, pedido.entrega_tipo) && (
                      <span className="flex items-center gap-1.5">
                        <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                        {txt(entrega.tipo, pedido.entrega_tipo) === 'entrega' ? 'Entrega' : 'Retirada na loja'}
                        {txt(entrega.endereco, pedido.endereco) && ` — ${txt(entrega.endereco, pedido.endereco)}`}
                      </span>
                    )}
                    {txt(pagamento.metodo, pedido.pagamento_metodo, pedido.forma_pagamento) && (
                      <span className="flex items-center gap-1.5">
                        <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                        Pagamento: {txt(pagamento.metodo, pedido.pagamento_metodo, pedido.forma_pagamento)}
                      </span>
                    )}
                    {txt(pedido.cupom, pedido.cupom_codigo) && (
                      <span className="flex items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5" aria-hidden="true" /> Cupom {txt(pedido.cupom, pedido.cupom_codigo)}
                      </span>
                    )}
                  </div>
                  {txt(pedido.observacao) && (
                    <p className="mt-2 rounded-xl bg-white/[0.04] px-3 py-2 text-[13px] text-zinc-300">
                      Obs.: {txt(pedido.observacao)}
                    </p>
                  )}
                  {(passo || !['entregue', 'cancelado', 'concluido'].includes(status)) && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {passo && (
                        <button type="button" disabled={atualizando === idDe(pedido)}
                          onClick={() => void mudarStatus(pedido, passo.proximo)} className={clsBtnPrimario}>
                          {atualizando === idDe(pedido) && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                          {passo.rotulo}
                        </button>
                      )}
                      {!['entregue', 'cancelado', 'concluido'].includes(status) && (
                        <button type="button" disabled={atualizando === idDe(pedido)}
                          onClick={() => void mudarStatus(pedido, 'cancelado')} className={clsBtnPerigo}>
                          <Ban className="h-4 w-4" aria-hidden="true" /> Cancelar pedido
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function AbaClientes({ token }: { token: string }) {
  const { dados, erro, carregando, recarregar } = useCarga(
    () => api('/api/lojista/clientes', { token }).then(lista),
    [token],
  );
  const [busca, setBusca] = useState('');
  const filtrados = (dados ?? []).filter((c) =>
    txt(c.nome, c.email, c.telefone).toLowerCase().includes(busca.trim().toLowerCase()),
  );

  return (
    <div>
      <h2 className="text-lg font-extrabold tracking-tight">Clientes</h2>
      <p className="mt-0.5 text-sm text-zinc-400">Quem já comprou ou se cadastrou na sua vitrine.</p>
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
        <input className={`${clsInput} pl-10`} value={busca} onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, e-mail ou telefone…" aria-label="Buscar clientes" />
      </div>
      <div className="mt-4">
        {carregando ? <Carregando texto="Carregando clientes…" /> : erro ? (
          <EstadoErro mensagem={erro} aoTentar={() => void recarregar()} />
        ) : filtrados.length === 0 ? (
          <EstadoVazio titulo={busca ? 'Nenhum cliente nessa busca' : 'Nenhum cliente ainda'}
            texto="Clientes aparecem aqui quando compram ou criam conta na vitrine." />
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtrados.map((c, i) => (
              <li key={idDe(c) || i} className={clsCard}>
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600/50 to-orange-500/50 font-black text-white">
                    {txt(c.nome, '?').charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-bold">{txt(c.nome, 'Cliente')}</p>
                    <p className="truncate text-[12px] text-zinc-400">{txt(c.email) || 'Sem e-mail'}</p>
                  </div>
                </div>
                {txt(c.telefone) && (
                  <p className="mt-3 flex items-center gap-1.5 text-[13px] text-zinc-300">
                    <Phone className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" /> {txt(c.telefone)}
                  </p>
                )}
                <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/[0.07] pt-3 text-center">
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Total gasto</dt>
                    <dd className="mt-0.5 truncate text-sm font-extrabold">{moeda(num(c.total_gasto, c.total_compras, c.valor_total))}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Pedidos</dt>
                    <dd className="mt-0.5 text-sm font-extrabold">{num(c.quantidade_pedidos, c.pedidos, c.total_pedidos) ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Última compra</dt>
                    <dd className="mt-0.5 text-sm font-extrabold">{dataFmt(c.ultima_compra ?? c.ultimo_pedido)}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function AbaFinanceiro({ token }: { token: string }) {
  const { dados, erro, carregando, recarregar } = useCarga(
    () => api('/api/lojista/financeiro', { token }),
    [token],
  );
  const d: Obj = { ...(dados?.resumo ?? {}), ...(dados ?? {}) };
  const receita = num(d.receita, d.receita_total, d.vendas, d.entradas);
  const despesas = num(d.despesas, d.despesas_total, d.total_despesas, d.saidas);
  const lucro = num(d.lucro, d.lucro_liquido) ?? (receita !== null && despesas !== null ? receita - despesas : null);
  const porPeriodo = lista(d.por_periodo ?? d.periodos ?? d.mensal ?? d.historico);

  return (
    <div>
      <h2 className="text-lg font-extrabold tracking-tight">Financeiro</h2>
      <p className="mt-0.5 text-sm text-zinc-400">Receita dos pedidos menos as despesas que você lança aqui.</p>
      {carregando ? <Carregando texto="Carregando o financeiro…" /> : erro ? (
        <div className="mt-4"><EstadoErro mensagem={erro} aoTentar={() => void recarregar()} /></div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CartaoMetrica icone={TrendingUp} rotulo="Receita" valor={moeda(receita)} />
            <CartaoMetrica icone={Receipt} rotulo="Despesas" valor={moeda(despesas)} />
            <CartaoMetrica icone={Wallet} rotulo="Lucro" valor={moeda(lucro)}
              detalhe={lucro !== null && lucro < 0 ? 'Negativo no período — revise custos e preços.' : undefined} />
          </div>
          {porPeriodo.length > 0 && (
            <section className={`${clsCard} mt-4`} aria-label="Resultado por período">
              <h3 className="font-extrabold">Por período</h3>
              <ul className="mt-3 divide-y divide-white/[0.06]">
                {porPeriodo.map((p, i) => (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <span className="font-medium text-zinc-200">{txt(p.periodo, p.mes, p.data, `Período ${i + 1}`)}</span>
                    <span className="text-zinc-400">
                      Receita {moeda(p.receita)} · Despesas {moeda(p.despesas)} ·{' '}
                      <strong className="text-zinc-100">Lucro {moeda(num(p.lucro) ?? ((num(p.receita) ?? 0) - (num(p.despesas) ?? 0)))}</strong>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <div className="mt-8">
        <CrudGenerico
          token={token}
          endpoint="/api/lojista/despesas"
          titulo="Despesas da loja"
          subtitulo="Aluguel, tecido, embalagem, anúncios… lance para o lucro ficar honesto."
          rotuloNovo="Lançar despesa"
          campos={[
            { chave: 'descricao', label: 'Descrição', obrigatorio: true, placeholder: 'Ex.: Embalagens do mês' },
            { chave: 'valor', label: 'Valor (R$)', tipo: 'number', obrigatorio: true, placeholder: '150,00' },
            { chave: 'categoria', label: 'Categoria', placeholder: 'Ex.: Operação' },
            { chave: 'data', label: 'Data', tipo: 'date' },
          ]}
          itemTitulo={(dsp) => txt(dsp.descricao, 'Despesa')}
          itemDetalhe={(dsp) => [moeda(dsp.valor), txt(dsp.categoria), dsp.data ? dataFmt(dsp.data) : '']
            .filter(Boolean).join(' · ')}
          vazioTitulo="Nenhuma despesa lançada"
          vazioTexto="Lance os custos da loja para acompanhar o lucro de verdade."
        />
      </div>
    </div>
  );
}

const CAMPOS_CUPOM: CampoDef[] = [
  { chave: 'codigo', label: 'Código do cupom', obrigatorio: true, placeholder: 'Ex.: BEMVINDO10' },
  {
    chave: 'tipo', label: 'Tipo de desconto', tipo: 'select',
    opcoes: [
      { valor: 'percentual', rotulo: 'Percentual (%)' },
      { valor: 'valor', rotulo: 'Valor fixo (R$)' },
    ],
  },
  { chave: 'valor', label: 'Desconto', tipo: 'number', obrigatorio: true, placeholder: '10' },
  { chave: 'valor_minimo', label: 'Compra mínima (R$)', tipo: 'number', placeholder: 'Opcional' },
  { chave: 'validade', label: 'Válido até', tipo: 'date' },
  { chave: 'limite_uso', label: 'Limite de usos', tipo: 'number', placeholder: 'Opcional' },
  { chave: 'ativo', label: 'Cupom ativo', tipo: 'checkbox' },
];

const detalheCupom = (c: Obj) => [
  c.tipo === 'valor' ? `${moeda(c.valor)} de desconto` : `${num(c.valor) ?? '—'}% de desconto`,
  num(c.valor_minimo) ? `mínimo ${moeda(c.valor_minimo)}` : '',
  c.validade ? `até ${dataFmt(c.validade)}` : '',
  num(c.usos, c.utilizado) !== null ? `${num(c.usos, c.utilizado)} usos` : '',
].filter(Boolean).join(' · ');

function AbaMarketing({ token }: { token: string }) {
  return (
    <CrudGenerico
      token={token}
      endpoint="/api/lojista/cupons"
      titulo="Marketing · Cupons"
      subtitulo="Cupons que o cliente digita no fechamento do pedido na vitrine."
      rotuloNovo="Novo cupom"
      campos={CAMPOS_CUPOM}
      preparar={(dados) => ({ ...dados, codigo: String(dados.codigo ?? '').trim().toUpperCase() })}
      itemTitulo={(c) => txt(c.codigo, 'Cupom')}
      itemDetalhe={detalheCupom}
      itemSelo={(c) => (c.ativo === false
        ? { texto: 'Inativo', tom: 'neutro' as const }
        : { texto: 'Ativo', tom: 'ok' as const })}
      vazioTitulo="Nenhum cupom criado"
      vazioTexto="Crie um cupom de boas-vindas para divulgar nas redes da loja."
    />
  );
}

function AbaEquipe({ token }: { token: string }) {
  return (
    <CrudGenerico
      token={token}
      endpoint="/api/lojista/equipe"
      titulo="Equipe da loja"
      subtitulo="Quem ajuda no atendimento entra com e-mail e senha próprios, pelo acesso de equipe."
      rotuloNovo="Adicionar pessoa"
      permitirEditar={false}
      campos={[
        { chave: 'nome', label: 'Nome', obrigatorio: true, placeholder: 'Nome da pessoa' },
        { chave: 'email', label: 'E-mail de acesso', tipo: 'email', obrigatorio: true, placeholder: 'pessoa@exemplo.com' },
        { chave: 'senha', label: 'Senha inicial', tipo: 'password', obrigatorio: true, ajuda: 'A pessoa usa essa senha no acesso de equipe. Combine uma troca depois do primeiro acesso.' },
        {
          chave: 'perfil', label: 'Perfil', tipo: 'select',
          opcoes: [
            { valor: 'vendedor', rotulo: 'Vendedor (pedidos e clientes)' },
            { valor: 'estoque', rotulo: 'Estoque (produtos)' },
            { valor: 'gerente', rotulo: 'Gerente (quase tudo)' },
            { valor: 'admin', rotulo: 'Administrador' },
          ],
        },
      ]}
      itemTitulo={(p) => txt(p.nome, p.email, 'Pessoa da equipe')}
      itemDetalhe={(p) => [txt(p.email), p.criado_em ? `desde ${dataFmt(p.criado_em)}` : ''].filter(Boolean).join(' · ')}
      itemSelo={(p) => (txt(p.perfil) ? { texto: txt(p.perfil), tom: 'info' as const } : null)}
      vazioTitulo="Só você por enquanto"
      vazioTexto="Adicione quem ajuda na loja para cada um entrar com o próprio acesso."
    />
  );
}

function AbaConfiguracaoLoja({ token, slug }: { token: string; slug: string }) {
  const { dados, erro, carregando, recarregar } = useCarga(
    () => api('/api/lojista/configuracao', { token }),
    [token],
  );
  const [form, setForm] = useState<Obj>({});
  const [original, setOriginal] = useState<Obj>({});
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; tom: 'ok' | 'erro' } | null>(null);

  useEffect(() => {
    if (!dados) return;
    const cfg: Obj = dados.configuracao ?? dados.config ?? dados;
    setOriginal(cfg);
    setForm({
      nome: txt(cfg.nome, dados.loja?.nome),
      descricao: txt(cfg.descricao, cfg.slogan),
      whatsapp: txt(cfg.whatsapp, dados.loja?.whatsapp),
      logo_url: txt(cfg.logo_url, cfg.logo),
      banner_url: txt(cfg.banner_url, cfg.banner),
      cor_primaria: txt(cfg.cor_primaria, cfg.cor_accent, cfg.cor, '#7c3aed'),
      cor_secundaria: txt(cfg.cor_secundaria, '#ff7a1a'),
      cor_fundo: txt(cfg.cor_fundo, cfg.cor_canvas, '#faf7f2'),
      frete_valor: cfg.frete_valor ?? cfg.frete ?? '',
      frete_gratis_acima: cfg.frete_gratis_acima ?? '',
      link_pagamento: txt(cfg.link_pagamento, cfg.pagamento_link),
      pixel_id: txt(cfg.pixel_id, cfg.meta_pixel_id),
      analytics_id: txt(cfg.analytics_id, cfg.google_analytics_id, cfg.ga_id),
      seo_titulo: txt(cfg.seo_titulo, cfg.titulo_seo),
      seo_descricao: txt(cfg.seo_descricao, cfg.descricao_seo),
    });
  }, [dados]);

  const campo = (chave: string) => (v: string) => setForm((f) => ({ ...f, [chave]: v }));

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setAviso(null);
    try {
      await api('/api/lojista/configuracao', {
        method: 'PUT',
        token,
        body: {
          ...original,
          ...form,
          frete_valor: num(form.frete_valor),
          frete_gratis_acima: num(form.frete_gratis_acima),
        },
      });
      setAviso({ texto: 'Configuração salva. A vitrine já usa as novas cores e informações.', tom: 'ok' });
      await recarregar();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : 'Erro ao salvar a configuração.', tom: 'erro' });
    } finally {
      setSalvando(false);
    }
  };

  if (carregando) return <Carregando texto="Carregando a configuração…" />;
  if (erro) return <EstadoErro mensagem={erro} aoTentar={() => void recarregar()} />;

  const corCampo = (chave: string, label: string) => (
    <label className="block min-w-0">
      <span className={clsLabel}>{label}</span>
      <span className="flex items-center gap-2">
        <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(txt(form[chave])) ? txt(form[chave]) : '#7c3aed'}
          onChange={(e) => campo(chave)(e.target.value)}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-white/10 bg-white/[0.04] p-1"
          aria-label={`${label} (seletor de cor)`} />
        <input className={clsInput} value={txt(form[chave])} onChange={(e) => campo(chave)(e.target.value)}
          placeholder="#7c3aed" aria-label={label} />
      </span>
    </label>
  );

  return (
    <form onSubmit={salvar}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight">Configuração da loja</h2>
          <p className="mt-0.5 text-sm text-zinc-400">Identidade, frete, pagamento e rastreamento da vitrine.</p>
        </div>
        {slug && (
          <a href={`/${slug}/loja`} target="_blank" rel="noreferrer" className={clsBtnSecundario}>
            <Store className="h-4 w-4" aria-hidden="true" /> Ver minha loja
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
      </div>

      {aviso && <div className="mt-4"><Aviso texto={aviso.texto} tom={aviso.tom} /></div>}

      <section className={`${clsCard} mt-5`} aria-label="Identidade">
        <h3 className="font-extrabold">Identidade</h3>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Nome da loja" valor={txt(form.nome)} aoMudar={campo('nome')} placeholder="Nome que aparece no topo" />
          <Campo label="WhatsApp da loja" valor={txt(form.whatsapp)} aoMudar={campo('whatsapp')} placeholder="(31) 99999-9999" tipo="tel" />
          <div className="sm:col-span-2">
            <AreaTexto label="Descrição curta" valor={txt(form.descricao)} aoMudar={campo('descricao')} linhas={2}
              placeholder="Uma frase sobre a loja, aparece no topo da vitrine." />
          </div>
          <Campo label="Logo (link da imagem)" valor={txt(form.logo_url)} aoMudar={campo('logo_url')} placeholder="https://…" />
          <Campo label="Banner do topo (link da imagem)" valor={txt(form.banner_url)} aoMudar={campo('banner_url')} placeholder="https://…" />
          {(txt(form.logo_url) || txt(form.banner_url)) && (
            <div className="flex items-end gap-3 sm:col-span-2">
              {txt(form.logo_url) && <img src={txt(form.logo_url)} alt="Prévia da logo" className="h-16 w-16 rounded-2xl border border-white/10 object-cover" />}
              {txt(form.banner_url) && <img src={txt(form.banner_url)} alt="Prévia do banner" className="h-16 flex-1 rounded-2xl border border-white/10 object-cover" />}
            </div>
          )}
          {corCampo('cor_primaria', 'Cor principal')}
          {corCampo('cor_secundaria', 'Cor de destaque')}
          {corCampo('cor_fundo', 'Cor de fundo')}
          <div className="flex items-end">
            <div className="w-full rounded-2xl border border-white/10 p-3" style={{ background: txt(form.cor_fundo, '#faf7f2') }}>
              <p className="text-[11px] font-bold uppercase tracking-wide" style={{ color: txt(form.cor_primaria, '#7c3aed') }}>
                Prévia das cores
              </p>
              <span className="mt-2 inline-block rounded-full px-4 py-1.5 text-[13px] font-bold text-white"
                style={{ background: `linear-gradient(90deg, ${txt(form.cor_primaria, '#7c3aed')}, ${txt(form.cor_secundaria, '#ff7a1a')})` }}>
                Botão da vitrine
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className={`${clsCard} mt-4`} aria-label="Frete e pagamento">
        <h3 className="font-extrabold">Frete e pagamento</h3>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Frete padrão (R$)" valor={String(form.frete_valor ?? '')} aoMudar={campo('frete_valor')}
            tipo="number" step="0.01" min="0" placeholder="Ex.: 12,00" />
          <Campo label="Frete grátis acima de (R$)" valor={String(form.frete_gratis_acima ?? '')} aoMudar={campo('frete_gratis_acima')}
            tipo="number" step="0.01" min="0" placeholder="Opcional" />
          <div className="sm:col-span-2">
            <Campo label="Link de pagamento" valor={txt(form.link_pagamento)} aoMudar={campo('link_pagamento')}
              placeholder="https://… (Mercado Pago, PicPay, banco…)"
              ajuda="Quando preenchido, o cliente vê o botão de pagar logo depois de fechar o pedido." />
          </div>
        </div>
      </section>

      <section className={`${clsCard} mt-4`} aria-label="Rastreamento e SEO">
        <h3 className="font-extrabold">Rastreamento e Google (SEO)</h3>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Pixel da Meta (ID)" valor={txt(form.pixel_id)} aoMudar={campo('pixel_id')} placeholder="Só o número do pixel" />
          <Campo label="Google Analytics (ID)" valor={txt(form.analytics_id)} aoMudar={campo('analytics_id')} placeholder="G-XXXXXXXXXX" />
          <Campo label="Título para o Google" valor={txt(form.seo_titulo)} aoMudar={campo('seo_titulo')} placeholder="Nome da loja + o que ela vende" />
          <Campo label="Descrição para o Google" valor={txt(form.seo_descricao)} aoMudar={campo('seo_descricao')} placeholder="Uma frase que aparece na busca" />
        </div>
      </section>

      <button type="submit" disabled={salvando} className={`${clsBtnPrimario} mt-5 w-full sm:w-auto`}>
        {salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Salvar configuração
      </button>
    </form>
  );
}

function AbaLayonAi({ token }: { token: string }) {
  const [tipo, setTipo] = useState<'descricao' | 'preco' | 'promocao'>('descricao');
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('');
  const [preco, setPreco] = useState('');
  const [custo, setCusto] = useState('');
  const [contexto, setContexto] = useState('');
  const [gerando, setGerando] = useState(false);
  const [resultado, setResultado] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [semChave, setSemChave] = useState(false);
  const [copiado, setCopiado] = useState(false);

  const gerar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGerando(true);
    setErro(null);
    setSemChave(false);
    setResultado('');
    setCopiado(false);
    try {
      const dados = await api('/api/lojista/ia/gerar', {
        method: 'POST',
        token,
        body: {
          tipo,
          dados: {
            nome: nome.trim(), categoria: categoria.trim(),
            preco: num(preco), custo: num(custo), contexto: contexto.trim(),
          },
        },
      });
      const texto = txt(dados?.texto, dados?.resultado, dados?.descricao, dados?.conteudo, dados?.sugestao);
      if (!texto) throw new ErroVitrine('A IA respondeu sem texto. Tente de novo com mais detalhes.', 0);
      setResultado(texto);
    } catch (err) {
      if (err instanceof ErroVitrine && err.status === 503) setSemChave(true);
      else setErro(err instanceof Error ? err.message : 'Erro ao gerar com a IA.');
    } finally {
      setGerando(false);
    }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(resultado);
      setCopiado(true);
    } catch { /* clipboard indisponível: o texto segue selecionável */ }
  };

  const tipos = [
    { id: 'descricao' as const, rotulo: 'Descrição de produto', ajuda: 'Texto de venda para a página do produto.' },
    { id: 'preco' as const, rotulo: 'Sugestão de preço', ajuda: 'Ideia de preço a partir do custo informado.' },
    { id: 'promocao' as const, rotulo: 'Texto de promoção', ajuda: 'Chamada para divulgar uma oferta nas redes.' },
  ];

  return (
    <div>
      <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
        <Sparkles className="h-5 w-5 text-violet-400" aria-hidden="true" /> Layon AI
      </h2>
      <p className="mt-0.5 max-w-xl text-sm text-zinc-400">
        Ajuda para escrever descrição, pensar preço e montar promoção. Confira sempre antes de publicar — a palavra final é sua.
      </p>

      <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-3" role="group" aria-label="O que gerar">
        {tipos.map((t) => (
          <button key={t.id} type="button" onClick={() => setTipo(t.id)} aria-pressed={tipo === t.id}
            className={`cursor-pointer rounded-2xl border p-4 text-left transition ${
              tipo === t.id ? 'border-violet-400/70 bg-violet-500/15' : 'border-white/10 bg-white/[0.03] hover:border-violet-400/40'
            }`}>
            <span className="block font-bold">{t.rotulo}</span>
            <span className="mt-1 block text-[13px] leading-snug text-zinc-400">{t.ajuda}</span>
          </button>
        ))}
      </div>

      <form onSubmit={gerar} className={`${clsCard} mt-4`}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Produto" valor={nome} aoMudar={setNome} obrigatorio placeholder="Ex.: Vestido midi de linho" />
          <Campo label="Categoria" valor={categoria} aoMudar={setCategoria} placeholder="Ex.: Vestidos" />
          <Campo label="Preço atual (R$)" valor={preco} aoMudar={setPreco} tipo="number" step="0.01" min="0" placeholder="Opcional" />
          <Campo label="Custo (R$)" valor={custo} aoMudar={setCusto} tipo="number" step="0.01" min="0" placeholder="Ajuda na sugestão de preço" />
          <div className="sm:col-span-2">
            <AreaTexto label="Detalhes que a IA deve saber" valor={contexto} aoMudar={setContexto} linhas={3}
              placeholder="Tecido, tamanhos, público, ocasião de uso, desconto que quer dar…" />
          </div>
        </div>
        {erro && <div className="mt-4"><Aviso texto={erro} tom="erro" /></div>}
        {semChave && (
          <div className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/[0.08] p-4" role="status">
            <p className="font-bold text-amber-200">A Layon AI ainda não está configurada nesta plataforma.</p>
            <p className="mt-1 text-sm leading-relaxed text-amber-100/80">
              Falta a chave de IA no Super Admin SaaS. Assim que ela for cadastrada, a geração passa a funcionar aqui — sem você precisar fazer nada.
            </p>
          </div>
        )}
        <button type="submit" disabled={gerando} className={`${clsBtnPrimario} mt-5 w-full sm:w-auto`}>
          {gerando
            ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            : <Sparkles className="h-4 w-4" aria-hidden="true" />}
          {gerando ? 'Gerando…' : 'Gerar com a Layon AI'}
        </button>
      </form>

      {resultado && (
        <section className={`${clsCard} mt-4 border-violet-400/25`} aria-label="Texto gerado">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-extrabold">Texto gerado</h3>
            <button type="button" onClick={() => void copiar()} className={clsBtnSecundario}>
              {copiado ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copiado ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">{resultado}</p>
        </section>
      )}
    </div>
  );
}

function AbaPlano({ token }: { token: string }) {
  const plano = useCarga(() => api('/api/lojista/plano', { token }), [token]);
  const notificacoes = useCarga(
    () => api('/api/lojista/notificacoes', { token }).then(lista),
    [token],
  );
  const p: Obj = plano.dados?.plano ?? plano.dados?.assinatura ?? plano.dados ?? {};
  const limites = lista(p.limites).length > 0
    ? lista(p.limites)
    : [
        { rotulo: 'Produtos', valor: num(p.limite_produtos, p.produtos_limite), uso: num(p.produtos_usados, p.uso_produtos) },
        { rotulo: 'Pedidos no mês', valor: num(p.limite_pedidos, p.pedidos_limite), uso: num(p.pedidos_usados, p.uso_pedidos) },
        { rotulo: 'Pessoas na equipe', valor: num(p.limite_equipe, p.equipe_limite), uso: num(p.equipe_usada, p.uso_equipe) },
      ].filter((l) => l.valor !== null);

  return (
    <div className="space-y-8">
      <section aria-label="Plano atual">
        <h2 className="text-lg font-extrabold tracking-tight">Seu plano</h2>
        <div className="mt-4">
          {plano.carregando ? <Carregando texto="Carregando o plano…" /> : plano.erro ? (
            <EstadoErro mensagem={plano.erro} aoTentar={() => void plano.recarregar()} />
          ) : (
            <div className="overflow-hidden rounded-3xl border border-violet-400/25 bg-gradient-to-br from-violet-600/25 via-white/[0.03] to-orange-500/15 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.16em] text-violet-300">
                    <Crown className="h-4 w-4" aria-hidden="true" /> Plano atual
                  </p>
                  <p className="mt-1.5 text-3xl font-extrabold tracking-tight">{txt(p.nome, p.plano_nome, 'Plano da loja')}</p>
                  {txt(p.descricao) && <p className="mt-1 max-w-md text-sm text-zinc-300">{txt(p.descricao)}</p>}
                </div>
                <div className="text-right">
                  <p className="text-2xl font-extrabold">{moeda(num(p.preco_mensal, p.preco, p.valor))}</p>
                  <p className="text-[12px] text-zinc-400">por mês</p>
                  {txt(p.status) && <div className="mt-2"><Selo texto={rotuloStatus(p.status)} tom={tomStatus(txt(p.status))} /></div>}
                </div>
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                {(p.vencimento || p.data_vencimento || p.proxima_cobranca) && (
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-zinc-400">Vencimento</dt>
                    <dd className="mt-0.5 font-bold">{dataFmt(p.vencimento ?? p.data_vencimento ?? p.proxima_cobranca)}</dd>
                  </div>
                )}
                {limites.map((l: Obj, i: number) => (
                  <div key={i}>
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-zinc-400">{txt(l.rotulo, l.nome)}</dt>
                    <dd className="mt-0.5 font-bold">
                      {num(l.uso) !== null ? `${num(l.uso)} de ` : ''}{num(l.valor, l.limite) ?? '—'}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-5 text-[13px] leading-relaxed text-zinc-400">
                Para trocar de plano ou tirar dúvida da cobrança, fale com a Layon Dev pelo WhatsApp de suporte.
              </p>
            </div>
          )}
        </div>
      </section>

      <section aria-label="Notificações">
        <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
          <Bell className="h-5 w-5 text-violet-400" aria-hidden="true" /> Notificações
        </h2>
        <div className="mt-4">
          {notificacoes.carregando ? <Carregando texto="Carregando notificações…" /> : notificacoes.erro ? (
            <EstadoErro mensagem={notificacoes.erro} aoTentar={() => void notificacoes.recarregar()} />
          ) : !notificacoes.dados || notificacoes.dados.length === 0 ? (
            <EstadoVazio titulo="Nenhuma notificação" texto="Avisos de pedidos, estoque e cobrança aparecem aqui." />
          ) : (
            <ul className="space-y-2.5">
              {notificacoes.dados.map((n, i) => (
                <li key={idDe(n) || i} className={`${clsCard} flex gap-3 ${n.lida ? 'opacity-70' : 'border-violet-400/30'}`}>
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.lida ? 'bg-zinc-600' : 'bg-orange-400'}`} aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-bold leading-snug">{txt(n.titulo, n.mensagem, 'Aviso')}</p>
                    {txt(n.titulo) && txt(n.mensagem, n.texto) && (
                      <p className="mt-0.5 text-sm leading-relaxed text-zinc-400">{txt(n.mensagem, n.texto)}</p>
                    )}
                    <p className="mt-1 text-[12px] text-zinc-500">{dataHoraFmt(n.criado_em ?? n.data ?? n.created_at)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Super Admin SaaS (/admin/saas)                                   */
/* ------------------------------------------------------------------ */

export function SuperAdminSaas() {
  const [token, setToken] = useState<string | null>(() => lerGuardado(CHAVE_TOKEN_ADMIN));
  const [aba, setAba] = useState('resumo');

  useEffect(() => { document.title = 'Super Admin SaaS — Layon Vitrine'; }, []);

  const sair = () => {
    guardar(CHAVE_TOKEN_ADMIN, null);
    setToken(null);
  };

  if (!token) return <LoginAdmin aoEntrar={(t) => { guardar(CHAVE_TOKEN_ADMIN, t); setToken(t); }} />;

  const abas: AbaDef[] = [
    { id: 'resumo', rotulo: 'Resumo', icone: LayoutDashboard },
    { id: 'planos', rotulo: 'Planos', icone: Crown },
    { id: 'assinaturas', rotulo: 'Assinaturas', icone: Receipt },
    { id: 'lojistas', rotulo: 'Lojistas', icone: Building2 },
    { id: 'cupons', rotulo: 'Cupons da plataforma', icone: Percent },
    { id: 'configuracao', rotulo: 'Configuração', icone: Settings },
  ];

  return (
    <CascaPainel
      titulo="Super Admin SaaS"
      subtitulo="Layon Vitrine · visão da plataforma"
      abas={abas}
      abaAtiva={aba}
      aoTrocarAba={setAba}
      aoSair={sair}
    >
      {aba === 'resumo' && <AdminResumo token={token} />}
      {aba === 'planos' && <AdminPlanos token={token} />}
      {aba === 'assinaturas' && <AdminAssinaturas token={token} />}
      {aba === 'lojistas' && <AdminLojistas token={token} />}
      {aba === 'cupons' && (
        <CrudGenerico
          token={token}
          endpoint="/api/admin/cupons-plataforma"
          titulo="Cupons da plataforma"
          subtitulo="Desconto na assinatura dos planos, para campanhas da Layon Vitrine."
          rotuloNovo="Novo cupom"
          campos={CAMPOS_CUPOM}
          preparar={(dados) => ({ ...dados, codigo: String(dados.codigo ?? '').trim().toUpperCase() })}
          itemTitulo={(c) => txt(c.codigo, 'Cupom')}
          itemDetalhe={detalheCupom}
          itemSelo={(c) => (c.ativo === false
            ? { texto: 'Inativo', tom: 'neutro' as const }
            : { texto: 'Ativo', tom: 'ok' as const })}
          vazioTitulo="Nenhum cupom da plataforma"
          vazioTexto="Crie um cupom para divulgar a plataforma com desconto no primeiro mês, por exemplo."
        />
      )}
      {aba === 'configuracao' && <AdminConfiguracao token={token} />}
    </CascaPainel>
  );
}

function LoginAdmin({ aoEntrar }: { aoEntrar: (token: string) => void }) {
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [entrando, setEntrando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEntrando(true);
    setErro(null);
    try {
      const dados = await api('/api/admin/login', {
        method: 'POST', body: { usuario: usuario.trim(), senha },
      });
      if (!dados?.token) throw new ErroVitrine('O servidor não devolveu o acesso. Tente de novo.', 0);
      aoEntrar(dados.token);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setEntrando(false);
    }
  };

  return (
    <TelaLoginPainel titulo="Super Admin SaaS" subtitulo="Área da plataforma Layon Vitrine. Acesso restrito.">
      <form onSubmit={entrar} className="space-y-4">
        <Campo label="Usuário" valor={usuario} aoMudar={setUsuario} obrigatorio autoComplete="username" placeholder="Seu usuário de admin" />
        <Campo label="Senha" valor={senha} aoMudar={setSenha} tipo="password" obrigatorio autoComplete="current-password" placeholder="Sua senha" />
        {erro && <Aviso texto={erro} tom="erro" />}
        <button type="submit" disabled={entrando} className={`${clsBtnPrimario} w-full`}>
          {entrando
            ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
          Entrar
        </button>
      </form>
    </TelaLoginPainel>
  );
}

function AdminResumo({ token }: { token: string }) {
  const { dados, erro, carregando, recarregar } = useCarga(
    () => api('/api/admin/saas/resumo', { token }),
    [token],
  );
  if (carregando) return <Carregando texto="Carregando o resumo da plataforma…" />;
  if (erro) return <EstadoErro mensagem={erro} aoTentar={() => void recarregar()} />;

  const d: Obj = { ...(dados?.resumo ?? dados?.metricas ?? {}), ...(dados ?? {}) };
  const recentes = lista(d.assinaturas_recentes ?? d.lojistas_recentes ?? d.recentes);

  return (
    <div>
      <h2 className="text-lg font-extrabold tracking-tight">Resumo da plataforma</h2>
      <p className="mt-0.5 text-sm text-zinc-400">Receita recorrente e movimento de todas as lojas.</p>
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CartaoMetrica icone={CircleDollarSign} rotulo="MRR"
          valor={moeda(num(d.mrr, d.receita_recorrente, d.receita_mensal))}
          detalhe="Receita recorrente mensal das assinaturas" />
        <CartaoMetrica icone={Building2} rotulo="Lojistas"
          valor={String(num(d.lojistas, d.total_lojistas, d.lojas) ?? '—')}
          detalhe={num(d.lojistas_ativos, d.lojas_ativas) !== null
            ? `${num(d.lojistas_ativos, d.lojas_ativas)} ativos` : undefined} />
        <CartaoMetrica icone={ShoppingBag} rotulo="Pedidos"
          valor={String(num(d.pedidos, d.total_pedidos) ?? '—')}
          detalhe={num(d.pedidos_mes) !== null ? `${num(d.pedidos_mes)} neste mês` : undefined} />
        <CartaoMetrica icone={TrendingUp} rotulo="Volume vendido"
          valor={moeda(num(d.volume, d.volume_vendas, d.gmv, d.total_vendido))}
          detalhe="Soma dos pedidos das lojas" />
      </div>
      {(num(d.inadimplentes) !== null || num(d.suspensos) !== null || num(d.assinaturas_ativas) !== null) && (
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {num(d.assinaturas_ativas) !== null && (
            <CartaoMetrica icone={Receipt} rotulo="Assinaturas ativas" valor={String(num(d.assinaturas_ativas))} />
          )}
          {num(d.inadimplentes) !== null && (
            <CartaoMetrica icone={AlertTriangle} rotulo="Inadimplentes" valor={String(num(d.inadimplentes))} />
          )}
          {num(d.suspensos) !== null && (
            <CartaoMetrica icone={Ban} rotulo="Suspensos" valor={String(num(d.suspensos))} />
          )}
          {num(d.novos_lojistas_mes, d.novos_mes) !== null && (
            <CartaoMetrica icone={Users} rotulo="Novos no mês" valor={String(num(d.novos_lojistas_mes, d.novos_mes))} />
          )}
        </div>
      )}
      {recentes.length > 0 && (
        <section className={`${clsCard} mt-6`} aria-label="Movimento recente">
          <h3 className="font-extrabold">Movimento recente</h3>
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {recentes.slice(0, 10).map((r, i) => (
              <li key={idDe(r) || i} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0">
                  <strong className="text-zinc-100">{txt(r.nome, r.loja, r.slug, 'Loja')}</strong>
                  {txt(r.plano, r.plano_nome) && <span className="text-zinc-400"> · {txt(r.plano, r.plano_nome)}</span>}
                </span>
                <span className="flex items-center gap-2 text-zinc-400">
                  {dataFmt(r.criado_em ?? r.data)}
                  {txt(r.status) && <Selo texto={rotuloStatus(r.status)} tom={tomStatus(txt(r.status))} />}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function AdminPlanos({ token }: { token: string }) {
  return (
    <CrudGenerico
      token={token}
      endpoint="/api/admin/planos"
      titulo="Planos da plataforma"
      subtitulo="Preços e limites que os lojistas contratam."
      rotuloNovo="Novo plano"
      campos={[
        { chave: 'nome', label: 'Nome do plano', obrigatorio: true, placeholder: 'Ex.: Profissional' },
        { chave: 'preco_mensal', label: 'Preço mensal (R$)', tipo: 'number', obrigatorio: true, placeholder: '49,90' },
        { chave: 'preco_anual', label: 'Preço anual (R$)', tipo: 'number', placeholder: 'Opcional' },
        { chave: 'limite_produtos', label: 'Limite de produtos', tipo: 'number', placeholder: 'Ex.: 200' },
        { chave: 'limite_pedidos', label: 'Limite de pedidos/mês', tipo: 'number', placeholder: 'Ex.: 500' },
        { chave: 'limite_equipe', label: 'Limite de equipe', tipo: 'number', placeholder: 'Ex.: 3' },
        { chave: 'descricao', label: 'Descrição', tipo: 'textarea', placeholder: 'O que esse plano entrega' },
        { chave: 'destaque', label: 'Plano em destaque', tipo: 'checkbox' },
        { chave: 'ativo', label: 'Plano ativo', tipo: 'checkbox' },
      ]}
      itemTitulo={(p) => txt(p.nome, 'Plano')}
      itemDetalhe={(p) => [
        `${moeda(num(p.preco_mensal, p.preco))}/mês`,
        num(p.preco_anual) !== null ? `${moeda(p.preco_anual)}/ano` : '',
        num(p.limite_produtos) !== null ? `até ${num(p.limite_produtos)} produtos` : '',
        num(p.limite_pedidos) !== null ? `${num(p.limite_pedidos)} pedidos/mês` : '',
        num(p.limite_equipe) !== null ? `equipe de ${num(p.limite_equipe)}` : '',
        txt(p.descricao),
      ].filter(Boolean).join(' · ')}
      itemSelo={(p) => (p.ativo === false
        ? { texto: 'Inativo', tom: 'neutro' as const }
        : p.destaque
          ? { texto: 'Destaque', tom: 'info' as const }
          : { texto: 'Ativo', tom: 'ok' as const })}
      vazioTitulo="Nenhum plano cadastrado"
      vazioTexto="Crie o primeiro plano para os lojistas poderem assinar."
    />
  );
}

function slugDaAssinatura(a: Obj): string {
  return txt(a.slug, a.loja_slug, a.lojista_slug, a.loja?.slug);
}

function AdminAssinaturas({ token }: { token: string }) {
  const assinaturas = useCarga(
    () => api('/api/admin/assinaturas', { token }).then(lista),
    [token],
  );
  const planos = useCarga(() => api('/api/admin/planos', { token }).then(lista), [token]);
  const [editando, setEditando] = useState<string | null>(null);
  const [form, setForm] = useState<Obj>({});
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; tom: 'ok' | 'erro' } | null>(null);
  const [busca, setBusca] = useState('');

  const abrirEdicao = (a: Obj) => {
    setEditando(slugDaAssinatura(a));
    setForm({
      plano_id: txt(a.plano_id, a.plano?.id, a.plano),
      status: txt(a.status, 'ativa'),
      vencimento: txt(a.vencimento, a.data_vencimento).slice(0, 10),
    });
    setAviso(null);
  };

  const salvar = async (a: Obj) => {
    const slug = slugDaAssinatura(a);
    setSalvando(true);
    setAviso(null);
    try {
      await api(`/api/admin/assinaturas/${encodeURIComponent(slug)}`, {
        method: 'PUT',
        token,
        body: {
          plano_id: form.plano_id || null,
          plano: form.plano_id || null,
          status: form.status,
          vencimento: form.vencimento || null,
          data_vencimento: form.vencimento || null,
        },
      });
      setEditando(null);
      setAviso({ texto: `Assinatura de /${slug} atualizada.`, tom: 'ok' });
      await assinaturas.recarregar();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : 'Erro ao salvar a assinatura.', tom: 'erro' });
    } finally {
      setSalvando(false);
    }
  };

  const filtradas = (assinaturas.dados ?? []).filter((a) =>
    txt(a.nome, a.loja, slugDaAssinatura(a), a.email).toLowerCase().includes(busca.trim().toLowerCase()),
  );

  return (
    <div>
      <h2 className="text-lg font-extrabold tracking-tight">Assinaturas</h2>
      <p className="mt-0.5 text-sm text-zinc-400">Troque plano, status e vencimento de cada loja.</p>
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
        <input className={`${clsInput} pl-10`} value={busca} onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por loja, slug ou e-mail…" aria-label="Buscar assinaturas" />
      </div>
      {aviso && <div className="mt-4"><Aviso texto={aviso.texto} tom={aviso.tom} /></div>}
      <div className="mt-4">
        {assinaturas.carregando ? <Carregando texto="Carregando assinaturas…" /> : assinaturas.erro ? (
          <EstadoErro mensagem={assinaturas.erro} aoTentar={() => void assinaturas.recarregar()} />
        ) : filtradas.length === 0 ? (
          <EstadoVazio titulo={busca ? 'Nada nessa busca' : 'Nenhuma assinatura ainda'}
            texto="Quando um lojista assinar um plano, a assinatura aparece aqui." />
        ) : (
          <ul className="space-y-3">
            {filtradas.map((a, i) => {
              const slug = slugDaAssinatura(a);
              const emEdicao = editando === slug && slug !== '';
              return (
                <li key={slug || idDe(a) || i} className={clsCard}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-bold">
                        {txt(a.nome, a.loja_nome, a.loja?.nome, slug || 'Loja')}
                        {txt(a.status) && <Selo texto={rotuloStatus(a.status)} tom={tomStatus(txt(a.status))} />}
                      </p>
                      <p className="mt-1 text-[13px] text-zinc-400">
                        {[
                          slug ? `/${slug}` : '',
                          txt(a.plano_nome, a.plano?.nome, a.plano) ? `Plano ${txt(a.plano_nome, a.plano?.nome, a.plano)}` : '',
                          num(a.preco_mensal, a.valor) !== null ? `${moeda(num(a.preco_mensal, a.valor))}/mês` : '',
                          (a.vencimento || a.data_vencimento)
                            ? `vence ${dataFmt(a.vencimento ?? a.data_vencimento)}` : '',
                          txt(a.email),
                        ].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {!emEdicao && (
                      <button type="button" onClick={() => abrirEdicao(a)} className={clsBtnSecundario}>
                        <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
                      </button>
                    )}
                  </div>
                  {emEdicao && (
                    <div className="mt-4 grid grid-cols-1 gap-4 border-t border-white/[0.07] pt-4 sm:grid-cols-3">
                      <Selecao label="Plano" valor={txt(form.plano_id)}
                        aoMudar={(v) => setForm((f) => ({ ...f, plano_id: v }))}
                        opcoes={[
                          { valor: '', rotulo: 'Sem plano' },
                          ...(planos.dados ?? []).map((p) => ({
                            valor: idDe(p) || txt(p.nome),
                            rotulo: `${txt(p.nome, 'Plano')} — ${moeda(num(p.preco_mensal, p.preco))}/mês`,
                          })),
                        ]} />
                      <Selecao label="Status" valor={txt(form.status, 'ativa')}
                        aoMudar={(v) => setForm((f) => ({ ...f, status: v }))}
                        opcoes={[
                          { valor: 'ativa', rotulo: 'Ativa' },
                          { valor: 'inadimplente', rotulo: 'Inadimplente' },
                          { valor: 'suspensa', rotulo: 'Suspensa' },
                          { valor: 'cancelada', rotulo: 'Cancelada' },
                        ]} />
                      <Campo label="Vencimento" valor={txt(form.vencimento)} tipo="date"
                        aoMudar={(v) => setForm((f) => ({ ...f, vencimento: v }))} />
                      <div className="flex gap-2 sm:col-span-3">
                        <button type="button" disabled={salvando} onClick={() => void salvar(a)} className={clsBtnPrimario}>
                          {salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                          Salvar assinatura
                        </button>
                        <button type="button" onClick={() => setEditando(null)} className={clsBtnSecundario}>Cancelar</button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function AdminLojistas({ token }: { token: string }) {
  const { dados, erro, carregando, recarregar } = useCarga(
    () => api('/api/admin/assinaturas', { token }).then(lista),
    [token],
  );
  const [busca, setBusca] = useState('');
  const [aviso, setAviso] = useState<{ texto: string; tom: 'ok' | 'erro' } | null>(null);
  const [mudando, setMudando] = useState<string | null>(null);

  const mudarStatus = async (a: Obj, status: string, rotulo: string) => {
    const slug = slugDaAssinatura(a);
    if (!slug) return;
    if (status !== 'ativa' && !window.confirm(`${rotulo} a loja /${slug}?`)) return;
    setMudando(slug);
    setAviso(null);
    try {
      await api(`/api/admin/lojistas/${encodeURIComponent(slug)}/status`, {
        method: 'POST', body: { status }, token,
      });
      setAviso({ texto: `Loja /${slug}: ${rotuloStatus(status).toLowerCase()}.`, tom: 'ok' });
      await recarregar();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : 'Erro ao mudar o status.', tom: 'erro' });
    } finally {
      setMudando(null);
    }
  };

  const filtrados = (dados ?? []).filter((a) =>
    txt(a.nome, a.loja, slugDaAssinatura(a), a.email).toLowerCase().includes(busca.trim().toLowerCase()),
  );

  const acoes = [
    { status: 'ativa', rotulo: 'Ativar' },
    { status: 'suspensa', rotulo: 'Suspender' },
    { status: 'bloqueada', rotulo: 'Bloquear' },
    { status: 'inadimplente', rotulo: 'Inadimplente' },
  ];

  return (
    <div>
      <h2 className="text-lg font-extrabold tracking-tight">Lojistas</h2>
      <p className="mt-0.5 text-sm text-zinc-400">Controle de acesso de cada loja à plataforma.</p>
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
        <input className={`${clsInput} pl-10`} value={busca} onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por loja, slug ou e-mail…" aria-label="Buscar lojistas" />
      </div>
      {aviso && <div className="mt-4"><Aviso texto={aviso.texto} tom={aviso.tom} /></div>}
      <div className="mt-4">
        {carregando ? <Carregando texto="Carregando lojistas…" /> : erro ? (
          <EstadoErro mensagem={erro} aoTentar={() => void recarregar()} />
        ) : filtrados.length === 0 ? (
          <EstadoVazio titulo={busca ? 'Nada nessa busca' : 'Nenhum lojista ainda'}
            texto="As lojas cadastradas na plataforma aparecem aqui." />
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {filtrados.map((a, i) => {
              const slug = slugDaAssinatura(a);
              const statusLoja = txt(a.status_loja, a.lojista_status, a.status);
              return (
                <li key={slug || idDe(a) || i} className={clsCard}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-bold">{txt(a.nome, a.loja_nome, a.loja?.nome, slug || 'Loja')}</p>
                      <p className="mt-0.5 text-[13px] text-zinc-400">
                        {[slug ? `/${slug}` : '', txt(a.email), txt(a.plano_nome, a.plano?.nome, a.plano)]
                          .filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {statusLoja && <Selo texto={rotuloStatus(statusLoja)} tom={tomStatus(statusLoja)} />}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {acoes.map((acao) => (
                      <button
                        key={acao.status}
                        type="button"
                        disabled={mudando === slug || statusLoja.toLowerCase() === acao.status}
                        onClick={() => void mudarStatus(a, acao.status, acao.rotulo)}
                        className={acao.status === 'ativa' ? clsBtnPrimario : clsBtnSecundario}
                      >
                        {mudando === slug && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                        {acao.rotulo}
                      </button>
                    ))}
                    {slug && (
                      <a href={`/${slug}/loja`} target="_blank" rel="noreferrer" className={clsBtnSecundario}>
                        <Store className="h-4 w-4" aria-hidden="true" /> Ver loja
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function AdminConfiguracao({ token }: { token: string }) {
  const { dados, erro, carregando, recarregar } = useCarga(
    () => api('/api/admin/configuracao-saas', { token }),
    [token],
  );
  const [form, setForm] = useState<Obj>({});
  const [original, setOriginal] = useState<Obj>({});
  const [chaveIa, setChaveIa] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; tom: 'ok' | 'erro' } | null>(null);

  useEffect(() => {
    if (!dados) return;
    const cfg: Obj = dados.configuracao ?? dados.config ?? dados;
    setOriginal(cfg);
    setForm({
      nome: txt(cfg.nome, cfg.nome_plataforma, 'Layon Vitrine'),
      ia_modelo: txt(cfg.ia_modelo, cfg.modelo_ia, cfg.modelo),
      ia_ativada: cfg.ia_ativada !== false,
      email_suporte: txt(cfg.email_suporte),
      whatsapp_suporte: txt(cfg.whatsapp_suporte),
    });
    setChaveIa('');
  }, [dados]);

  const campo = (chave: string) => (v: string) => setForm((f) => ({ ...f, [chave]: v }));
  const chaveConfigurada = Boolean(
    original.ia_chave_configurada || original.ia_configurada || original.tem_chave_ia,
  );

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setAviso(null);
    try {
      const corpo: Obj = {
        nome: form.nome,
        nome_plataforma: form.nome,
        ia_modelo: form.ia_modelo,
        modelo_ia: form.ia_modelo,
        ia_ativada: Boolean(form.ia_ativada),
        email_suporte: form.email_suporte,
        whatsapp_suporte: form.whatsapp_suporte,
      };
      // Chave write-only: só vai quando digitada, nunca volta do servidor.
      if (chaveIa.trim()) corpo.ia_chave = chaveIa.trim();
      await api('/api/admin/configuracao-saas', { method: 'PUT', body: corpo, token });
      setChaveIa('');
      setAviso({ texto: 'Configuração da plataforma salva.', tom: 'ok' });
      await recarregar();
    } catch (err) {
      setAviso({ texto: err instanceof Error ? err.message : 'Erro ao salvar.', tom: 'erro' });
    } finally {
      setSalvando(false);
    }
  };

  if (carregando) return <Carregando texto="Carregando a configuração…" />;
  if (erro) return <EstadoErro mensagem={erro} aoTentar={() => void recarregar()} />;

  return (
    <form onSubmit={salvar}>
      <h2 className="text-lg font-extrabold tracking-tight">Configuração da plataforma</h2>
      <p className="mt-0.5 text-sm text-zinc-400">Nome do SaaS e a Layon AI que os lojistas usam.</p>
      {aviso && <div className="mt-4"><Aviso texto={aviso.texto} tom={aviso.tom} /></div>}

      <section className={`${clsCard} mt-5`} aria-label="Plataforma">
        <h3 className="font-extrabold">Plataforma</h3>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Nome da plataforma" valor={txt(form.nome)} aoMudar={campo('nome')} placeholder="Layon Vitrine" />
          <Campo label="E-mail de suporte" valor={txt(form.email_suporte)} aoMudar={campo('email_suporte')} tipo="email" placeholder="suporte@exemplo.com" />
          <Campo label="WhatsApp de suporte" valor={txt(form.whatsapp_suporte)} aoMudar={campo('whatsapp_suporte')} tipo="tel" placeholder="(31) 99999-9999" />
        </div>
      </section>

      <section className={`${clsCard} mt-4`} aria-label="Layon AI">
        <h3 className="flex items-center gap-2 font-extrabold">
          <Sparkles className="h-5 w-5 text-violet-400" aria-hidden="true" /> Layon AI
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-zinc-400">
          A chave fica só no servidor: ela nunca é mostrada de volta nesta tela. Para trocar, cole a nova e salve.
        </p>
        <div className="mt-3">
          {chaveConfigurada
            ? <Selo texto="Chave de IA configurada" tom="ok" />
            : <Selo texto="Sem chave de IA — lojistas veem o aviso de IA não configurada" tom="alerta" />}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Modelo de IA" valor={txt(form.ia_modelo)} aoMudar={campo('ia_modelo')}
            placeholder="Ex.: gemini-2.0-flash" ajuda="Nome exato do modelo do provedor da chave." />
          <Campo label="Chave de IA (só escrita)" valor={chaveIa} aoMudar={setChaveIa} tipo="password"
            autoComplete="off" placeholder={chaveConfigurada ? '•••••••• (deixe vazio para manter)' : 'Cole a chave aqui'}
            ajuda="Não compartilhe essa chave no chat nem em prints." />
          <Interruptor label="Layon AI ativada para os lojistas" valor={Boolean(form.ia_ativada)}
            aoMudar={(v) => setForm((f) => ({ ...f, ia_ativada: v }))} />
        </div>
      </section>

      <button type="submit" disabled={salvando} className={`${clsBtnPrimario} mt-5 w-full sm:w-auto`}>
        {salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Salvar configuração
      </button>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Loja pública nova (/<slug>/loja)                                 */
/* ------------------------------------------------------------------ */

interface ItemCarrinho {
  chave: string;
  produto_id: string;
  variacao_id: string | null;
  nome: string;
  imagem: string;
  tamanho: string;
  cor: string;
  preco: number;
  quantidade: number;
}

const chaveCarrinho = (slug: string) => `layon-vitrine-carrinho-${slug}`;

function lerCarrinho(slug: string): ItemCarrinho[] {
  try {
    const bruto = localStorage.getItem(chaveCarrinho(slug));
    const parsed = bruto ? JSON.parse(bruto) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function coresDoProduto(p: Obj): string[] {
  if (!Array.isArray(p.cores)) return [];
  return p.cores.map((c: any) => (typeof c === 'string' ? c : txt(c?.nome))).filter(Boolean);
}
function tamanhosDoProduto(p: Obj): string[] {
  if (!Array.isArray(p.tamanhos)) return [];
  return p.tamanhos.map((t: any) => (typeof t === 'string' ? t : txt(t?.nome, t?.tamanho))).filter(Boolean);
}
const variacoesDoProduto = (p: Obj): Obj[] => (Array.isArray(p.variacoes) ? p.variacoes : []);
const imagemDoProduto = (p: Obj) => txt(p.imagem_url, p.imagem, p.foto, p.foto_url);

export function LojaPublicaNova({ slug }: { slug: string }) {
  const { dados, erro, carregando, recarregar } = useCarga(
    () => api(`/api/vitrine/${encodeURIComponent(slug)}`),
    [slug],
  );
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [selecionado, setSelecionado] = useState<Obj | null>(null);
  const [carrinho, setCarrinho] = useState<ItemCarrinho[]>(() => lerCarrinho(slug));
  const [carrinhoAberto, setCarrinhoAberto] = useState(false);
  const [etapa, setEtapa] = useState<'sacola' | 'checkout' | 'confirmado'>('sacola');
  const [confirmacao, setConfirmacao] = useState<Obj | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [favoritos, setFavoritos] = useState<Set<string>>(new Set());

  const loja: Obj = dados?.loja ?? {};
  const config: Obj = dados?.configuracao ?? dados?.config ?? {};
  const nomeLoja = txt(loja.nome, config.nome, slug);
  const corPrimaria = txt(config.cor_primaria, config.cor_accent, loja.cor_accent, loja.cor, '#7c3aed');
  const corDestaque = txt(config.cor_secundaria, '#ff7a1a');
  const corFundo = txt(config.cor_fundo, config.cor_canvas, loja.cor_canvas, '#faf7f2');
  const whatsappBruto = txt(config.whatsapp, loja.whatsapp);
  const whatsappDigitos = whatsappBruto.replace(/\D/g, '');
  const whatsappUrl = whatsappDigitos
    ? `https://wa.me/${whatsappDigitos.startsWith('55') ? whatsappDigitos : `55${whatsappDigitos}`}`
    : '';

  const categorias = useMemo(() => {
    const daApi = lista(dados?.categorias).map((c) => txt(c.nome, c)).filter(Boolean);
    if (daApi.length > 0) return daApi;
    const dosProdutos = new Set<string>();
    for (const p of lista(dados?.produtos)) {
      const c = txt(p.categoria, p.categoria_nome);
      if (c) dosProdutos.add(c);
    }
    return [...dosProdutos];
  }, [dados]);

  const produtos = useMemo(() => lista(dados?.produtos), [dados]);
  const destaques = produtos.filter((p) => Boolean(p.destaque));
  const filtrados = produtos.filter((p) => {
    const naCategoria = !categoria || txt(p.categoria, p.categoria_nome) === categoria;
    const naBusca = txt(p.nome, p.descricao, p.categoria).toLowerCase().includes(busca.trim().toLowerCase());
    return naCategoria && naBusca;
  });

  useEffect(() => {
    document.title = txt(config.seo_titulo) || `${nomeLoja} — loja online`;
    const descricao = txt(config.seo_descricao, config.descricao, loja.descricao);
    if (descricao) {
      let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'description';
        document.head.appendChild(meta);
      }
      meta.content = descricao;
    }
  }, [nomeLoja, config.seo_titulo, config.seo_descricao, config.descricao, loja.descricao]);

  useEffect(() => {
    try { localStorage.setItem(chaveCarrinho(slug), JSON.stringify(carrinho)); } catch { /* sem storage */ }
  }, [carrinho, slug]);

  useEffect(() => {
    if (!aviso) return;
    const t = window.setTimeout(() => setAviso(null), 3200);
    return () => window.clearTimeout(t);
  }, [aviso]);

  const totalItens = carrinho.reduce((acc, i) => acc + i.quantidade, 0);
  const subtotal = carrinho.reduce((acc, i) => acc + i.preco * i.quantidade, 0);

  const adicionar = (item: Omit<ItemCarrinho, 'chave'>) => {
    const chave = `${item.produto_id}__${item.variacao_id ?? ''}__${item.tamanho}__${item.cor}`;
    setCarrinho((atual) => {
      const existente = atual.find((i) => i.chave === chave);
      if (existente) {
        return atual.map((i) => (i.chave === chave ? { ...i, quantidade: i.quantidade + item.quantidade } : i));
      }
      return [...atual, { ...item, chave }];
    });
    setSelecionado(null);
    setAviso(`${item.nome} entrou na sacola.`);
  };

  const favoritar = async (produto: Obj) => {
    const id = idDe(produto);
    const tokenCliente = lerGuardado(chaveTokenCliente(slug));
    if (!tokenCliente) {
      setAviso('Entre na sua conta para guardar favoritos.');
      window.setTimeout(() => { window.location.href = `/${slug}/conta`; }, 900);
      return;
    }
    try {
      await api(`/api/vitrine/${encodeURIComponent(slug)}/conta/favoritos`, {
        method: 'POST', token: tokenCliente, body: { produto_id: id },
      });
      setFavoritos((atual) => new Set(atual).add(id));
      setAviso('Guardado nos seus favoritos.');
    } catch (err) {
      setAviso(err instanceof Error ? err.message : 'Não foi possível favoritar agora.');
    }
  };

  if (carregando) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-[#faf7f2] px-4 text-zinc-700">
        <p className="flex items-center gap-3 text-sm font-medium" role="status">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Abrindo a loja…
        </p>
      </div>
    );
  }

  if (erro || !dados) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-[#faf7f2] px-4 py-10 text-zinc-800">
        <div className="w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-6 text-center shadow-sm">
          <Store className="mx-auto h-8 w-8 text-zinc-400" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-extrabold">Loja indisponível no momento</h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-500">
            {erro ?? 'Não encontramos essa loja. Confira o link ou tente de novo em instantes.'}
          </p>
          <button type="button" onClick={() => void recarregar()}
            className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-bold text-white">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Tentar de novo
          </button>
        </div>
      </div>
    );
  }

  const banner = txt(config.banner_url, config.banner, loja.banner_url);
  const logo = txt(config.logo_url, config.logo, loja.logo_url);

  return (
    <div className="min-h-svh text-zinc-900" style={{ background: corFundo }}>
      {/* Topo */}
      <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href={`/${slug}/loja`} className="flex min-w-0 items-center gap-2.5">
            {logo ? (
              <img src={logo} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-black text-white"
                style={{ background: `linear-gradient(135deg, ${corPrimaria}, ${corDestaque})` }}>
                {nomeLoja.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="truncate font-extrabold tracking-tight">{nomeLoja}</span>
          </a>
          <nav className="flex shrink-0 items-center gap-1.5" aria-label="Atalhos da loja">
            <a href={`/${slug}/cartao`}
              className="hidden min-h-[42px] items-center rounded-xl px-3 text-[13px] font-bold text-zinc-600 transition hover:bg-black/[0.04] sm:flex">
              Cartão fidelidade
            </a>
            <a href={`/${slug}/conta`} aria-label="Minha conta"
              className="flex h-[42px] w-[42px] items-center justify-center rounded-xl text-zinc-700 transition hover:bg-black/[0.04]">
              <User className="h-5 w-5" aria-hidden="true" />
            </a>
            <button type="button" onClick={() => { setEtapa('sacola'); setCarrinhoAberto(true); }}
              aria-label={`Abrir sacola com ${totalItens} itens`}
              className="relative flex h-[42px] w-[42px] cursor-pointer items-center justify-center rounded-xl text-white shadow-md"
              style={{ background: `linear-gradient(135deg, ${corPrimaria}, ${corDestaque})` }}>
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              {totalItens > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex min-w-[20px] items-center justify-center rounded-full bg-zinc-900 px-1 text-[11px] font-black text-white">
                  {totalItens}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden text-white" aria-label={`Boas-vindas à ${nomeLoja}`}>
        {banner ? (
          <>
            <img src={banner} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-black/55" aria-hidden="true" />
          </>
        ) : (
          <div className="absolute inset-0" aria-hidden="true"
            style={{ background: `linear-gradient(120deg, ${corPrimaria}, ${corDestaque})` }} />
        )}
        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
          <p className="text-[11px] font-black uppercase tracking-[0.22em] text-white/80">Loja online</p>
          <h1 className="mt-2 max-w-2xl text-4xl font-black leading-[1.02] tracking-tight sm:text-5xl">{nomeLoja}</h1>
          {txt(config.descricao, config.slogan, loja.descricao) && (
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/90">
              {txt(config.descricao, config.slogan, loja.descricao)}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <a href="#catalogo" className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-extrabold text-zinc-900 shadow-lg transition hover:scale-[1.02]">
              Ver produtos <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a href={`/${slug}/cartao`}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-white/50 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/10">
              <Star className="h-4 w-4" aria-hidden="true" /> Cartão fidelidade
            </a>
          </div>
        </div>
      </section>

      {/* Trilho de destaques (inspirado no Product Rail Gallery) */}
      {destaques.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-8 sm:px-6" aria-label="Destaques da loja">
          <h2 className="text-xl font-extrabold tracking-tight">Destaques<span style={{ color: corDestaque }}>.</span></h2>
          <div className="mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {destaques.map((p, i) => (
              <button key={idDe(p) || i} type="button" onClick={() => setSelecionado(p)}
                className="group w-40 shrink-0 cursor-pointer snap-start text-left sm:w-48">
                <span className="relative block overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-black/[0.05]">
                  {imagemDoProduto(p) ? (
                    <img src={imagemDoProduto(p)} alt={txt(p.nome)} loading="lazy"
                      className="aspect-[3/4] w-full object-cover transition duration-500 group-hover:scale-105" />
                  ) : (
                    <span className="flex aspect-[3/4] w-full items-center justify-center text-5xl font-black text-white"
                      style={{ background: `linear-gradient(150deg, ${corPrimaria}, ${corDestaque})` }}>
                      {txt(p.nome, '?').charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="absolute left-2.5 top-2.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white shadow"
                    style={{ background: corDestaque }}>
                    Destaque
                  </span>
                </span>
                <span className="mt-2 block truncate text-sm font-bold">{txt(p.nome)}</span>
                <span className="block text-sm font-extrabold" style={{ color: corPrimaria }}>{moeda(p.preco)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Busca + categorias + grade */}
      <main id="catalogo" className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-24 pt-8 sm:px-6">
        <h2 className="text-xl font-extrabold tracking-tight">Catálogo<span style={{ color: corDestaque }}>.</span></h2>
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar produto…"
            aria-label="Buscar produto"
            className="w-full rounded-full border border-black/[0.07] bg-white py-3 pl-11 pr-4 text-sm shadow-sm outline-none transition focus:ring-2"
            style={{ ['--tw-ring-color' as any]: `${corPrimaria}55` }}
          />
        </div>
        {categorias.length > 0 && (
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Filtrar por categoria">
            {['', ...categorias].map((c) => (
              <button key={c || 'todas'} type="button" onClick={() => setCategoria(c)} aria-pressed={categoria === c}
                className="min-h-[40px] shrink-0 cursor-pointer rounded-full px-4 py-1.5 text-[13px] font-bold transition"
                style={categoria === c
                  ? { background: corPrimaria, color: '#fff' }
                  : { background: '#fff', color: '#3f3f46', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.08)' }}>
                {c || 'Todas'}
              </button>
            ))}
          </div>
        )}

        {produtos.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-zinc-300 bg-white/60 px-5 py-12 text-center">
            <p className="font-extrabold">A vitrine está sendo montada</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">
              Os produtos ainda não foram cadastrados. Volte em breve ou chame a loja no WhatsApp.
            </p>
          </div>
        ) : filtrados.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-zinc-300 bg-white/60 px-5 py-12 text-center">
            <p className="font-extrabold">Nada encontrado</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">Tente outra busca ou limpe o filtro de categoria.</p>
            <button type="button" onClick={() => { setBusca(''); setCategoria(''); }}
              className="mt-4 min-h-[42px] cursor-pointer rounded-full px-5 py-2 text-sm font-bold text-white"
              style={{ background: corPrimaria }}>
              Ver tudo
            </button>
          </div>
        ) : (
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {filtrados.map((p, i) => {
              const estoque = num(p.estoque);
              const esgotado = estoque !== null && estoque <= 0;
              const favorito = favoritos.has(idDe(p));
              return (
                <li key={idDe(p) || i} className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-black/[0.05]">
                  <div className="relative">
                    <button type="button" onClick={() => setSelecionado(p)} className="block w-full cursor-pointer"
                      aria-label={`Ver ${txt(p.nome)}`}>
                      {imagemDoProduto(p) ? (
                        <img src={imagemDoProduto(p)} alt={txt(p.nome)} loading="lazy" className="aspect-[3/4] w-full object-cover" />
                      ) : (
                        <span className="flex aspect-[3/4] w-full items-center justify-center text-5xl font-black text-white"
                          style={{ background: `linear-gradient(150deg, ${corPrimaria}, ${corDestaque})` }}>
                          {txt(p.nome, '?').charAt(0).toUpperCase()}
                        </span>
                      )}
                    </button>
                    <button type="button" onClick={() => void favoritar(p)}
                      aria-label={favorito ? 'Nos favoritos' : `Favoritar ${txt(p.nome)}`}
                      className="absolute right-2.5 top-2.5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/92 shadow transition hover:scale-110">
                      <Heart className="h-4 w-4" aria-hidden="true"
                        style={{ color: favorito ? '#e11d48' : '#71717a', fill: favorito ? '#e11d48' : 'none' }} />
                    </button>
                    {esgotado && (
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-zinc-900/85 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white">
                        Esgotado
                      </span>
                    )}
                    {!esgotado && estoque !== null && estoque <= 5 && (
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-amber-500 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white">
                        Últimas {estoque} un.
                      </span>
                    )}
                  </div>
                  <div className="p-3.5">
                    {txt(p.categoria, p.categoria_nome) && (
                      <p className="text-[10px] font-black uppercase tracking-[0.14em] text-zinc-400">
                        {txt(p.categoria, p.categoria_nome)}
                      </p>
                    )}
                    <button type="button" onClick={() => setSelecionado(p)}
                      className="mt-0.5 block w-full cursor-pointer truncate text-left text-sm font-bold">
                      {txt(p.nome)}
                    </button>
                    <p className="mt-1 flex flex-wrap items-baseline gap-1.5">
                      <span className="font-extrabold" style={{ color: corPrimaria }}>{moeda(p.preco)}</span>
                      {num(p.preco_antigo) !== null && (num(p.preco_antigo) ?? 0) > (num(p.preco) ?? 0) && (
                        <span className="text-[12px] text-zinc-400 line-through">{moeda(p.preco_antigo)}</span>
                      )}
                    </p>
                    <button type="button" disabled={esgotado} onClick={() => setSelecionado(p)}
                      className="mt-2.5 min-h-[40px] w-full cursor-pointer rounded-full py-2 text-[13px] font-extrabold text-white transition disabled:cursor-not-allowed disabled:bg-zinc-300"
                      style={esgotado ? undefined : { background: `linear-gradient(90deg, ${corPrimaria}, ${corDestaque})` }}>
                      {esgotado ? 'Esgotado' : 'Comprar'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <footer className="mt-14 border-t border-black/[0.07] pt-6 text-center text-[13px] text-zinc-500">
          <p className="font-bold text-zinc-700">{nomeLoja}</p>
          <p className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <a href={`/${slug}/conta`} className="font-semibold underline-offset-4 hover:underline">Minha conta</a>
            <a href={`/${slug}/cartao`} className="font-semibold underline-offset-4 hover:underline">Cartão fidelidade</a>
            {whatsappUrl && (
              <a href={whatsappUrl} target="_blank" rel="noreferrer" className="font-semibold underline-offset-4 hover:underline">
                WhatsApp da loja
              </a>
            )}
          </p>
          <p className="mt-3 text-[11px] text-zinc-400">Vitrine digital Layon Dev</p>
        </footer>
      </main>

      {/* WhatsApp flutuante */}
      {whatsappUrl && (
        <a href={whatsappUrl} target="_blank" rel="noreferrer" aria-label="Falar com a loja no WhatsApp"
          className="fixed bottom-5 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#1faa55] text-white shadow-xl shadow-emerald-900/30 transition hover:scale-105">
          <MessageCircle className="h-6 w-6" aria-hidden="true" />
        </a>
      )}

      {aviso && (
        <div role="status" className="fixed bottom-24 left-4 right-4 z-40 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-2xl bg-zinc-900 px-4 py-3 text-sm font-medium text-white shadow-xl sm:left-auto sm:right-6">
          <span className="min-w-0 truncate">{aviso}</span>
          {totalItens > 0 && (
            <button type="button" className="shrink-0 cursor-pointer font-bold underline underline-offset-4"
              onClick={() => { setEtapa('sacola'); setCarrinhoAberto(true); }}>
              Ver sacola
            </button>
          )}
        </div>
      )}

      {selecionado && (
        <DetalheProduto
          produto={selecionado}
          corPrimaria={corPrimaria}
          corDestaque={corDestaque}
          aoFechar={() => setSelecionado(null)}
          aoAdicionar={adicionar}
          aoFavoritar={() => void favoritar(selecionado)}
        />
      )}

      {carrinhoAberto && (
        <GavetaCarrinho
          slug={slug}
          nomeLoja={nomeLoja}
          config={config}
          corPrimaria={corPrimaria}
          corDestaque={corDestaque}
          carrinho={carrinho}
          subtotal={subtotal}
          etapa={etapa}
          confirmacao={confirmacao}
          aoFechar={() => setCarrinhoAberto(false)}
          aoMudarEtapa={setEtapa}
          aoAtualizarQtd={(chave, qtd) => setCarrinho((atual) =>
            qtd <= 0 ? atual.filter((i) => i.chave !== chave)
              : atual.map((i) => (i.chave === chave ? { ...i, quantidade: Math.min(99, qtd) } : i)))}
          aoConfirmarPedido={(resposta) => {
            setConfirmacao(resposta);
            setCarrinho([]);
            setEtapa('confirmado');
          }}
        />
      )}
    </div>
  );
}

function DetalheProduto(props: {
  produto: Obj;
  corPrimaria: string;
  corDestaque: string;
  aoFechar: () => void;
  aoAdicionar: (item: Omit<ItemCarrinho, 'chave'>) => void;
  aoFavoritar: () => void;
}) {
  const p = props.produto;
  const variacoes = variacoesDoProduto(p);
  const tamanhos = tamanhosDoProduto(p).length > 0
    ? tamanhosDoProduto(p)
    : [...new Set(variacoes.map((v) => txt(v.tamanho)).filter(Boolean))];
  const cores = coresDoProduto(p).length > 0
    ? coresDoProduto(p)
    : [...new Set(variacoes.map((v) => txt(v.cor)).filter(Boolean))];
  const [tamanho, setTamanho] = useState(tamanhos[0] ?? '');
  const [cor, setCor] = useState(cores[0] ?? '');
  const [quantidade, setQuantidade] = useState(1);

  const variacao = variacoes.find((v) =>
    (!tamanhos.length || txt(v.tamanho) === tamanho) && (!cores.length || txt(v.cor) === cor),
  ) ?? null;
  const preco = num(variacao?.preco) ?? num(p.preco) ?? 0;
  const estoque = num(variacao?.estoque) ?? num(p.estoque);
  const esgotado = estoque !== null && estoque <= 0;

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape') props.aoFechar(); };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [props]);

  const chip = (ativo: boolean): React.CSSProperties => ativo
    ? { background: props.corPrimaria, color: '#fff', borderColor: props.corPrimaria }
    : { background: '#fff', color: '#3f3f46' };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog" aria-modal="true" aria-label={txt(p.nome)} onClick={props.aoFechar}>
      <div className="max-h-[92svh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}>
        <div className="relative">
          {imagemDoProduto(p) ? (
            <img src={imagemDoProduto(p)} alt={txt(p.nome)} className="aspect-[4/3] w-full object-cover sm:aspect-[16/10]" />
          ) : (
            <span className="flex aspect-[4/3] w-full items-center justify-center text-7xl font-black text-white sm:aspect-[16/10]"
              style={{ background: `linear-gradient(150deg, ${props.corPrimaria}, ${props.corDestaque})` }}>
              {txt(p.nome, '?').charAt(0).toUpperCase()}
            </span>
          )}
          <button type="button" onClick={props.aoFechar} aria-label="Fechar"
            className="absolute right-3 top-3 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/92 shadow">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <button type="button" onClick={props.aoFavoritar} aria-label="Guardar nos favoritos"
            className="absolute right-3 top-[60px] flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/92 shadow">
            <Heart className="h-5 w-5 text-zinc-600" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5">
          {txt(p.categoria, p.categoria_nome) && (
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">{txt(p.categoria, p.categoria_nome)}</p>
          )}
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight">{txt(p.nome)}</h2>
          <p className="mt-2 flex flex-wrap items-baseline gap-2">
            <span className="text-2xl font-black" style={{ color: props.corPrimaria }}>{moeda(preco)}</span>
            {num(p.preco_antigo) !== null && (num(p.preco_antigo) ?? 0) > preco && (
              <span className="text-sm text-zinc-400 line-through">{moeda(p.preco_antigo)}</span>
            )}
            {estoque !== null && (
              <span className={`text-[12px] font-bold ${esgotado ? 'text-red-600' : estoque <= 5 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {esgotado ? 'Esgotado nesta opção' : estoque <= 5 ? `Só restam ${estoque}` : 'Em estoque'}
              </span>
            )}
          </p>
          {txt(p.descricao) && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-zinc-600">{txt(p.descricao)}</p>}

          {tamanhos.length > 0 && (
            <div className="mt-5">
              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-zinc-500">Tamanho</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {tamanhos.map((t) => (
                  <button key={t} type="button" onClick={() => setTamanho(t)} aria-pressed={tamanho === t}
                    className="min-h-[42px] min-w-[48px] cursor-pointer rounded-xl border border-zinc-200 px-3.5 py-2 text-sm font-bold transition"
                    style={chip(tamanho === t)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}
          {cores.length > 0 && (
            <div className="mt-4">
              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-zinc-500">Cor</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {cores.map((c) => (
                  <button key={c} type="button" onClick={() => setCor(c)} aria-pressed={cor === c}
                    className="min-h-[42px] cursor-pointer rounded-xl border border-zinc-200 px-3.5 py-2 text-sm font-bold transition"
                    style={chip(cor === c)}>
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center gap-3">
            <div className="flex items-center rounded-full border border-zinc-200">
              <button type="button" aria-label="Diminuir quantidade"
                onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full">
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="min-w-[28px] text-center font-extrabold tabular-nums">{quantidade}</span>
              <button type="button" aria-label="Aumentar quantidade"
                onClick={() => setQuantidade((q) => Math.min(estoque ?? 99, q + 1))}
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full">
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <button type="button" disabled={esgotado}
              onClick={() => props.aoAdicionar({
                produto_id: idDe(p),
                variacao_id: variacao ? idDe(variacao) || null : null,
                nome: txt(p.nome),
                imagem: imagemDoProduto(p),
                tamanho, cor, preco, quantidade,
              })}
              className="min-h-[48px] flex-1 cursor-pointer rounded-full py-3 text-sm font-extrabold text-white shadow-lg transition disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:shadow-none"
              style={esgotado ? undefined : { background: `linear-gradient(90deg, ${props.corPrimaria}, ${props.corDestaque})` }}>
              {esgotado ? 'Esgotado' : `Adicionar · ${moeda(preco * quantidade)}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function GavetaCarrinho(props: {
  slug: string;
  nomeLoja: string;
  config: Obj;
  corPrimaria: string;
  corDestaque: string;
  carrinho: ItemCarrinho[];
  subtotal: number;
  etapa: 'sacola' | 'checkout' | 'confirmado';
  confirmacao: Obj | null;
  aoFechar: () => void;
  aoMudarEtapa: (e: 'sacola' | 'checkout' | 'confirmado') => void;
  aoAtualizarQtd: (chave: string, qtd: number) => void;
  aoConfirmarPedido: (resposta: Obj) => void;
}) {
  const freteValor = num(props.config.frete_valor, props.config.frete);
  const freteGratisAcima = num(props.config.frete_gratis_acima);
  const [entregaTipo, setEntregaTipo] = useState<'retirada' | 'entrega'>('retirada');
  const frete = entregaTipo === 'retirada' || freteValor === null
    ? 0
    : freteGratisAcima !== null && props.subtotal >= freteGratisAcima ? 0 : freteValor;

  const [cliente, setCliente] = useState({ nome: '', email: '', telefone: '', cpf: '' });
  const [endereco, setEndereco] = useState('');
  const [cupom, setCupom] = useState('');
  const [pagamento, setPagamento] = useState<'whatsapp' | 'pix' | 'cartao' | 'entrega'>('whatsapp');
  const [observacao, setObservacao] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const clsCampoClaro =
    'w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 ' +
    'placeholder:text-zinc-400 outline-none transition focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200';
  const clsRotuloClaro = 'mb-1.5 block text-[11px] font-black uppercase tracking-[0.12em] text-zinc-500';

  const fecharPedido = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      const resposta = await api(`/api/vitrine/${encodeURIComponent(props.slug)}/pedidos`, {
        method: 'POST',
        body: {
          cliente: {
            nome: cliente.nome.trim(), email: cliente.email.trim(),
            telefone: cliente.telefone.trim(), cpf: cliente.cpf.trim(),
          },
          itens: props.carrinho.map((i) => ({
            produto_id: i.produto_id,
            variacao_id: i.variacao_id,
            quantidade: i.quantidade,
          })),
          cupom: cupom.trim() || null,
          entrega: { tipo: entregaTipo, endereco: entregaTipo === 'entrega' ? endereco.trim() : '' },
          pagamento: { metodo: pagamento },
          observacao: observacao.trim(),
        },
      });
      props.aoConfirmarPedido(resposta ?? {});
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível enviar o pedido. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  };

  const pedido = props.confirmacao?.pedido ?? props.confirmacao ?? {};
  const whatsappUrl = txt(props.confirmacao?.whatsapp_url, pedido.whatsapp_url);
  const linkPagamento = txt(props.confirmacao?.link_pagamento, pedido.link_pagamento);

  return (
    <div className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px]" role="dialog" aria-modal="true"
      aria-label="Sacola e fechamento do pedido" onClick={props.aoFechar}>
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-[#fffdf9] shadow-2xl"
        onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4">
          <p className="flex items-center gap-2 font-extrabold">
            {props.etapa === 'checkout' ? (
              <button type="button" onClick={() => props.aoMudarEtapa('sacola')} aria-label="Voltar para a sacola"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full hover:bg-black/[0.04]">
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : (
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            )}
            {props.etapa === 'sacola' && 'Sua sacola'}
            {props.etapa === 'checkout' && 'Fechar pedido'}
            {props.etapa === 'confirmado' && 'Pedido enviado'}
          </p>
          <button type="button" onClick={props.aoFechar} aria-label="Fechar"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full hover:bg-black/[0.04]">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {props.etapa === 'confirmado' ? (
            <div className="py-6 text-center">
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full text-white shadow-lg"
                style={{ background: `linear-gradient(135deg, ${props.corPrimaria}, ${props.corDestaque})` }}>
                <Check className="h-8 w-8" aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-2xl font-extrabold tracking-tight">Pedido recebido!</h2>
              <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-zinc-500">
                {txt(pedido.numero, pedido.codigo)
                  ? `Seu pedido ${txt(pedido.numero, pedido.codigo)} já está com a ${props.nomeLoja}.`
                  : `Seu pedido já está com a ${props.nomeLoja}.`}
                {num(pedido.total, pedido.valor_total) !== null && ` Total: ${moeda(num(pedido.total, pedido.valor_total))}.`}
              </p>
              <div className="mt-6 space-y-2.5">
                {whatsappUrl && (
                  <a href={whatsappUrl} target="_blank" rel="noreferrer"
                    className="flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-[#1faa55] px-5 py-3 text-sm font-extrabold text-white shadow-lg">
                    <MessageCircle className="h-5 w-5" aria-hidden="true" /> Confirmar no WhatsApp da loja
                  </a>
                )}
                {linkPagamento && (
                  <a href={linkPagamento} target="_blank" rel="noreferrer"
                    className="flex min-h-[50px] items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-extrabold text-white shadow-lg"
                    style={{ background: `linear-gradient(90deg, ${props.corPrimaria}, ${props.corDestaque})` }}>
                    <CreditCard className="h-5 w-5" aria-hidden="true" /> Pagar agora
                  </a>
                )}
                <a href={`/${props.slug}/conta`}
                  className="flex min-h-[48px] items-center justify-center rounded-full border border-zinc-200 px-5 py-3 text-sm font-bold text-zinc-700">
                  Acompanhar em Minha conta
                </a>
                <button type="button" onClick={props.aoFechar}
                  className="min-h-[44px] w-full cursor-pointer py-2 text-sm font-bold text-zinc-500 underline-offset-4 hover:underline">
                  Continuar comprando
                </button>
              </div>
            </div>
          ) : props.carrinho.length === 0 ? (
            <div className="py-14 text-center">
              <ShoppingCart className="mx-auto h-10 w-10 text-zinc-300" aria-hidden="true" />
              <p className="mt-3 font-extrabold">Sua sacola está vazia</p>
              <p className="mx-auto mt-1 max-w-[260px] text-sm text-zinc-500">
                Escolha um produto no catálogo para começar o pedido.
              </p>
              <button type="button" onClick={props.aoFechar}
                className="mt-5 min-h-[46px] cursor-pointer rounded-full px-6 py-2.5 text-sm font-extrabold text-white"
                style={{ background: props.corPrimaria }}>
                Ver produtos
              </button>
            </div>
          ) : (
            <>
              <ul className="space-y-3">
                {props.carrinho.map((item) => (
                  <li key={item.chave} className="flex gap-3 rounded-2xl bg-white p-3 ring-1 ring-black/[0.05]">
                    {item.imagem ? (
                      <img src={item.imagem} alt="" className="h-[72px] w-14 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="flex h-[72px] w-14 shrink-0 items-center justify-center rounded-xl text-xl font-black text-white"
                        style={{ background: `linear-gradient(150deg, ${props.corPrimaria}, ${props.corDestaque})` }}>
                        {item.nome.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{item.nome}</p>
                      {(item.tamanho || item.cor) && (
                        <p className="text-[12px] text-zinc-500">{[item.tamanho, item.cor].filter(Boolean).join(' · ')}</p>
                      )}
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="flex items-center rounded-full border border-zinc-200">
                          <button type="button" aria-label={`Diminuir ${item.nome}`}
                            onClick={() => props.aoAtualizarQtd(item.chave, item.quantidade - 1)}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full">
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <span className="min-w-[24px] text-center text-sm font-extrabold tabular-nums">{item.quantidade}</span>
                          <button type="button" aria-label={`Aumentar ${item.nome}`}
                            onClick={() => props.aoAtualizarQtd(item.chave, item.quantidade + 1)}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full">
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </span>
                        <span className="text-sm font-extrabold">{moeda(item.preco * item.quantidade)}</span>
                      </div>
                    </div>
                    <button type="button" aria-label={`Remover ${item.nome} da sacola`}
                      onClick={() => props.aoAtualizarQtd(item.chave, 0)}
                      className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-zinc-400 hover:bg-red-50 hover:text-red-500">
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>

              {props.etapa === 'checkout' && (
                <form id="layon-checkout" onSubmit={fecharPedido} className="mt-6 space-y-5">
                  <fieldset>
                    <legend className="font-extrabold">Seus dados</legend>
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block sm:col-span-2">
                        <span className={clsRotuloClaro}>Nome completo *</span>
                        <input className={clsCampoClaro} required value={cliente.nome} autoComplete="name"
                          onChange={(e) => setCliente((c) => ({ ...c, nome: e.target.value }))} placeholder="Seu nome" />
                      </label>
                      <label className="block">
                        <span className={clsRotuloClaro}>WhatsApp / telefone *</span>
                        <input className={clsCampoClaro} required value={cliente.telefone} type="tel" autoComplete="tel"
                          onChange={(e) => setCliente((c) => ({ ...c, telefone: e.target.value }))} placeholder="(31) 99999-9999" />
                      </label>
                      <label className="block">
                        <span className={clsRotuloClaro}>E-mail</span>
                        <input className={clsCampoClaro} value={cliente.email} type="email" autoComplete="email"
                          onChange={(e) => setCliente((c) => ({ ...c, email: e.target.value }))} placeholder="voce@exemplo.com" />
                      </label>
                      <label className="block sm:col-span-2">
                        <span className={clsRotuloClaro}>CPF (se a loja pedir para nota/entrega)</span>
                        <input className={clsCampoClaro} value={cliente.cpf} inputMode="numeric"
                          onChange={(e) => setCliente((c) => ({ ...c, cpf: e.target.value }))} placeholder="000.000.000-00" />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend className="font-extrabold">Entrega</legend>
                    <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Tipo de entrega">
                      {([
                        { id: 'retirada' as const, rotulo: 'Retirar na loja', icone: Store },
                        { id: 'entrega' as const, rotulo: 'Receber em casa', icone: Truck },
                      ]).map((op) => {
                        const Icone = op.icone;
                        const ativo = entregaTipo === op.id;
                        return (
                          <button key={op.id} type="button" onClick={() => setEntregaTipo(op.id)} aria-pressed={ativo}
                            className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-sm font-bold transition"
                            style={ativo
                              ? { borderColor: props.corPrimaria, background: `${props.corPrimaria}14`, color: props.corPrimaria }
                              : { borderColor: '#e4e4e7', color: '#52525b' }}>
                            <Icone className="h-4 w-4" aria-hidden="true" /> {op.rotulo}
                          </button>
                        );
                      })}
                    </div>
                    {entregaTipo === 'entrega' && (
                      <label className="mt-3 block">
                        <span className={clsRotuloClaro}>Endereço completo *</span>
                        <textarea className={`${clsCampoClaro} resize-y`} required rows={2} value={endereco}
                          onChange={(e) => setEndereco(e.target.value)}
                          placeholder="Rua, número, bairro, cidade e ponto de referência" />
                      </label>
                    )}
                    {freteValor !== null && entregaTipo === 'entrega' && (
                      <p className="mt-2 flex items-center gap-1.5 text-[13px] text-zinc-500">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        {frete === 0
                          ? 'Frete grátis neste pedido.'
                          : `Frete de ${moeda(frete)}${freteGratisAcima !== null ? ` — grátis acima de ${moeda(freteGratisAcima)}` : ''}.`}
                      </p>
                    )}
                  </fieldset>

                  <fieldset>
                    <legend className="font-extrabold">Pagamento</legend>
                    <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Forma de pagamento">
                      {([
                        { id: 'whatsapp' as const, rotulo: 'Combinar no WhatsApp' },
                        { id: 'pix' as const, rotulo: 'Pix' },
                        { id: 'cartao' as const, rotulo: 'Cartão (link)' },
                        { id: 'entrega' as const, rotulo: 'Na entrega/retirada' },
                      ]).map((op) => {
                        const ativo = pagamento === op.id;
                        return (
                          <button key={op.id} type="button" onClick={() => setPagamento(op.id)} aria-pressed={ativo}
                            className="min-h-[48px] cursor-pointer rounded-2xl border px-3 py-2.5 text-sm font-bold transition"
                            style={ativo
                              ? { borderColor: props.corPrimaria, background: `${props.corPrimaria}14`, color: props.corPrimaria }
                              : { borderColor: '#e4e4e7', color: '#52525b' }}>
                            {op.rotulo}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="grid grid-cols-1 gap-3">
                    <label className="block">
                      <span className={clsRotuloClaro}>Cupom de desconto</span>
                      <input className={`${clsCampoClaro} uppercase`} value={cupom}
                        onChange={(e) => setCupom(e.target.value)} placeholder="Tem um código? Digite aqui" />
                    </label>
                    <label className="block">
                      <span className={clsRotuloClaro}>Observação</span>
                      <textarea className={`${clsCampoClaro} resize-y`} rows={2} value={observacao}
                        onChange={(e) => setObservacao(e.target.value)}
                        placeholder="Algum recado para a loja? (opcional)" />
                    </label>
                  </div>
                  {erro && (
                    <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {erro}
                    </p>
                  )}
                </form>
              )}
            </>
          )}
        </div>

        {props.etapa !== 'confirmado' && props.carrinho.length > 0 && (
          <footer className="border-t border-black/[0.06] bg-white px-5 py-4">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between text-zinc-500">
                <dt>Subtotal</dt><dd className="font-semibold text-zinc-800">{moeda(props.subtotal)}</dd>
              </div>
              {props.etapa === 'checkout' && (
                <div className="flex justify-between text-zinc-500">
                  <dt>Frete</dt>
                  <dd className="font-semibold text-zinc-800">
                    {entregaTipo === 'retirada' ? 'Retirada' : frete === 0 ? 'Grátis' : moeda(frete)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between border-t border-dashed border-zinc-200 pt-2 text-base font-extrabold">
                <dt>Total</dt><dd>{moeda(props.subtotal + (props.etapa === 'checkout' ? frete : 0))}</dd>
              </div>
              {cupom.trim() && props.etapa === 'checkout' && (
                <p className="text-[12px] text-zinc-400">O desconto do cupom é aplicado pela loja ao confirmar o pedido.</p>
              )}
            </dl>
            {props.etapa === 'sacola' ? (
              <button type="button" onClick={() => props.aoMudarEtapa('checkout')}
                className="mt-4 min-h-[52px] w-full cursor-pointer rounded-full py-3 text-sm font-extrabold text-white shadow-lg"
                style={{ background: `linear-gradient(90deg, ${props.corPrimaria}, ${props.corDestaque})` }}>
                Fechar pedido
              </button>
            ) : (
              <button type="submit" form="layon-checkout" disabled={enviando}
                className="mt-4 flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full py-3 text-sm font-extrabold text-white shadow-lg disabled:opacity-60"
                style={{ background: `linear-gradient(90deg, ${props.corPrimaria}, ${props.corDestaque})` }}>
                {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {enviando ? 'Enviando pedido…' : `Enviar pedido · ${moeda(props.subtotal + frete)}`}
              </button>
            )}
          </footer>
        )}
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Área do cliente (/<slug>/conta)                                  */
/* ------------------------------------------------------------------ */

export function ContaCliente({ slug }: { slug: string }) {
  const [token, setToken] = useState<string | null>(() => lerGuardado(chaveTokenCliente(slug)));
  const [modo, setModo] = useState<'login' | 'cadastro'>('login');
  const [form, setForm] = useState({ nome: '', email: '', senha: '', telefone: '' });
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => { document.title = 'Minha conta — Layon Vitrine'; }, []);

  const conta = useCarga(async () => {
    if (!token) return null;
    return api(`/api/vitrine/${encodeURIComponent(slug)}/conta`, { token });
  }, [slug, token]);

  useEffect(() => {
    if (conta.erro && token) {
      // Sessão vencida: volta para o login sem travar a tela.
      guardar(chaveTokenCliente(slug), null);
      setToken(null);
      setErro('Sua sessão venceu. Entre de novo para ver seus pedidos.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conta.erro]);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      const caminho = modo === 'cadastro'
        ? `/api/vitrine/${encodeURIComponent(slug)}/clientes/cadastro`
        : `/api/vitrine/${encodeURIComponent(slug)}/clientes/login`;
      const dados = await api(caminho, {
        method: 'POST',
        body: modo === 'cadastro'
          ? { nome: form.nome.trim(), email: form.email.trim(), senha: form.senha, telefone: form.telefone.trim() }
          : { email: form.email.trim(), senha: form.senha },
      });
      if (!dados?.token) throw new ErroVitrine('O servidor não devolveu o acesso. Tente de novo.', 0);
      guardar(chaveTokenCliente(slug), dados.token);
      setToken(dados.token);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setEnviando(false);
    }
  };

  const sair = () => {
    guardar(chaveTokenCliente(slug), null);
    setToken(null);
  };

  const clsCampoClaro =
    'w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 ' +
    'placeholder:text-zinc-400 outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200';
  const clsRotuloClaro = 'mb-1.5 block text-[11px] font-black uppercase tracking-[0.12em] text-zinc-500';

  if (!token) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-[#faf7f2] px-4 py-10 text-zinc-900">
        <div className="w-full max-w-md">
          <a href={`/${slug}/loja`} className="mb-5 inline-flex items-center gap-1.5 text-sm font-bold text-zinc-500 hover:text-zinc-800">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar para a loja
          </a>
          <div className="rounded-3xl border border-zinc-200/80 bg-white p-6 shadow-sm">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-orange-500 text-white shadow-lg">
              <User className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Minha conta</h1>
            <p className="mt-1 text-sm text-zinc-500">
              Acompanhe seus pedidos e guarde favoritos nesta loja.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1" role="tablist" aria-label="Entrar ou criar conta">
              {([
                { id: 'login' as const, rotulo: 'Já tenho conta' },
                { id: 'cadastro' as const, rotulo: 'Criar conta' },
              ]).map((op) => (
                <button key={op.id} type="button" role="tab" aria-selected={modo === op.id}
                  onClick={() => { setModo(op.id); setErro(null); }}
                  className={`min-h-[42px] cursor-pointer rounded-lg text-sm font-bold transition ${
                    modo === op.id ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500'
                  }`}>
                  {op.rotulo}
                </button>
              ))}
            </div>
            <form onSubmit={entrar} className="mt-5 space-y-4">
              {modo === 'cadastro' && (
                <>
                  <label className="block">
                    <span className={clsRotuloClaro}>Nome completo *</span>
                    <input className={clsCampoClaro} required value={form.nome} autoComplete="name"
                      onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} placeholder="Seu nome" />
                  </label>
                  <label className="block">
                    <span className={clsRotuloClaro}>WhatsApp / telefone</span>
                    <input className={clsCampoClaro} value={form.telefone} type="tel" autoComplete="tel"
                      onChange={(e) => setForm((f) => ({ ...f, telefone: e.target.value }))} placeholder="(31) 99999-9999" />
                  </label>
                </>
              )}
              <label className="block">
                <span className={clsRotuloClaro}>E-mail *</span>
                <input className={clsCampoClaro} required value={form.email} type="email" autoComplete="email"
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="voce@exemplo.com" />
              </label>
              <label className="block">
                <span className={clsRotuloClaro}>Senha *</span>
                <input className={clsCampoClaro} required value={form.senha} type="password"
                  autoComplete={modo === 'cadastro' ? 'new-password' : 'current-password'}
                  onChange={(e) => setForm((f) => ({ ...f, senha: e.target.value }))} placeholder="Sua senha" />
              </label>
              {erro && (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {erro}
                </p>
              )}
              <button type="submit" disabled={enviando}
                className="flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-600 to-orange-500 py-3 text-sm font-extrabold text-white shadow-lg disabled:opacity-60">
                {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {modo === 'cadastro' ? 'Criar minha conta' : 'Entrar'}
              </button>
            </form>
          </div>
          <p className="mt-4 text-center text-[13px] text-zinc-500">
            <a href={`/${slug}/cartao`} className="font-bold underline-offset-4 hover:underline">
              Ver meu cartão fidelidade
            </a>
          </p>
        </div>
      </div>
    );
  }

  const dados: Obj = conta.dados ?? {};
  const cliente: Obj = dados.cliente ?? {};
  const pedidos = lista(dados.pedidos);
  const favoritos = lista(dados.favoritos);
  const enderecos = lista(dados.enderecos);

  return (
    <div className="min-h-svh bg-[#faf7f2] text-zinc-900">
      <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href={`/${slug}/loja`} className="flex min-w-0 items-center gap-2 font-extrabold tracking-tight">
            <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="truncate">Voltar para a loja</span>
          </a>
          <button type="button" onClick={sair}
            className="flex min-h-[42px] shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm font-bold text-zinc-700">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 pb-16 sm:px-6">
        {conta.carregando ? (
          <p className="flex items-center justify-center gap-3 py-16 text-sm font-medium text-zinc-500" role="status">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Carregando sua conta…
          </p>
        ) : (
          <>
            <div className="flex items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-orange-500 text-xl font-black text-white shadow-lg">
                {txt(cliente.nome, '?').charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0">
                <h1 className="truncate text-2xl font-extrabold tracking-tight">
                  Olá{txt(cliente.nome) ? `, ${txt(cliente.nome).split(' ')[0]}` : ''}!
                </h1>
                <p className="truncate text-sm text-zinc-500">
                  {[txt(cliente.email), txt(cliente.telefone)].filter(Boolean).join(' · ') || 'Sua conta nesta loja'}
                </p>
              </div>
            </div>

            <section className="mt-8" aria-label="Meus pedidos">
              <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
                <ShoppingBag className="h-5 w-5 text-violet-600" aria-hidden="true" /> Meus pedidos
              </h2>
              {pedidos.length === 0 ? (
                <div className="mt-4 rounded-3xl border border-dashed border-zinc-300 bg-white/60 px-5 py-10 text-center">
                  <p className="font-extrabold">Nenhum pedido ainda</p>
                  <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">
                    Quando você comprar na loja, o acompanhamento aparece aqui.
                  </p>
                  <a href={`/${slug}/loja`}
                    className="mt-4 inline-flex min-h-[44px] items-center rounded-full bg-gradient-to-r from-violet-600 to-orange-500 px-6 py-2.5 text-sm font-extrabold text-white shadow">
                    Ver produtos
                  </a>
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {pedidos.map((pedido, i) => {
                    const status = txt(pedido.status, 'novo').toLowerCase();
                    const itens = itensDoPedido(pedido);
                    return (
                      <li key={idDe(pedido) || i} className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-black/[0.05]">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="font-extrabold">
                            Pedido {txt(pedido.numero, pedido.codigo, `#${idDe(pedido) || i + 1}`)}
                          </p>
                          <span className={`rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-wide ${
                            tomStatus(status) === 'ok' ? 'bg-emerald-100 text-emerald-700'
                            : tomStatus(status) === 'perigo' ? 'bg-red-100 text-red-700'
                            : tomStatus(status) === 'info' ? 'bg-violet-100 text-violet-700'
                            : 'bg-amber-100 text-amber-800'
                          }`}>
                            {rotuloStatus(status)}
                          </span>
                        </div>
                        <p className="mt-1 flex items-center gap-1.5 text-[13px] text-zinc-500">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                          {dataHoraFmt(pedido.criado_em ?? pedido.data ?? pedido.created_at)}
                        </p>
                        {itens && <p className="mt-2 text-sm leading-relaxed text-zinc-600">{itens}</p>}
                        <p className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-dashed border-zinc-200 pt-3">
                          <span className="text-[13px] text-zinc-500">
                            {txt(pedido.entrega?.tipo, pedido.entrega_tipo) === 'entrega'
                              ? 'Entrega em casa' : 'Retirada na loja'}
                            {txt(pedido.pagamento?.metodo, pedido.pagamento_metodo)
                              && ` · ${txt(pedido.pagamento?.metodo, pedido.pagamento_metodo)}`}
                          </span>
                          <span className="text-lg font-extrabold">{moeda(num(pedido.total, pedido.valor_total, pedido.valor))}</span>
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="mt-10" aria-label="Meus favoritos">
              <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
                <Heart className="h-5 w-5 text-rose-500" aria-hidden="true" /> Favoritos
              </h2>
              {favoritos.length === 0 ? (
                <div className="mt-4 rounded-3xl border border-dashed border-zinc-300 bg-white/60 px-5 py-10 text-center">
                  <p className="font-extrabold">Nenhum favorito guardado</p>
                  <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">
                    Toque no coração de um produto na loja para ele ficar guardado aqui.
                  </p>
                </div>
              ) : (
                <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {favoritos.map((fav, i) => {
                    const produto: Obj = fav.produto ?? fav;
                    const imagem = imagemDoProduto(produto);
                    return (
                      <li key={idDe(fav) || idDe(produto) || i} className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-black/[0.05]">
                        <a href={`/${slug}/loja`} className="block">
                          {imagem ? (
                            <img src={imagem} alt={txt(produto.nome)} loading="lazy" className="aspect-[3/4] w-full object-cover" />
                          ) : (
                            <span className="flex aspect-[3/4] w-full items-center justify-center bg-gradient-to-br from-violet-500 to-orange-400 text-4xl font-black text-white">
                              {txt(produto.nome, '?').charAt(0).toUpperCase()}
                            </span>
                          )}
                          <span className="block p-3.5">
                            <span className="block truncate text-sm font-bold">{txt(produto.nome, 'Produto favorito')}</span>
                            {num(produto.preco) !== null && (
                              <span className="mt-0.5 block font-extrabold text-violet-700">{moeda(produto.preco)}</span>
                            )}
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {enderecos.length > 0 && (
              <section className="mt-10" aria-label="Meus endereços">
                <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
                  <MapPin className="h-5 w-5 text-violet-600" aria-hidden="true" /> Endereços
                </h2>
                <ul className="mt-4 space-y-2.5">
                  {enderecos.map((end, i) => (
                    <li key={idDe(end) || i} className="rounded-2xl bg-white px-4 py-3 text-sm shadow-sm ring-1 ring-black/[0.05]">
                      <span className="font-bold">{txt(end.rotulo, end.nome, 'Endereço')}</span>
                      <span className="text-zinc-500">
                        {' — '}{txt(end.endereco, [end.rua, end.numero, end.bairro, end.cidade].filter(Boolean).join(', '))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="mt-10 flex flex-wrap gap-2">
              <a href={`/${slug}/loja`}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-gradient-to-r from-violet-600 to-orange-500 px-6 py-2.5 text-sm font-extrabold text-white shadow">
                <Store className="h-4 w-4" aria-hidden="true" /> Continuar comprando
              </a>
              <a href={`/${slug}/cartao`}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-zinc-200 bg-white px-6 py-2.5 text-sm font-bold text-zinc-700">
                <Star className="h-4 w-4" aria-hidden="true" /> Cartão fidelidade
              </a>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
