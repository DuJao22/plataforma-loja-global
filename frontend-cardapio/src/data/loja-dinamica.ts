/**
 * LOJA DINÂMICA (self-service) — mapeia GET /api/lojas-dinamicas/<slug>
 * para ItemCardapio/SlideHero do template estático.
 *
 * Decisões de mapeamento:
 * - Categoria livre da API: match exato/por palavra-chave para
 *   entradas/principais/lanches/pizzas/bebidas/sobremesas; o que não
 *   casar cai em "lanches" (nicho hamburgueria), sem quebrar filtros.
 * - Sem foto: DishVisual editorial (ícone da categoria) nas cores da loja.
 * - preco_antigo > preco: vira destaqueTexto "de R$ X" (template não tem
 *   preço riscado no cardápio).
 * - Hero: slides dos primeiros itens COM foto; sem nenhuma foto, 1 slide
 *   com a imagem padrão do template apontando para o 1º item.
 * - Adicionais/porção não vêm da API: ficam vazios (nada inventado).
 */
import type { CategoriaId, EstiloVisual, ItemCardapio, SlideHero } from './cardapio';
import { slugify, type LojaDinamica, type ProdutoApi } from '../components/SelfService';

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

const REGRAS_CATEGORIA: Array<[RegExp, CategoriaId]> = [
  [/pizza/, 'pizzas'],
  [/bebida|refrigerante|suco|milkshake|shake|cerveja|agua|cha|cafe/, 'bebidas'],
  [/sobremesa|doce|sorvete|pudim|brownie|petit|acai/, 'sobremesas'],
  [/entrada|porcao|petisco|bruschetta|salada|batata|onion|nugget/, 'entradas'],
  [/principal|prato|risoto|massa|macarrao|parmegiana|grelhado|ancho|picanha|frango assado/, 'principais'],
  [/lanche|burger|hamburguer|smash|sanduiche|hot dog|cachorro|combo/, 'lanches'],
];

function mapearCategoria(bruta: string, nomeItem: string): CategoriaId {
  const cat = normalizar(bruta);
  const exatas: Record<string, CategoriaId> = {
    entradas: 'entradas',
    principais: 'principais',
    'pratos principais': 'principais',
    lanches: 'lanches',
    pizzas: 'pizzas',
    bebidas: 'bebidas',
    sobremesas: 'sobremesas',
  };
  if (exatas[cat]) return exatas[cat];
  for (const alvo of [cat, normalizar(nomeItem)]) {
    for (const [regex, categoria] of REGRAS_CATEGORIA) {
      if (regex.test(alvo)) return categoria;
    }
  }
  return 'lanches';
}

const ICONE_POR_CATEGORIA: Record<CategoriaId, EstiloVisual['icone']> = {
  entradas: 'entrada',
  principais: 'principal',
  lanches: 'lanche',
  pizzas: 'pizza',
  bebidas: 'bebida',
  sobremesas: 'sobremesa',
};

const SELO_POR_CATEGORIA: Record<CategoriaId, string> = {
  entradas: 'Para começar',
  principais: 'Da casa',
  lanches: 'Da chapa',
  pizzas: 'Do forno',
  bebidas: 'Gelada',
  sobremesas: 'Para fechar',
};

function formatarReais(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function mapearItem(p: ProdutoApi, i: number, corMarca: string, corCanvas: string): ItemCardapio {
  const categoria = mapearCategoria(p.categoria ?? '', p.nome ?? '');
  const preco = Number(p.preco) || 0;
  const precoAntigo = p.preco_antigo != null ? Number(p.preco_antigo) : null;
  const descricao = (p.descricao ?? '').trim();
  const imagem = (p.imagem_url ?? '').trim() || undefined;
  return {
    id: `din-${i + 1}-${slugify(p.nome ?? 'item') || 'item'}`,
    categoria,
    nome: p.nome,
    descricaoCurta: descricao || 'Item da casa — detalhes e disponibilidade no WhatsApp.',
    descricaoCompleta: descricao || 'Item da casa. Confirme ingredientes, ponto e disponibilidade direto no WhatsApp ao fazer o pedido.',
    preco,
    imagem,
    imagemAlt: imagem ? `Foto de ${p.nome}` : undefined,
    visual: {
      fundo: corCanvas,
      acento: corMarca,
      seloArte: SELO_POR_CATEGORIA[categoria],
      icone: ICONE_POR_CATEGORIA[categoria],
    },
    destaqueTexto: precoAntigo && precoAntigo > preco ? `de ${formatarReais(precoAntigo)}` : undefined,
  };
}

const NOME_CATEGORIA: Record<CategoriaId, string> = {
  entradas: 'Entradas',
  principais: 'Pratos principais',
  lanches: 'Lanches',
  pizzas: 'Pizzas',
  bebidas: 'Bebidas',
  sobremesas: 'Sobremesas',
};

export function mapearRestauranteDinamico(api: LojaDinamica): {
  itens: ItemCardapio[];
  slides: SlideHero[];
} {
  const corMarca = api.cor_accent || api.cor || '#B32211';
  const corCanvas = api.cor_canvas || '#FDF3F2';
  const itens = (api.produtos ?? []).map((p, i) => mapearItem(p, i, corMarca, corCanvas));
  const comFoto = itens.filter((item) => item.imagem).slice(0, 4);
  const slides: SlideHero[] =
    comFoto.length > 0
      ? comFoto.map((item) => ({
          id: `slide-${item.id}`,
          titulo: item.nome,
          subtitulo: item.descricaoCurta,
          categoria: NOME_CATEGORIA[item.categoria],
          imagem: item.imagem as string,
          imagemAlt: item.imagemAlt ?? item.nome,
          itemId: item.id,
        }))
      : [
          {
            id: 'slide-casa',
            titulo: itens[0]?.nome ?? api.nome,
            subtitulo: itens[0]?.descricaoCurta ?? 'Cardápio digital da casa.',
            categoria: itens[0] ? NOME_CATEGORIA[itens[0].categoria] : 'Cardápio',
            imagem: '/src/assets/images/item_hamburguer_artesanal_1797724919981.jpg',
            imagemAlt: `Destaque da casa — ${api.nome}`,
            itemId: itens[0]?.id,
          },
        ];
  return { itens, slides };
}
