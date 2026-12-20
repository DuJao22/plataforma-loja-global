/**
 * ADMIN MASTER — painel geral da plataforma de lojas (João).
 *
 * Mesmo arquivo, idêntico, nos dois apps (vitrine-global e
 * cardapio-global): os dois consomem o MESMO backend
 * (fidelidade-api/admin_master.py), então a rota /admin funciona em
 * qualquer um dos domínios e o João entra de onde estiver. Não
 * importar tema/tokens do app aqui — cores explícitas (dark
 * violeta/laranja) para o arquivo ser byte a byte igual nos dois.
 *
 * Segurança: login por usuário + senha (POST /api/admin/login); o JWT fica só
 * em sessionStorage (some ao fechar a aba), nunca em localStorage.
 * Nenhum número é inventado: sem conexão/erro, a tela mostra o
 * estado honesto e oferece tentar de novo.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Ticket,
  User,
  Wrench,
  X,
} from 'lucide-react';

/** Mesmo padrão dos apps (SelfService.tsx): env ou backend no Render. */
const FIDELIDADE_API: string =
  (import.meta as any).env?.VITE_FIDELIDADE_API ?? 'https://layon-fidelidade-api.onrender.com';

const CHAVE_TOKEN = 'layon-admin-master-token';

// ---------------------------------------------------------------------------
// tipos do contrato (admin_master.py)
// ---------------------------------------------------------------------------
interface Resumo {
  lojas: { total: number; ativas: number; suspensas: number };
  vagas: { total: number; ocupadas: number; livres: number };
  tokens: { pendentes: number; usados: number; expirados: number; invalidados?: number; total?: number };
  compras: { aprovadas: number; reembolsos: number; chargebacks: number; aguardando_pagamento?: number; recusadas?: number; total?: number };
  gerado_em?: string;
}

interface LojaResumo {
  slug: string;
  nome: string;
  nicho: string;
  cidade: string;
  status: string;
  vaga: number | null;
  admin_email_mascarado: string;
  num_produtos: number;
  criada_em: string;
  order_id?: string | null;
  compra_status?: string | null;
}

interface LojaDetalhe extends LojaResumo {
  criado_em?: string;
  whatsapp?: string;
  instagram?: string;
  premio?: string;
  meta_selos?: number;
  cor_accent?: string;
  email_dono?: string;
  token_status?: string;
  compra?: {
    order_id: string;
    status: string;
    vaga_numero: number | null;
    apos_30?: boolean;
    email_mascarado?: string;
    criado_em?: string;
  } | null;
  cartao_resumo?: {
    total_cartoes: number;
    selos_dados: number;
    premios_disponiveis: number;
    premios_resgatados: number;
  };
  produtos?: Array<{ id?: number; nome: string; preco: number; categoria?: string }>;
  urls?: { loja?: string; cartao?: string; painel?: string };
}

interface AcaoAuditoria {
  id: number;
  acao: string;
  alvo_tipo: string;
  alvo_id: string;
  motivo: string;
  criado_em: string;
}

interface LinkReemitido {
  order_id: string;
  email_mascarado?: string;
  vaga_numero?: number | null;
  token: string;
  links: { vitrine: string; cardapio: string };
  expira_em: string;
  aviso?: string;
}

class ErroAdmin extends Error {
  status: number;
  faltando?: string[];
  constructor(mensagem: string, status: number, faltando?: string[]) {
    super(mensagem);
    this.status = status;
    this.faltando = faltando;
  }
}

