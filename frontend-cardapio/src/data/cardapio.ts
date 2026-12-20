/**
 * ============================================================================
 * DADOS E CONFIGURAÇÕES DO CARDÁPIO — SABOR DEMO
 * ----------------------------------------------------------------------------
 * Este arquivo centraliza todas as constantes demonstrativas (WhatsApp, taxa
 * de entrega, status da casa, horários) e o catálogo completo de itens.
 * Todos os itens, preços, descrições e contatos são FICTÍCIOS (de exemplo).
 * ============================================================================
 */

// ----------------------------------------------------------------------------
// 1. CONSTANTES DEMONSTRATIVAS CONFIGURÁVEIS
// ----------------------------------------------------------------------------

/**
 * Número fictício no formato internacional sem símbolos (55 + DDD + número).
 * Altere aqui para apontar para um número real ao adaptar o cardápio.
 */
/**
 * CARDÁPIO GLOBAL — registro de restaurantes por sublink (slug).
 * Cada restaurante tem seu sublink: /<slug> (ex.: /sabor-demo).
 * Restaurante novo: copie um bloco e troque slug, nome, WhatsApp, taxa
 * e itens pelos reais. Se não fechar, troque todos os itens/identidade
 * e reuse para outro cliente do mesmo nicho (regra de João, 2026-12-20).
 * Itens próprios entram em `itens` (mesmo formato de ITENS_BASE).
 */
export interface RestauranteRegistro {
  slug: string;
  nome: string;
  cidade: string;
  descricao: string;
  whatsapp: string;
  taxaEntrega: number;
  demonstrativo: boolean;
  tema?: { accent: string; accentHover: string; canvas: string };
  config?: Partial<typeof RESTAURANTE_BASE>;
  itens?: ItemCardapio[];
}

const SLUG_ATUAL =
  typeof window !== 'undefined'
    ? window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] ?? ''
    : '';

export const WHATSAPP_NUMERO = '5511999999999';

/**
 * Taxa fixa de entrega demonstrativa (em reais).
 * Aplicada apenas quando o cliente seleciona a opção "Entrega".
 */
export const TAXA_ENTREGA_BASE = 8.9;

/**
 * Configurações gerais exibidas no hero, checkout e rodapé.
 */
const RESTAURANTE_BASE = {
  nome: 'SABOR DEMO',
  subtitulo: 'restaurante demonstrativo',
  tagline: 'Cozinha artesanal, fogo alto e clássicos preparados na hora.',
  /** Toggle demonstrativo de status exibido no hero */
  aberto: true,
  statusTexto: 'Aberto agora',
  tempoEstimado: '35–45 min',
  horarioExemplo: 'Ter a Dom · 18h às 23h30 (exemplo)',
  enderecoExemplo: 'Rua das Acácias, 120 — Bairro Exemplo',
  chavePixExemplo: '00.000.000/0001-00 (chave fictícia)',
  creditoRodape: 'demonstração Layon Dev',
  avisoRodape:
    'Este site é uma demonstração de cardápio digital. Restaurante fictício, itens, descrições, preços, horários e contato de WhatsApp são apenas exemplos ilustrativos.',
  /** false só na loja real (self-service): some todo texto de exemplo */
  demonstrativo: true,
};

// ----------------------------------------------------------------------------
// 2. TIPOS DE DADOS
// ----------------------------------------------------------------------------

export type CategoriaId =
  | 'entradas'
  | 'principais'
  | 'lanches'
  | 'pizzas'
  | 'bebidas'
  | 'sobremesas';

export interface CategoriaInfo {
  id: CategoriaId;
  nome: string;
  descricaoCurta: string;
}

export interface AdicionalItem {
  id: string;
  nome: string;
  preco: number;
}

/**
 * Define o bloco visual elegante usado quando um item não possui fotografia
 * dedicada ou caso uma imagem externa/local falhe ao carregar.
 */
export interface EstiloVisual {
  /** Tom de fundo principal da ilustração editorial */
  fundo: string;
  /** Cor do traço/emblema secundário */
  acento: string;
  /** Pequena legenda no topo da arte (ex.: "Da brasa", "Forno a lenha") */
  seloArte: string;
  /** Símbolo de categoria para renderizar o ícone vetorial elegante */
  icone: 'entrada' | 'principal' | 'lanche' | 'pizza' | 'bebida' | 'sobremesa';
}

