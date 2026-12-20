/**
 * LOJA DINÂMICA (self-service) — mapeia a resposta de
 * GET /api/lojas-dinamicas/<slug> para o tipo Loja/Produto do template
 * estático, sem quebrar filtros, modal ou sacola.
 *
 * Decisões de mapeamento:
 * - Categoria livre da API: match exato/por palavra-chave para
 *   Vestidos/Blusas/Calças/Conjuntos; o que não casar cai em "Novidades"
 *   (com novidade=true), nunca numa categoria errada.
 * - Tamanhos: só P/M/G/GG (o que o template aceita); vazio/outro formato
 *   vira P–GG para a peça continuar comprável.
 * - Cores: nome preservado; hex por dicionário de cores comuns, senão a
 *   cor da marca. Sem cores: "Única" na cor da marca.
 * - Sem foto: placa editorial (silhueta por categoria) nas cores da loja.
 * - preco_antigo > preco vira precoOriginal (riscado + aba Promoções).
 * - demonstrativa=false: nenhum aviso de demonstração na loja real.
 */
import type { Loja } from './lojas';
import type { CorOpcao, Produto, SilhuetaEditorial, Tamanho } from './produtos';
import { slugify, type LojaDinamica, type ProdutoApi } from '../components/SelfService';

type CategoriaProduto = Produto['categoria'];

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const REGRAS_CATEGORIA: Array<[RegExp, CategoriaProduto]> = [
  [/vestido|saia/, 'Vestidos'],
  [/conjunto|macacao|macaquinho|kit/, 'Conjuntos'],
  [/calca|jeans|short|bermuda|legging|pantalona/, 'Calças'],
  [/blusa|camisa|camiseta|regata|top|cropped|body|trico|moletom|jaqueta|blazer|casaco/, 'Blusas'],
];

function mapearCategoria(bruta: string, nomeProduto: string): { categoria: CategoriaProduto; novidade: boolean } {
  const cat = normalizar(bruta);
  const exatas: Record<string, CategoriaProduto> = {
    vestidos: 'Vestidos',
    blusas: 'Blusas',
    calcas: 'Calças',
    conjuntos: 'Conjuntos',
    novidades: 'Novidades',
  };
  if (exatas[cat]) return { categoria: exatas[cat], novidade: exatas[cat] === 'Novidades' };
  for (const alvo of [cat, normalizar(nomeProduto)]) {
    for (const [regex, categoria] of REGRAS_CATEGORIA) {
      if (regex.test(alvo)) return { categoria, novidade: false };
    }
  }
  return { categoria: 'Novidades', novidade: true };
}

const HEX_POR_COR: Record<string, string> = {
  preto: '#1B1B1A', branco: '#F5F5F4', 'off-white': '#F1EFE9', offwhite: '#F1EFE9',
  bege: '#D8C3A5', areia: '#CBB89D', cru: '#DDD5C5', marrom: '#6B4226',
  caramelo: '#8F5E3E', vinho: '#6E1F2A', vermelho: '#B32211', rosa: '#D7457C',
  pink: '#E91E63', laranja: '#E86A17', amarelo: '#F8B715', dourado: '#C9A227',
  verde: '#2E7D32', oliva: '#4D553D', azul: '#2456A6', marinho: '#233044',
  'azul marinho': '#233044', jeans: '#3B5B8C', roxo: '#6D28D9', lilas: '#B39DDB',
  cinza: '#8A8A86', chumbo: '#484846', prata: '#C0C0C0', nude: '#E3BC9A',
  terracota: '#C05621', mostarda: '#D9A404', turquesa: '#30919E',
};

function mapearCores(cores: string[], corMarca: string): CorOpcao[] {
  const validas = (cores ?? []).map((c) => String(c).trim()).filter(Boolean).slice(0, 8);
  if (validas.length === 0) return [{ nome: 'Única', hex: corMarca }];
  return validas.map((nome) => ({
    nome,
    hex: HEX_POR_COR[normalizar(nome)] ?? corMarca,
  }));
}

