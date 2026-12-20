/**
 * LOJA GLOBAL — registro de lojas por sublink (slug).
 * Cada loja tem seu sublink: /<slug> (ex.: /atelie-demo).
 * Para adicionar uma loja nova: copie um bloco, troque slug, nome,
 * WhatsApp, Instagram e a lista de produtos pelos itens reais dela.
 * Se a loja não fechar, troque todos os itens/identidade e reuse
 * a estrutura para outro cliente do mesmo nicho (regra de João, 2026-12-20).
 */
import { PRODUTOS, type Produto } from './produtos';

export interface Loja {
  slug: string;
  nome: string;
  cidade: string;
  descricao: string;
  whatsapp: string;
  instagram?: string;
  demonstrativa: boolean;
  /** Cartão fidelidade da loja real (self-service); demos usam o padrão */
  premio?: string;
  metaSelos?: number;
  /** Paleta da marca da loja (logo/cores de referência do Instagram dela) */
  tema?: { accent: string; accentSoft: string; canvas: string };
  produtos: Produto[];
}

export const LOJAS: Loja[] = [
  {
    slug: 'atelie-demo',
    nome: 'ATELIÊ DEMO',
    cidade: 'Contagem/MG',
    descricao: 'Vitrine demonstrativa: peças, tamanhos e cores com pedido direto no WhatsApp.',
    whatsapp: '5511999999999',
    demonstrativa: true,
    produtos: PRODUTOS,
  },
  {
    slug: 'evidencia',
    nome: 'LOJA EVIDÊNCIA',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da LOJA EVIDÊNCIA; peças de exemplo.',
    whatsapp: '5531975097303',
    instagram: 'lojaevidenciaa',
    demonstrativa: true,
    tema: { accent: '#1A1A1A', accentSoft: '#e3e3e3', canvas: '#F6C79D' },
    produtos: PRODUTOS,
  },
  {
    slug: 'miuka-fashion',
    nome: 'Miuka Fashion',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Miuka Fashion; peças de exemplo.',
    whatsapp: '5511999999999',
    instagram: 'miuka_fashion',
    demonstrativa: true,
    tema: { accent: '#D7457C', accentSoft: '#fae8ef', canvas: '#FFF5F8' },
    produtos: PRODUTOS,
  },
  {
    slug: 'flavia-oliveira',
    nome: 'Flávia Oliveira',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Flávia Oliveira; peças de exemplo.',
    whatsapp: '5511999999999',
    instagram: 'flaviaoliveiraloja',
    demonstrativa: true,
    tema: { accent: '#A68A5B', accentSoft: '#f4f0eb', canvas: '#FAF4E6' },
    produtos: PRODUTOS,
  },
  {
    slug: 'gata-mineira',
    nome: 'Gata Mineira',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Gata Mineira; peças de exemplo.',
    whatsapp: '5531990979899',
    instagram: 'gatamineira_ofc',
    demonstrativa: true,
    tema: { accent: '#C9A227', accentSoft: '#f8f3e5', canvas: '#FFF8EC' },
    produtos: PRODUTOS,
  },
  {
    slug: 'edy-jeans',
    nome: 'Edy Jeans',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Edy Jeans; peças de exemplo.',
    whatsapp: '5531992812881',
    instagram: 'edyjeansmodafeminina',
    demonstrativa: true,
    tema: { accent: '#C2A14D', accentSoft: '#f7f3e9', canvas: '#FFF9E8' },
    produtos: PRODUTOS,
  },
  {
    slug: 'peca-rara-eldorado',
    nome: 'Peça Rara Eldorado',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Peça Rara Eldorado; peças de exemplo.',
    whatsapp: '5531999316346',
    instagram: 'pecarara.eldorado',
    demonstrativa: true,
    tema: { accent: '#F8B715', accentSoft: '#fef6e2', canvas: '#FFF8E1' },
    produtos: PRODUTOS,
  },
  {
    slug: 'brecho-agora-e-seu',
    nome: 'Brechó Agora é Seu',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Brechó Agora é Seu; peças de exemplo.',
    whatsapp: '5511999999999',
    instagram: 'brechoagoraeseu.2',
    demonstrativa: true,
    tema: { accent: '#30919E', accentSoft: '#e6f1f3', canvas: '#EAF6F7' },
    produtos: PRODUTOS,
  },
  {
    slug: 'arca-grifes',
    nome: 'Arca Grifes',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Arca Grifes; peças de exemplo.',
    whatsapp: '5511999999999',
    instagram: 'arcagrifess',
    demonstrativa: true,
    tema: { accent: '#6B0D0B', accentSoft: '#ede1e1', canvas: '#FDF0EE' },
    produtos: PRODUTOS,
  },
  {
    slug: 'pintou-novidades-eldorado',
    nome: 'Pintou Novidades Eldorado',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Pintou Novidades Eldorado; peças de exemplo.',
    whatsapp: '5531984546182',
    instagram: 'pintounovidades_eldorado',
    demonstrativa: true,
    tema: { accent: '#911B1B', accentSoft: '#f1e3e3', canvas: '#F5ECE5' },
    produtos: PRODUTOS,
  },
  {
    slug: 'shop-25-contagem',
    nome: 'Shop 25 Contagem',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Shop 25 Contagem; peças de exemplo.',
    whatsapp: '5511999999999',
    instagram: 'shop25contagem',
    demonstrativa: true,
    tema: { accent: '#FCCD03', accentSoft: '#fef9e0', canvas: '#FFF8D6' },
    produtos: PRODUTOS,
  },
  {
    slug: 'loja-da-beth',
    nome: 'Loja da Beth',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Loja da Beth; peças de exemplo.',
    whatsapp: '5511999999999',
    instagram: 'lojadabeth',
    demonstrativa: true,
    tema: { accent: '#71051A', accentSoft: '#ede1e3', canvas: '#FBEEF0' },
    produtos: PRODUTOS,
  },
  {
    slug: 'g-fashion-closet',
    nome: 'G. Fashion Closet',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da G. Fashion Closet; peças de exemplo.',
    whatsapp: '5511999999999',
    instagram: 'g.fashion_closet',
    demonstrativa: true,
    tema: { accent: '#C9A84C', accentSoft: '#f8f4e9', canvas: '#FAF6EA' },
    produtos: PRODUTOS,
  },
  {
    slug: 'nida-brecho-e-costura',
    nome: 'Nida Brechó e Costura',
    cidade: 'Contagem/MG',
    descricao: 'Demonstração personalizada com nome e cores da Nida Brechó e Costura; peças de exemplo.',
    whatsapp: '5511999999999',
    instagram: 'nidabrechoecostura',
    demonstrativa: true,
    tema: { accent: '#8C2E2D', accentSoft: '#f1e5e5', canvas: '#FDF6F2' },
    produtos: PRODUTOS,
  },
];

export function lojaPorSlug(slug: string): Loja | undefined {
  return LOJAS.find((l) => l.slug === slug.toLowerCase());
}
