/**
 * ============================================================================
 * CONFIGURAÇÃO E CATÁLOGO DEMONSTRATIVO — ATELIÊ DEMO
 * ============================================================================
 * Todos os produtos, preços, parcelamentos e descrições abaixo são FICTÍCIOS
 * e servem exclusivamente para demonstração da vitrine digital.
 *
 * Para conectar a uma loja real:
 * 1. Altere WHATSAPP_CONFIG.numero (somente dígitos, com DDI + DDD).
 * 2. Atualize o nome e a lista de PRODUTOS com fotos e valores reais.
 */

export const WHATSAPP_CONFIG = {
  /** Número demonstrativo (substitua pelo WhatsApp real da loja: 55 + DDD + número) */
  numero: '5511999999999',
  /** Nome exibido no cabeçalho da mensagem enviada */
  nomeLoja: 'ATELIÊ DEMO',
  /** Máximo de parcelas exibidas como exemplo nos cards */
  parcelasExemplo: 3,
} as const;

export type Categoria =
  | 'Todas'
  | 'Novidades'
  | 'Vestidos'
  | 'Blusas'
  | 'Calças'
  | 'Conjuntos'
  | 'Promoções';

export const CATEGORIAS: Categoria[] = [
  'Todas',
  'Novidades',
  'Vestidos',
  'Blusas',
  'Calças',
  'Conjuntos',
  'Promoções',
];

export type Tamanho = 'P' | 'M' | 'G' | 'GG';

export const TAMANHOS: Tamanho[] = ['P', 'M', 'G', 'GG'];

export interface CorOpcao {
  nome: string;
  hex: string;
}

/**
 * Silhuetas editoriais usadas nos blocos visuais de apoio (peças 7 a 14)
 * para garantir visual consistente sem URLs externas instáveis ou fotos quebradas.
 */
export type SilhuetaEditorial =
  | 'vestido-envelope'
  | 'blusa-tricot'
  | 'calca-reta'
  | 'camisa-estruturada'
  | 'saia-midi'
  | 'blazer-alongado'
  | 'macacao-fluido'
  | 'regata-alfaiataria';

export interface PlacaEditorialConfig {
  silhueta: SilhuetaEditorial;
  fundoHex: string;
  tracoHex: string;
  destaqueHex: string;
  tecidoEtiqueta: string;
  /** Rótulo no rodapé da placa; demos usam "Demo", loja real usa o dela */
  rotuloPlaca?: string;
}

export interface Produto {
  id: string;
  codigo: string;
  nome: string;
  /** Categoria principal da peça */
  categoria: Exclude<Categoria, 'Todas' | 'Promoções'>;
  /** Exibe a peça também na aba Novidades */
  novidade?: boolean;
  /** Preço atual (ou promocional quando precoOriginal existir) */
  preco: number;
  /** Preço anterior exibido riscado quando a peça está em promoção */
  precoOriginal?: number;
  descricao: string;
  composicao: string;
  cuidados: string;
  tamanhos: Tamanho[];
  cores: CorOpcao[];
  /** Caminho da foto editorial em /src/assets/images/ (quando disponível) */
  imagem?: string;
  /** Texto alternativo acessível da fotografia */
  altImagem?: string;
  /** Bloco visual editorial usado quando a peça não possui foto raster */
  placaEditorial?: PlacaEditorialConfig;
  /** Ordem de destaque no trilho animado do hero */
  destaqueHero?: boolean;
}

export interface ItemSacola {
  chave: string;
  produtoId: string;
  nome: string;
  preco: number;
  tamanho: Tamanho;
  cor: CorOpcao;
  quantidade: number;
  imagem?: string;
  placaEditorial?: PlacaEditorialConfig;
}

/**
 * Paleta de cores reutilizável para facilitar os filtros por cor.
 */