export interface ItemCardapio {
  id: string;
  categoria: CategoriaId;
  nome: string;
  descricaoCurta: string;
  descricaoCompleta: string;
  preco: number;
  /** Caminho estável da fotografia (quando disponível) */
  imagem?: string;
  /** Texto alternativo acessível da foto */
  imagemAlt?: string;
  /** Visual editorial de reserva / alternativa sem foto quebrada */
  visual: EstiloVisual;
  /** Marcação discreta opcional (ex.: "Da casa", "Sem glúten") */
  destaqueTexto?: string;
  /** Porção ou rendimento de exemplo */
  porcao?: string;
  /** Opcionais cobrados à parte com checkbox no detalhe do item */
  adicionais?: AdicionalItem[];
}

export interface SlideHero {
  id: string;
  titulo: string;
  subtitulo: string;
  categoria: string;
  imagem: string;
  imagemAlt: string;
  itemId?: string;
}

export interface ItemCarrinho {
  chave: string;
  item: ItemCardapio;
  quantidade: number;
  adicionais: AdicionalItem[];
  observacao: string;
}

export type TipoEntrega = 'entrega' | 'retirada';
export type FormaPagamento = 'pix' | 'dinheiro' | 'cartao';

export interface DadosCheckout {
  tipoEntrega: TipoEntrega;
  nome: string;
  telefone: string;
  rua: string;
  numero: string;
  bairro: string;
  complemento: string;
  pagamento: FormaPagamento;
  trocoPara: string;
}

// ----------------------------------------------------------------------------
// 3. CATEGORIAS DO CARDÁPIO
// ----------------------------------------------------------------------------

export const CATEGORIAS: CategoriaInfo[] = [
  {
    id: 'entradas',
    nome: 'Entradas',
    descricaoCurta: 'Pães da casa, porções e clássicos para começar bem.',
  },
  {
    id: 'principais',
    nome: 'Pratos principais',
    descricaoCurta: 'Cortes grelhados, risotos e preparos lentos.',
  },
  {
    id: 'lanches',
    nome: 'Lanches',
    descricaoCurta: 'Blends artesanais no brioche tostado na manteiga.',
  },
  {
    id: 'pizzas',
    nome: 'Pizzas',
    descricaoCurta: 'Massa de fermentação natural assada em alta temperatura.',
  },
  {
    id: 'bebidas',
    nome: 'Bebidas',
    descricaoCurta: 'Refrescos autorais, sucos naturais e refrigerantes.',
  },
  {
    id: 'sobremesas',
    nome: 'Sobremesas',
    descricaoCurta: 'Doces feitos na cozinha para encerrar a refeição.',
  },
];

// ----------------------------------------------------------------------------
// 4. IMAGENS GERADAS (PATHS ESTÁVEIS DO PROJETO)
// ----------------------------------------------------------------------------

const IMG_PRATO_PRINCIPAL = '/src/assets/images/hero_prato_principal_1797724918531.jpg';
const IMG_BURGER = '/src/assets/images/item_hamburguer_artesanal_1797724919981.jpg';
const IMG_PIZZA = '/src/assets/images/item_pizza_forno_lenha_1797724918444.jpg';
const IMG_BRUSCHETTA = '/src/assets/images/item_entrada_bruschetta_1797724920945.jpg';
const IMG_SOBREMESA = '/src/assets/images/item_sobremesa_petit_1797724919240.jpg';
const IMG_BEBIDA = '/src/assets/images/item_bebida_artesanal_1797724921691.jpg';

// ----------------------------------------------------------------------------
// 5. SLIDES DO CARROSSEL DO HERO
// ----------------------------------------------------------------------------