const TAMANHOS_VALIDOS: Tamanho[] = ['P', 'M', 'G', 'GG'];

function mapearTamanhos(tamanhos: string[]): Tamanho[] {
  const validos = TAMANHOS_VALIDOS.filter((t) =>
    (tamanhos ?? []).some((x) => String(x).trim().toUpperCase() === t),
  );
  return validos.length > 0 ? validos : [...TAMANHOS_VALIDOS];
}

const SILHUETA_POR_CATEGORIA: Record<CategoriaProduto, SilhuetaEditorial> = {
  Vestidos: 'vestido-envelope',
  Blusas: 'blusa-tricot',
  Calças: 'calca-reta',
  Conjuntos: 'macacao-fluido',
  Novidades: 'camisa-estruturada',
};

function clarear(hex: string, fator: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const canais = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16);
    return Math.round(c + (255 - c) * fator);
  });
  return `#${canais.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function mapearProduto(p: ProdutoApi, i: number, corMarca: string, corCanvas: string): Produto {
  const { categoria, novidade } = mapearCategoria(p.categoria ?? '', p.nome ?? '');
  const preco = Number(p.preco) || 0;
  const precoAntigo = p.preco_antigo != null ? Number(p.preco_antigo) : null;
  const imagem = (p.imagem_url ?? '').trim() || undefined;
  return {
    id: `din-${i + 1}-${slugify(p.nome ?? 'peca') || 'peca'}`,
    codigo: `LJ-${1001 + i}`,
    nome: p.nome,
    categoria,
    novidade,
    preco,
    precoOriginal: precoAntigo && precoAntigo > preco ? precoAntigo : undefined,
    descricao: (p.descricao ?? '').trim() || 'Peça da loja — confirme tecido, medidas e disponibilidade no WhatsApp.',
    composicao: 'Detalhes com a loja no WhatsApp.',
    cuidados: 'Consulte a loja.',
    tamanhos: mapearTamanhos(p.tamanhos ?? []),
    cores: mapearCores(p.cores ?? [], corMarca),
    imagem,
    altImagem: imagem ? `Foto de ${p.nome}` : undefined,
    placaEditorial: imagem
      ? undefined
      : {
          silhueta: SILHUETA_POR_CATEGORIA[categoria],
          // cor_canvas da API é um tom escuro da marca: placa dark premium,
          // traço clareado para a silhueta ler sobre o fundo.
          fundoHex: corCanvas,
          tracoHex: clarear(corMarca, 0.55),
          destaqueHex: corMarca,
          tecidoEtiqueta: (p.categoria ?? '').trim() || 'Novidade',
          rotuloPlaca: 'Catálogo',
        },
    destaqueHero: i < 6,
  };
}

export function mapearLojaDinamica(api: LojaDinamica): Loja {
  const corMarca = api.cor_accent || api.cor || '#D7457C';
  const corCanvas = api.cor_canvas || '#FFF5F8';
  return {
    slug: api.slug,
    nome: api.nome,
    cidade: api.cidade,
    descricao: `Catálogo digital de ${api.nome} (${api.cidade}) com pedido direto no WhatsApp.`,
    whatsapp: api.whatsapp,
    instagram: api.instagram?.trim() ? api.instagram.trim() : undefined,
    demonstrativa: false,
    premio: api.premio,
    metaSelos: api.meta_selos ?? api.meta ?? 8,
    // canvas claro derivado da marca (fallback de acento escuro no tema);
    // o cor_canvas escuro da API vai para a placa dos produtos sem foto.
    tema: { accent: corMarca, accentSoft: clarear(corMarca, 0.85), canvas: clarear(corMarca, 0.85) },
    produtos: (api.produtos ?? []).map((p, i) => mapearProduto(p, i, corMarca, corCanvas)),
  };
}