export const CORES_CATALOGO: Record<string, CorOpcao> = {
  offWhite: { nome: 'Off-White', hex: '#F1EFE9' },
  preto: { nome: 'Preto', hex: '#1B1B1A' },
  areia: { nome: 'Areia', hex: '#CBB89D' },
  oliva: { nome: 'Verde Oliva', hex: '#4D553D' },
  vinho: { nome: 'Vinho', hex: '#6E1F2A' },
  chumbo: { nome: 'Chumbo', hex: '#484846' },
  marinho: { nome: 'Azul Marinho', hex: '#233044' },
  caramelo: { nome: 'Caramelo', hex: '#8F5E3E' },
  cru: { nome: 'Linho Cru', hex: '#DDD5C5' },
};

/**
 * Lista demonstrativa com 14 peças variadas.
 * As 6 primeiras possuem fotografia editorial própria gerada para a vitrine;
 * as 8 seguintes usam placas visuais editoriais de acervo (sem risco de link quebrado).
 */
export const PRODUTOS: Produto[] = [
  {
    id: 'vestido-midi-linho-marfim',
    codigo: 'AD-0101',
    nome: 'Vestido Midi Linho Marfim',
    categoria: 'Vestidos',
    novidade: true,
    preco: 389.9,
    descricao:
      'Vestido midi sem mangas com recorte estruturado na cintura e saia em movimento suave. Modelagem pensada para dias claros e transições do dia para a noite com conforto.',
    composicao: '70% viscose · 30% linho natural',
    cuidados: 'Lavar à mão em água fria e secar à sombra.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.offWhite, CORES_CATALOGO.areia, CORES_CATALOGO.preto],
    imagem: '/src/assets/images/vestido_midi_linho_1797724028675.jpg',
    altImagem: 'Modelo vestindo vestido midi de linho marfim sem mangas em estúdio iluminado',
    destaqueHero: true,
  },
  {
    id: 'conjunto-alfaiataria-colete-pantalona',
    codigo: 'AD-0102',
    nome: 'Conjunto Alfaiataria Colete & Calça',
    categoria: 'Conjuntos',
    novidade: true,
    preco: 549.0,
    descricao:
      'Conjunto de duas peças em alfaiataria encorpada com colete alongado de abotoamento duplo e calça pantalona de vinco marcado. Peças versáteis que funcionam juntas ou separadas.',
    composicao: '92% poliéster de alfaiataria · 8% elastano',
    cuidados: 'Passar em temperatura baixa pelo avesso.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.preto, CORES_CATALOGO.chumbo, CORES_CATALOGO.offWhite],
    imagem: '/src/assets/images/conjunto_alfaiataria_preto_1797724028026.jpg',
    altImagem: 'Modelo usando conjunto preto de alfaiataria composto por colete e calça ampla',
    destaqueHero: true,
  },
  {
    id: 'blusa-seda-gola-degage-areia',
    codigo: 'AD-0103',
    nome: 'Blusa Fluida Gola Degagê Areia',
    categoria: 'Blusas',
    novidade: true,
    preco: 259.9,
    descricao:
      'Blusa de manga longa com caimento fluido e gola degagê discreta. Toque acetinado suave que ilumina produções de alfaiataria e jeans de cintura alta.',
    composicao: '100% viscose acetinada',
    cuidados: 'Lavar em ciclo delicado dentro de saco protetor.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.areia, CORES_CATALOGO.offWhite, CORES_CATALOGO.vinho],
    imagem: '/src/assets/images/blusa_seda_areia_1797724027963.jpg',
    altImagem: 'Blusa fluida tom areia com gola degagê combinada com calça de alfaiataria escura',
    destaqueHero: true,
  },
  {
    id: 'calca-pantalona-pregas-oliva',
    codigo: 'AD-0104',
    nome: 'Calça Pantalona Pregas Oliva',
    categoria: 'Calças',
    preco: 289.9,
    precoOriginal: 349.9,
    descricao:
      'Calça pantalona de cintura alta com pregas frontais duplas, bolsos faca e barra ampla. O tecido estruturado mantém o alinhamento durante todo o uso.',
    composicao: '68% viscose · 28% poliamida · 4% elastano',
    cuidados: 'Secar pendurada pelo cós para preservar as pregas.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.oliva, CORES_CATALOGO.preto, CORES_CATALOGO.areia],
    imagem: '/src/assets/images/calca_pantalona_oliva_1797724030443.jpg',
    altImagem: 'Calça pantalona verde oliva de cintura alta com pregas frontais',
    destaqueHero: true,
  },
  {
    id: 'vestido-slip-cetim-vinho',
    codigo: 'AD-0105',
    nome: 'Vestido Slip Midi Cetim Vinho',
    categoria: 'Vestidos',
    preco: 329.9,
    precoOriginal: 429.9,
    descricao:
      'Vestido de corte enviesado em cetim fosco de brilho sutil, alças finas reguláveis e decote drapeado delicado. Ideal para ocasiões especiais ou sobreposto a blazers.',
    composicao: '100% cetim de toque sedoso',
    cuidados: 'Vaporizar levemente antes de vestir.',
    tamanhos: ['P', 'M', 'G'],
    cores: [CORES_CATALOGO.vinho, CORES_CATALOGO.preto, CORES_CATALOGO.areia],
    imagem: '/src/assets/images/vestido_cetim_vinho_1797724030384.jpg',
    altImagem: 'Vestido midi vinho de cetim com alças finas em estúdio minimalista',
    destaqueHero: true,
  },
  {
    id: 'conjunto-linho-camisa-bermuda',
    codigo: 'AD-0106',
    nome: 'Conjunto Linho Camisa & Bermuda',
    categoria: 'Conjuntos',
    novidade: true,
    preco: 419.0,
    descricao:
      'Dupla leve em linho misto composta por camisa ampla de botões madrepérola e bermuda de alfaiataria com cintura alta. Visual fresco e descomplicado.',
    composicao: '55% linho · 45% viscose',
    cuidados: 'Lavar separadamente em ciclo suave.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.cru, CORES_CATALOGO.areia, CORES_CATALOGO.oliva],
    imagem: '/src/assets/images/conjunto_linho_natural_1797724028314.jpg',
    altImagem: 'Conjunto em linho cru com camisa oversized e bermuda de alfaiataria',
    destaqueHero: true,
  },
  {
    id: 'vestido-envelope-crepe-marinho',
    codigo: 'AD-0107',
    nome: 'Vestido Envelope Crepe Marinho',
    categoria: 'Vestidos',
    novidade: true,
    preco: 359.0,
    descricao:
      'Modelagem envelope clássica com amarração ajustável na lateral, mangas três quartos e comprimento abaixo do joelho. Praticidade e movimento no dia a dia.',
    composicao: '100% crepe texturizado',
    cuidados: 'Lavar à mão; não torcer.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.marinho, CORES_CATALOGO.preto, CORES_CATALOGO.vinho],
    placaEditorial: {
      silhueta: 'vestido-envelope',
      fundoHex: '#ECEEF2',
      tracoHex: '#233044',
      destaqueHex: '#94A1B5',
      tecidoEtiqueta: 'Crepe Fosco · Acervo',
    },
  },
  {
    id: 'blusa-tricot-canelada-cru',
    codigo: 'AD-0108',
    nome: 'Blusa Tricô Modal Canelada',
    categoria: 'Blusas',
    preco: 169.9,
    precoOriginal: 219.9,
    descricao:
      'Blusa básica em tricô modal leve com trama canelada fina e gola redonda estruturada. Excelente base para composições com calças amplas e sobreposições.',
    composicao: '70% viscose modal · 30% poliamida',
    cuidados: 'Secar na horizontal sobre superfície plana.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.cru, CORES_CATALOGO.preto, CORES_CATALOGO.caramelo],
    placaEditorial: {
      silhueta: 'blusa-tricot',
      fundoHex: '#F2EFE9',
      tracoHex: '#3C3731',
      destaqueHex: '#C2B39F',
      tecidoEtiqueta: 'Tricô Modal · Acervo',
    },
  },
  {
    id: 'calca-reta-alfaiataria-chumbo',
    codigo: 'AD-0109',
    nome: 'Calça Reta Alfaiataria Chumbo',
    categoria: 'Calças',
    novidade: true,
    preco: 299.9,
    descricao:
      'Corte reto atemporal com cós limpo, fechamento interno em colchete e bolsos posteriores embutidos. Veste com precisão do escritório ao fim de semana.',
    composicao: '64% poliéster · 32% viscose · 4% elastano',
    cuidados: 'Passar pelo avesso com pano úmido.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.chumbo, CORES_CATALOGO.preto, CORES_CATALOGO.marinho],
    placaEditorial: {
      silhueta: 'calca-reta',
      fundoHex: '#ECECEB',
      tracoHex: '#2C2C2B',
      destaqueHex: '#8E8E8A',
      tecidoEtiqueta: 'Sarja Fina · Acervo',
    },
  },
  {
    id: 'camisa-algodao-estruturada-branca',
    codigo: 'AD-0110',
    nome: 'Camisa Algodão Tricoline Off-White',
    categoria: 'Blusas',
    preco: 239.0,
    descricao:
      'Camisa de corte levemente amplo com punhos longos, vista oculta e barra arredondada. Peça essencial em tricoline de toque seco e fresco.',
    composicao: '100% algodão tricoline penteado',
    cuidados: 'Lavar em água fria e passar levemente úmida.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.offWhite, CORES_CATALOGO.marinho, CORES_CATALOGO.areia],
    placaEditorial: {
      silhueta: 'camisa-estruturada',
      fundoHex: '#F3F2EE',
      tracoHex: '#2A2926',
      destaqueHex: '#B6B1A6',
      tecidoEtiqueta: 'Tricoline · Acervo',
    },
  },
  {
    id: 'conjunto-saia-regata-caramelo',
    codigo: 'AD-0111',
    nome: 'Conjunto Saia Midi & Regata Caramelo',
    categoria: 'Conjuntos',
    preco: 369.9,
    precoOriginal: 449.9,
    descricao:
      'Saia midi evasê de cintura alta combinada com regata reta de alça larga. Tecido com textura natural que garante caimento leve e estruturado.',
    composicao: '60% viscose · 40% linho',
    cuidados: 'Lavar à mão com sabão neutro.',
    tamanhos: ['P', 'M', 'G'],
    cores: [CORES_CATALOGO.caramelo, CORES_CATALOGO.offWhite, CORES_CATALOGO.preto],
    placaEditorial: {
      silhueta: 'saia-midi',
      fundoHex: '#F3ECE6',
      tracoHex: '#69432B',
      destaqueHex: '#C59A7D',
      tecidoEtiqueta: 'Linho Misto · Acervo',
    },
  },
  {
    id: 'calca-cenoura-cinto-areia',
    codigo: 'AD-0112',
    nome: 'Calça Cenoura Alfaiataria Areia',
    categoria: 'Calças',
    preco: 219.9,
    precoOriginal: 279.9,
    descricao:
      'Modelagem cenoura com leve afunilamento no tornozelo e passantes largos. Acompanha faixa no mesmo tecido para ajuste delicado na cintura.',
    composicao: '72% viscose · 28% poliéster',
    cuidados: 'Lavar em ciclo delicado.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.areia, CORES_CATALOGO.oliva, CORES_CATALOGO.preto],
    placaEditorial: {
      silhueta: 'calca-reta',
      fundoHex: '#F3EFE8',
      tracoHex: '#6B5B45',
      destaqueHex: '#CBB89D',
      tecidoEtiqueta: 'Crepe de Viscose · Acervo',
    },
  },
  {
    id: 'conjunto-blazer-calca-oliva',
    codigo: 'AD-0113',
    nome: 'Conjunto Blazer Alongado & Calça Oliva',
    categoria: 'Conjuntos',
    novidade: true,
    preco: 589.0,
    descricao:
      'Blazer de lapela estreita sem forro pesado combinado com calça reta coordenada. Construção pensada para acompanhar diferentes climas brasileiros.',
    composicao: '94% poliéster leve · 6% elastano',
    cuidados: 'Preferencialmente limpeza a seco ou vapor.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.oliva, CORES_CATALOGO.chumbo, CORES_CATALOGO.preto],
    placaEditorial: {
      silhueta: 'blazer-alongado',
      fundoHex: '#ECEEE8',
      tracoHex: '#3B422E',
      destaqueHex: '#8E997B',
      tecidoEtiqueta: 'Alfaiataria Leve · Acervo',
    },
  },
  {
    id: 'regata-alfaiataria-vinho',
    codigo: 'AD-0114',
    nome: 'Regata Alfaiataria Botões Vinho',
    categoria: 'Blusas',
    preco: 149.9,
    precoOriginal: 189.9,
    descricao:
      'Regata de decote quadrado com recorte vertical alongador e fechamento discreto posterior. Ótima peça-chave para composições sob blazers ou sozinha.',
    composicao: '68% viscose · 32% linho',
    cuidados: 'Lavar à mão em água fria.',
    tamanhos: ['P', 'M', 'G', 'GG'],
    cores: [CORES_CATALOGO.vinho, CORES_CATALOGO.offWhite, CORES_CATALOGO.preto],
    placaEditorial: {
      silhueta: 'regata-alfaiataria',
      fundoHex: '#F3EBEC',
      tracoHex: '#6E1F2A',
      destaqueHex: '#B6858C',
      tecidoEtiqueta: 'Linho & Viscose · Acervo',
    },
  },
];