export const SLIDES_HERO: SlideHero[] = [
  {
    id: 'slide-chorizo',
    titulo: 'Ancho na brasa com demi-glace',
    subtitulo: 'Servido sobre purê cremoso de alho assado e tomates confitados.',
    categoria: 'Pratos principais',
    imagem: IMG_PRATO_PRINCIPAL,
    imagemAlt: 'Corte de carne grelhado servido com purê cremoso, molho de vinho tinto e tomates assados',
    itemId: 'prin-ancho',
  },
  {
    id: 'slide-burger',
    titulo: 'Duplo smash no brioche',
    subtitulo: 'Blend da casa, cheddar maturado, bacon defumado e cebola caramelizada.',
    categoria: 'Lanches',
    imagem: IMG_BURGER,
    imagemAlt: 'Hambúrguer duplo artesanal no pão brioche com queijo derretido e bacon crocante',
    itemId: 'lan-duplo-smash',
  },
  {
    id: 'slide-pizza',
    titulo: 'Margherita de longa fermentação',
    subtitulo: 'Borda aerada, molho de tomate pelado, muçarela de búfala e manjericão.',
    categoria: 'Pizzas',
    imagem: IMG_PIZZA,
    imagemAlt: 'Pizza napolitana artesanal assada no forno com muçarela de búfala e manjericão fresco',
    itemId: 'piz-margherita',
  },
  {
    id: 'slide-bruschetta',
    titulo: 'Bruschetta de burrata e confit',
    subtitulo: 'Pão rústico grelhado, tomates cereja assados e redução balsâmica.',
    categoria: 'Entradas',
    imagem: IMG_BRUSCHETTA,
    imagemAlt: 'Bruschettas rústicas com burrata cremosa, tomates confitados e manjericão',
    itemId: 'ent-bruschetta',
  },
];

// ----------------------------------------------------------------------------
// 6. ITENS DO CARDÁPIO (18 ITENS EM 6 CATEGORIAS)
// ----------------------------------------------------------------------------