async function apiAdmin<T = any>(token: string | null, caminho: string, init?: RequestInit): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`${FIDELIDADE_API}${caminho}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ErroAdmin(
      'Sem conexão com o servidor agora. Confira sua internet e tente de novo (o servidor pode levar alguns segundos para acordar).',
      0,
    );
  }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new ErroAdmin(
      dados?.erro ?? 'Algo deu errado no servidor. Tente de novo.',
      resposta.status,
      Array.isArray(dados?.faltando) ? dados.faltando : undefined,
    );
  }
  return dados as T;
}

function formatarData(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function rotuloNicho(nicho: string): string {
  return nicho === 'hamburgueria' ? 'Hamburgueria' : nicho === 'roupa' ? 'Roupas' : nicho;
}

const ROTULO_ACAO: Record<string, string> = {
  suspender_loja: 'Loja suspensa',
  ativar_loja: 'Loja ativada',
  reemitir_link: 'Link de cadastro reemitido',
  liberar_vaga: 'Vaga liberada',
};

// ---------------------------------------------------------------------------
// peças visuais (cores explícitas: idêntico nos dois apps)
// ---------------------------------------------------------------------------
const classeCard = 'rounded-2xl border border-[#2b2140] bg-[#171126] p-4 shadow-[0_10px_30px_rgba(0,0,0,0.35)]';
const classeInput =
  'w-full min-h-[48px] rounded-xl border border-[#372a52] bg-[#100b1d] px-3.5 text-[15px] text-[#f4f0ff] placeholder:text-[#8d82ad] outline-none focus:border-[#a78bfa] focus:ring-2 focus:ring-[#7c3aed]/50';
const classeBotaoPrimario =
  'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7c3aed] to-[#f97316] px-5 text-[15px] font-extrabold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';
const classeBotaoSecundario =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#372a52] bg-[#1d1533] px-4 text-[14px] font-bold text-[#e9e2ff] transition hover:border-[#a78bfa] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';

function BadgeStatus({ status }: { status: string }) {
  const ativa = status === 'ativa';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.08em] ${
        ativa ? 'bg-[#14532d] text-[#86efac]' : 'bg-[#7f1d1d] text-[#fca5a5]'
      }`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${ativa ? 'bg-[#4ade80]' : 'bg-[#f87171]'}`} />
      {ativa ? 'Ativa' : 'Suspensa'}
    </span>
  );
}

function NumeroGrande({ rotulo, valor, detalhe, destaque }: {
  rotulo: string; valor: number | string; detalhe?: string; destaque?: boolean;
}) {
  return (
    <div className={classeCard}>
      <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#a78bfa]">{rotulo}</p>
      <p className={`mt-1 text-[34px] font-black leading-none tabular-nums ${destaque ? 'text-[#fb923c]' : 'text-[#f4f0ff]'}`}>
        {valor}
      </p>
      {detalhe && <p className="mt-2 text-[13px] leading-[1.45] text-[#b7abd6]">{detalhe}</p>}
    </div>
  );
}

function AvisoErro({ mensagem, onTentar }: { mensagem: string; onTentar?: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-[#7f1d1d] bg-[#2a0f16] p-4 text-[#fecaca]">
      <p className="flex items-start gap-2 text-[14px] leading-[1.55]">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#f87171]" aria-hidden="true" />
        <span>{mensagem}</span>
      </p>
      {onTentar && (
        <button type="button" onClick={onTentar} className={`${classeBotaoSecundario} mt-3`}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Tentar de novo
        </button>
      )}
    </div>
  );
}

interface Confirmacao {
  titulo: string;
  descricao: string;
  rotuloConfirmar: string;
  motivoObrigatorio?: boolean;
  motivoInicial?: string;
  executar: (motivo: string) => Promise<void>;
}

function ModalConfirmacao({ confirmacao, onFechar }: {
  confirmacao: Confirmacao; onFechar: () => void;
}) {
  const [motivo, setMotivo] = useState(confirmacao.motivoInicial ?? '');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const motivoOk = !confirmacao.motivoObrigatorio || motivo.trim().length > 0;

  const confirmar = async () => {
    if (!motivoOk || ocupado) return;
    setOcupado(true);
    setErro(null);
    try {
      await confirmacao.executar(motivo.trim());
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Algo deu errado. Tente de novo.');
      setOcupado(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={confirmacao.titulo}>
      <div className="w-full max-w-md rounded-3xl border border-[#372a52] bg-[#171126] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[18px] font-black leading-tight text-[#f4f0ff]">{confirmacao.titulo}</h2>
          <button type="button" onClick={onFechar} disabled={ocupado} aria-label="Fechar" className="shrink-0 rounded-full p-2 text-[#b7abd6] hover:text-white cursor-pointer disabled:opacity-50">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 text-[14px] leading-[1.55] text-[#b7abd6]">{confirmacao.descricao}</p>
        <label className="mt-4 block text-[13px] font-bold text-[#e9e2ff]" htmlFor="admin-motivo">
          Motivo {confirmacao.motivoObrigatorio ? '(obrigatório — fica na auditoria)' : '(opcional — fica na auditoria)'}
        </label>
        <textarea
          id="admin-motivo"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          rows={3}
          placeholder="Ex.: cliente pediu pausa / reembolso combinado no WhatsApp"
          className={`${classeInput} mt-1.5 py-3`}
        />
        {erro && <p role="alert" className="mt-3 rounded-xl bg-[#2a0f16] px-3 py-2.5 text-[13px] leading-[1.5] text-[#fecaca]">{erro}</p>}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={onFechar} disabled={ocupado} className={classeBotaoSecundario}>Cancelar</button>
          <button type="button" onClick={confirmar} disabled={!motivoOk || ocupado} className={classeBotaoPrimario}>
            {ocupado ? 'Aplicando…' : confirmacao.rotuloConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}

function BotaoCopiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      const area = document.createElement('textarea');
      area.value = texto;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopiado(true);
    window.setTimeout(() => setCopiado(false), 2500);
  };
  return (
    <button type="button" onClick={copiar} className={classeBotaoSecundario} aria-label={`Copiar ${rotulo}`}>
      {copiado ? <Check className="h-4 w-4 text-[#4ade80]" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
      {copiado ? 'Copiado!' : rotulo}
    </button>
  );
}

// ---------------------------------------------------------------------------
// tela principal
// ---------------------------------------------------------------------------
type Aba = 'resumo' | 'lojas' | 'operacoes' | 'auditoria';

export function AdminMaster() {
  const [token, setToken] = useState<string | null>(() => {
    try { return sessionStorage.getItem(CHAVE_TOKEN); } catch { return null; }
  });
  const [aba, setAba] = useState<Aba>('resumo');
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [lojas, setLojas] = useState<LojaResumo[] | null>(null);
  const [totalLojas, setTotalLojas] = useState(0);
  const [acoes, setAcoes] = useState<AcaoAuditoria[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [avisoSessao, setAvisoSessao] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);

  // filtros da lista
  const [busca, setBusca] = useState('');
  const [nicho, setNicho] = useState('');
  const [status, setStatus] = useState('');
  const [expandida, setExpandida] = useState<string | null>(null);
  const [detalhes, setDetalhes] = useState<Record<string, LojaDetalhe>>({});
  const [detalheCarregando, setDetalheCarregando] = useState<string | null>(null);
  const [detalheErro, setDetalheErro] = useState<string | null>(null);

  // operações
  const [reemitirOrderId, setReemitirOrderId] = useState('');
  const [reemitirEmail, setReemitirEmail] = useState('');
  const [linkReemitido, setLinkReemitido] = useState<LinkReemitido | null>(null);
  const [liberarVaga, setLiberarVaga] = useState('');
  const [liberarOrderId, setLiberarOrderId] = useState('');
  const [liberarSuspender, setLiberarSuspender] = useState(false);
  const [liberarInvalidar, setLiberarInvalidar] = useState(false);

  const buscaRef = useRef(busca);
  buscaRef.current = busca;

  useEffect(() => { document.title = 'Admin Master — Layon Dev'; }, []);

  const encerrarSessao = useCallback((aviso?: string) => {
    try { sessionStorage.removeItem(CHAVE_TOKEN); } catch { /* sem storage */ }
    setToken(null);
    setResumo(null);
    setLojas(null);
    setAcoes(null);
    setLinkReemitido(null);
    if (aviso) setAvisoSessao(aviso);
  }, []);

  const tratarErro = useCallback((e: unknown) => {
    if (e instanceof ErroAdmin && e.status === 401) {
      encerrarSessao('Sua sessão admin expirou ou foi encerrada. Entre de novo com usuário e senha.');
      return;
    }
    setErro(e instanceof Error ? e.message : 'Algo deu errado. Tente de novo.');
  }, [encerrarSessao]);

  const carregarLojas = useCallback(async (tk: string, filtros: { busca: string; nicho: string; status: string }) => {
    const params = new URLSearchParams();
    if (filtros.busca.trim()) params.set('busca', filtros.busca.trim());
    if (filtros.nicho) params.set('nicho', filtros.nicho);
    if (filtros.status) params.set('status', filtros.status);
    const dados = await apiAdmin(tk, `/api/admin/lojas${params.toString() ? `?${params}` : ''}`);
    setLojas(Array.isArray(dados.lojas) ? dados.lojas : []);
    setTotalLojas(typeof dados.total === 'number' ? dados.total : 0);
  }, []);

  const carregarTudo = useCallback(async (tk: string) => {
    setCarregando(true);
    setErro(null);
    try {
      const [dadosResumo, dadosAcoes] = await Promise.all([
        apiAdmin<Resumo>(tk, '/api/admin/resumo'),
        apiAdmin(tk, '/api/admin/acoes?limite=30'),
        carregarLojas(tk, { busca: buscaRef.current, nicho, status }),
      ]);
      setResumo(dadosResumo);
      setAcoes(Array.isArray(dadosAcoes.acoes) ? dadosAcoes.acoes : []);
    } catch (e) {
      tratarErro(e);
    } finally {
      setCarregando(false);
    }
    // nicho/status entram via aplicarFiltros; aqui só a carga inicial/refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregarLojas, tratarErro]);

  useEffect(() => {
    if (token) void carregarTudo(token);
    // só na entrada com token (login ou aba reaberta com sessão viva)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 6000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const aplicarFiltros = async (novos: { busca: string; nicho: string; status: string }) => {
    if (!token) return;
    setCarregando(true);
    setErro(null);
    try {
      await carregarLojas(token, novos);
    } catch (e) {
      tratarErro(e);
    } finally {
      setCarregando(false);
    }
  };

  const alternarDetalhe = async (slug: string) => {
    if (expandida === slug) { setExpandida(null); return; }
    setExpandida(slug);
    setDetalheErro(null);
    if (detalhes[slug] || !token) return;
    setDetalheCarregando(slug);
    try {
      const dados = await apiAdmin(token, `/api/admin/lojas/${encodeURIComponent(slug)}`);
      setDetalhes((antes) => ({ ...antes, [slug]: (dados.loja ?? dados) as LojaDetalhe }));
    } catch (e) {
      if (e instanceof ErroAdmin && e.status === 401) tratarErro(e);
      else setDetalheErro(e instanceof Error ? e.message : 'Não consegui carregar o detalhe.');
    } finally {
      setDetalheCarregando(null);
    }
  };

  const aposAcao = async (mensagem: string) => {
    setFeedback(mensagem);
    setDetalhes({});
    setExpandida(null);
    if (token) await carregarTudo(token);
  };

  const pedirAlternarLoja = (loja: LojaResumo, ativar: boolean) => {
    setConfirmacao({
      titulo: ativar ? `Ativar “${loja.nome}”?` : `Suspender “${loja.nome}”?`,
      descricao: ativar
        ? 'A loja volta ao ar no link público e o lojista volta a entrar no painel.'
        : 'O link público da loja sai do ar (404) e o lojista perde o acesso ao painel até você reativar. Nada é apagado.',
      rotuloConfirmar: ativar ? 'Ativar loja' : 'Suspender loja',
      executar: async (motivo) => {
        await apiAdmin(token, `/api/admin/lojas/${encodeURIComponent(loja.slug)}/${ativar ? 'ativar' : 'suspender'}`, {
          method: 'POST',
          body: JSON.stringify(motivo ? { motivo } : {}),
        });
        await aposAcao(ativar ? `Loja “${loja.nome}” ativada.` : `Loja “${loja.nome}” suspensa.`);
      },
    });
  };

  const pedirReemitir = () => {
    const orderId = reemitirOrderId.trim();
    const email = reemitirEmail.trim();
    if (!orderId && !email) {
      setErro('Para reemitir o link, informe o ID do pedido (order_id) ou o e-mail da compra.');
      return;
    }
    setConfirmacao({
      titulo: 'Reemitir link de cadastro?',
      descricao:
        'Gera um link novo de ativação (validade de 7 dias, um único cadastro) e invalida o link anterior ainda não usado. ' +
        'O link é um segredo: entregue só para o comprador. Se a compra já cadastrou uma loja, o servidor recusa — nesse caso o acesso é pelo painel do lojista.',
      rotuloConfirmar: 'Reemitir link',
      executar: async (motivo) => {
        const corpo: Record<string, string> = {};
        if (email) corpo.email = email;
        if (motivo) corpo.motivo = motivo;
        const caminho = orderId
          ? `/api/admin/compras/${encodeURIComponent(orderId)}/reemitir-link`
          : '/api/admin/compras/reemitir-link';
        const dados = await apiAdmin<LinkReemitido>(token, caminho, {
          method: 'POST',
          body: JSON.stringify(corpo),
        });
        setLinkReemitido(dados);
        setFeedback('Link reemitido. Copie e entregue ao comprador — ele não aparece de novo.');
        if (token) await carregarTudo(token);
      },
    });
  };

  const pedirLiberarVaga = () => {
    const vaga = liberarVaga.trim();
    const orderId = liberarOrderId.trim();
    if (!vaga && !orderId) {
      setErro('Para liberar uma vaga, informe o número da vaga (1 a 30) ou o ID do pedido.');
      return;
    }
    setConfirmacao({
      titulo: 'Liberar vaga dos 30?',
      descricao:
        'A compra deixa de ocupar a vaga (passa a contar como pós-30) e a vaga volta a ficar livre para um novo cliente sem mensalidade. ' +
        'Isso não reembolsa ninguém e não apaga a loja.' +
        (liberarSuspender ? ' A loja dessa compra também será suspensa.' : '') +
        (liberarInvalidar ? ' O link de cadastro ainda não usado também será invalidado.' : ''),
      rotuloConfirmar: 'Liberar vaga',
      motivoObrigatorio: true,
      executar: async (motivo) => {
        const corpo: Record<string, unknown> = {
          motivo,
          suspender_loja: liberarSuspender,
          invalidar_token: liberarInvalidar,
        };
        if (orderId) corpo.order_id = orderId;
        if (vaga) corpo.vaga = Number(vaga);
        const dados = await apiAdmin(token, '/api/admin/vagas/liberar', {
          method: 'POST',
          body: JSON.stringify(corpo),
        });
        setLiberarVaga('');
        setLiberarOrderId('');
        await aposAcao(`Vaga ${dados.vaga_liberada} liberada. Agora são ${dados.vagas?.livres ?? '?'} vagas livres.`);
      },
    });
  };

  if (!token) {
    return (
      <TelaLogin
        aviso={avisoSessao}
        onEntrar={(novoToken) => {
          try { sessionStorage.setItem(CHAVE_TOKEN, novoToken); } catch { /* segue sem persistir */ }
          setAvisoSessao(null);
          setToken(novoToken);
        }}
      />
    );
  }

  const abas: Array<{ id: Aba; rotulo: string; Icone: typeof LayoutDashboard }> = [
    { id: 'resumo', rotulo: 'Resumo', Icone: LayoutDashboard },
    { id: 'lojas', rotulo: 'Lojas', Icone: Store },
    { id: 'operacoes', rotulo: 'Operações', Icone: Wrench },
    { id: 'auditoria', rotulo: 'Auditoria', Icone: History },
  ];

  return (
    <div className="min-h-svh bg-[#0d0918] font-sans text-[#f4f0ff]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 h-64 bg-[radial-gradient(60%_100%_at_20%_0%,rgba(124,58,237,0.35),transparent),radial-gradient(50%_100%_at_90%_0%,rgba(249,115,22,0.22),transparent)]" />
      <div className="relative mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
        <header className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#fb923c]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Layon Dev · área do João
            </p>
            <h1 className="mt-1 text-[30px] font-black leading-none">Admin Master</h1>
            <p className="mt-2 text-[13px] leading-[1.5] text-[#b7abd6]">
              Visão geral da plataforma de lojas. Números reais do servidor — sem dado inventado.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => token && carregarTudo(token)}
              disabled={carregando}
              aria-label="Atualizar dados"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#372a52] bg-[#1d1533] text-[#e9e2ff] hover:border-[#a78bfa] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-5 w-5 ${carregando ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => encerrarSessao()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#372a52] bg-[#1d1533] px-3.5 text-[14px] font-bold text-[#e9e2ff] hover:border-[#f87171] cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
            </button>
          </div>
        </header>

        <nav aria-label="Seções do admin" className="mt-5 grid grid-cols-4 gap-1.5 rounded-2xl border border-[#2b2140] bg-[#120c22] p-1.5">
          {abas.map(({ id, rotulo, Icone }) => (
            <button
              key={id}
              type="button"
              onClick={() => setAba(id)}
              aria-pressed={aba === id}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl text-[12px] font-extrabold transition cursor-pointer ${
                aba === id ? 'bg-gradient-to-r from-[#7c3aed] to-[#f97316] text-white' : 'text-[#b7abd6] hover:text-white'
              }`}
            >
              <Icone className="h-4.5 w-4.5" aria-hidden="true" />
              {rotulo}
            </button>
          ))}
        </nav>

        {feedback && (
          <p role="status" className="mt-4 flex items-start gap-2 rounded-2xl border border-[#14532d] bg-[#0c2417] px-4 py-3 text-[14px] leading-[1.5] text-[#bbf7d0]">
            <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#4ade80]" aria-hidden="true" /> {feedback}
          </p>
        )}
        {erro && (
          <div className="mt-4">
            <AvisoErro mensagem={erro} onTentar={() => token && carregarTudo(token)} />
          </div>
        )}
        {carregando && !resumo && !erro && (
          <p role="status" className="mt-8 text-center text-[14px] text-[#b7abd6]">Carregando dados reais do servidor…</p>
        )}

        {aba === 'resumo' && resumo && (
          <section aria-label="Resumo da operação" className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <NumeroGrande rotulo="Lojas" valor={resumo.lojas.total} detalhe={`${resumo.lojas.ativas} ${resumo.lojas.ativas === 1 ? 'ativa' : 'ativas'} · ${resumo.lojas.suspensas} ${resumo.lojas.suspensas === 1 ? 'suspensa' : 'suspensas'}`} />
              <NumeroGrande rotulo="Vagas livres" valor={resumo.vagas.livres} detalhe={`de ${resumo.vagas.total} sem mensalidade · ${resumo.vagas.ocupadas} ocupadas`} destaque />
            </div>
            <div className={classeCard}>
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-[0.1em] text-[#e9e2ff]">
                  <Ticket className="h-4 w-4 text-[#fb923c]" aria-hidden="true" /> Primeiros {resumo.vagas.total}
                </p>
                <p className="text-[13px] font-bold tabular-nums text-[#b7abd6]">{resumo.vagas.ocupadas}/{resumo.vagas.total} ocupadas</p>
              </div>
              <div className="mt-3 h-3 overflow-hidden rounded-full bg-[#241a3d]" role="progressbar" aria-valuenow={resumo.vagas.ocupadas} aria-valuemin={0} aria-valuemax={resumo.vagas.total} aria-label="Vagas ocupadas">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7c3aed] to-[#f97316] transition-all"
                  style={{ width: `${resumo.vagas.total ? Math.min(100, (resumo.vagas.ocupadas / resumo.vagas.total) * 100) : 0}%` }}
                />
              </div>
              <p className="mt-2 text-[13px] text-[#b7abd6]">
                {resumo.vagas.livres > 0
                  ? `Ainda dá para vender ${resumo.vagas.livres} ${resumo.vagas.livres === 1 ? 'vaga' : 'vagas'} sem mensalidade.`
                  : 'Vagas sem mensalidade esgotadas: novos clientes entram no plano mensal.'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <NumeroGrande rotulo="Compras aprovadas" valor={resumo.compras.aprovadas} detalhe={`${resumo.compras.reembolsos} ${resumo.compras.reembolsos === 1 ? 'reembolso' : 'reembolsos'} · ${resumo.compras.chargebacks} ${resumo.compras.chargebacks === 1 ? 'chargeback' : 'chargebacks'}`} />
              <NumeroGrande rotulo="Links pendentes" valor={resumo.tokens.pendentes} detalhe={`${resumo.tokens.usados} usados · ${resumo.tokens.expirados} expirados`} />
            </div>
            {resumo.gerado_em && (
              <p className="text-center text-[12px] text-[#8d82ad]">Atualizado em {formatarData(resumo.gerado_em)} · fonte: servidor da plataforma</p>
            )}
            <button type="button" onClick={() => setAba('lojas')} className={`${classeBotaoPrimario} w-full`}>
              <Store className="h-5 w-5" aria-hidden="true" /> Ver as lojas
            </button>
          </section>
        )}
        {aba === 'resumo' && !resumo && !carregando && !erro && (
          <div className="mt-5"><AvisoErro mensagem="O servidor não devolveu o resumo. Nada foi inventado aqui — tente atualizar." onTentar={() => token && carregarTudo(token)} /></div>
        )}

        {aba === 'lojas' && (
          <section aria-label="Lojas da plataforma" className="mt-5 space-y-4">
            <form
              className={classeCard}
              onSubmit={(e) => { e.preventDefault(); void aplicarFiltros({ busca, nicho, status }); }}
            >
              <label className="block text-[13px] font-bold text-[#e9e2ff]" htmlFor="admin-busca">Buscar loja</label>
              <div className="relative mt-1.5">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#8d82ad]" aria-hidden="true" />
                <input
                  id="admin-busca"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Nome, slug, cidade ou e-mail…"
                  className={`${classeInput} pl-11`}
                />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-bold text-[#e9e2ff]" htmlFor="admin-nicho">Nicho</label>
                  <select
                    id="admin-nicho"
                    value={nicho}
                    onChange={(e) => { setNicho(e.target.value); void aplicarFiltros({ busca, nicho: e.target.value, status }); }}
                    className={`${classeInput} mt-1.5`}
                  >
                    <option value="">Todos</option>
                    <option value="roupa">Roupas</option>
                    <option value="hamburgueria">Hamburgueria</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-bold text-[#e9e2ff]" htmlFor="admin-status">Status</label>
                  <select
                    id="admin-status"
                    value={status}
                    onChange={(e) => { setStatus(e.target.value); void aplicarFiltros({ busca, nicho, status: e.target.value }); }}
                    className={`${classeInput} mt-1.5`}
                  >
                    <option value="">Todas</option>
                    <option value="ativa">Ativas</option>
                    <option value="suspensa">Suspensas</option>
                  </select>
                </div>
              </div>
              <button type="submit" disabled={carregando} className={`${classeBotaoPrimario} mt-3 w-full`}>
                <Search className="h-5 w-5" aria-hidden="true" /> Buscar
              </button>
            </form>

            <p className="text-[13px] font-bold text-[#b7abd6]" role="status">
              {lojas === null ? 'Carregando lojas…' : `${totalLojas} ${totalLojas === 1 ? 'loja encontrada' : 'lojas encontradas'}`}
            </p>

            {lojas !== null && lojas.length === 0 && (
              <div className={`${classeCard} text-center`}>
                <Store className="mx-auto h-8 w-8 text-[#a78bfa]" aria-hidden="true" />
                <p className="mt-2 text-[15px] font-bold">Nenhuma loja aqui ainda</p>
                <p className="mt-1 text-[13px] leading-[1.55] text-[#b7abd6]">
                  Com esses filtros não há loja cadastrada. Quando um cliente concluir o cadastro pelo link de ativação, a loja aparece nesta lista.
                </p>
              </div>
            )}

            <ul className="space-y-3">
              {(lojas ?? []).map((loja) => {
                const aberta = expandida === loja.slug;
                const detalhe = detalhes[loja.slug];
                return (
                  <li key={loja.slug} className={classeCard}>
                    <button
                      type="button"
                      onClick={() => void alternarDetalhe(loja.slug)}
                      aria-expanded={aberta}
                      className="flex w-full items-start justify-between gap-3 text-left cursor-pointer"
                    >
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[17px] font-black">{loja.nome}</span>
                          <BadgeStatus status={loja.status} />
                        </span>
                        <span className="mt-1 block truncate text-[13px] text-[#b7abd6]">
                          /{loja.slug} · {rotuloNicho(loja.nicho)}{loja.cidade ? ` · ${loja.cidade}` : ''}
                        </span>
                        <span className="mt-1 block text-[13px] text-[#8d82ad]">
                          {loja.vaga ? `Vaga ${loja.vaga} dos 30` : 'Sem vaga dos 30'} · {loja.num_produtos} {loja.num_produtos === 1 ? 'produto' : 'produtos'} · {loja.admin_email_mascarado}
                        </span>
                      </span>
                      <ChevronDown className={`mt-1 h-5 w-5 shrink-0 text-[#a78bfa] transition ${aberta ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>

                    {aberta && (
                      <div className="mt-4 border-t border-[#2b2140] pt-4">
                        {detalheCarregando === loja.slug && <p role="status" className="text-[14px] text-[#b7abd6]">Carregando detalhe…</p>}
                        {detalheErro && !detalhe && <AvisoErro mensagem={detalheErro} onTentar={() => void alternarDetalhe(loja.slug)} />}
                        {detalhe && (
                          <div className="space-y-3 text-[14px] leading-[1.55]">
                            <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                              <div><dt className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#8d82ad]">Criada em</dt><dd>{formatarData(detalhe.criada_em ?? detalhe.criado_em)}</dd></div>
                              <div><dt className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#8d82ad]">WhatsApp</dt><dd>{detalhe.whatsapp || '—'}</dd></div>
                              <div><dt className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#8d82ad]">Instagram</dt><dd>{detalhe.instagram || '—'}</dd></div>
                              <div><dt className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#8d82ad]">Prêmio fidelidade</dt><dd>{detalhe.premio || '—'}{detalhe.meta_selos ? ` (${detalhe.meta_selos} selos)` : ''}</dd></div>
                              <div><dt className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#8d82ad]">Compra</dt><dd className="break-all">{detalhe.compra ? `${detalhe.compra.order_id} · ${detalhe.compra.status}` : 'sem compra vinculada'}</dd></div>
                              <div><dt className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#8d82ad]">Link de cadastro</dt><dd>{detalhe.token_status || '—'}</dd></div>
                            </dl>
                            {detalhe.cartao_resumo && (
                              <p className="rounded-xl bg-[#100b1d] px-3 py-2.5 text-[13px] text-[#b7abd6]">
                                Cartão fidelidade: {detalhe.cartao_resumo.total_cartoes} cartões · {detalhe.cartao_resumo.selos_dados} selos dados ·{' '}
                                {detalhe.cartao_resumo.premios_disponiveis} prêmios esperando · {detalhe.cartao_resumo.premios_resgatados} resgatados
                              </p>
                            )}
                            {detalhe.produtos && detalhe.produtos.length > 0 && (
                              <div>
                                <p className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#8d82ad]">Produtos ({detalhe.produtos.length})</p>
                                <ul className="mt-1.5 space-y-1">
                                  {detalhe.produtos.slice(0, 10).map((p, i) => (
                                    <li key={p.id ?? i} className="flex justify-between gap-3 text-[13px]">
                                      <span className="truncate">{p.nome}</span>
                                      <span className="shrink-0 tabular-nums text-[#b7abd6]">R$ {Number(p.preco).toFixed(2).replace('.', ',')}</span>
                                    </li>
                                  ))}
                                  {detalhe.produtos.length > 10 && <li className="text-[12px] text-[#8d82ad]">+ {detalhe.produtos.length - 10} produtos…</li>}
                                </ul>
                              </div>
                            )}
                            {detalhe.urls?.loja && (
                              <a href={detalhe.urls.loja} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center gap-2 font-bold text-[#fb923c] underline underline-offset-4">
                                <ExternalLink className="h-4 w-4" aria-hidden="true" /> Abrir loja pública
                              </a>
                            )}
                          </div>
                        )}
                        <div className="mt-4 grid grid-cols-2 gap-3">
                          {loja.status === 'ativa' ? (
                            <button type="button" onClick={() => pedirAlternarLoja(loja, false)} className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#7f1d1d] bg-[#2a0f16] px-4 text-[14px] font-extrabold text-[#fca5a5] hover:border-[#f87171] cursor-pointer">
                              <Ban className="h-4 w-4" aria-hidden="true" /> Suspender
                            </button>
                          ) : (
                            <button type="button" onClick={() => pedirAlternarLoja(loja, true)} className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#14532d] bg-[#0c2417] px-4 text-[14px] font-extrabold text-[#86efac] hover:border-[#4ade80] cursor-pointer">
                              <Play className="h-4 w-4" aria-hidden="true" /> Ativar
                            </button>
                          )}
                          <button type="button" onClick={() => setAba('operacoes')} className={classeBotaoSecundario}>
                            <KeyRound className="h-4 w-4" aria-hidden="true" /> Link / vaga
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {aba === 'operacoes' && (
          <section aria-label="Operações administrativas" className="mt-5 space-y-4">
            <div className={classeCard}>
              <h2 className="flex items-center gap-2 text-[17px] font-black">
                <KeyRound className="h-5 w-5 text-[#fb923c]" aria-hidden="true" /> Reemitir link de cadastro
              </h2>
              <p className="mt-1.5 text-[13px] leading-[1.55] text-[#b7abd6]">
                Para compra aprovada que ainda não cadastrou a loja (link perdido/expirado). O link anterior é invalidado.
                Informe o ID do pedido <strong>ou</strong> o e-mail da compra.
              </p>
              <label className="mt-4 block text-[13px] font-bold" htmlFor="admin-reemitir-order">ID do pedido (order_id)</label>
              <input id="admin-reemitir-order" value={reemitirOrderId} onChange={(e) => setReemitirOrderId(e.target.value)} placeholder="Ex.: o ID que aparece na Kiwify" className={`${classeInput} mt-1.5`} />
              <label className="mt-3 block text-[13px] font-bold" htmlFor="admin-reemitir-email">E-mail da compra</label>
              <input id="admin-reemitir-email" type="email" value={reemitirEmail} onChange={(e) => setReemitirEmail(e.target.value)} placeholder="comprador@exemplo.com" className={`${classeInput} mt-1.5`} />
              <button type="button" onClick={pedirReemitir} className={`${classeBotaoPrimario} mt-4 w-full`}>
                <KeyRound className="h-5 w-5" aria-hidden="true" /> Reemitir link…
              </button>
              {linkReemitido && (
                <div className="mt-4 rounded-2xl border border-[#9a3412] bg-[#241108] p-4">
                  <p className="text-[14px] font-extrabold text-[#fdba74]">Link novo gerado — trate como segredo</p>
                  <p className="mt-1 text-[13px] leading-[1.55] text-[#fed7aa]">
                    Pedido {linkReemitido.order_id}
                    {linkReemitido.email_mascarado ? ` · ${linkReemitido.email_mascarado}` : ''}
                    {linkReemitido.vaga_numero ? ` · vaga ${linkReemitido.vaga_numero}` : ''} · expira em {formatarData(linkReemitido.expira_em)}.
                    Copie agora: ao sair desta tela ele não aparece de novo.
                  </p>
                  <div className="mt-3 space-y-3">
                    <div>
                      <p className="break-all rounded-xl bg-[#100b1d] px-3 py-2.5 text-[12px] leading-[1.5] text-[#e9e2ff]">{linkReemitido.links.vitrine}</p>
                      <div className="mt-2"><BotaoCopiar texto={linkReemitido.links.vitrine} rotulo="Copiar link (roupas)" /></div>
                    </div>
                    <div>
                      <p className="break-all rounded-xl bg-[#100b1d] px-3 py-2.5 text-[12px] leading-[1.5] text-[#e9e2ff]">{linkReemitido.links.cardapio}</p>
                      <div className="mt-2"><BotaoCopiar texto={linkReemitido.links.cardapio} rotulo="Copiar link (hamburgueria)" /></div>
                    </div>
                  </div>
                  {linkReemitido.aviso && <p className="mt-3 text-[12px] leading-[1.5] text-[#fdba74]">{linkReemitido.aviso}</p>}
                  <button type="button" onClick={() => setLinkReemitido(null)} className={`${classeBotaoSecundario} mt-3`}>
                    <EyeOff className="h-4 w-4" aria-hidden="true" /> Esconder link
                  </button>
                </div>
              )}
            </div>

            <div className={classeCard}>
              <h2 className="flex items-center gap-2 text-[17px] font-black">
                <Ticket className="h-5 w-5 text-[#fb923c]" aria-hidden="true" /> Liberar vaga dos 30
              </h2>
              <p className="mt-1.5 text-[13px] leading-[1.55] text-[#b7abd6]">
                A compra deixa de ocupar a vaga e ela volta a ficar livre. Motivo obrigatório (auditoria).
                {resumo ? ` Hoje: ${resumo.vagas.ocupadas} ocupadas, ${resumo.vagas.livres} livres.` : ''}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-bold" htmlFor="admin-liberar-vaga">Número da vaga</label>
                  <input id="admin-liberar-vaga" inputMode="numeric" value={liberarVaga} onChange={(e) => setLiberarVaga(e.target.value.replace(/\D/g, ''))} placeholder="1 a 30" className={`${classeInput} mt-1.5`} />
                </div>
                <div>
                  <label className="block text-[13px] font-bold" htmlFor="admin-liberar-order">Ou ID do pedido</label>
                  <input id="admin-liberar-order" value={liberarOrderId} onChange={(e) => setLiberarOrderId(e.target.value)} placeholder="order_id" className={`${classeInput} mt-1.5`} />
                </div>
              </div>
              <label className="mt-4 flex min-h-[44px] cursor-pointer items-center gap-3 text-[14px]">
                <input type="checkbox" checked={liberarSuspender} onChange={(e) => setLiberarSuspender(e.target.checked)} className="h-5 w-5 accent-[#f97316]" />
                Suspender também a loja dessa compra
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[14px]">
                <input type="checkbox" checked={liberarInvalidar} onChange={(e) => setLiberarInvalidar(e.target.checked)} className="h-5 w-5 accent-[#f97316]" />
                Invalidar também o link de cadastro não usado
              </label>
              <button type="button" onClick={pedirLiberarVaga} className={`${classeBotaoPrimario} mt-3 w-full`}>
                <Ticket className="h-5 w-5" aria-hidden="true" /> Liberar vaga…
              </button>
            </div>
          </section>
        )}

        {aba === 'auditoria' && (
          <section aria-label="Últimas ações administrativas" className="mt-5 space-y-3">
            <p className="text-[13px] leading-[1.55] text-[#b7abd6]">
              Registro das ações feitas neste painel (suspender, ativar, reemitir link, liberar vaga), mais recentes primeiro.
            </p>
            {acoes === null && !erro && <p role="status" className="text-[14px] text-[#b7abd6]">Carregando auditoria…</p>}
            {acoes !== null && acoes.length === 0 && (
              <div className={`${classeCard} text-center`}>
                <History className="mx-auto h-8 w-8 text-[#a78bfa]" aria-hidden="true" />
                <p className="mt-2 text-[15px] font-bold">Nenhuma ação registrada ainda</p>
                <p className="mt-1 text-[13px] text-[#b7abd6]">Quando você suspender uma loja, reemitir um link ou liberar uma vaga, fica registrado aqui.</p>
              </div>
            )}
            <ul className="space-y-3">
              {(acoes ?? []).map((acao) => (
                <li key={acao.id} className={classeCard}>
                  <p className="flex flex-wrap items-center gap-2 text-[15px] font-extrabold">
                    {ROTULO_ACAO[acao.acao] ?? acao.acao}
                    {acao.alvo_id && <span className="rounded-full bg-[#241a3d] px-2.5 py-1 text-[11px] font-bold text-[#c4b5fd]">{acao.alvo_tipo}: {acao.alvo_id}</span>}
                  </p>
                  {acao.motivo && <p className="mt-1.5 text-[13px] leading-[1.55] text-[#b7abd6]">Motivo: {acao.motivo}</p>}
                  <p className="mt-1 text-[12px] text-[#8d82ad]">{formatarData(acao.criado_em)}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {confirmacao && <ModalConfirmacao confirmacao={confirmacao} onFechar={() => setConfirmacao(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// login
// ---------------------------------------------------------------------------
function TelaLogin({ aviso, onEntrar }: { aviso: string | null; onEntrar: (token: string) => void }) {
  // Usuário padrão do backend (ADMIN_MASTER_USERNAME); editável na tela.
  const [usuario, setUsuario] = useState('DuJao22');
  const [senha, setSenha] = useState('');
  const [mostrar, setMostrar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [faltando, setFaltando] = useState<string[] | null>(null);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usuario.trim() || !senha || ocupado) return;
    setOcupado(true);
    setErro(null);
    setFaltando(null);
    try {
      const dados = await apiAdmin(null, '/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ usuario: usuario.trim(), senha }),
      });
      if (!dados.token) throw new ErroAdmin('O servidor não devolveu a sessão. Tente de novo.', 0);
      setSenha('');
      onEntrar(dados.token);
    } catch (err) {
      if (err instanceof ErroAdmin && err.status === 503) {
        setErro('O Admin Master ainda não está configurado no servidor. Configure as variáveis de ambiente no Render e tente de novo.');
        setFaltando(err.faltando ?? null);
      } else if (err instanceof ErroAdmin && err.status === 401) {
        setErro('Usuário ou senha incorretos. Confira e tente de novo.');
      } else {
        setErro(err instanceof Error ? err.message : 'Algo deu errado. Tente de novo.');
      }
      setOcupado(false);
    }
  };

  return (
    <div className="flex min-h-svh items-center justify-center bg-[#0d0918] px-4 py-10 font-sans text-[#f4f0ff]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(60%_100%_at_20%_0%,rgba(124,58,237,0.4),transparent),radial-gradient(50%_100%_at_90%_0%,rgba(249,115,22,0.25),transparent)]" />
      <form onSubmit={entrar} className="relative w-full max-w-sm rounded-3xl border border-[#372a52] bg-[#171126] p-6 shadow-2xl">
        <p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#fb923c]">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Layon Dev · área do João
        </p>
        <h1 className="mt-2 text-[28px] font-black leading-none">Admin Master</h1>
        <p className="mt-2 text-[14px] leading-[1.55] text-[#b7abd6]">
          Painel geral das lojas da plataforma. Entre com seu usuário e senha de administrador.
        </p>
        {aviso && (
          <p role="status" className="mt-4 rounded-xl border border-[#9a3412] bg-[#241108] px-3 py-2.5 text-[13px] leading-[1.5] text-[#fed7aa]">{aviso}</p>
        )}
        <label className="mt-5 block text-[13px] font-bold" htmlFor="admin-usuario">Usuário</label>
        <div className="relative mt-1.5">
          <User className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#8d82ad]" aria-hidden="true" />
          <input
            id="admin-usuario"
            type="text"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Seu usuário"
            className={`${classeInput} pl-11`}
          />
        </div>
        <label className="mt-4 block text-[13px] font-bold" htmlFor="admin-senha">Senha de administrador</label>
        <div className="relative mt-1.5">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#8d82ad]" aria-hidden="true" />
          <input
            id="admin-senha"
            type={mostrar ? 'text' : 'password'}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            autoComplete="current-password"
            placeholder="Sua senha admin"
            className={`${classeInput} pl-11 pr-12`}
          />
          <button
            type="button"
            onClick={() => setMostrar((v) => !v)}
            aria-label={mostrar ? 'Esconder senha' : 'Mostrar senha'}
            className="absolute right-1 top-1/2 flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-xl text-[#b7abd6] hover:text-white cursor-pointer"
          >
            {mostrar ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
        {erro && (
          <div role="alert" className="mt-4 rounded-xl bg-[#2a0f16] px-3 py-2.5 text-[13px] leading-[1.55] text-[#fecaca]">
            <p>{erro}</p>
            {faltando && faltando.length > 0 && (
              <p className="mt-1">Faltando no servidor: {faltando.join(' · ')}</p>
            )}
          </div>
        )}
        <button type="submit" disabled={!usuario.trim() || !senha || ocupado} className={`${classeBotaoPrimario} mt-5 w-full`}>
          <Lock className="h-5 w-5" aria-hidden="true" /> {ocupado ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="mt-4 text-center text-[12px] leading-[1.5] text-[#8d82ad]">
          A sessão fica só nesta aba do navegador e expira sozinha.
        </p>
      </form>
    </div>
  );
}