/** Formata valor numérico em Real brasileiro (R$ 1.234,56) */
export function formatarPreco(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

/** Calcula texto demonstrativo de parcelamento sem juros */
export function formatarParcelamento(
  valor: number,
  parcelas: number = WHATSAPP_CONFIG.parcelasExemplo
): string {
  return `${parcelas}x de ${formatarPreco(valor / parcelas)} sem juros`;
}

/** Calcula percentual de desconto para selo editorial de promoção */
export function calcularDescontoPercentual(preco: number, precoOriginal?: number): number | null {
  if (!precoOriginal || precoOriginal <= preco) return null;
  return Math.round(((precoOriginal - preco) / precoOriginal) * 100);
}

/** Monta a mensagem formatada para envio no WhatsApp */
export function montarMensagemWhatsApp(params: {
  itens: ItemSacola[];
  nomeCliente: string;
  tipoEntrega: 'retirada' | 'entrega';
  endereco: string;
  pagamento: string;
  nomeLoja?: string;
  /** false em loja real (self-service): mensagem sem selo de demonstração */
  demonstrativa?: boolean;
}): string {
  const { itens, nomeCliente, tipoEntrega, endereco, pagamento, nomeLoja, demonstrativa = true } = params;
  const total = itens.reduce((acc, item) => acc + item.preco * item.quantidade, 0);

  const linhasItens = itens.map(
    (item, idx) =>
      `${idx + 1}. ${item.nome}\n` +
      `   Tamanho: ${item.tamanho} | Cor: ${item.cor.nome} | Qtd: ${item.quantidade}\n` +
      `   Subtotal: ${formatarPreco(item.preco * item.quantidade)}`
  );

  const blocoEntrega =
    tipoEntrega === 'entrega'
      ? `Modalidade: Entrega\nEndereço: ${endereco.trim()}`
      : 'Modalidade: Retirada na loja';

  return [
    `Olá, ${nomeLoja ?? WHATSAPP_CONFIG.nomeLoja}! Gostaria de finalizar este pedido${demonstrativa ? ' (demonstração)' : ''}:`,
    '',
    '*Itens do pedido:*',
    ...linhasItens,
    '',
    `*Total:* ${formatarPreco(total)}`,
    '',
    '*Dados do cliente:*',
    `Nome: ${nomeCliente.trim()}`,
    blocoEntrega,
    `Forma de pagamento: ${pagamento}`,
    '',
    demonstrativa ? '_Observação: pedido gerado na vitrine demonstrativa._' : '_Pedido gerado na vitrine digital da loja._',
  ].join('\n');
}