const ITENS_BASE: ItemCardapio[] = [
  // === ENTRADAS (3) ===
  {
    id: 'ent-bruschetta',
    categoria: 'entradas',
    nome: 'Bruschetta de burrata e confit',
    descricaoCurta: 'Pão de fermentação natural, burrata cremosa, tomates assados e redução balsâmica.',
    descricaoCompleta:
      'Quatro fatias de pão rústico tostado no azeite com alho, cobertas com burrata fresca desfiada, tomates cereja confitados em ervas, flor de sal e redução de aceto balsâmico.',
    preco: 36.0,
    porcao: '4 unidades',
    destaqueTexto: 'Da casa',
    imagem: IMG_BRUSCHETTA,
    imagemAlt: 'Bruschettas rústicas com burrata cremosa e tomates cereja confitados',
    visual: {
      fundo: '#2A221D',
      acento: '#D4A56A',
      seloArte: 'Entrada fria',
      icone: 'entrada',
    },
    adicionais: [
      { id: 'add-pesto', nome: 'Azeite de pesto da casa', preco: 6.0 },
      { id: 'add-fatias-extra', nome: '2 fatias extras de pão tostado', preco: 9.0 },
    ],
  },
  {
    id: 'ent-batata-trufada',
    categoria: 'entradas',
    nome: 'Batata rústica com parmesão',
    descricaoCurta: 'Fritas crocantes com casca, alecrim fresco, queijo maturado e aioli de alho.',
    descricaoCompleta:
      'Porção generosa de batatas cortadas à mão, duplamente fritas até dourar, finalizadas com alecrim fresco, parmesão ralado na hora e maionese artesanal de alho assado.',
    preco: 29.9,
    porcao: 'Serve 2 pessoas',
    visual: {
      fundo: '#2E251B',
      acento: '#D9AE62',
      seloArte: 'Para compartilhar',
      icone: 'entrada',
    },
    adicionais: [
      { id: 'add-cheddar-bacon', nome: 'Cobertura de cheddar e bacon crocante', preco: 11.0 },
      { id: 'add-aioli-extra', nome: 'Pote extra de aioli da casa', preco: 5.5 },
    ],
  },
  {
    id: 'ent-dadinho-tapioca',
    categoria: 'entradas',
    nome: 'Dadinhos de tapioca e coalho',
    descricaoCurta: 'Crocantes por fora e macios por dentro, servidos com geleia de pimenta.',
    descricaoCompleta:
      'Oito cubos dourados de tapioca granulada com queijo coalho ralado e especiarias suaves, acompanhados de geleia artesanal de pimenta dedo-de-moça agridoce.',
    preco: 32.0,
    porcao: '8 unidades',
    visual: {
      fundo: '#31231E',
      acento: '#CF8E60',
      seloArte: 'Clássico',
      icone: 'entrada',
    },
    adicionais: [
      { id: 'add-melado', nome: 'Melado de cana com limão-cravo', preco: 4.5 },
      { id: 'add-geleia-extra', nome: 'Geleia extra de pimenta', preco: 5.0 },
    ],
  },

  // === PRATOS PRINCIPAIS (3) ===
  {
    id: 'prin-ancho',
    categoria: 'principais',
    nome: 'Ancho na brasa com demi-glace',
    descricaoCurta: 'Corte alto grelhado, purê de alho assado, molho de vinho tinto e tomates confit.',
    descricaoCompleta:
      'Bife de ancho (280g) grelhado no ponto escolhido pelo cliente, acompanhado de purê aveludado de batata com alho assado, molho demi-glace de vinho tinto, tomilho fresco e tomates cereja tostados.',
    preco: 78.0,
    porcao: 'Individual · 280g',
    destaqueTexto: 'Destaque',
    imagem: IMG_PRATO_PRINCIPAL,
    imagemAlt: 'Bife de ancho fatiado sobre purê cremoso com molho de vinho tinto e tomates assados',
    visual: {
      fundo: '#241B19',
      acento: '#C78A5B',
      seloArte: 'Na brasa',
      icone: 'principal',
    },
    adicionais: [
      { id: 'add-farofa', nome: 'Farofa crocante na manteiga de garrafa', preco: 8.5 },
      { id: 'add-legumes', nome: 'Legumes salteados na brasa', preco: 12.0 },
      { id: 'add-ovo', nome: 'Ovo caipira com gema mole', preco: 5.0 },
    ],
  },
  {
    id: 'prin-risoto-cogumelos',
    categoria: 'principais',
    nome: 'Risoto de cogumelos frescos',
    descricaoCurta: 'Arroz arbóreo cremoso com mix de shitake e shimeji, parmesão e azeite de ervas.',
    descricaoCompleta:
      'Preparado lentamente em caldo de legumes da casa, com cogumelos frescos salteados na manteiga de garrafa, vinho branco seco, queijo parmesão maturado e toque de salsinha.',
    preco: 62.0,
    porcao: 'Individual',
    destaqueTexto: 'Vegetariano',
    visual: {
      fundo: '#27231C',
      acento: '#C5B07F',
      seloArte: 'Cozinha quente',
      icone: 'principal',
    },
    adicionais: [
      { id: 'add-parmesao-extra', nome: 'Lascas extras de parmesão', preco: 7.5 },
      { id: 'add-file-tiras', nome: 'Tiras de mignon grelhado (100g)', preco: 22.0 },
    ],
  },
  {
    id: 'prin-parmegiana',
    categoria: 'principais',
    nome: 'Parmegiana artesanal de frango',
    descricaoCurta: 'Filé empanado crocante, molho rústico de tomate, muçarela gratinada e arroz.',
    descricaoCompleta:
      'Filé de peito de frango empanado em farinha panko, coberto com nosso molho de tomate pelado cozido lentamente e muçarela gratinada. Acompanha arroz branco soltinho e batata rústica.',
    preco: 54.9,
    porcao: 'Individual',
    visual: {
      fundo: '#331F1B',
      acento: '#D58760',
      seloArte: 'Tradicional',
      icone: 'principal',
    },
    adicionais: [
      { id: 'add-pure', nome: 'Trocar batata por purê de batata', preco: 4.0 },
      { id: 'add-salada', nome: 'Salada verde pequena da casa', preco: 9.0 },
    ],
  },

  // === LANCHES (3) ===
  {
    id: 'lan-duplo-smash',
    categoria: 'lanches',
    nome: 'Duplo smash no brioche',
    descricaoCurta: 'Dois discos de 90g, cheddar maturado, bacon crocante, cebola caramelizada e aioli.',
    descricaoCompleta:
      'Pão brioche selado na manteiga com dois discos de carne bovina prensados na chapa quente, dupla camada de queijo cheddar, fatias de bacon defumado, cebola caramelizada e molho da casa.',
    preco: 42.0,
    porcao: '180g de blend',
    destaqueTexto: 'Mais pedido',
    imagem: IMG_BURGER,
    imagemAlt: 'Hambúrguer duplo artesanal com cheddar derretido, bacon e cebola caramelizada',
    visual: {
      fundo: '#281E17',
      acento: '#D49A4E',
      seloArte: 'Chapa quente',
      icone: 'lanche',
    },
    adicionais: [
      { id: 'add-carne-90', nome: 'Disco extra de blend (90g)', preco: 12.0 },
      { id: 'add-bacon-extra', nome: 'Bacon crocante extra', preco: 6.5 },
      { id: 'add-cheddar-extra', nome: 'Fatia extra de cheddar', preco: 5.0 },
      { id: 'add-batata-combo', nome: 'Porção individual de fritas', preco: 14.0 },
    ],
  },
  {
    id: 'lan-frango-crocante',
    categoria: 'lanches',
    nome: 'Sanduíche de frango crocante',
    descricaoCurta: 'Sobrecoxa empanada, salada coleslaw cremosa, picles artesanal e maionese picante.',
    descricaoCompleta:
      'Sobrecoxa desossada marinada em leitelho e empanada na hora, servida no pão macio com repolho roxo ao molho cítrico, picles de pepino da casa e leve maionese de páprica defumada.',
    preco: 36.5,
    porcao: 'Individual',
    visual: {
      fundo: '#2C2117',
      acento: '#DDA05B',
      seloArte: 'Crocante',
      icone: 'lanche',
    },
    adicionais: [
      { id: 'add-queijo-prato', nome: 'Queijo prato derretido', preco: 4.5 },
      { id: 'add-picles-extra', nome: 'Porção extra de picles', preco: 3.5 },
    ],
  },
  {
    id: 'lan-veggie-cogumelo',
    categoria: 'lanches',
    nome: 'Burger de cogumelo e queijo',
    descricaoCurta: 'Hambúrguer grelhado de portobello e feijão branco, rúcula, tomate e pesto.',
    descricaoCompleta:
      'Disco artesanal preparado com cogumelos portobello assados, ervas e feijão branco, coberto com queijo muçarela derretido, rúcula fresca, tomate confitado e maionese de manjericão.',
    preco: 38.0,
    porcao: 'Individual',
    destaqueTexto: 'Vegetariano',
    visual: {
      fundo: '#20261D',
      acento: '#A9BE86',
      seloArte: 'Sem carne',
      icone: 'lanche',
    },
    adicionais: [
      { id: 'add-cebola-caram', nome: 'Cebola caramelizada', preco: 5.0 },
      { id: 'add-batata-veggie', nome: 'Porção individual de fritas', preco: 14.0 },
    ],
  },

  // === PIZZAS (3) ===
  {
    id: 'piz-margherita',
    categoria: 'pizzas',
    nome: 'Margherita de búfala',
    descricaoCurta: 'Fermentação natural 48h, molho pelado, muçarela de búfala, manjericão e azeite.',
    descricaoCompleta:
      'Massa leve maturada por 48 horas e assada em alta temperatura, com borda aerada e levemente tostada, molho artesanal de tomate italiano, muçarela de búfala fresca e folhas de manjericão.',
    preco: 58.0,
    porcao: 'Individual grande · 30cm',
    destaqueTexto: 'Forno alto',
    imagem: IMG_PIZZA,
    imagemAlt: 'Pizza Margherita de fermentação natural com muçarela de búfala e manjericão',
    visual: {
      fundo: '#2D1A18',
      acento: '#DC7F68',
      seloArte: 'Fermentação 48h',
      icone: 'pizza',
    },
    adicionais: [
      { id: 'add-borda-recheada', nome: 'Borda recheada de requeijão', preco: 10.0 },
      { id: 'add-burrata-inteira', nome: 'Burrata cremosa no centro', preco: 18.0 },
      { id: 'add-azeite-picante', nome: 'Azeite trufado ou picante (sachê)', preco: 4.0 },
    ],
  },
  {
    id: 'piz-calabresa',
    categoria: 'pizzas',
    nome: 'Calabresa artesanal acebolada',
    descricaoCurta: 'Calabresa curada fatiada fina, cebola roxa marinada, orégano e azeitonas.',
    descricaoCompleta:
      'Nossa massa artesanal coberta com molho de tomate da casa, muçarela, fatias finas de linguiça calabresa levemente picante, anéis de cebola roxa e azeitonas pretas sem caroço.',
    preco: 56.0,
    porcao: '30cm · 6 fatias',
    visual: {
      fundo: '#2F1D19',
      acento: '#D17F55',
      seloArte: 'Clássica',
      icone: 'pizza',
    },
    adicionais: [
      { id: 'add-catupiry', nome: 'Cobertura de requeijão cremoso', preco: 9.0 },
      { id: 'add-borda-cal', nome: 'Borda recheada de requeijão', preco: 10.0 },
    ],
  },
  {
    id: 'piz-quatro-queijos',
    categoria: 'pizzas',
    nome: 'Quatro queijos e mel',
    descricaoCurta: 'Muçarela, gorgonzola suave, parmesão e requeijão com fio opcional de mel.',
    descricaoCompleta:
      'Combinação cremosa e equilibrada de muçarela fior di latte, gorgonzola suave, parmesão maturado e requeijão cremoso sobre massa de longa fermentação. Acompanha pote de mel com pimenta.',
    preco: 64.0,
    porcao: '30cm · 6 fatias',
    visual: {
      fundo: '#292318',
      acento: '#E0BD74',
      seloArte: 'Cremosa',
      icone: 'pizza',
    },
    adicionais: [
      { id: 'add-nozes', nome: 'Nozes tostadas picadas', preco: 8.0 },
      { id: 'add-borda-q', nome: 'Borda recheada de requeijão', preco: 10.0 },
    ],
  },

  // === BEBIDAS (3) ===
  {
    id: 'beb-refresco-citrico',
    categoria: 'bebidas',
    nome: 'Refresco cítrico de maracujá',
    descricaoCurta: 'Polpa fresca de maracujá, redução de laranja-baía, água com gás e alecrim.',
    descricaoCompleta:
      'Bebida não alcoólica preparada na hora com polpa natural de maracujá, xarope artesanal de laranja-baía, gelo cristalino, toque de água com gás e ramo fresco de alecrim.',
    preco: 16.5,
    porcao: '350ml · Sem álcool',
    destaqueTexto: 'Autoral',
    imagem: IMG_BEBIDA,
    imagemAlt: 'Bebida cítrica artesanal com laranja desidratada, alecrim e gelo em copo de cristal',
    visual: {
      fundo: '#251E15',
      acento: '#E0A145',
      seloArte: 'Bar da casa',
      icone: 'bebida',
    },
    adicionais: [
      { id: 'add-sem-acucar', nome: 'Preparar sem açúcar adicionado', preco: 0 },
      { id: 'add-jarra', nome: 'Versão jarra (750ml)', preco: 14.0 },
    ],
  },
  {
    id: 'beb-suco-natural',
    categoria: 'bebidas',
    nome: 'Suco natural de laranja',
    descricaoCurta: 'Espremido na hora com laranjas selecionadas, servido bem gelado.',
    descricaoCompleta:
      'Suco puro de laranja pera espremido no momento do pedido, sem conservantes ou adição de água. Opção de gelo à parte.',
    preco: 12.0,
    porcao: '300ml',
    visual: {
      fundo: '#2D2114',
      acento: '#E4A84E',
      seloArte: 'Natural',
      icone: 'bebida',
    },
  },
  {
    id: 'beb-refrigerante',
    categoria: 'bebidas',
    nome: 'Refrigerante em lata',
    descricaoCurta: 'Cola tradicional, cola zero ou guaraná gelados. Escolha nas observações.',
    descricaoCompleta:
      'Lata de 350ml servida gelada. Informe o sabor preferido no campo de observações (cola tradicional, cola zero, guaraná ou tônica).',
    preco: 8.5,
    porcao: 'Lata 350ml',
    visual: {
      fundo: '#201E1D',
      acento: '#C2BCB4',
      seloArte: 'Gelada',
      icone: 'bebida',
    },
  },

  // === SOBREMESAS (3) ===
  {
    id: 'sob-torta-chocolate',
    categoria: 'sobremesas',
    nome: 'Torta quente de chocolate',
    descricaoCurta: 'Ganache 70% cacau com centro cremoso, sorvete de baunilha e praliné de avelã.',
    descricaoCompleta:
      'Fatia servida morna de torta de cacau intenso com ganache derretida, acompanhada de bola de sorvete artesanal de baunilha, farofa crocante de avelãs tostadas e pitada de flor de sal.',
    preco: 28.0,
    porcao: 'Individual',
    destaqueTexto: 'Da casa',
    imagem: IMG_SOBREMESA,
    imagemAlt: 'Fatia de torta quente de chocolate meio amargo com sorvete de baunilha e avelãs',
    visual: {
      fundo: '#211815',
      acento: '#C78E67',
      seloArte: 'Confeitaria',
      icone: 'sobremesa',
    },
    adicionais: [
      { id: 'add-calda-extra', nome: 'Calda quente extra de chocolate', preco: 6.0 },
      { id: 'add-sorvete-extra', nome: 'Bola extra de sorvete de baunilha', preco: 7.0 },
    ],
  },
  {
    id: 'sob-pudim',
    categoria: 'sobremesas',
    nome: 'Pudim de leite condensado',
    descricaoCurta: 'Receita clássica de textura lisa e cremosa com calda âmbar de caramelo.',
    descricaoCompleta:
      'Fatia generosa de pudim assado lentamente em banho-maria para garantir textura lisinha sem furinhos, banhado em calda dourada de caramelo.',
    preco: 19.5,
    porcao: 'Fatia individual',
    visual: {
      fundo: '#2E2216',
      acento: '#D9A75A',
      seloArte: 'Clássico',
      icone: 'sobremesa',
    },
  },
  {
    id: 'sob-cheesecake',
    categoria: 'sobremesas',
    nome: 'Cheesecake de frutas vermelhas',
    descricaoCurta: 'Base amanteigada de biscoito, creme leve de queijo e calda rústica de amora.',
    descricaoCompleta:
      'Torta gelada preparada com cream cheese batido e raspas de limão-siciliano sobre base crocante de biscoito, finalizada com compota caseira de frutas vermelhas.',
    preco: 24.0,
    porcao: 'Fatia individual',
    visual: {
      fundo: '#2E1A22',
      acento: '#C97B90',
      seloArte: 'Gelada',
      icone: 'sobremesa',
    },
    adicionais: [
      { id: 'add-calda-frutas', nome: 'Compota extra de frutas vermelhas', preco: 5.5 },
    ],
  },
];


export const RESTAURANTES: RestauranteRegistro[] = [
  {
    slug: 'sabor-demo',
    nome: 'SABOR DEMO',
    cidade: 'Contagem/MG',
    descricao: 'Cardápio demonstrativo: itens, adicionais e pedido direto no WhatsApp.',
    whatsapp: '5511999999999',
    taxaEntrega: 8.9,
    demonstrativo: true,
  },
  {
    slug: 'expresso-burger',
    nome: 'Expresso Burger',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Expresso Burger; itens de exemplo.',
    whatsapp: '5531991940788',
    taxaEntrega: 8.9,
    demonstrativo: true,
    tema: { accent: '#1A1512', accentHover: '#14100e', canvas: '#FAF6F0' },
  },
  {
    slug: 'duchef-prime',
    nome: "Du'Chef Prime",
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da DuChef Prime; itens de exemplo.',
    whatsapp: '5511999999999',
    taxaEntrega: 8.9,
    demonstrativo: true,
    tema: { accent: '#C3090C', accentHover: '#9c0709', canvas: '#FDF3F2' },
  },
  {
    slug: 'gorillas-hamburgueria',
    nome: 'Gorillas Hamburgueria',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Gorillas Hamburgueria; itens de exemplo.',
    whatsapp: '5511999999999',
    taxaEntrega: 8.9,
    demonstrativo: true,
    tema: { accent: '#0C3D80', accentHover: '#093066', canvas: '#EEF3FA' },
  },
  {
    slug: 'homsi-burguer',
    nome: 'Homsi Burguer',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Homsi Burguer; itens de exemplo.',
    whatsapp: '5511999999999',
    taxaEntrega: 8.9,
    demonstrativo: true,
    tema: { accent: '#CC1A37', accentHover: '#a3142c', canvas: '#FDF2F0' },
  },
  {
    slug: 'baiano-lanches',
    nome: 'Baiano Lanches',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Baiano Lanches; itens de exemplo.',
    whatsapp: '5511999999999',
    taxaEntrega: 8.9,
    demonstrativo: true,
    tema: { accent: '#C68634', accentHover: '#9e6b29', canvas: '#FFF8EC' },
  },
  {
    slug: 'burgueria-qg55',
    nome: 'Burgueria QG55',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Burgueria QG55; itens de exemplo.',
    whatsapp: '5511999999999',
    taxaEntrega: 8.9,
    demonstrativo: true,
    tema: { accent: '#0E3B24', accentHover: '#0b2f1c', canvas: '#EFF6F1' },
  },
  {
    slug: 'zeppelin-hamburgueria',
    nome: 'Zeppelin Hamburgueria',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Zeppelin Hamburgueria; itens de exemplo.',
    whatsapp: '5511999999999',
    taxaEntrega: 8.9,
    demonstrativo: true,
    tema: { accent: '#B32211', accentHover: '#8f1b0d', canvas: '#FDF4EC' },
  },
  {
    slug: 'toronto-hamburgueria',
    nome: 'Toronto Hamburgueria',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Toronto Hamburgueria; itens de exemplo.',
    whatsapp: '5511999999999',
    taxaEntrega: 8.9,
    demonstrativo: true,
    tema: { accent: '#111111', accentHover: '#0d0d0d', canvas: '#F7F5F2' },
  },
  {
    slug: 'arcanjos-burger',
    nome: "Arcanjo's Burger",
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Arcanjos Burger; itens de exemplo.',
    whatsapp: '5531992727763',
    taxaEntrega: 8.9,
    demonstrativo: true,
    tema: { accent: '#D27B3B', accentHover: '#a8622f', canvas: '#FBF4EA' },
  },
];

export const RESTAURANTE_ATUAL = RESTAURANTES.find(
  (r) => r.slug === SLUG_ATUAL.toLowerCase()
);

export const RESTAURANTE_CONFIG = {
  ...RESTAURANTE_BASE,
  ...(RESTAURANTE_ATUAL?.config ?? {}),
  nome: RESTAURANTE_ATUAL?.nome ?? RESTAURANTE_BASE.nome,
};

export let TAXA_ENTREGA = RESTAURANTE_ATUAL?.taxaEntrega ?? TAXA_ENTREGA_BASE;

export let WHATSAPP_ATUAL = RESTAURANTE_ATUAL?.whatsapp ?? WHATSAPP_NUMERO;

export const ITENS_CARDAPIO: ItemCardapio[] =
  RESTAURANTE_ATUAL?.itens ?? ITENS_BASE;

/**
 * LOJA DINÂMICA (self-service): os componentes leem as constantes de módulo
 * acima, então a loja real é aplicada mutando config/itens/slides antes de
 * renderizar o mesmo template. Taxa de entrega não vem da API: fica 0 e a UI
 * mostra "a combinar" (nunca inventa valor). Pix/horário/endereço fictícios
 * são trocados por textos honestos de "confirmar com a casa".
 */
export function aplicarRestauranteDinamico(dados: {
  nome: string;
  cidade: string;
  whatsapp: string;
  itens: ItemCardapio[];
  slides: SlideHero[];
}): void {
  RESTAURANTE_CONFIG.nome = dados.nome;
  RESTAURANTE_CONFIG.subtitulo = dados.cidade;
  RESTAURANTE_CONFIG.tagline = 'Cardápio digital da casa, com pedido direto no WhatsApp.';
  RESTAURANTE_CONFIG.aberto = true;
  RESTAURANTE_CONFIG.statusTexto = 'Peça pelo WhatsApp';
  RESTAURANTE_CONFIG.tempoEstimado = 'tempo confirmado no WhatsApp';
  RESTAURANTE_CONFIG.horarioExemplo = 'Horário: confirme com a casa no WhatsApp';
  RESTAURANTE_CONFIG.enderecoExemplo = dados.cidade;
  RESTAURANTE_CONFIG.chavePixExemplo = 'combinar com a casa na confirmação do pedido';
  RESTAURANTE_CONFIG.creditoRodape = 'cardápio Layon Dev';
  RESTAURANTE_CONFIG.avisoRodape =
    'Cardápio digital da casa: monte o pedido aqui e finalize no WhatsApp. Pagamento, taxa e prazo de entrega são confirmados pela casa na conversa.';
  RESTAURANTE_CONFIG.demonstrativo = false;
  ITENS_CARDAPIO.splice(0, ITENS_CARDAPIO.length, ...dados.itens);
  SLIDES_HERO.splice(0, SLIDES_HERO.length, ...dados.slides);
  WHATSAPP_ATUAL = dados.whatsapp;
  TAXA_ENTREGA = 0;
}
